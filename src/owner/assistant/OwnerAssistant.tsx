import { useCallback, useEffect, useRef, useState } from "react";
import { db, getSettings } from "../../db/db";
import type { BaseUnit, Item, OwnerLanguage } from "../../db/types";
import { beginRequest, endRequest, note as diary } from "../../diary/diary";
import EngineBadge, { type EngineKind, type PlannerKind } from "../../components/EngineBadge";
import Icon from "../../components/Icon";
import { rupees } from "../../items/search";
import { chooseEngine, hearOnDevice, makeAdapter, OnDeviceAdapter, Press, SarvamAdapter, type RecognitionAdapter, type RecognitionResult } from "../../recognition";
import { earsReady, earsSaved, prepareOffline } from "../../offline/ears";
import { fetchEngines, looksOffline, rememberedEngines } from "../../speech/engines";
import { useListening } from "../../speech/useEngines";
import { toBaseQuantity } from "../../parser";
import { Narrator } from "../../speech/narrator";
import { Speaker } from "../../speech/speak";
import { dismissNudge, maybeRefreshMandi } from "../../mandi/mandiData";
import { stockQuestion } from "../notes/ask";
import NoteCard from "../notes/NoteCard";
import { confirmText, languageOf, lastText, LINES, missingText, priceLine, savedText, totalText } from "../notes/replies";
import { byMonth, lastRestock, saveNotes, stockFacts, undoNotes, type Saved } from "../notes/store";
import { itemsIn, shopWords, understand, type Missing, type Note, type ShopWords } from "../notes/understand";
import { localizedName } from "../../counter/resolve";
import { addAlias, addItem, deleteItem, editItem, updatePrice } from "../ownerData";
import { composeOwnerAnswer, planOwnerRequest } from "./api";
import { fallbackAnswer, isGroundedAnswer, proposalText } from "./responses";
import { isProtectedOwnerCall, routeOwnerRequest } from "./router";
import { executeOwnerTool } from "./tools";
import type { OwnerAssistantTurn, OwnerToolCall, PendingOwnerMutation } from "./types";

type Phase = "loading" | "idle" | "listening" | "thinking" | "answer" | "confirm" | "error";
const locales: Record<OwnerLanguage, string[]> = { en: ["en-IN"], hi: ["hi-IN"], kn: ["kn-IN"] };
const labels: Record<OwnerLanguage, string> = { en: "English", hi: "हिंदी", kn: "ಕನ್ನಡ" };
const clarification: Record<OwnerLanguage, string> = {
  en: "I did not follow. Say the item and the price, like: sugar is now 48 rupees. Or stock that came in: I restocked 50 kg of sugar.",
  hi: "समझ नहीं आया। सामान और दाम बोलिए, जैसे: चीनी अब 48 रुपये। या नया स्टॉक: आज 50 किलो चीनी आई।",
  kn: "ಅರ್ಥವಾಗಲಿಲ್ಲ. ಸಾಮಾನು ಮತ್ತು ಬೆಲೆ ಹೇಳಿ, ಹೀಗೆ: ಸಕ್ಕರೆ ಈಗ 48 ರೂಪಾಯಿ. ಅಥವಾ ಹೊಸ ಸ್ಟಾಕ್: ಇವತ್ತು 50 ಕೆಜಿ ಸಕ್ಕರೆ ಬಂತು.",
};
const COPY: Record<OwnerLanguage, { title: string; capabilities: string; placeholder: string; mic: string }> = {
  en: { title: "Say a new price, or new stock", capabilities: "“Sugar is now 48 rupees, and I restocked 50 kg today”", placeholder: "Sugar 48 rupees, restocked 50 kg", mic: "Hold and say a price, new stock or a question" },
  hi: { title: "नया दाम या नया स्टॉक बोलिए", capabilities: "“चीनी अब 48 रुपये किलो है और आज 50 किलो आई”", placeholder: "चीनी 48 रुपये, 50 किलो आई", mic: "दबाकर दाम, स्टॉक या सवाल बोलिए" },
  kn: { title: "ಹೊಸ ಬೆಲೆ ಅಥವಾ ಹೊಸ ಸ್ಟಾಕ್ ಹೇಳಿ", capabilities: "“ಸಕ್ಕರೆ ಈಗ 48 ರೂಪಾಯಿ, ಇವತ್ತು 50 ಕೆಜಿ ಬಂತು”", placeholder: "ಸಕ್ಕರೆ 48 ರೂಪಾಯಿ, 50 ಕೆಜಿ ಬಂತು", mic: "ಒತ್ತಿ ಹಿಡಿದು ಬೆಲೆ, ಸ್ಟಾಕ್ ಅಥವಾ ಪ್ರಶ್ನೆ ಹೇಳಿ" },
};
const SOURCE: Record<string, string> = { local: "From your shop prices", live: "Live mandi rates", cached: "Saved mandi rates", demo: "Demo data" };
const OWNER_CLOUD_CONSENT = "counter-mitra-owner-cloud-consent";

function rememberedOwnerCloudConsent(): boolean {
  try { return localStorage.getItem(OWNER_CLOUD_CONSENT) === "yes"; }
  catch { return false; }
}

/** Show ISO dates the way people write them (spoken text is unchanged). */
const readable = (text: string) => text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }));

// Only a short reply counts: "onion 60 ಮಾಡಿ" is a new note, not a yes.
const short = (text: string) => text.trim().split(/\s+/).length <= 4 && !/\d/.test(text);
export function isConfirm(text: string): boolean { return short(text) && !isCancel(text) && /\b(?:yes|yeah|yep|ok|okay|correct|right|confirm|save|haan|han|haa|sahi|theek|haudu|houdu|sari|madi)\b|हाँ|हां|जी|ठीक|सही|कर दो|सेव|ओके|ಹೌದು|ಹೂಂ|ಸರಿ|ಉಳಿಸಿ|ಸೇವ್|ಮಾಡಿ|ಮಾಡು|ಓಕೆ/i.test(text); }
export function isCancel(text: string): boolean { return short(text) && /\b(?:no|nope|cancel|stop|wrong|undo|nahi|nahin|mat|galat|beda|illa)\b|नहीं|मत|गलत|ग़लत|रहने दो|ಬೇಡ|ಇಲ್ಲ|ತಪ್ಪು/i.test(text); }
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
  const [cloudConsent, setCloudConsent] = useState(rememberedOwnerCloudConsent);
  const [planner, setPlanner] = useState<PlannerKind | null>(null);
  const [input, setInput] = useState("");
  const [heard, setHeard] = useState("");
  const [answer, setAnswer] = useState("");
  const [source, setSource] = useState<string | null>(null);
  const [sourceDate, setSourceDate] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingOwnerMutation | null>(null);
  /** Understood, but a person should say yes first. */
  const [draft, setDraft] = useState<{ notes: Note[]; said: string; lang: OwnerLanguage } | null>(null);
  /** Just written down, and can be taken back. */
  const [saved, setSaved] = useState<{ rows: Saved[]; lang: OwnerLanguage } | null>(null);
  /** What was asked for last: "which one?", "what price?". */
  const [missing, setMissing] = useState<{ what: Missing; said: string; lang: OwnerLanguage } | null>(null);
  const wordsRef = useRef<ShopWords | null>(null);
  const [typing, setTyping] = useState(false);
  const [cloud, setCloud] = useState<EngineKind | null>(null);
  const [fellBack, setFellBack] = useState(false);
  /** Pressed, but the mic is not open yet. */
  const [opening, setOpening] = useState(false);
  const [tts, setTts] = useState<EngineKind | null>(null);
  const { stt, state } = useListening(cloud, fellBack);
  const [offscreen, setOffscreen] = useState(false);
  const heroRef = useRef<HTMLElement | null>(null);
  const itemsRef = useRef<Item[]>([]);
  const turnsRef = useRef<OwnerAssistantTurn[]>([]);
  const adapterRef = useRef<RecognitionAdapter | null>(null);
  const onDeviceRef = useRef<RecognitionAdapter | null>(null);
  const pressRef = useRef<Press | null>(null);
  const finishRef = useRef<(p: Press) => void>(() => undefined);
  const narratorRef = useRef<Narrator | null>(null);
  const startedRef = useRef(0);
  const consumedRef = useRef(new Set<string>());

  const speak = useCallback((text: string, lang: OwnerLanguage = language) => { void narratorRef.current?.speak(text, locales[lang]); }, [language]);
  const setItems = (items: Item[]) => { itemsRef.current = items; wordsRef.current = shopWords(items); };

  useEffect(() => {
    void (async () => {
      const [settings, items] = await Promise.all([getSettings(), db.items.toArray()]);
      const lang = settings.ownerLanguage ?? settings.tourLanguage ?? "en";
      setLanguage(lang); setDemoMode(settings.ownerDemoMode ?? false); setItems(items);
      // Two readings of a recording are the same if they would write down the same.
      const meaning = (text: string) => {
        const u = wordsRef.current && understand(text, wordsRef.current);
        return u && u.notes.length && !u.missing ? JSON.stringify(u.notes.map((n) => [n.item.id, n.price, n.stock, n.daysAgo])) : null;
      };
      onDeviceRef.current = new OnDeviceAdapter(meaning, "owner");
      const primary = settings.recognitionAdapter === "sarvam"
        ? new SarvamAdapter("", "transcribe", (samples, peak) => (earsReady() || earsSaved() ? hearOnDevice(samples, peak, meaning, "owner") : null))
        : makeAdapter(settings.recognitionAdapter);
      const usable = primary.id === "sarvam" && rememberedEngines()?.sarvam?.hasKey ? true : await primary.isAvailable();
      adapterRef.current = usable ? primary : makeAdapter("web-speech");
      setCloud(usable && primary.mode === "audio" && primary.id !== "on-device" ? "api" : "device");
      void prepareOffline(lang, items).catch(() => undefined);
      const narrator = new Narrator(new Speaker({ locales: locales[lang] }));
      narratorRef.current = narrator; narrator.onVoice = setTts; void narrator.init(); setPhase("idle");
    })();
    return () => { pressRef.current?.controller.cancel(); narratorRef.current?.cancel(); };
  }, []);

  // Pick up edits made elsewhere in owner mode (items, language, demo data).
  useEffect(() => {
    if (version === 0) return;
    void (async () => {
      const [settings, items] = await Promise.all([getSettings(), db.items.toArray()]);
      setItems(items);
      setLanguage(settings.ownerLanguage ?? settings.tourLanguage ?? "en");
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
    endRequest("answer", { outcome: status, did: tool, heard: transcript, said: resultAnswer });
    await db.ownerAssistantEvents.add({ at: Date.now(), transcript, language, tool, status, source: resultSource as "local" | "live" | "cached" | "demo" | "none", sourceDate: date, latencyMs: Math.max(0, Date.now() - startedRef.current), answer: resultAnswer, confirmed: status === "confirmed" });
  }, [language]);

  const show = useCallback((text: string, lang: OwnerLanguage, next: Phase = "answer") => { setAnswer(text); setPhase(next); speak(text, lang); }, [speak]);

  const write = useCallback(async (notes: Note[], said: string, lang: OwnerLanguage) => {
    const rows = await saveNotes(notes, said);
    setItems(await db.items.toArray());
    setDraft(null); setSaved({ rows, lang });
    const text = savedText(rows, lang);
    show(text, lang); onChange();
    await audit(said, "note", "confirmed", text, "local", new Date().toISOString().slice(0, 10));
  }, [audit, onChange, show]);

  /** Prices and stock: written down at once when clear, checked or asked about when not. */
  const note = useCallback(async (said: string, lang: OwnerLanguage, unsure: boolean): Promise<boolean> => {
    const words = wordsRef.current ?? shopWords(itemsRef.current);
    const u = understand(said, words, missing?.what ?? null);
    if (!u) return false;
    const before = missing?.said ? `${missing.said} / ${said}` : said;
    setMissing(null);
    const gap = u.missing;
    if (gap?.unknown && gap.price && !u.notes.length) {
      // Not on the list: offer to add it. Always asked, since the name may be misheard.
      const unit = gap.price.unit ?? "kg";
      const baseUnit: BaseUnit = unit === "g" ? "kg" : unit === "ml" ? "litre" : unit === "dozen" ? "piece" : unit;
      const size = toBaseQuantity(gap.price.per, unit, baseUnit) ?? 1;
      const name = gap.unknown.replace(/^./u, (c) => c.toUpperCase());
      const proposal: PendingOwnerMutation = {
        token: crypto.randomUUID(), expiresAt: Date.now() + 60_000, kind: "item-add", name, aliases: [], baseUnit,
        pricePerUnit: Math.round((gap.price.value / size) * 100) / 100, quotedPrice: gap.price.value, quotedQuantity: gap.price.per, quotedUnit: unit,
      };
      const text = `${missingText(gap, lang)} ${proposalText(proposal, lang)}`;
      setPending(proposal); show(text, lang, "confirm");
      await audit(said, "propose_item_add", "proposed", text, "local");
      return true;
    }
    if (u.notes.length && !u.missing && !unsure && u.notes.every((n) => !n.check)) { await write(u.notes, before, lang); return true; }
    if (u.notes.length && u.missing) {
      // Write down what is clear, then ask about the rest.
      const clear = u.notes.filter((n) => !n.check);
      if (clear.length && !unsure) await write(clear, before, lang);
    } else if (u.notes.length) {
      setDraft({ notes: u.notes, said: before, lang });
      const text = confirmText(u.notes, lang);
      show(text, lang, "confirm");
      await audit(said, "note", "proposed", text, "local");
      return true;
    }
    if (u.missing) {
      setMissing({ what: u.missing, said: before, lang });
      const text = missingText(u.missing, lang);
      show(text, lang);
      await audit(said, "note", "clarification", text);
    }
    return true;
  }, [audit, missing, show, write]);

  /** Questions answered from the owner's own notes and list. */
  const answerStock = useCallback(async (said: string, lang: OwnerLanguage): Promise<string | null> => {
    const words = wordsRef.current ?? shopWords(itemsRef.current);
    const q = stockQuestion(said, words);
    if (!q) return null;
    const { restocks, changes } = await stockFacts(), now = Date.now();
    if (q.kind === "last") {
      const items = q.items.length ? q.items.slice(0, 4) : itemsRef.current
        .map((i) => ({ i, at: lastRestock(i.id as number, restocks, changes)?.at ?? 0 })).filter((x) => x.at).sort((a, b) => b.at - a.at).slice(0, 3).map((x) => x.i);
      return items.length ? items.map((i) => lastText(i, lastRestock(i.id as number, restocks, changes), now, lang)).join(" ") : LINES[lang].noStock;
    }
    const totals = byMonth(restocks, now);
    const items = q.items.length ? q.items.slice(0, 4) : totals.slice(0, 5).flatMap((t) => itemsRef.current.filter((i) => i.name === t.name));
    return items.length ? items.map((i) => totalText(i, totals.find((t) => t.name === i.name), q.month, lang)).join(" ") : LINES[lang].noStock;
  }, []);

  const ask = useCallback(async (raw: string, unsure = false) => {
    const transcript = raw.trim(); if (!transcript) return;
    startedRef.current = Date.now(); setHeard(transcript); setInput(""); setPending(null); setDraft(null); setSaved(null); setSource(null); setSourceDate(null); setPlanner(null); setPhase("thinking");
    const lang = languageOf(transcript, language);
    try {
      const stock = await answerStock(transcript, lang);
      if (stock) { setPlanner("rules"); setMissing(null); show(stock, lang); setSource("local"); await audit(transcript, "stock", "answered", stock, "local"); return; }
      const words = wordsRef.current ?? shopWords(itemsRef.current);
      const preview = understand(transcript, words, missing?.what ?? null);
      // Every recognized price, stock/restock, or cost note stays local. This
      // includes absolute and relative prices, mixed notes, and missing fields.
      if (preview && await note(transcript, lang, unsure)) { setPlanner("rules"); return; }
    } catch (error) {
      console.warn("Owner note could not be saved", error);
      const text = lang === "hi" ? "यह अभी सेव नहीं हो पाया। कोई बदलाव नहीं किया गया।"
        : lang === "kn" ? "ಇದನ್ನು ಈಗ ಉಳಿಸಲಾಗಲಿಲ್ಲ. ಯಾವುದೇ ಬದಲಾವಣೆ ಮಾಡಿಲ್ಲ."
          : "I couldn't save that just now. No change was made.";
      setAnswer(text); setPhase("error"); await audit(transcript, "note", "error", text); return;
    }
    setMissing(null);
    const deterministicCall = routeOwnerRequest(transcript, itemsRef.current);
    let call: OwnerToolCall | null = null;
    let recoveredWithRules = false;
    let planToken = "";
    try {
      // All writes are selected by auditable rules, even when Smart help is on.
      if (isProtectedOwnerCall(deterministicCall)) {
        call = deterministicCall;
        setPlanner("rules");
        console.info("[owner-assistant] protected mutation selected by local rules", call?.name);
      } else if (cloudConsent) {
        let plan;
        console.info("[owner-assistant] requesting an AI tool plan");
        try { plan = await planOwnerRequest(transcript, lang, turnsRef.current, true); }
        catch (error) { console.warn("[owner-assistant] AI planning failed; trying local rules", error); plan = null; }
        planToken = plan?.planToken ?? "";
        if (plan?.kind === "tool" && plan.toolCall && !isProtectedOwnerCall(plan.toolCall)) {
          console.info("[owner-assistant] AI selected tool", plan.toolCall.name, Object.keys(plan.toolCall.arguments));
          call = plan.toolCall;
          setPlanner("ai");
        } else {
          // A missing/malformed cloud plan gets one safe chance through the
          // deterministic router before we ask the owner to repeat it.
          call = deterministicCall;
          if (call) { recoveredWithRules = true; setPlanner("fallback"); }
          else if (plan) {
            // Clarification wording is deterministic; the model never speaks
            // directly when it did not select a valid tool.
            setPlanner("fallback");
            const text = clarification[lang];
            setAnswer(text); setPhase("answer"); speak(text, lang); await audit(transcript, null, "clarification", text); return;
          } else setPlanner("fallback");
        }
      } else {
        console.info("[owner-assistant] using local rules: Smart help is off");
        call = deterministicCall;
        setPlanner("rules");
      }
      // An item is named and nothing else was understood: its current price is
      // the safest local fallback. It never invents a price.
      if (!call && itemsIn(transcript, wordsRef.current ?? shopWords(itemsRef.current)).length) {
        call = { id: "price", name: "get_shop_price_at_date", arguments: { date: "today" } };
        recoveredWithRules = cloudConsent;
        setPlanner(cloudConsent ? "fallback" : "rules");
      }
      if (!call) {
        setPlanner(cloudConsent ? "fallback" : "rules");
        const text = clarification[lang]; setAnswer(text); setPhase("answer"); speak(text, lang);
        await audit(transcript, null, "clarification", text); return;
      }
      // "Rice" is several items: give every price instead of asking which.
      if (call.name === "get_shop_price_at_date" && call.arguments.date === "today") {
        const named = itemsIn(transcript, wordsRef.current ?? shopWords(itemsRef.current));
        if (named.length) {
          const text = named.slice(0, 8).map((i) => priceLine(i, i.pricePerUnit, lang)).join(lang === "hi" ? "। " : ". ") + (lang === "hi" ? "।" : ".");
          show(text, lang); setSource("local"); await audit(transcript, call.name, "answered", text, "local"); return;
        }
      }
      const executed = await executeOwnerTool(call);
      setSource(executed.result.source); setSourceDate(executed.result.sourceDate);
      if (executed.pending) {
        const text = proposalText(executed.pending, lang);
        setPending(executed.pending); setAnswer(text); setPhase("confirm"); speak(text, lang);
        await audit(transcript, call.name, "proposed", text, executed.result.source, executed.result.sourceDate); return;
      }
      let text = fallbackAnswer(call, executed.result, lang);
      // Successful facts and calculations always use deterministic rendering.
      // The AI may personalize only unavailable-data explanations.
      if (cloudConsent && !executed.result.ok && planToken) {
        try {
          const composed = await composeOwnerAnswer(transcript, lang, call, executed.result, true, planToken);
          if (composed.answer.trim() && isGroundedAnswer(composed.answer, executed.result, transcript)) {
            // AI supplies only a warm lead-in. The exact limitation and recovery
            // information always remain the deterministic local answer.
            text = `${composed.answer.trim()} ${text}`;
            if (recoveredWithRules) setPlanner("hybrid");
          }
        } catch { /* deterministic answer remains available */ }
      }
      turnsRef.current = [...turnsRef.current, { question: transcript, answer: text, tool: call.name }].slice(-3);
      setAnswer(text); setPhase(executed.result.ok ? "answer" : "error"); speak(text, lang);
      await audit(transcript, call.name, executed.result.ok ? "answered" : "error", text, executed.result.source, executed.result.sourceDate);
    } catch (error) {
      console.warn("Owner assistant request failed", error);
      const text = lang === "hi" ? "यह अनुरोध अभी पूरा नहीं हो पाया। कोई बदलाव नहीं किया गया। फिर से कोशिश करें।"
        : lang === "kn" ? "ಈ ವಿನಂತಿಯನ್ನು ಈಗ ಪೂರ್ಣಗೊಳಿಸಲಾಗಲಿಲ್ಲ. ಯಾವುದೇ ಬದಲಾವಣೆ ಮಾಡಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."
          : "I couldn't complete that request just now. No change was made. Please try again.";
      setAnswer(text); setPhase("error"); await audit(transcript, call?.name ?? null, "error", text);
    }
  }, [answerStock, audit, cloudConsent, language, note, show, speak]);

  const undo = useCallback(async () => {
    if (!saved) return;
    await undoNotes(saved.rows);
    setItems(await db.items.toArray());
    setSaved(null);
    show(LINES[saved.lang].undone, saved.lang); onChange();
    await audit(heard, "note", "cancelled", LINES[saved.lang].undone, "local");
  }, [audit, heard, onChange, saved, show]);

  const confirm = useCallback(async () => {
    if (draft) { await write(draft.notes, draft.said, draft.lang); return; }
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
    setItems(await db.items.toArray()); setPending(null); setAnswer(text); setPhase("answer"); speak(text); onChange();
    await audit(heard, mutationTool(pending), "confirmed", text, "local", new Date().toISOString().slice(0, 10));
  }, [audit, draft, heard, language, onChange, pending, speak, write]);

  const cancel = useCallback(async () => {
    if (draft) { setDraft(null); show(LINES[draft.lang].cancelled, draft.lang); await audit(draft.said, "note", "cancelled", LINES[draft.lang].cancelled, "local"); return; }
    if (!pending) return; const old = pending; consumedRef.current.add(old.token); setPending(null); setAnswer("No change was made."); setPhase("answer");
    await audit(heard, mutationTool(old), "cancelled", "No change was made.", "local");
  }, [audit, draft, heard, pending, show]);
  const waiting = Boolean(pending || draft);

  const startVoice = useCallback(async () => {
    if (!adapterRef.current || phase === "thinking") return;
    if (pressRef.current?.handsFree) { finishRef.current(pressRef.current); return; }
    if (pressRef.current) return;
    narratorRef.current?.cancel();
    const pressed = performance.now();
    beginRequest("owner", { language, waiting });
    // As on the counter: the API when there is one, else the phone itself.
    if (looksOffline()) void fetchEngines(); // is it back? For the next question.
    const adapter = chooseEngine(adapterRef.current, onDeviceRef.current!);
    const controller = adapter.create(), press = new Press(controller, (p) => finishRef.current(p)); pressRef.current = press;
    try {
      // Any of the three languages, whatever the assistant is set to: forcing the
      // setting turned Kannada speech into English words.
      const slow = window.setTimeout(() => setOpening(true), 120);
      await controller.start(adapter.mode === "audio" ? { expect: language } : { languages: locales[language] }).finally(() => { window.clearTimeout(slow); setOpening(false); });
      // Given up meanwhile: don't get stuck listening.
      if (pressRef.current !== press) { controller.cancel(); endRequest("answer", { outcome: "stopped before the mic opened" }); setAnswer(LINES[language].nothing); setPhase(waiting ? "confirm" : "error"); return; }
      diary("mic open", { ms: performance.now() - pressed });
      setPhase("listening");
      press.open();
    }
    catch (error) { endRequest("answer", { outcome: "ERROR starting", error }); pressRef.current = null; setAnswer(/NotAllowed|Permission/i.test(String(error)) ? "Microphone is blocked. Allow it in your settings." : LINES[language].failed); setPhase("error"); }
  }, [language, phase, waiting]);
  const finishVoice = useCallback(async (press: Press) => {
    if (pressRef.current !== press) return;
    pressRef.current = null; const { controller } = press; setPhase("thinking"); const t = performance.now();
    try { const result = await controller.stop(); diary("heard", { by: result.adapterId, ms: performance.now() - t, text: result.transcript, language: result.detectedLanguage, unsure: Boolean((result as RecognitionResult).maybe) }); setFellBack(result.adapterId === "on-device"); const text = result.transcript.trim(); if (!text) { endRequest("answer", { outcome: "nothing heard" }); setHeard(""); setAnswer(LINES[language].nothing); setPhase(waiting ? "confirm" : "error"); } else if (waiting && isConfirm(text)) await confirm(); else if (waiting && isCancel(text)) await cancel(); else if (saved && isCancel(text)) await undo(); else await ask(text, Boolean((result as RecognitionResult).maybe)); }
    catch (error) { endRequest("answer", { outcome: "ERROR", error, ms: performance.now() - t }); console.warn(error); setAnswer(LINES[language].failed); setPhase("error"); }
  }, [ask, cancel, confirm, language, saved, undo, waiting]);
  finishRef.current = (p) => void finishVoice(p);

  const saveLanguage = async (next: OwnerLanguage) => { setLanguage(next); await db.settings.update("singleton", { ownerLanguage: next }); };
  const toggleCloudConsent = () => {
    if (cloudConsent) {
      try { localStorage.removeItem(OWNER_CLOUD_CONSENT); } catch { /* storage is optional */ }
      setCloudConsent(false); return;
    }
    const agreed = window.confirm("Smart assistance sends your request and the tool result to the AI provider configured by the shop operator. Your catalogue stays on this phone. Turn it on?");
    if (!agreed) return;
    try { localStorage.setItem(OWNER_CLOUD_CONSENT, "yes"); } catch { /* session-only consent */ }
    setCloudConsent(true);
  };
  const clear = () => { narratorRef.current?.cancel(); turnsRef.current = []; setSaved(null); setMissing(null); setDraft(null); setHeard(""); setAnswer(""); setSource(null); setSourceDate(null); setPlanner(null); setPhase("idle"); };
  const release = () => {
    const press = pressRef.current;
    if (!press?.release()) return;
    void finishVoice(press);
    // Asked from further down the page: bring the answer into view.
    if (offscreen) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const listening = phase === "listening";
  // Once there is a reply on screen it stays put while listening, so the button
  // never moves under the thumb.
  const resting = !answer && !heard && !waiting;
  const mic = (extra: string) => (
    <button
      data-tour="assistant"
      className={`mic ${extra}${listening ? " live" : ""}${opening ? " opening" : ""}${phase === "thinking" ? " busy" : ""}`}
      aria-label={listening ? "Listening. Release when done" : waiting ? "Hold and say yes or no" : COPY[language].mic}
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
      <EngineBadge stt={stt} tts={state === "ok" ? tts : "device"} planner={planner} />
      {state !== "ok" && <p className="hero-engine">{state === "offline" ? "No internet, using this phone" : "Sarvam is refusing: check its credit or key"}</p>}
      {!resting && (
        <div className="hero-reply" aria-live="polite">
          {draft || (saved && phase !== "thinking") ? (
            <>
              <p className="hero-asked">{heard}</p>
              <NoteCard
                language={(draft ?? saved)!.lang}
                rows={draft ? draft.notes.map((n) => ({ item: n.item, oldPrice: n.item.pricePerUnit, newPrice: n.price, stock: n.stock, cost: n.cost, daysAgo: n.daysAgo })) : saved!.rows}
              />
              <p className="hero-source">{draft ? answer.split(/(?<=[.।?])\s/)[0] : LINES[saved!.lang].noted}</p>
              <div className="actions">
                {draft ? (
                  <>
                    <button className="primary" onClick={() => void confirm()}>Save</button>
                    <button onClick={() => void cancel()}>Cancel</button>
                  </>
                ) : <button onClick={() => void undo()}>Undo</button>}
              </div>
            </>
          ) : pending ? (
            <>
              <p className="hero-asked">Confirm this change</p>
              {pending.kind === "price-update" || pending.kind === "item-add" ? (
                <p className="hero-change">
                  {pending.kind === "price-update" && <s>{rupees(pending.oldPrice)}</s>}
                  {rupees(pending.kind === "price-update" ? pending.newPrice : pending.pricePerUnit)}<small>/{pending.baseUnit}</small>
                </p>
              ) : <p className="hero-answer long">{proposalText(pending, language)}</p>}
              <div className="actions">
                <button className="primary" disabled={phase === "thinking"} onClick={() => void confirm()}>Save</button>
                <button disabled={phase === "thinking"} onClick={() => void cancel()}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              {heard && <p className="hero-asked">{heard}</p>}
              <p className={`hero-answer${answer.length > 90 && phase !== "thinking" ? " long" : ""}`}>{phase === "thinking" ? "Checking…" : readable(answer)}</p>
              {phase !== "thinking" && missing?.what.need === "which" && (
                <div className="choices">
                  {missing.what.items.map((i) => (
                    <button key={i.id} onClick={() => void ask(i.name)}>{localizedName(i, missing.lang)}<small>{rupees(i.pricePerUnit)}/{i.baseUnit}</small></button>
                  ))}
                </div>
              )}
              {phase !== "thinking" && source && source !== "none" && (
                <p className="hero-source">{SOURCE[source] ?? source}{sourceDate && `, ${readable(sourceDate)}`}</p>
              )}
            </>
          )}
        </div>
      )}

      {mic(resting ? "medium" : "small")}

      {resting && <p className="hero-title">{opening ? "Wait, opening the mic…" : listening ? "Listening…" : phase === "loading" ? "Loading…" : COPY[language].title}</p>}
      {resting && !listening && <p className="hero-source">{COPY[language].capabilities}</p>}
      {opening && !resting ? <p className="hero-source">Wait, opening the mic…</p>
        : listening ? <p className="hero-source">{resting ? "Release when done" : "Listening… release when done"}</p>
        : waiting ? <p className="hero-source">Or hold and say yes</p>
        : typing ? (
          <form className="hero-form" onSubmit={(event) => { event.preventDefault(); if (input.trim()) void ask(input); }}>
            <input autoFocus value={input} onChange={(event) => setInput(event.target.value)} placeholder={COPY[language].placeholder} aria-label="Type a price, new stock or a question" />
            <button className="primary" disabled={!input.trim() || phase === "thinking"}>OK</button>
          </form>
        ) : null}
      {!listening && !waiting && (
        <div className="hero-links">
          <button onClick={() => setTyping((on) => !on)}>{typing ? "Speak instead" : "Type instead"}</button>
          <select value={language} aria-label="Assistant language" onChange={(event) => { void saveLanguage(event.target.value as OwnerLanguage); onChange(); }}>
            {(Object.keys(labels) as OwnerLanguage[]).map((code) => <option key={code} value={code}>{labels[code]}</option>)}
          </select>
          <button aria-pressed={cloudConsent} onClick={toggleCloudConsent} title="When on, unclear requests and tool results may be sent to the configured AI provider">
            Smart help: {cloudConsent ? "on" : "off"}
          </button>
          {!resting && phase !== "thinking" && <button onClick={clear}>Clear</button>}
        </div>
      )}
      {demoMode && <p className="hero-source">Demo market data is on</p>}
      {visible && offscreen && <div className="mic-float">{mic("tiny")}</div>}
    </section>
  );
}
