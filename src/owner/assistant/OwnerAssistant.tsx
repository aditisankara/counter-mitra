import { useCallback, useEffect, useRef, useState } from "react";
import { db, getSettings } from "../../db/db";
import type { Item, OwnerLanguage } from "../../db/types";
import Icon from "../../components/Icon";
import { rupees } from "../../items/search";
import { makeAdapter, type RecognitionAdapter, type RecognitionController } from "../../recognition";
import { Narrator } from "../../speech/narrator";
import { Speaker } from "../../speech/speak";
import { addItem, updatePrice } from "../ownerData";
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

const SOURCE: Record<string, string> = { local: "From your shop prices", live: "Live mandi rates", cached: "Saved mandi rates", demo: "Demo data" };

/** Show ISO dates the way people write them (spoken text is unchanged). */
const readable = (text: string) => text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }));

function isConfirm(text: string): boolean { return /\b(?:yes|confirm|save|haan|han|haudu)\b|हाँ|हां|कर दो|ಹೌದು|ಉಳಿಸಿ|ಮಾಡಿ/i.test(text); }
function isCancel(text: string): boolean { return /\b(?:no|cancel|stop|nahi|beda)\b|नहीं|ಬೇಡ/i.test(text); }

/**
 * The hero of owner mode: one button to ask or change a price, with the answer
 * in the same place. `version` changes whenever shop data or settings change
 * elsewhere, so the assistant re-reads them. When the hero scrolls out of view a
 * small copy of the button stays at the bottom of the screen.
 */
export default function OwnerAssistant({ version, visible, onChange }: { version: number; visible: boolean; onChange: () => void }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [language, setLanguage] = useState<OwnerLanguage>("en");
  const [demoMode, setDemoMode] = useState(false);
  const [input, setInput] = useState("");
  const [heard, setHeard] = useState("");
  const [answer, setAnswer] = useState("");
  const [source, setSource] = useState<string | null>(null);
  const [sourceDate, setSourceDate] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingOwnerMutation | null>(null);
  const [typing, setTyping] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const heroRef = useRef<HTMLElement | null>(null);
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

  // Pick up edits made elsewhere in owner mode (items, language, demo data).
  useEffect(() => {
    if (version === 0) return;
    void (async () => {
      const [settings, items] = await Promise.all([getSettings(), db.items.toArray()]);
      itemsRef.current = items;
      setLanguage(settings.ownerLanguage ?? "en");
      setDemoMode(settings.ownerDemoMode ?? false);
    })();
  }, [version]);

  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting), { rootMargin: "-80px 0px 0px 0px" });
    seen.observe(el);
    return () => seen.disconnect();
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
    else await addItem({ name: pending.name, aliases: pending.aliases, baseUnit: pending.baseUnit, pricePerUnit: pending.pricePerUnit }, "owner-voice");
    const text = pending.kind === "price-update" ? `${pending.itemName}'s price is saved.` : `${pending.name} was added to the catalogue.`;
    itemsRef.current = await db.items.toArray(); setPending(null); setAnswer(text); setPhase("answer"); speak(text); onChange();
    await audit(heard, pending.kind === "price-update" ? "propose_price_update" : "propose_item_add", "confirmed", text, "local", new Date().toISOString().slice(0, 10));
  }, [audit, heard, onChange, pending, speak]);

  const cancel = useCallback(async () => {
    if (!pending) return; const old = pending; consumedRef.current.add(old.token); setPending(null); setAnswer("No change was made."); setPhase("answer");
    await audit(heard, old.kind === "price-update" ? "propose_price_update" : "propose_item_add", "cancelled", "No change was made.", "local");
  }, [audit, heard, pending]);

  const startVoice = useCallback(async () => {
    if (!adapterRef.current || phase === "thinking") return;
    const controller = adapterRef.current.create(); controllerRef.current = controller;
    try {
      await controller.start({ languages: locales[language] });
      // Released before the mic opened (a quick tap): don't get stuck listening.
      if (controllerRef.current !== controller) { controller.cancel(); setAnswer("Nothing was heard. Hold and try again."); setPhase(pending ? "confirm" : "error"); return; }
      setPhase("listening");
    }
    catch (error) { setAnswer(String(error)); setPhase("error"); }
  }, [language, pending, phase]);
  const stopVoice = useCallback(async () => {
    const controller = controllerRef.current; if (!controller) return; controllerRef.current = null; setPhase("thinking");
    try { const result = await controller.stop(); const text = result.transcript.trim(); if (!text) { setHeard(""); setAnswer("Nothing was heard. Hold and try again."); setPhase(pending ? "confirm" : "error"); } else if (pending && isConfirm(text)) await confirm(); else if (pending && isCancel(text)) await cancel(); else await ask(text); }
    catch (error) { setAnswer(`Speech recognition failed: ${String(error)}`); setPhase("error"); }
  }, [ask, cancel, confirm, pending]);

  const saveLanguage = async (next: OwnerLanguage) => { setLanguage(next); await db.settings.update("singleton", { ownerLanguage: next }); };
  const clear = () => { narratorRef.current?.cancel(); turnsRef.current = []; setHeard(""); setAnswer(""); setSource(null); setSourceDate(null); setPhase("idle"); };
  const release = () => {
    if (!controllerRef.current) return;
    void stopVoice();
    // Asked from further down the page: bring the answer into view.
    if (offscreen) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const listening = phase === "listening";
  // Once there is a reply on screen it stays put while listening, so the button
  // never moves under the thumb.
  const resting = !answer && !heard && !pending;
  const mic = (extra: string) => (
    <button
      className={`mic ${extra}${listening ? " live" : ""}${phase === "thinking" ? " busy" : ""}`}
      aria-label={listening ? "Listening. Release when done" : pending ? "Hold and say yes or no" : "Hold to ask, or change a price"}
      disabled={phase === "loading" || phase === "thinking"}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); void startVoice(); }}
      onPointerUp={release}
      onPointerCancel={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      <Icon name="mic" />
    </button>
  );

  return (
    <section className={`hero${resting ? "" : " replied"}`} ref={heroRef} aria-label="Voice assistant">
      {!resting && (
        <div className="hero-reply" aria-live="polite">
          {pending ? (
            <>
              <p className="hero-asked">{pending.kind === "price-update" ? pending.itemName : `New item: ${pending.name}`}</p>
              <p className="hero-change">
                {pending.kind === "price-update" && <s>{rupees(pending.oldPrice)}</s>}
                {rupees(pending.kind === "price-update" ? pending.newPrice : pending.pricePerUnit)}<small>/{pending.baseUnit}</small>
              </p>
              <div className="actions">
                <button className="primary" disabled={phase === "thinking"} onClick={() => void confirm()}>Save</button>
                <button disabled={phase === "thinking"} onClick={() => void cancel()}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              {heard && <p className="hero-asked">{heard}</p>}
              <p className={`hero-answer${answer.length > 90 && phase !== "thinking" ? " long" : ""}`}>{phase === "thinking" ? "Checking…" : readable(answer)}</p>
              {phase !== "thinking" && source && source !== "none" && (
                <p className="hero-source">{SOURCE[source] ?? source}{sourceDate && `, ${readable(sourceDate)}`}</p>
              )}
            </>
          )}
        </div>
      )}

      {mic(resting ? "medium" : "small")}

      {resting && <p className="hero-title">{listening ? "Listening…" : phase === "loading" ? "Loading…" : "Ask, or change a price"}</p>}
      {listening ? <p className="hero-source">{resting ? "Release when done" : "Listening… release when done"}</p>
        : pending ? <p className="hero-source">Or hold and say yes</p>
        : typing ? (
          <form className="hero-form" onSubmit={(event) => { event.preventDefault(); if (input.trim()) void ask(input); }}>
            <input autoFocus value={input} onChange={(event) => setInput(event.target.value)} placeholder="Onion price yesterday" aria-label="Type a question or price change" />
            <button className="primary" disabled={!input.trim() || phase === "thinking"}>Ask</button>
          </form>
        ) : null}
      {!listening && !pending && (
        <div className="hero-links">
          <button onClick={() => setTyping((on) => !on)}>{typing ? "Speak instead" : "Type instead"}</button>
          <select value={language} aria-label="Assistant language" onChange={(event) => { void saveLanguage(event.target.value as OwnerLanguage); onChange(); }}>
            {(Object.keys(labels) as OwnerLanguage[]).map((code) => <option key={code} value={code}>{labels[code]}</option>)}
          </select>
          {!resting && phase !== "thinking" && <button onClick={clear}>Clear</button>}
        </div>
      )}
      {demoMode && <p className="hero-source">Demo market data is on</p>}
      {visible && offscreen && <div className="mic-float">{mic("tiny")}</div>}
    </section>
  );
}
