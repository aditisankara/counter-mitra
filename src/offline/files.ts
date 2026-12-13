// The files offline voice needs, saved on the phone the first time.

import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

// Change the folder name when the files change. public/sw.js leaves both alone.
const ROOT = "/offline/v1";

/** Told where each file came from, or why it did not. Set by the page and by the worker. */
export const fileWatch: { tell?: (what: string, d: Record<string, unknown>) => void } = {};
const CACHE = "counter-mitra-offline-v2";

export type ModelLanguage = "kn" | "hi";

/** One file, in one or more parts (some hosts refuse files over 25 MB). */
export interface OfflineFile {
  name: string;
  parts: string[];
  /** The same file on a public host, for when our own server is slow. */
  mirror?: { url: string; size: number; sha256: string };
}

const MODELS = "https://huggingface.co/udgamlabs/Shruti-ONNX/resolve/77a3b4cdb7e3c80e7ba4dc814853c8474788df97";
const MIRRORS: Record<string, OfflineFile["mirror"]> = {
  "kn/frontend": { url: `${MODELS}/kn/onnx-int8/frontend.onnx`, size: 911143, sha256: "0457d948c74b62e12b5d652d275269331092e13b22a2cdf64d2773c639a2b276" },
  "kn/encoder": { url: `${MODELS}/kn/onnx-int8/encoder.onnx`, size: 19633861, sha256: "e117c8155632c8fa7b2f9ab15bae6b0302e295c6c89aad04f6250c0a71d40a95" },
  "kn/decoder": { url: `${MODELS}/kn/onnx-int8/decoder.onnx`, size: 32846775, sha256: "92626403743146fae3b9f5952b164eadc92c2cf129a1734bcb6d61595840cc50" },
  "hi/frontend": { url: `${MODELS}/hi/onnx-int8/frontend.onnx`, size: 911143, sha256: "0457d948c74b62e12b5d652d275269331092e13b22a2cdf64d2773c639a2b276" },
  "hi/encoder": { url: `${MODELS}/hi/onnx-int8/encoder.onnx`, size: 19633861, sha256: "b26a33cedf74ce11f13ad3854f3c0a34e7272c4e2dfd0d5cd2818185b029b996" },
  "hi/decoder": { url: `${MODELS}/hi/onnx-int8/decoder.onnx`, size: 32293075, sha256: "777870e340af2c5a9513f8bef14ecf0c2d57ba7dbfe8682a99674ec58dbd6f70" },
  engine: { url: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm", size: 14848852, sha256: "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d" },
};

const file = (name: string, ...parts: string[]): OfflineFile => ({ name, parts: parts.map((p) => `${ROOT}/${p}`), mirror: MIRRORS[name] });

export const modelFiles = (lang: ModelLanguage) => ({
  engine: { name: "engine", parts: [wasmUrl], mirror: MIRRORS.engine } as OfflineFile,
  frontend: file(`${lang}/frontend`, `${lang}/frontend.onnx`),
  encoder: file(`${lang}/encoder`, `${lang}/encoder.onnx`),
  decoder: file(`${lang}/decoder`, `${lang}/decoder.onnx.0`, `${lang}/decoder.onnx.1`),
  meta: file(`${lang}/meta`, `${lang}/meta.json`),
});
// "voice2": raise the number when lines are added, or phones keep the old recordings.
export const voiceFiles = (lang: string) => ({
  index: file(`voice2-${lang}/index`, `voice2-${lang}.json`),
  sound: file(`voice2-${lang}/sound`, `voice2-${lang}.bin`),
});

const openStore = async () => (typeof caches === "undefined" ? null : caches.open(CACHE).catch(() => null));
const keyFor = (f: OfflineFile) => `${ROOT}/saved/${f.name}`;

export async function isSaved(f: OfflineFile): Promise<boolean> {
  return Boolean(await (await openStore())?.match(keyFor(f)));
}

/** Recordings from before the last change. */
export async function dropOldVoices(): Promise<void> {
  const store = await openStore();
  for (const l of ["kn", "hi", "en"]) for (const part of ["index", "sound"]) await store?.delete(`${ROOT}/saved/voice-${l}/${part}`);
}

/** From the phone if saved, otherwise fetched and saved. */
export async function getFile(f: OfflineFile): Promise<Uint8Array> {
  const store = await openStore();
  const saved = await store?.match(keyFor(f));
  if (saved) return new Uint8Array(await saved.arrayBuffer());
  const t = Date.now();
  let bytes: Uint8Array, from = "app";
  try {
    const own = await fromApp(f);
    if (!own) from = "internet";
    bytes = own ?? (await fromWeb(f));
  } catch (error) {
    fileWatch.tell?.("file FAILED", { name: f.name, from, error, ms: Date.now() - t, store: Boolean(store) });
    throw error;
  }
  fileWatch.tell?.("file", { name: f.name, from, mb: bytes.length / 1e6, ms: Date.now() - t });
  // Full storage is not a reason to fail: it still works until the app closes.
  await store?.put(keyFor(f), new Response(bytes as BodyInit)).catch((error) => fileWatch.tell?.("file NOT SAVED", { name: f.name, error }));
  return bytes;
}

type AppFiles = (path: string) => Promise<Uint8Array | null>;

/** The iPhone app carries the files inside it and hands them over (counter-mitra-ios). */
async function fromApp(f: OfflineFile): Promise<Uint8Array | null> {
  const read = (globalThis as { counterMitraFile?: AppFiles }).counterMitraFile;
  if (!read) return null;
  try {
    const parts = await each(f.name === "engine" ? ["/engine.wasm"] : f.parts, read);
    if (parts.some((p) => !p)) return null;
    const bytes = join(parts as Uint8Array[]);
    return !f.mirror || (await isRight(bytes, f.mirror.sha256)) ? bytes : null;
  } catch {
    return null;
  }
}

async function fromWeb(f: OfflineFile): Promise<Uint8Array> {
  if (!f.mirror || !globalThis.crypto?.subtle) return join(await each(f.parts, (u) => download(u)));
  try {
    return join(await each(f.parts, (u) => download(u, f.mirror!.size)));
  } catch { /* too slow, or failed */ }
  try {
    const bytes = await download(f.mirror.url);
    if (await isRight(bytes, f.mirror.sha256)) return bytes;
  } catch { /* blocked or down */ }
  return join(await each(f.parts, (u) => download(u)));
}

async function each<T>(list: string[], get: (u: string) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (const u of list) out.push(await get(u));
  return out;
}

const LOOK_AFTER_MS = 1500;
const TOO_LONG_MS = 10_000;
/** A connection that has sent nothing for this long is dead. */
const DEAD_MS = 20_000;

/** With `unlessSlow` (total size), gives up early if it would take too long. */
async function download(url: string, unlessSlow?: number): Promise<Uint8Array> {
  const stop = new AbortController();
  const started = Date.now();
  let size = 0;
  let dead = setTimeout(() => stop.abort(), DEAD_MS);
  const look = unlessSlow && setTimeout(() => {
    if (size === 0 || (unlessSlow / size) * (Date.now() - started) > TOO_LONG_MS) stop.abort();
  }, LOOK_AFTER_MS);
  try {
    const res = await fetch(url, { signal: stop.signal, priority: "low" } as RequestInit);
    // A server without the file may answer with the app's own page instead.
    if (!res.ok || res.headers.get("content-type")?.includes("text/html")) throw new Error(`no ${url}`);
    if (!res.body) return new Uint8Array(await res.arrayBuffer());
    const chunks: Uint8Array[] = [];
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return join(chunks);
      chunks.push(value);
      size += value.length;
      clearTimeout(dead);
      dead = setTimeout(() => stop.abort(), DEAD_MS);
    }
  } finally {
    clearTimeout(dead);
    if (look) clearTimeout(look);
  }
}

function join(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0];
  const whole = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { whole.set(p, at); at += p.length; }
  return whole;
}

async function isRight(bytes: Uint8Array, sha256: string): Promise<boolean> {
  if (!globalThis.crypto?.subtle) return true;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") === sha256;
}
