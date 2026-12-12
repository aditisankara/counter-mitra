// Understanding speech on the phone itself. One for the whole app: the model
// stays loaded while you move between screens.

import type { Item } from "../db/types";
import { getFile, isSaved, modelFiles, voiceFiles, type ModelLanguage } from "./files";
import type { Heard } from "./model";
import { counterSentences, ownerSentences } from "./phrases";
import { loadVoice } from "./voice";
import type { Ask, Reply, Speaker } from "./worker";

export type EarsState = "off" | "getting" | "ready" | "failed";

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { yes: (h?: Heard) => void; no: (e: Error) => void }>();
let loaded: { language: ModelLanguage; done: Promise<void> } | null = null;
let items: Item[] = [];
let language = "en";
let tries = 0;
let state: EarsState = "off";
const watchers = new Set<(s: EarsState) => void>();

const set = (s: EarsState) => { state = s; watchers.forEach((w) => w(s)); };
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    if (state === "failed" && !loaded) { tries = 0; void prepareOffline(language, items).catch(() => undefined); }
  });
}

export const earsReady = () => state === "ready";
export function watchEars(w: (s: EarsState) => void): () => void {
  w(state);
  watchers.add(w);
  return () => { watchers.delete(w); };
}

/** Far longer than any of these should take on a slow phone. */
const LONGEST_MS = { phrases: 45_000, load: 45_000, listen: 12_000 };

function stopWorker(): void {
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
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.ok) w?.yes(e.data.heard);
      else w?.no(new Error(e.data.error));
    };
    worker.onerror = stopWorker;
  }
  const id = nextId++;
  return new Promise((yes, no) => {
    // Seen once on WebKit: it never answered. Better to start again than to hang.
    const timer = setTimeout(stopWorker, LONGEST_MS[body.do]);
    const end = <T extends unknown[]>(f: (...a: T) => void) => (...a: T) => { clearTimeout(timer); f(...a); };
    waiting.set(id, { yes: end(yes), no: end(no) });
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
  set("getting");
  const done = (async () => {
    await loadVoice(lang); // small, and useful without the rest
    // Saved first, however long that takes on this connection; loading is then quick.
    for (const f of Object.values(modelFiles(model))) if (!(await isSaved(f))) await getFile(f);
    await sendPhrases(model);
    await ask({ do: "load", language: model });
    tries = 0;
    if (loaded?.language === model) set("ready");
  })();
  loaded = { language: model, done };
  done.then(() => new Promise((r) => setTimeout(r, 15_000))).then(() => saveTheRest(lang)).catch(() => {
    if (loaded && loaded.language !== model) return; // another language took over
    loaded = null;
    set("failed");
    // Files that could not be fetched are tried again when the connection returns.
    if (++tries <= 2) setTimeout(() => void prepareOffline(language, items).catch(() => undefined), 2000);
  });
  return done;
}

async function saveTheRest(language: string): Promise<void> {
  const data = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (data?.saveData) return;
  const files = [...["kn", "hi", "en"].filter((l) => l !== language).flatMap((l) => Object.values(voiceFiles(l))),
    ...Object.values(modelFiles(modelFor(language) === "kn" ? "hi" : "kn"))];
  for (const f of files) if (!(await isSaved(f))) await getFile(f).catch(() => undefined);
}

/** `audio`: 16 kHz mono. Rejects if not ready. */
export async function hear(audio: Float32Array, who: Speaker = "helper"): Promise<Heard> {
  if (!loaded) throw new Error("offline voice is not ready");
  await loaded.done;
  const heard = await ask({ do: "listen", audio, who }).catch((e) => {
    if (!worker) void prepareOffline(language, items).catch(() => undefined); // ready for the next question
    throw e;
  });
  if (!heard) throw new Error("nothing heard");
  return heard;
}
