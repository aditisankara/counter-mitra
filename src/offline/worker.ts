// Runs the speech model away from the screen's own thread, so the button never
// freezes while it thinks.

import * as ort from "onnxruntime-web/wasm";
import { getFile, modelFiles, type ModelLanguage } from "./files";
import { arrangePieces, Grammar } from "./grammar";
import { OfflineModel, type Heard } from "./model";
import type { ShopPhrases } from "./phrases";

export type Ask =
  | { id: number; do: "load"; language: ModelLanguage }
  | { id: number; do: "phrases"; phrases: Record<string, ShopPhrases> }
  | { id: number; do: "listen"; audio: Float32Array };
export type Reply = { id: number; ok: true; heard?: Heard } | { id: number; ok: false; error: string };

let model: OfflineModel | null = null;
let pieces: ReturnType<typeof arrangePieces> | null = null;
let phrases: Record<string, ShopPhrases> = {};
let grammars: Record<string, Grammar> = {};

function build(): void {
  if (!pieces) return;
  const p = pieces;
  grammars = Object.fromEntries(Object.entries(phrases).map(([l, s]) => [l, new Grammar(p, s)]));
}

async function handle(ask: Ask): Promise<Heard | undefined> {
  if (ask.do === "phrases") {
    phrases = ask.phrases;
    build();
  } else if (ask.do === "load") {
    model = null;
    const files = modelFiles(ask.language);
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = "error";
    ort.env.wasm.wasmBinary = await getFile(files.engine);
    const meta = JSON.parse(new TextDecoder().decode(await getFile(files.meta)));
    model = await OfflineModel.load(ort, { meta, frontend: () => getFile(files.frontend), encoder: () => getFile(files.encoder), decoder: () => getFile(files.decoder) });
    pieces = arrangePieces(model.vocab);
    build();
    await model.listen(new Float32Array(8000).map(() => Math.random() * 0.01), grammars); // the first run is the slow one
  } else {
    if (!model) throw new Error("not loaded");
    return model.listen(ask.audio, grammars);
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
