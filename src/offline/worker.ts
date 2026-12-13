// Runs the speech model away from the screen's own thread, so the button never
// freezes while it thinks.

import * as ort from "onnxruntime-web/wasm";
import { fileWatch, getFile, modelFiles, type ModelLanguage } from "./files";
import { arrangePieces, Grammar, type SentenceShape } from "./grammar";
import { OfflineModel, type Heard } from "./model";

/** A helper asks prices; an owner changes them. Each has its own sentences. */
export type Speaker = "helper" | "owner";
export type Phrases = Record<Speaker, Record<string, SentenceShape>>;

export type Ask =
  | { id: number; do: "load"; language: ModelLanguage }
  | { id: number; do: "phrases"; phrases: Phrases }
  | { id: number; do: "listen"; audio: Float32Array; who: Speaker };
/** Sent while loading, so a stall is noticed at the step where it happens. */
export type Beat = { id: number; step: string };
export type Word = { say: string; d: Record<string, unknown> };
export type Reply = { id: number; ok: true; heard?: Heard } | { id: number; ok: false; error: string };

fileWatch.tell = (say, d) => self.postMessage({ say, d: { ...d, error: d.error && String(d.error), by: "worker" } } satisfies Word);

let model: OfflineModel | null = null;
let pieces: ReturnType<typeof arrangePieces> | null = null;
let phrases: Phrases = { helper: {}, owner: {} };
let grammars: Record<Speaker, Record<string, Grammar>> = { helper: {}, owner: {} };

function build(): void {
  if (!pieces) return;
  const p = pieces;
  const all = (who: Speaker) => Object.fromEntries(Object.entries(phrases[who]).map(([l, s]) => [l, new Grammar(p, s)]));
  grammars = { helper: all("helper"), owner: all("owner") };
}

async function handle(ask: Ask): Promise<Heard | undefined> {
  if (ask.do === "phrases") {
    phrases = ask.phrases;
    build();
  } else if (ask.do === "load") {
    model = null;
    const at = (step: string) => self.postMessage({ id: ask.id, step } satisfies Beat);
    at("engine");
    const files = modelFiles(ask.language);
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = "error";
    ort.env.wasm.wasmBinary = await getFile(files.engine);
    at("meta");
    const meta = JSON.parse(new TextDecoder().decode(await getFile(files.meta)));
    model = await OfflineModel.load(ort, { meta, frontend: () => { at("frontend"); return getFile(files.frontend); }, encoder: () => { at("encoder"); return getFile(files.encoder); }, decoder: () => { at("decoder"); return getFile(files.decoder); } });
    at("first run");
    pieces = arrangePieces(model.vocab);
    build();
    await model.listen(new Float32Array(8000).map(() => Math.random() * 0.01), grammars.helper); // the first run is the slow one
  } else {
    if (!model) throw new Error("not loaded");
    return model.listen(ask.audio, grammars[ask.who]);
  }
  return undefined;
}

// One at a time, in order.
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<Ask>) => {
  const { id } = e.data;
  queue = queue.then(async () => {
    let reply: Reply;
    try {
      reply = { id, ok: true, heard: await handle(e.data) };
    } catch (err) {
      reply = { id, ok: false, error: String(err) };
    }
    self.postMessage(reply);
  });
};
