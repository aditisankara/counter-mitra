import { liveQuery } from "dexie";
import { useCallback, useEffect, useRef, useState } from "react";
import { beginRequest, endRequest, note } from "../diary/diary";
import type { EngineKind } from "../components/EngineBadge";
import { db, getSettings } from "../db/db";
import type { Item, Interpretation, LookupLog } from "../db/types";
import { baseLang, getPack, replyLanguageFor, responseFor, universalPack, type LangPack, type ResponseLocale } from "../lang";
import {
  buildMatchIndex,
  parse,
  toBaseQuantity,
  type ParseContext,
  type ParseResult,
} from "../parser";
import {
  chooseEngine,
  hearOnDevice,
  makeAdapter,
  OnDeviceAdapter,
  Press,
  SarvamAdapter,
  type RecognitionAdapter,
} from "../recognition";
import { Speaker, warmUpVoices } from "../speech/speak";
import { Narrator } from "../speech/narrator";
import { fetchEngines, looksOffline, rememberedEngines } from "../speech/engines";
import { useListening } from "../speech/useEngines";
import { earsReady, earsSaved, prepareOffline, watchEars, type EarsState } from "../offline/ears";
import {
  isRetry,
  resolveForItem,
  resolveLookup,
  resolveTap,
  type Resolved,
} from "./resolve";
import { llmAvailable, llmResolve } from "./llmResolver";

export type Phase =
  | "idle"
  /** Pressed, but the mic is not open yet: wait before speaking. */
  | "opening"
  | "listening"
  | "thinking"
  | "answered"
  | "multiple"
  | "suggest"
  | "unknown"
  | "silence"
  | "error";

/** A mic that opens faster than this needs no message. */
const SLOW_MIC_MS = 120;

export interface CounterApi {
  ready: boolean;
  phase: Phase;
  answer: Resolved | null;
  candidates: Item[];
  items: Item[];
  online: boolean;
  /** Voice works right now: there is a connection, or the phone can do it alone. */
  canAsk: boolean;
  /** Offline voice is being loaded and will work shortly. */
  gettingReady: boolean;
  /** What is doing the listening and the talking: the cloud API or the device. */
  stt: EngineKind | null;
  tts: EngineKind | null;
  errorText: string | null;
  /** The items on offer only sound like what was said (hide prices, offer "none"). */
  unsure: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  pick: (item: Item) => Promise<void>;
  tap: (item: Item) => Promise<void>;
  /** Accept a suggested item (phase "suggest"). */
  confirmSuggestion: () => Promise<void>;
  /** Reject the suggestion(s) -> unknown, saved for the owner. */
  rejectSuggestion: () => Promise<void>;
  reset: () => void;
}

export function useCounter(): CounterApi {
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [answer, setAnswer] = useState<Resolved | null>(null);
  const [candidates, setCandidates] = useState<Item[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [online, setOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [cloud, setCloud] = useState<EngineKind | null>(null);
  /** The last question went to the phone although the API was expected to answer. */
  const [fellBack, setFellBack] = useState(false);
  const { stt, state: speech } = useListening(cloud, fellBack);
  const [ears, setEars] = useState<EarsState>("off");
  const [tts, setTts] = useState<EngineKind | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [unsure, setUnsure] = useState(false);

  const packRef = useRef<LangPack | null>(null);
  const ctxRef = useRef<ParseContext | null>(null);
  const speakerRef = useRef<Narrator | null>(null);
  const replyLangRef = useRef<string>("auto");
  const pickedLangRef = useRef<string | null>(null);
  const adapterRef = useRef<RecognitionAdapter | null>(null);
  const pressRef = useRef<Press | null>(null);
  const finishRef = useRef<(p: Press) => void>(() => undefined);
  const onDeviceRef = useRef<RecognitionAdapter | null>(null);
  const engineRef = useRef("unknown");
  const earsRef = useRef<() => void>(() => undefined);
  const langsRef = useRef<string[] | undefined>(undefined);
  const lastParseRef = useRef<ParseResult | null>(null);
  const lastResponseRef = useRef<ResponseLocale | null>(null);
  const lastLogRef = useRef<{ normalized: string; at: number } | null>(null);
  const llmReadyRef = useRef(false);
  const suggestionRef = useRef<
    { resolved: Resolved | null; parsed: ParseResult; took: number; lang: string | null; llm: boolean } | null
  >(null);

  // Load data + build the engine once.
  useEffect(() => {
    let watching: { unsubscribe: () => void } | null = null;
    const unwatchEars = watchEars(setEars);
    (async () => {
      const [allItems, settings] = await Promise.all([
        db.items.toArray(),
        getSettings(),
      ]);
      const pack = getPack(settings.langPackId);
      packRef.current = pack; // response fallback + default TTS voice
      // Parse with the UNIVERSAL lexicon so numbers/units in any installed
      // language are read regardless of the selected pack.
      const up = universalPack();
      ctxRef.current = {
        pack: up,
        index: buildMatchIndex(allItems, up),
        threshold: settings.confidenceThreshold,
      };
      const narrator = new Narrator(new Speaker({ locales: pack.ttsLocales }));
      speakerRef.current = narrator;
      narrator.onVoice = setTts;
      void narrator.init(); // detect Sarvam TTS; falls back to device meanwhile
      replyLangRef.current = settings.replyLanguage ?? "auto";
      pickedLangRef.current = settings.tourLanguage ?? null;
      langsRef.current = pack.recognitionLanguages;
      warmUpVoices();

      // Pick the configured engine, falling back to browser Web Speech.
      const itemOf = (text: string): string | null => {
        const r = resolveLookup(parse(text, ctxRef.current!), allItems, pack);
        return r.outcome === "answered" ? String(r.item!.id)
          : r.outcome === "multiple" ? r.candidates.map((c) => c.id).join() : null;
      };
      onDeviceRef.current = new OnDeviceAdapter(itemOf);
      const primary = settings.recognitionAdapter === "sarvam"
        ? new SarvamAdapter("", "transcribe", (samples, peak) => (earsReady() || earsSaved() ? hearOnDevice(samples, peak, itemOf) : null))
        : makeAdapter(settings.recognitionAdapter);
      const use = (available: boolean) => {
        const usable = available ? primary : makeAdapter("web-speech");
        adapterRef.current = usable;
        setCloud(usable.mode === "audio" && usable.id !== "on-device" ? "api" : "device");
      };
      // Start with the engine that worked last time and confirm in the background;
      // only a first visit has to wait for the backend.
      const check = primary.isAvailable();
      if (primary.id === "sarvam" && rememberedEngines()?.sarvam?.hasKey) {
        // With no internet the check fails too, and says nothing about the key.
        use(true);
        void check.then((ok) => { if (!ok && !looksOffline()) use(false); });
      } else {
        use(await check);
      }
      setItems(allItems);
      // Once the counter is usable, get this phone ready to work with no internet,
      // in the language it is used in. Wait for the choice on a first visit.
      const getEars = () => {
        if (watching) return;
        watching = liveQuery(() => getSettings()).subscribe((s) => {
          const fixed = s.replyLanguage && s.replyLanguage !== "auto" ? s.replyLanguage : null;
          const lang = fixed ?? s.tourLanguage ?? (s.tourSeenAt ? "en" : null);
          if (lang) void prepareOffline(lang, allItems).catch(() => undefined);
        });
      };
      earsRef.current = getEars;
      window.setTimeout(getEars, navigator.onLine ? 1500 : 0);
      llmAvailable().then((v) => (llmReadyRef.current = v));
      setReady(true);
    })();

    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      unwatchEars();
      watching?.unsubscribe();
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const reset = useCallback(() => {
    speakerRef.current?.cancel();
    setPhase("idle");
    setAnswer(null);
    setCandidates([]);
    setErrorText(null);
  }, []);

  const logLookup = useCallback(
    async (
      parsed: ParseResult | null,
      r: Resolved,
      timeTakenMs: number,
      detectedLanguage: string | null,
      llmAssisted = false,
    ) => {
      const normalized = parsed?.normalized ?? "";
      const at = Date.now();
      const retry = isRetry(
        lastLogRef.current?.normalized ?? null,
        lastLogRef.current?.at ?? null,
        { normalized, at },
      );
      const interpretation: Interpretation = {
        kind: parsed?.kind ?? "unknown",
        rawTranscript: parsed?.raw ?? "",
        normalized,
        itemText: parsed?.itemText ?? undefined,
        matchedItemId: parsed?.matched?.id ?? null,
        quantity: parsed?.quantity ?? null,
        unit: parsed?.unit ?? null,
        price: r.priceRupees,
        confidence: parsed?.confidence ?? 0,
      };
      const log: LookupLog = {
        at,
        rawTranscript: parsed?.raw ?? "",
        interpretation,
        confidence: parsed?.confidence ?? 0,
        timeTakenMs,
        outcome: r.outcome,
        isRetry: retry,
        adapter: engineRef.current,
        detectedLanguage,
        llmAssisted,
      };
      await db.lookups.add(log);
      lastLogRef.current = { normalized, at };

      // Record unknown items for the owner's "missing items" screen.
      if (r.outcome === "unknown" && parsed?.itemText) {
        const key = parsed.itemText;
        const existing = await db.missing.where("normalizedQuery").equals(key).first();
        if (existing?.id != null) {
          await db.missing.update(existing.id, {
            count: existing.count + 1,
            lastSeen: at,
            lastRawTranscript: parsed.raw,
          });
        } else {
          await db.missing.add({
            normalizedQuery: key,
            lastRawTranscript: parsed.raw,
            count: 1,
            firstSeen: at,
            lastSeen: at,
          });
        }
      }
    },
    [],
  );

  const start = useCallback(async () => {
    if (!ready || !adapterRef.current) { note("pressed too early", { ready }); return; }
    // Listening by itself after a tap: this press means "that was it".
    if (pressRef.current?.handsFree) { finishRef.current(pressRef.current); return; }
    if (pressRef.current) return;
    const pressed = performance.now();
    beginRequest("counter", { language: replyLanguageFor(replyLangRef.current, null, pickedLangRef.current), items: items.length });
    setErrorText(null);
    setAnswer(null);
    setCandidates([]);
    setUnsure(false);
    suggestionRef.current = null;
    // The walk-through can change this while the counter is open.
    void getSettings().then((s) => { pickedLangRef.current = s.tourLanguage ?? null; });
    try {
      // The API when there is one; otherwise the phone does it alone, which is
      // also better than the browser's own recognition.
      earsRef.current();
      if (looksOffline()) void fetchEngines(); // is it back? For the next question.
      const adapter = chooseEngine(adapterRef.current, onDeviceRef.current!);
      engineRef.current = adapter.id;
      const controller = adapter.create();
      const press = new Press(controller, (p) => finishRef.current(p));
      pressRef.current = press;
      // Cloud STT (Sarvam) auto-detects the language — more robust than forcing
      // the active pack's language (Kannada spoken into a Hindi-forced session
      // used to mis-transcribe). Browser Web Speech can't auto-detect, so it
      // still gets the pack's language.
      const langs = adapter.mode === "audio" ? undefined : langsRef.current;
      const slow = window.setTimeout(() => { if (pressRef.current === press) setPhase("opening"); }, SLOW_MIC_MS);
      await controller.start({ languages: langs, expect: replyLanguageFor(replyLangRef.current, null, pickedLangRef.current) }).finally(() => window.clearTimeout(slow));
      // Given up meanwhile: don't get stuck listening.
      if (pressRef.current !== press) {
        controller.cancel();
        endRequest("answer", { outcome: "stopped before the mic opened", ms: performance.now() - pressed });
        setPhase("silence");
        return;
      }
      note("mic open", { ms: performance.now() - pressed });
      setPhase("listening");
      press.open();
    } catch (e) {
      endRequest("answer", { outcome: "ERROR starting", error: e });
      pressRef.current = null;
      setErrorText(String(e));
      setPhase("error");
    }
  }, [ready, items]);

  const finish = useCallback(async (press: Press) => {
    if (pressRef.current !== press) return;
    pressRef.current = null;
    const { controller } = press;
    setPhase("thinking");
    const t0 = performance.now();
    try {
      const result = await controller.stop();
      const took = Math.round(performance.now() - t0);
      setFellBack(result.adapterId === "on-device");
      engineRef.current = result.adapterId;
      const pack = packRef.current!;
      const speaker = speakerRef.current!;
      // Answer in the owner's chosen reply language, or the detected one on "auto".
      const langForReply = replyLanguageFor(replyLangRef.current, result.detectedLanguage, pickedLangRef.current);
      const resp = responseFor(langForReply, {
        phrases: pack.phrases, ttsLocales: pack.ttsLocales,
      });
      lastResponseRef.current = resp;
      const respPack = { ...pack, phrases: resp.phrases };
      const replyCode = baseLang(langForReply) || "en"; // item-name language

      if (!result.transcript) {
        endRequest("answer", { outcome: "nothing heard", by: result.adapterId, ms: took });
        setPhase("silence");
        void speaker.speak(resp.phrases.sayAgain, resp.ttsLocales);
        await logLookup(null, {
          outcome: "silence", item: null, candidates: [], priceRupees: null,
          quantityInBase: null, quantityLabel: null, phrase: resp.phrases.sayAgain,
        }, took, result.detectedLanguage);
        return;
      }

      const parsed = parse(result.transcript, ctxRef.current!);
      lastParseRef.current = parsed;
      let r = resolveLookup(parsed, items, respPack, replyCode);
      if (result.maybe) {
        // Heard, but not surely: ask about these items instead of giving a price.
        const maybe = result.maybe.map((t) => resolveLookup(parse(t, ctxRef.current!), items, respPack, replyCode));
        const guesses = [...new Set(maybe.flatMap((m) => (m.item ? [m.item] : m.candidates)))].slice(0, 4);
        if (guesses.length) r = { ...r, outcome: "unknown", item: null, candidates: [], priceRupees: null, phrase: resp.phrases.unknown, guesses };
      }

      endRequest("answer", {
        outcome: r.guesses?.length ? "asks: did you mean" : r.outcome, by: result.adapterId, ms: took, heard: result.transcript, language: result.detectedLanguage,
        item: r.item?.name, amount: r.quantityLabel, price: r.priceRupees, options: (r.guesses ?? r.candidates).map((i) => i.name).join(", ") || undefined,
      });
      if (r.outcome === "answered") {
        setAnswer(r);
        setPhase("answered");
        sayAnswer(speaker, r, resp.ttsLocales);
        await logLookup(parsed, r, took, result.detectedLanguage);
      } else if (r.outcome === "multiple") {
        setAnswer(r);
        setCandidates(r.candidates);
        setPhase("multiple");
        void speaker.speak(r.phrase, resp.ttsLocales);
        await logLookup(parsed, r, took, result.detectedLanguage);
      } else if (r.guesses?.length) {
        // Only similar-sounding items: ask, and give no price until someone says yes.
        setUnsure(true);
        const [only] = r.guesses;
        if (r.guesses.length === 1) {
          const qtyBase = toBaseQuantity(parsed.quantity, parsed.unit, only.baseUnit);
          const sr = resolveForItem(only, parsed.quantity, parsed.unit, qtyBase, respPack, "answered", replyCode);
          suggestionRef.current = { resolved: sr, parsed, took, lang: result.detectedLanguage, llm: false };
          setAnswer(sr);
          setPhase("suggest");
          void speaker.speak(`${sr.displayName}?`, resp.ttsLocales);
        } else {
          suggestionRef.current = { resolved: null, parsed, took, lang: result.detectedLanguage, llm: false };
          setCandidates(r.guesses);
          setPhase("multiple");
          void speaker.speak(resp.phrases.chooseVariant, resp.ttsLocales);
        }
        return; // logging deferred to pick / confirm / reject
      } else {
        // Unknown to the deterministic parser. Optional LLM fallback (online only):
        // it suggests ONE existing item, which the helper then confirms.
        if (navigator.onLine && llmReadyRef.current && parsed.itemText) {
          const sug = await llmResolve(result.transcript, items);
          const item = sug ? items.find((i) => i.id === sug.itemId) : undefined;
          if (item) {
            const qtyBase = toBaseQuantity(parsed.quantity, parsed.unit, item.baseUnit);
            const sr = resolveForItem(item, parsed.quantity, parsed.unit, qtyBase, respPack, "answered", replyCode);
            suggestionRef.current = { resolved: sr, parsed, took, lang: result.detectedLanguage, llm: true };
            setUnsure(true);
            setAnswer(sr);
            setPhase("suggest");
            void speaker.speak(`${item.name}?`, resp.ttsLocales);
            return; // logging deferred to confirm / reject
          }
        }
        setAnswer(r);
        setPhase("unknown");
        void speaker.speak(r.phrase, resp.ttsLocales);
        await logLookup(parsed, r, took, result.detectedLanguage);
      }
    } catch (e) {
      endRequest("answer", { outcome: "ERROR", error: e, ms: performance.now() - t0 });
      setErrorText(String(e));
      setPhase("error");
    }
  }, [items, logLookup]);
  finishRef.current = (p) => void finish(p);

  /** Let go of the button. */
  const stop = useCallback(async () => {
    const press = pressRef.current;
    if (press?.release()) await finish(press);
  }, [finish]);

  const pick = useCallback(
    async (item: Item) => {
      const pack = packRef.current!;
      const resp =
        lastResponseRef.current ?? { phrases: pack.phrases, ttsLocales: pack.ttsLocales };
      const respPack = { ...pack, phrases: resp.phrases };
      const replyCode = baseLang(resp.ttsLocales[0]) || "en";
      const lp = lastParseRef.current;
      const qtyBase = toBaseQuantity(lp?.quantity ?? null, lp?.unit ?? null, item.baseUnit);
      const r = resolveForItem(
        item, lp?.quantity ?? null, lp?.unit ?? null, qtyBase, respPack, "answered", replyCode,
      );
      note("picked", { item: item.name, price: r.priceRupees });
      suggestionRef.current = null;
      setAnswer(r);
      setCandidates([]);
      setUnsure(false);
      setPhase("answered");
      sayAnswer(speakerRef.current, r, resp.ttsLocales);
      await logLookup(lp, r, 0, null);
    },
    [logLookup],
  );

  const tap = useCallback(
    async (item: Item) => {
      const pack = packRef.current!;
      const lang = replyLanguageFor(replyLangRef.current, null, pickedLangRef.current);
      const resp = responseFor(lang, { phrases: pack.phrases, ttsLocales: pack.ttsLocales });
      const r = resolveTap(item, { ...pack, phrases: resp.phrases }, lang);
      setAnswer(r);
      setCandidates([]);
      setPhase("answered");
      sayAnswer(speakerRef.current, r, resp.ttsLocales);
      await logLookup(null, r, 0, null);
    },
    [logLookup],
  );

  const confirmSuggestion = useCallback(async () => {
    const s = suggestionRef.current;
    if (!s?.resolved) return;
    note("said yes", { item: s.resolved.item?.name, price: s.resolved.priceRupees });
    suggestionRef.current = null;
    const pack = packRef.current!;
    const resp = responseFor(replyLanguageFor(replyLangRef.current, s.lang, pickedLangRef.current), { phrases: pack.phrases, ttsLocales: pack.ttsLocales });
    setUnsure(false);
    setPhase("answered");
    sayAnswer(speakerRef.current, s.resolved, resp.ttsLocales);
    await logLookup(s.parsed, s.resolved, s.took, s.lang, s.llm);
  }, [logLookup]);

  const rejectSuggestion = useCallback(async () => {
    const s = suggestionRef.current;
    if (!s) return;
    note("said none of these", { heard: s.parsed.raw });
    suggestionRef.current = null;
    const pack = packRef.current!;
    const resp = responseFor(replyLanguageFor(replyLangRef.current, s.lang, pickedLangRef.current), { phrases: pack.phrases, ttsLocales: pack.ttsLocales });
    const unknown: Resolved = {
      outcome: "unknown", item: null, candidates: [], priceRupees: null,
      quantityInBase: null, quantityLabel: null, phrase: resp.phrases.unknown,
    };
    setAnswer(unknown);
    setCandidates([]);
    setUnsure(false);
    setPhase("unknown");
    void speakerRef.current?.speak(resp.phrases.unknown, resp.ttsLocales);
    await logLookup(s.parsed, unknown, s.took, s.lang);
  }, [logLookup]);

  const local = ears === "ready";
  return {
    ready, phase, answer, candidates, items, online, canAsk: online || local || (ears !== "failed" && earsSaved()), gettingReady: ears === "getting", stt, tts: speech === "ok" ? tts : "device", errorText, unsure,
    start, stop, pick, tap, confirmSuggestion, rejectSuggestion, reset,
  };
}

/** Say a price. One the owner has not checked is followed by saying so. */
function sayAnswer(speaker: Narrator | null, r: Resolved, locales: string[]): void {
  if (!speaker) return;
  void (r.unchecked ? speaker.speakAll([r.phrase, r.unchecked], locales) : speaker.speak(r.phrase, locales));
}
