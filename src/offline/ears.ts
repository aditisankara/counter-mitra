// Understanding speech on the phone itself. One for the whole app: the model
// stays loaded while you move between screens.

import type { Item } from "../db/types";
import { note } from "../diary/diary";
import { dropOldVoices, fileWatch, getFile, isSaved, modelFiles, voiceFiles, type ModelLanguage } from "./files";
import type { Heard } from "./model";
import { counterSentences, ownerSentences } from "./phrases";
import { loadVoice } from "./voice";
import type { Ask, Beat, Reply, Speaker, Word } from "./worker";

export type EarsState = "off" | "getting" | "ready" | "failed";

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { yes: (h?: Heard) => void; no: (e: Error) => void; beat: (step: string) => void }>();
let loaded: { language: ModelLanguage; done: Promise<void> } | null = null;
let items: Item[] = [];
let language = "en";
let tries = 0;
// Remembered, so the button works from the moment the app opens with no internet.
const SAVED_KEY = "offline-voice";
let saved = (() => { try { return localStorage.getItem(SAVED_KEY) === "1"; } catch { return false; } })();
function setSaved(yes: boolean): void {
  saved = yes;
  try { localStorage.setItem(SAVED_KEY, yes ? "1" : "0"); } catch { /* storage off */ }
}
let problem: string | null = null;
let state: EarsState = "off";
const watchers = new Set<(s: EarsState) => void>();

fileWatch.tell = note;
const set = (s: EarsState) => { if (s !== state) note("phone model", { is: s, language, problem: s === "failed" ? problem : undefined }, s === "failed"); state = s; watchers.forEach((w) => w(s)); };
if (typeof window !== "undefined") {
  const again = () => {
    if (state === "failed" && !loaded && !document.hidden) { tries = 0; void prepareOffline(language, items).catch(() => undefined); }
  };
  window.addEventListener("online", again);
  document.addEventListener("visibilitychange", again);
}

export const earsReady = () => state === "ready";
/** Everything is on the phone, so it is ready or will be in a few seconds. */
export const earsSaved = () => saved && state !== "failed";
/** Why offline voice is not working, in the engine's own words. */
export const earsProblem = () => problem;
export function watchEars(w: (s: EarsState) => void): () => void {
  w(state);
  watchers.add(w);
  return () => { watchers.delete(w); };
}

/**
 * Safari's engine sometimes freezes while loading, and a fresh start cures it. So
 * this is the longest silence allowed (loading reports each step), and it grows
 * with every restart in case the phone is only slow.
 */
const QUIET_MS = { phrases: 15_000, load: 12_000, listen: 12_000 };
let freezes = 0;

function stopWorker(why = "stopped"): void {
  freezes = Math.min(freezes + 1, 4);
  problem = why;
  note("phone model STOPPED", { why, freezes }, true);
  worker?.terminate();
  worker = null;
  loaded = null;
  set("failed");
  const stopped = [...waiting.values()];
  waiting.clear();
  stopped.forEach((w) => w.no(new Error("offline voice stopped")));
}

type AskBody = Ask extends infer A ? (A extends { id: number } ? Omit<A, "id"> : never) : never;
function ask(body: AskBody): Promise<Heard | undefined> {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Reply | Beat | Word>) => {
      if ("say" in e.data) { note(e.data.say, e.data.d); return; }
      const w = waiting.get(e.data.id);
      if ("step" in e.data) { w?.beat(e.data.step); return; }
      waiting.delete(e.data.id);
      if (e.data.ok) w?.yes(e.data.heard);
      else w?.no(new Error(e.data.error));
    };
    worker.onerror = (e) => stopWorker(`worker: ${e.message || "did not start"}`);
  }
  const id = nextId++;
  return new Promise((yes, no) => {
    // Seen once on WebKit: it never answered. Better to start again than to hang.
    let timer = 0;
    const t = performance.now();
    const beat = (step: string) => {
      if (body.do === "load") note("loading", { step, ms: performance.now() - t }, true); // last step before a crash
      clearTimeout(timer);
      timer = window.setTimeout(() => stopWorker(`no answer: ${step}`), QUIET_MS[body.do] * (1 + freezes));
    };
    beat(body.do);
    const end = <T extends unknown[]>(f: (...a: T) => void) => (...a: T) => { clearTimeout(timer); f(...a); };
    waiting.set(id, { yes: end(yes), no: end((e: Error) => { note(`${body.do} FAILED`, { error: e, ms: performance.now() - t }, true); no(e); }), beat });
    worker!.postMessage({ id, ...body } as Ask);
  });
}

/** English speakers use the Hindi model, which knows both. */
const modelFor = (language: string): ModelLanguage => (language === "kn" ? "kn" : "hi");

function sendPhrases(language: ModelLanguage): Promise<unknown> {
  const both = [language, "en"];
  return ask({ do: "phrases", phrases: {
    helper: Object.fromEntries(both.map((l) => [l, counterSentences(items, l)])),
    owner: Object.fromEntries(both.map((l) => [l, ownerSentences(items, l)])),
  } });
}

/**
 * Get ready to work with no internet: save what is needed on the phone and load
 * it. The language in use comes first, then the rest for later.
 */
export function prepareOffline(lang: string, shop: Item[]): Promise<void> {
  items = shop;
  language = lang;
  const model = modelFor(lang);
  if (loaded?.language === model) {
    // Already loaded: the list or the spoken language may still have changed.
    void loadVoice(lang);
    void loaded.done.then(() => sendPhrases(model)).catch(() => undefined);
    return loaded.done;
  }
  const before = state === "ready" ? loaded : null;
  set("getting");
  let touched = false;
  const done = (async () => {
    await loadVoice(lang); // small, and useful without the rest
    // Saved first, however long that takes on this connection; loading is then quick.
    for (const f of Object.values(modelFiles(model))) if (!(await isSaved(f))) { setSaved(false); set("getting"); await getFile(f); }
    setSaved(true);
    touched = true;
    await sendPhrases(model);
    await ask({ do: "load", language: model });
    tries = 0;
    problem = null;
    if (loaded?.language === model) set("ready");
  })();
  loaded = { language: model, done };
  done.then(() => new Promise((r) => setTimeout(r, 15_000))).then(() => saveTheRest(lang)).catch((e) => {
    if (loaded && loaded.language !== model) return; // another language took over
    problem = String(e?.message ?? e);
    note("getting ready FAILED", { error: problem, tries }, true);
    if (before && !touched && worker) {
      // The other language could not be fetched. Keep the one that works.
      loaded = before;
      setSaved(true);
      set("ready");
      return;
    }
    loaded = null;
    set("failed");
    // Files that could not be fetched are tried again when the connection returns.
    if (++tries <= 6) setTimeout(() => { if (!loaded) void prepareOffline(language, items).catch(() => undefined); }, 1000 * 2 ** tries);
  });
  return done;
}

async function saveTheRest(language: string): Promise<void> {
  await dropOldVoices().catch(() => undefined);
  const data = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (data?.saveData) return;
  const files = [...["kn", "hi", "en"].filter((l) => l !== language).flatMap((l) => Object.values(voiceFiles(l))),
    ...Object.values(modelFiles(modelFor(language) === "kn" ? "hi" : "kn"))];
  for (const f of files) if (!(await isSaved(f))) await getFile(f).catch(() => undefined);
}

/** `audio`: 16 kHz mono. Waits for the model if it is still loading. */
export async function hear(audio: Float32Array, who: Speaker = "helper"): Promise<Heard> {
  const once = async () => {
    await (loaded?.done ?? prepareOffline(language, items));
    return ask({ do: "listen", audio, who });
  };
  // If the engine stopped, start it again and answer this same question.
  const heard = await once().catch(() => new Promise((r) => setTimeout(r, 100)).then(once));
  if (!heard) throw new Error("nothing heard");
  return heard;
}
