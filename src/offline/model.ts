// Speech to text on the phone itself: no internet, no API key.
//
// Model: Shruti (Udgam Labs, Apache-2.0), one small model per language that also
// knows English. The state handling below follows their shruti-onnx package.
//
// A general model mishears shop words ("ಅರ್ಧ ಕೆಲವು" for "ಅರ್ಧ ಕಿಲೋ"). The shop's
// list is short and known, so besides writing down what it heard, the model is
// also asked for the best sentence that uses only words from the list. How much
// less likely that sentence is tells us whether to trust it.

import type * as Ort from "onnxruntime-web";
import type { Grammar, GrammarState } from "./grammar";

type Tensor = Ort.Tensor;
type State = Record<string, Tensor>;

interface Meta {
  config: {
    text: number; bos: number; eos: number; languages: string[];
    qk_dim: number; v_dim: number; hop: number; max_tokens: number;
  };
  vocab: string[];
}

export interface Heard {
  /** What the model wrote down freely. */
  free: string;
  /**
   * Sentences made of the shop's own words, best first. `gap` is how much less
   * likely each is than `free` (0 = just as likely).
   */
  fitted: { text: string; gap: number }[];
  language: string;
}

export interface ModelFiles {
  frontend: () => Promise<Uint8Array>;
  encoder: () => Promise<Uint8Array>;
  decoder: () => Promise<Uint8Array>;
  meta: Meta;
}

const BEAMS = 6;
/** Two sentences this close in likelihood could be either one. */
export const CLOSE = 2.5;
/** Up to this gap, the shop's sentence is taken as what was said. */
export const SURE = 7;
const TOKENS_PER_SECOND = 12;

export class OfflineModel {
  /** The model's own language, e.g. "kn". */
  readonly language: string;
  private readonly tags: Record<string, number>;
  private readonly stateNames: string[];

  private constructor(
    private readonly ort: typeof Ort,
    private readonly frontend: Ort.InferenceSession,
    private readonly encoder: Ort.InferenceSession,
    private readonly decoder: Ort.InferenceSession,
    private readonly meta: Meta,
  ) {
    const { languages, text } = meta.config;
    this.tags = Object.fromEntries(languages.map((l, i) => [l, text + i]));
    this.language = languages[languages.length - 1];
    this.stateNames = decoder.inputNames.slice(2);
  }

  static async load(ort: typeof Ort, files: ModelFiles): Promise<OfflineModel> {
    const opt: Ort.InferenceSession.SessionOptions = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
    // One at a time: building all three together doubles the memory a phone needs.
    const frontend = await ort.InferenceSession.create(await files.frontend(), opt);
    const encoder = await ort.InferenceSession.create(await files.encoder(), opt);
    const decoder = await ort.InferenceSession.create(await files.decoder(), opt);
    return new OfflineModel(ort, frontend, encoder, decoder, files.meta);
  }

  get vocab(): string[] {
    return this.meta.vocab;
  }

  /** `audio`: 16 kHz mono. `grammars`: the shop's words, by language ("en" and the model's own). */
  async listen(audio: Float32Array, grammars: Record<string, Grammar>): Promise<Heard> {
    const { bos, max_tokens } = this.meta.config;
    const cross = await this.encode(audio);
    const cap = Math.floor(Math.min(max_tokens - 2, (audio.length / 16000) * TOKENS_PER_SECOND + 8));

    const [rows, st] = await this.step([bos], 1, cross, this.initState());
    const tag = (l: string) => rows[0][this.tags[l]];
    const readings = [];
    for (const language of [this.language, "en"]) {
      readings.push({ language, sure: tag(language), ...(await this.hear(language, cross, st, cap, grammars[language])) });
    }
    // Short words are easily taken for the wrong language, so both are weighed
    // together: a fitting sentence must explain the sound as well as the best of them.
    const [a, b] = readings.map((r) => r.sure + r.score);
    const top = Math.max(a, b), likely = readings[a >= b ? 0 : 1];
    const fitted = readings
      .flatMap((r) => r.fitted.map((f) => ({ text: f.text, language: r.language, gap: top - r.sure - f.score })))
      .sort((x, y) => x.gap - y.gap).slice(0, BEAMS);
    return { free: likely.free, fitted, language: fitted[0]?.gap <= SURE ? fitted[0].language : likely.language };
  }

  private async hear(
    lang: string, cross: Tensor, begin: State, cap: number, grammar?: Grammar,
  ): Promise<{ free: string; score: number; fitted: { text: string; score: number }[] }> {
    const { eos, text } = this.meta.config;
    let [rows, st] = await this.step([this.tags[lang]], 1, cross, begin);
    const first = logSoftmax(rows[0], text);

    // Freely: always the likeliest next piece.
    let ids: number[] = [], score = 0, lp = first, s = st;
    for (let i = 0; i < cap; i++) {
      const k = argmax(lp);
      score += lp[k];
      if (k === eos) break;
      ids.push(k);
      [rows, s] = await this.step([k], 1, cross, s);
      lp = logSoftmax(rows[0], text);
    }
    const free = this.write(ids);
    if (!grammar || !ids.length) return { free, score, fitted: [] };

    // Again, allowed only the shop's words.
    interface Hyp { ids: number[]; score: number; at: GrammarState; lp: Float32Array }
    let hyps: Hyp[] = [{ ids: [], score: 0, at: grammar.start, lp: first }];
    const done: { ids: number[]; score: number }[] = [];
    s = st;
    for (let i = 0; i < cap && hyps.length; i++) {
      const next: { from: number; k: number; score: number; at: GrammarState }[] = [];
      hyps.forEach((h, from) => {
        if (grammar.canEnd(h.at)) {
          done.push({ ids: h.ids, score: h.score + h.lp[eos] });
        }
        grammar.next(h.at, (k, at) => next.push({ from, k, score: h.score + h.lp[k], at }));
      });
      next.sort((a, b) => b.score - a.score);
      // Worth following only while it could still be a close second.
      const floor = Math.max(-Infinity, ...done.map((d) => d.score)) - CLOSE;
      const keep = next.slice(0, BEAMS).filter((n) => n.score > floor);
      if (!keep.length) break;
      [rows, s] = await this.step(keep.map((n) => n.k), keep.length, cross, this.pick(s, keep.map((n) => n.from)));
      hyps = keep.map((n, j) => ({ ids: [...hyps[n.from].ids, n.k], score: n.score, at: n.at, lp: logSoftmax(rows[j], text) }));
    }
    done.sort((a, b) => b.score - a.score);
    return { free, score, fitted: done.slice(0, BEAMS).map((d) => ({ text: this.write(d.ids), score: d.score })) };
  }

  private write(ids: number[]): string {
    let out = "";
    for (const i of ids) {
      const p = this.meta.vocab[i];
      if (!(p.startsWith("<") && p.endsWith(">"))) out += p;
    }
    return out.replaceAll("▁", " ").trim();
  }

  private async encode(audio: Float32Array): Promise<Tensor> {
    const T = this.ort.Tensor;
    const { features } = await this.frontend.run({ audio: new T("float32", audio, [1, audio.length]) });
    const frames = new T("int64", BigInt64Array.from([BigInt(Math.floor(audio.length / this.meta.config.hop))]), [1]);
    return (await this.encoder.run({ features, frames })).cross;
  }

  private initState(): State {
    const T = this.ort.Tensor, { qk_dim, v_dim } = this.meta.config, st: State = {};
    for (const n of this.stateNames) {
      if (n === "pos") st[n] = new T("int64", new BigInt64Array(1), [1]);
      else if (n === "hist") st[n] = new T("int64", new BigInt64Array(2), [1, 2]);
      else if (/^tap\d/.test(n)) st[n] = new T("float32", new Float32Array(2 * 608), [1, 2, 608]);
      else if (/^k\d/.test(n)) st[n] = new T("float32", new Float32Array(0), [1, 2, 0, qk_dim]);
      else if (/^v\d/.test(n)) st[n] = new T("float32", new Float32Array(0), [1, 2, 0, v_dim]);
      else st[n] = new T("float32", new Float32Array(9 * 512), [1, 9, 512]);
    }
    return st;
  }

  private async step(tokens: number[], batch: number, cross: Tensor, st: State): Promise<[Float32Array[], State]> {
    const T = this.ort.Tensor;
    const r = await this.decoder.run({ tokens: new T("int64", BigInt64Array.from(tokens, BigInt), [batch, 1]), cross, ...st });
    const width = r.logits.dims[2], data = r.logits.data as Float32Array, rows: Float32Array[] = [];
    for (let b = 0; b < batch; b++) rows.push(data.slice(b * width, (b + 1) * width));
    const next: State = {};
    for (const n of this.stateNames) next[n] = r[`new_${n}`];
    return [rows, next];
  }

  /** Keep the given rows of every state tensor. */
  private pick(st: State, rows: number[]): State {
    const out: State = {};
    for (const [n, t] of Object.entries(st)) {
      if (n === "pos") { out[n] = t; continue; }
      const size = t.dims.slice(1).reduce((a, b) => a * b, 1);
      const from = t.data as Float32Array;
      const data = new (from.constructor as Float32ArrayConstructor)(rows.length * size);
      rows.forEach((b, i) => data.set(from.subarray(b * size, (b + 1) * size), i * size));
      out[n] = new this.ort.Tensor(t.type as "float32", data, [rows.length, ...t.dims.slice(1)]);
    }
    return out;
  }
}

/** Over the text pieces only (the rest are language tags). */
function logSoftmax(row: Float32Array, n: number): Float32Array {
  let max = -Infinity;
  for (let i = 0; i < n; i++) if (row[i] > max) max = row[i];
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.exp(row[i] - max);
  const shift = max + Math.log(sum), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = row[i] - shift;
  return out;
}

function argmax(x: Float32Array): number {
  let k = 0;
  for (let i = 1; i < x.length; i++) if (x[i] > x[k]) k = i;
  return k;
}
