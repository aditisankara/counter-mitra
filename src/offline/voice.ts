// The spoken replies that ship with the app (see scripts/record-voice.mjs).

import { baseLang } from "../lang";
import { downsample, encodeWav } from "../audio/wav";
import { getFile, voiceFiles } from "./files";
import { piecesFor } from "./voiceLines";

interface Pack { lines: Record<string, [start: number, length: number]>; sound: Uint8Array }
const packs = new Map<string, Promise<Pack | null>>();
const ready = new Map<string, Pack>();

/** Load the recordings for a language. Safe to call again. */
export function loadVoice(language: string): Promise<Pack | null> {
  const lang = baseLang(language);
  let p = packs.get(lang);
  if (!p) {
    const files = voiceFiles(lang);
    p = (async () => {
      const [index, sound] = await Promise.all([getFile(files.index), getFile(files.sound)]);
      const pack = { lines: JSON.parse(new TextDecoder().decode(index)), sound };
      ready.set(lang, pack);
      return pack;
    })().catch(() => { packs.delete(lang); return null; });
    packs.set(lang, p);
  }
  return p;
}

const RATE = 24000;
const PAUSE_S = 0.07;

/** Cut the quiet before and after, so joined pieces sound like one sentence. */
export function trimQuiet(x: Float32Array, rate: number): Float32Array {
  const keep = Math.round(rate * 0.02);
  let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < 0.012) a++;
  while (b > a && Math.abs(x[b]) < 0.012) b--;
  return x.slice(Math.max(0, a - keep), Math.min(x.length, b + keep));
}

async function decode(aac: ArrayBuffer): Promise<Float32Array> {
  const buf = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(aac);
  return downsample(buf.getChannelData(0), buf.sampleRate, RATE);
}

export type HowRecorded = "whole" | "joined" | "price";

/**
 * A sound file that says `text`, or null if the recordings cannot say it.
 * "whole" takes only a line recorded in one go; "joined" may put pieces together;
 * "price" leaves out the name of an item that has no recording.
 */
export async function recorded(text: string, language: string, how: HowRecorded): Promise<Blob | null> {
  const lang = baseLang(language);
  const pack = ready.get(lang) ?? (how === "whole" ? null : await loadVoice(lang));
  if (!pack) return null;
  const cut = (line: string) => { const [at, n] = pack.lines[line]; return pack.sound.slice(at, at + n).buffer as ArrayBuffer; };
  const has = (line: string) => line in pack.lines;
  if (has(text)) return new Blob([cut(text)], { type: "audio/aac" });
  if (how === "whole") return null;

  // Sentence by sentence. What has no recording (an item the owner added, a longer
  // reply) is left out, but only as the last resort.
  const all = text.split(/(?<=[.।?!])\s+/).flatMap((s) => piecesFor(s, lang, has) ?? piecesFor(s.replace(/[.।]$/, ""), lang, has) ?? [null]);
  if (how === "joined" && all.includes(null)) return null;
  const pieces = all.filter((p): p is string => p !== null);
  if (!pieces.length) return null;
  try {
    const sounds = (await Promise.all(pieces.map((p) => decode(cut(p))))).map((s) => trimQuiet(s, RATE));
    const pause = Math.round(RATE * PAUSE_S);
    const out = new Float32Array(sounds.reduce((n, s) => n + s.length + pause, 0));
    let at = 0;
    for (const s of sounds) { out.set(s, at); at += s.length + pause; }
    return new Blob([encodeWav(out, RATE)], { type: "audio/wav" });
  } catch {
    return null;
  }
}
