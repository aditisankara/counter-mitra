import { useCallback, useEffect, useRef, useState } from "react";
import { db, getSettings } from "../../db/db";
import type { Item, OwnerLanguage } from "../../db/types";
import { makeAdapter, type RecognitionAdapter, type RecognitionController } from "../../recognition";
import { Narrator } from "../../speech/narrator";
import { Speaker } from "../../speech/speak";
import { dismissNudge, maybeRefreshMandi } from "../../mandi/mandiData";
import { addAlias, addItem, deleteItem, editItem, updatePrice } from "../ownerData";
import { composeOwnerAnswer, planOwnerRequest } from "./api";
import { fallbackAnswer, isGroundedAnswer, proposalText } from "./responses";
import { routeOwnerRequest } from "./router";
import { executeOwnerTool } from "./tools";
import type { OwnerAssistantTurn, OwnerToolCall, PendingOwnerMutation } from "./types";

type Phase = "loading" | "idle" | "listening" | "thinking" | "answer" | "confirm" | "error";
const locales: Record<OwnerLanguage, string[]> = { en: ["en-IN"], hi: ["hi-IN"], kn: ["kn-IN"] };
const labels: Record<OwnerLanguage, string> = { en: "English", hi: "हिंदी", kn: "ಕನ್ನಡ" };
const clarification: Record<OwnerLanguage, string> = {
  en: "Please name the item and ask for its shop price, APMC price, trend, comparison, or restocking signal.",
  hi: "वस्तु का नाम बताकर दुकान भाव, APMC भाव, रुझान, तुलना या खरीद संकेत पूछिए।",
  kn: "ವಸ್ತುವಿನ ಹೆಸರು ಹೇಳಿ ಅಂಗಡಿ ಬೆಲೆ, APMC ಬೆಲೆ, ಪ್ರವೃತ್ತಿ, ಹೋಲಿಕೆ ಅಥವಾ ಖರೀದಿ ಸೂಚನೆ ಕೇಳಿ.",
};
const examples: Record<OwnerLanguage, string[]> = {
  en: ["Show my inventory", "Add kesar, 1 gram, ₹300", "Set elaichi to ₹350 per 100 grams", "Show price alerts"],
  hi: ["मेरी सामान सूची दिखाओ", "केसर 1 ग्राम 300 रुपये में जोड़ो", "आलू का भाव 30 रुपये किलो कर दो", "भाव अलर्ट दिखाओ"],
  kn: ["ನನ್ನ ವಸ್ತುಗಳ ಪಟ್ಟಿ ತೋರಿಸಿ", "ಕೇಸರಿ 1 ಗ್ರಾಂ 300 ರೂಪಾಯಿಗೆ ಸೇರಿಸಿ", "ಆಲೂಗಡ್ಡೆ ಬೆಲೆ ಕೆಜಿಗೆ 30 ರೂಪಾಯಿ ಮಾಡಿ", "ಬೆಲೆ ಎಚ್ಚರಿಕೆ ತೋರಿಸಿ"],
};

function isConfirm(text: string): boolean { return /\b(?:yes|confirm|save|haan|han|haudu)\b|हाँ|हां|कर दो|ಹೌದು|ಉಳಿಸಿ|ಮಾಡಿ/i.test(text); }
function isCancel(text: string): boolean { return /\b(?:no|cancel|stop|nahi|beda)\b|नहीं|ಬೇಡ/i.test(text); }
function mutationTool(pending: PendingOwnerMutation): OwnerToolCall["name"] {
  return pending.kind === "price-update" ? "propose_price_update"
    : pending.kind === "item-add" ? "propose_item_add"
    : pending.kind === "item-rename" ? "propose_item_rename"
    : pending.kind === "alias-add" ? "propose_alias_add"
    : pending.kind === "item-delete" ? "propose_item_delete"
    : pending.kind === "mandi-setup" ? "propose_mandi_setup"
    : "propose_alert_dismiss";
}

function doneText(pending: PendingOwnerMutation, language: OwnerLanguage): string {
  const subject = pending.kind === "price-update" ? pending.itemName : pending.kind === "item-add" ? pending.name : pending.kind === "item-rename" ? pending.newName : pending.kind === "alias-add" ? pending.alias : pending.kind === "item-delete" ? pending.itemName : pending.kind === "mandi-setup" ? pending.state : pending.itemName;
  if (language === "hi") return `${subject}: बदलाव सेव हो गया।`;
  if (language === "kn") return `${subject}: ಬದಲಾವಣೆಯನ್ನು ಉಳಿಸಲಾಗಿದೆ.`;
  return `${subject}: the change is saved.`;
}

export default function OwnerAssistant({ onChange }: { onChange: () => void }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [language, setLanguage] = useState<OwnerLanguage>("en");
  const [demoMode, setDemoMode] = useState(false);
  const [input, setInput] = useState("");
  const [heard, setHeard] = useState("");
  const [answer, setAnswer] = useState("Ask about your prices, APMC trends, or say a price change.");
  const [source, setSource] = useState<string | null>(null);
  const [sourceDate, setSourceDate] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingOwnerMutation | null>(null);
  const itemsRef = useRef<Item[]>([]);
  const turnsRef = useRef<OwnerAssistantTurn[]>([]);
  const adapterRef = useRef<RecognitionAdapter | null>(null);
  const controllerRef = useRef<RecognitionController | null>(null);
  const narratorRef = useRef<Narrator | null>(null);
  const startedRef = useRef(0);
  const consumedRef = useRef(new Set<string>());

  const speak = useCallback((text: string) => { void narratorRef.current?.speak(text, locales[language]); }, [language]);

  useEffect(() => {
    void (async () => {
      const [settings, items] = await Promise.all([getSettings(), db.items.toArray()]);
      const lang = settings.ownerLanguage ?? "en";
      setLanguage(lang); setDemoMode(settings.ownerDemoMode ?? false); itemsRef.current = items;
      const primary = makeAdapter(settings.recognitionAdapter);
      adapterRef.current = await primary.isAvailable() ? primary : makeAdapter("web-speech");
      const narrator = new Narrator(new Speaker({ locales: locales[lang] }));
      narratorRef.current = narrator; await narrator.init(); setPhase("idle");
    })();
    return () => { controllerRef.current?.cancel(); narratorRef.current?.cancel(); };
  }, []);

  const audit = useCallback(async (transcript: string, tool: string | null, status: "answered" | "clarification" | "proposed" | "confirmed" | "cancelled" | "error", resultAnswer: string, resultSource = "none", date: string | null = null) => {
    await db.ownerAssistantEvents.add({ at: Date.now(), transcript, language, tool, status, source: resultSource as "local" | "live" | "cached" | "demo" | "none", sourceDate: date, latencyMs: Math.max(0, Date.now() - startedRef.current), answer: resultAnswer, confirmed: status === "confirmed" });
  }, [language]);

  const ask = useCallback(async (raw: string) => {
    const transcript = raw.trim(); if (!transcript) return;
    startedRef.current = Date.now(); setHeard(transcript); setInput(""); setPending(null); setSource(null); setSourceDate(null); setPhase("thinking");
    let call: OwnerToolCall | null = routeOwnerRequest(transcript, itemsRef.current);
    try {
      if (!call) {
        let plan;
        try { plan = await planOwnerRequest(transcript, language, turnsRef.current, itemsRef.current); }
        catch { const text = clarification[language]; setAnswer(text); setPhase("answer"); speak(text); await audit(transcript, null, "clarification", text); return; }
        if (plan.kind !== "tool" || !plan.toolCall) {
          const text = plan.text ?? "Please name the item and what you want to know.";
          setAnswer(text); setPhase("answer"); speak(text); await audit(transcript, null, "clarification", text); return;
        }
        call = plan.toolCall;
      }
      const executed = await executeOwnerTool(call);
      setSource(executed.result.source); setSourceDate(executed.result.sourceDate);
      if (executed.pending) {
        const text = proposalText(executed.pending, language);
        setPending(executed.pending); setAnswer(text); setPhase("confirm"); speak(text);
        await audit(transcript, call.name, "proposed", text, executed.result.source, executed.result.sourceDate); return;
      }
      let text = fallbackAnswer(call, executed.result, language);
      if (executed.result.ok) {
        try {
          const composed = await composeOwnerAnswer(transcript, language, turnsRef.current, call, executed.result);
          if (composed.answer.trim() && isGroundedAnswer(composed.answer, executed.result, transcript)) text = composed.answer.trim();
        } catch { /* deterministic answer remains available */ }
      }
      turnsRef.current = [...turnsRef.current, { question: transcript, answer: text, tool: call.name }].slice(-3);
      setAnswer(text); setPhase(executed.result.ok ? "answer" : "error"); speak(text);
      await audit(transcript, call.name, executed.result.ok ? "answered" : "error", text, executed.result.source, executed.result.sourceDate);
    } catch (error) {
      const text = `I couldn't complete that request. ${error instanceof Error ? error.message : String(error)}`;
      setAnswer(text); setPhase("error"); await audit(transcript, call?.name ?? null, "error", text);
    }
  }, [audit, language, speak]);

  const confirm = useCallback(async () => {
    if (!pending || consumedRef.current.has(pending.token)) return;
    if (Date.now() > pending.expiresAt) { setPending(null); setAnswer("That proposal expired. Please ask again."); setPhase("error"); return; }
    consumedRef.current.add(pending.token);
    if (pending.kind === "price-update") await updatePrice(pending.itemId, pending.newPrice, "owner-voice");
    else if (pending.kind === "item-add") await addItem({ name: pending.name, aliases: pending.aliases, baseUnit: pending.baseUnit, pricePerUnit: pending.pricePerUnit }, "owner-voice");
    else if (pending.kind === "item-rename") await editItem(pending.itemId, { name: pending.newName });
    else if (pending.kind === "alias-add") await addAlias(pending.itemId, pending.alias);
    else if (pending.kind === "item-delete") await deleteItem(pending.itemId);
    else if (pending.kind === "mandi-setup") { await db.settings.update("singleton", { mandiState: pending.state, mandiDistrict: pending.district }); await maybeRefreshMandi({ force: true }); }
    else await dismissNudge(pending.itemId);
    const text = doneText(pending, language);
    itemsRef.current = await db.items.toArray(); setPending(null); setAnswer(text); setPhase("answer"); speak(text); onChange();
    await audit(heard, mutationTool(pending), "confirmed", text, "local", new Date().toISOString().slice(0, 10));
  }, [audit, heard, language, onChange, pending, speak]);

  const cancel = useCallback(async () => {
    if (!pending) return; const old = pending; consumedRef.current.add(old.token); setPending(null); setAnswer("No change was made."); setPhase("answer");
    await audit(heard, mutationTool(old), "cancelled", "No change was made.", "local");
  }, [audit, heard, pending]);

  const startVoice = useCallback(async () => {
    if (!adapterRef.current || phase === "thinking") return;
    const controller = adapterRef.current.create(); controllerRef.current = controller;
    try { await controller.start({ languages: locales[language] }); setPhase("listening"); }
    catch (error) { setAnswer(String(error)); setPhase("error"); }
  }, [language, phase]);
  const stopVoice = useCallback(async () => {
    const controller = controllerRef.current; if (!controller) return; controllerRef.current = null; setPhase("thinking");
    try { const result = await controller.stop(); const text = result.transcript.trim(); if (pending && isConfirm(text)) await confirm(); else if (pending && isCancel(text)) await cancel(); else await ask(text); }
    catch (error) { setAnswer(`Speech recognition failed: ${String(error)}`); setPhase("error"); }
  }, [ask, cancel, confirm, pending]);

  const saveLanguage = async (next: OwnerLanguage) => { setLanguage(next); await db.settings.update("singleton", { ownerLanguage: next }); };
  const toggleDemo = async () => { const next = !demoMode; setDemoMode(next); await db.settings.update("singleton", { ownerDemoMode: next }); };

  return (
    <section className="owner-assistant" aria-labelledby="owner-assistant-title">
      <div className="owner-assistant-top"><div><span className="section-kicker">Voice-first owner copilot</span><h1 id="owner-assistant-title">Ask Counter Mitra</h1></div>{demoMode && <span className="assistant-demo">DEMO DATA</span>}</div>
      <p className="owner-assistant-prompt">“How much was elaichi yesterday?” · “What is the onion APMC trend?”</p>
      <div className="owner-assistant-languages" aria-label="Assistant language">{(Object.keys(labels) as OwnerLanguage[]).map((code) => <button key={code} className={language === code ? "active" : ""} onClick={() => void saveLanguage(code)}>{labels[code]}</button>)}</div>
      <div className="owner-assistant-suggestions" aria-label="Example voice commands">{examples[language].map((example) => <button type="button" key={example} onClick={() => void ask(example)}>{example}</button>)}</div>
      <form className="owner-assistant-input" onSubmit={(event) => { event.preventDefault(); void ask(input); }}><input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask or type a price update…" aria-label="Owner question"/><button disabled={!input.trim() || phase === "thinking"}>Ask</button></form>
      <button className={`owner-assistant-mic ${phase === "listening" ? "listening" : ""}`} disabled={phase === "loading" || phase === "thinking"} onPointerDown={() => void startVoice()} onPointerUp={() => void stopVoice()} onPointerLeave={() => phase === "listening" && void stopVoice()}>{phase === "listening" ? "● Listening… release" : pending ? "Hold to say confirm or cancel" : "🎙 Hold to ask"}</button>
      <div className={`owner-assistant-answer ${phase === "error" ? "error" : ""}`} aria-live="polite">{heard && <small>You asked: {heard}</small>}<p>{phase === "thinking" ? "Checking your data…" : answer}</p>{source && <div className="assistant-source"><span>{source === "local" ? "SHOP DATA" : source.toUpperCase()}</span>{sourceDate && <time>{sourceDate}</time>}</div>}</div>
      {pending && <div className="owner-assistant-confirm"><button className="primary" onClick={() => void confirm()}>Confirm & save</button><button onClick={() => void cancel()}>Cancel</button><small>No data changes until you confirm.</small></div>}
      <details className="assistant-options"><summary>Data options</summary><label><input type="checkbox" checked={demoMode} onChange={() => void toggleDemo()}/> Use labelled demo data when live history is unavailable</label><button type="button" onClick={() => { turnsRef.current = []; setHeard(""); setAnswer("Conversation cleared. Ask a new question."); }}>Clear conversation</button></details>
    </section>
  );
}
