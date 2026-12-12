import { useCallback, useEffect, useRef, useState } from "react";
import { db, getSettings } from "../db/db";
import type { Settings } from "../db/types";
import { Narrator } from "../speech/narrator";
import { Speaker, warmUpVoices } from "../speech/speak";
import { loadVoice } from "../offline/voice";
import { captionFor, tourLang, ttsLocalesFor, type TourLang } from "./captions";
import type { TourStep } from "./steps";

type SeenKey = "tourSeenAt" | "ownerTourSeenAt";

export interface TourApi {
  active: boolean;
  index: number;
  total: number;
  step: TourStep | null;
  lang: TourLang;
  /** Switch the walk-through's language and remember it. */
  setLanguage: (lang: TourLang) => void;
  next: () => void;
  skip: () => void;
  /** Start from the beginning, ignoring the "seen" flag (the "Show me how" button). */
  replay: () => void;
}

export interface UseTourOptions {
  steps: TourStep[];
  seenKey: SeenKey;
  /** Begin automatically (once) when this becomes true and the tour was never seen. */
  autoStart: boolean;
  /** Current counter phase, for steps with advanceOnAnswered. */
  phase?: string;
}

/**
 * Drives a walk-through: tracks the current step, persists a per-tour "seen"
 * flag in Settings, speaks each caption in the picked language
 * (recorded; the text is always on screen too), and auto-advances the
 * live step when the counter answers.
 */
export function useTour(opts: UseTourOptions): TourApi {
  const { steps, seenKey, autoStart, phase } = opts;
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [lang, setLang] = useState<TourLang>("en");
  // null = settings not loaded yet; true/false = whether this tour was seen.
  const [seen, setSeen] = useState<boolean | null>(null);

  const speakerRef = useRef<Narrator | null>(null);
  const startedRef = useRef(false); // auto-start only once per mount

  // Load the reply language + seen flag; prepare a speaker.
  useEffect(() => {
    let alive = true;
    warmUpVoices();
    (async () => {
      const s = await getSettings();
      if (!alive) return;
      const l = tourLang(s.tourLanguage, s.replyLanguage);
      setLang(l);
      setSeen(Boolean(s[seenKey]));
      const narrator = new Narrator(new Speaker({ locales: ttsLocalesFor(l) }));
      speakerRef.current = narrator;
      void narrator.init();
      void loadVoice(l);
    })();
    return () => {
      alive = false;
      speakerRef.current?.cancel();
    };
  }, [seenKey]);

  const total = steps.length;

  const persistSeen = useCallback(() => {
    const patch: Partial<Settings> = { [seenKey]: Date.now() };
    void db.settings.update("singleton", patch);
    setSeen(true);
  }, [seenKey]);

  const setLanguage = useCallback((l: TourLang) => {
    setLang(l);
    void loadVoice(l);
    void db.settings.update("singleton", { tourLanguage: l });
  }, []);

  const begin = useCallback(() => {
    if (!steps.length) return;
    startedRef.current = true;
    setIndex(0);
    setActive(true);
  }, [steps.length]);

  const finish = useCallback(() => {
    speakerRef.current?.cancel();
    setActive(false);
    persistSeen();
  }, [persistSeen]);

  const next = useCallback(() => {
    setIndex((i) => {
      if (i + 1 >= total) {
        finish();
        return i;
      }
      return i + 1;
    });
  }, [total, finish]);

  const skip = useCallback(() => finish(), [finish]);

  const replay = useCallback(() => {
    speakerRef.current?.cancel();
    begin();
  }, [begin]);

  // Auto-start once, when ready, settings have loaded, and never seen.
  useEffect(() => {
    if (autoStart && seen === false && !startedRef.current) begin();
  }, [autoStart, seen, begin]);

  // Speak the current caption whenever the step changes while active.
  useEffect(() => {
    if (!active) return;
    const step = steps[index];
    if (!step || step.pickLanguage) return;
    const sp = speakerRef.current;
    if (!sp) return;
    const cap = captionFor(lang, step.caption);
    void sp.speak(cap.line, ttsLocalesFor(lang));
  }, [active, index, lang, steps]);

  // Auto-advance the live step the moment the counter answers. Only a fresh
  // answer counts: on a replay the previous one may still be on the display.
  const lastPhase = useRef(phase);
  useEffect(() => {
    const fresh = phase !== lastPhase.current;
    lastPhase.current = phase;
    if (active && fresh && phase === "answered" && steps[index]?.advanceOnAnswered) next();
  }, [active, index, steps, phase, next]);

  return {
    active,
    index,
    total,
    step: active ? (steps[index] ?? null) : null,
    lang,
    setLanguage,
    next,
    skip,
    replay,
  };
}
