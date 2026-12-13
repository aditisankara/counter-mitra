import { note } from "../diary/diary";
import {
  TARGET_SAMPLE_RATE,
  arrayBufferToBase64,
  downsample,
  encodeMuLawWav,
  encodeWav,
} from "./wav";

export interface Recording {
  /** Complete 16kHz mono WAV: 16-bit, or mu-law when `compact`. */
  wav: Blob;
  /** Base64 of the WAV bytes, ready for the Wispr proxy. */
  base64: string;
  /** Recorded length in ms. */
  durationMs: number;
  /** The same audio as Opus/AAC, about a tenth of the size, if the browser can. */
  small: { base64: string; mime: string } | null;
  /** The plain 16 kHz mono sound, for understanding it on the phone. */
  samples: Float32Array;
  /** Peak absolute amplitude 0..1 — used to detect silence. */
  peak: number;
}

// Best first. Safari offers mp4 (AAC), and WebM on newer versions.
const SMALL_TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];

/** Records a compressed copy alongside the plain one. Never throws. */
class SmallRecorder {
  private readonly rec: MediaRecorder;
  private readonly parts: Blob[] = [];

  private constructor(stream: MediaStream, type: string) {
    this.rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 24_000 });
    this.rec.ondataavailable = (e) => { if (e.data.size) this.parts.push(e.data); };
    this.rec.start();
  }

  static start(stream: MediaStream): SmallRecorder | null {
    try {
      const type = typeof MediaRecorder === "undefined" ? undefined
        : SMALL_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      return type ? new SmallRecorder(stream, type) : null;
    } catch {
      return null;
    }
  }

  async finish(): Promise<Recording["small"]> {
    try {
      if (this.rec.state !== "inactive") {
        await new Promise<void>((done) => {
          this.rec.onstop = () => done();
          window.setTimeout(done, 500); // never hold up the question
          this.rec.stop();
        });
      }
      const blob = new Blob(this.parts);
      if (!blob.size) return null;
      return { base64: arrayBufferToBase64(await blob.arrayBuffer()), mime: this.rec.mimeType.split(";")[0] };
    } catch {
      return null;
    }
  }
}

// Opening the mic takes up to a second on a phone, and words said meanwhile are
// lost. So it stays open briefly between questions, then closes itself. On an
// iPhone an open mic makes the spoken reply very quiet, so there it closes for the
// reply and opens again after it (only in our app: Safari might ask each time).
const KEEP_OPEN_MS = 20_000, KEEP_OPEN_IPHONE_MS = 60_000;
let idle: { stream: MediaStream; timer: number } | null = null;

const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const close = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());

function closeIdleMic(): void {
  if (!idle) return;
  window.clearTimeout(idle.timer);
  close(idle.stream);
  idle = null;
}

const askForMic = () => navigator.mediaDevices.getUserMedia({
  audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
});

let warming: Promise<MediaStream | null> | null = null;
let inUse = 0;

/** Open the mic before it is needed, so the first word is not lost. Closes itself. */
export function warmMic(): void {
  if (!isIos() || !("counterMitraFile" in window) || idle || warming || inUse || document.hidden) return;
  const t = performance.now();
  const mine = askForMic().then((stream) => {
    note("mic ready early", { ms: performance.now() - t });
    if (warming === mine) { warming = null; keepIdle(stream); return null; }
    return stream; // someone is waiting for it, or it is no longer wanted
  }).catch(() => { if (warming === mine) warming = null; return null; });
  warming = mine;
}

/** The reply is about to be spoken: an open mic would make it quiet. */
export function coolMic(): void {
  if (!isIos()) return;
  closeIdleMic();
  const late = warming;
  warming = null;
  void late?.then((stream) => stream && close(stream));
}

async function openMic(): Promise<MediaStream> {
  if (warming) {
    const coming = warming;
    warming = null;
    const stream = await coming;
    if (stream) return stream;
  }
  if (idle) {
    const { stream, timer } = idle;
    window.clearTimeout(timer);
    idle = null;
    if (stream.getAudioTracks().some((t) => t.readyState === "live" && !t.muted)) return stream;
    close(stream);
  }
  return askForMic();
}

function keepIdle(stream: MediaStream): void {
  closeIdleMic();
  if (document.hidden) { close(stream); return; }
  idle = { stream, timer: window.setTimeout(closeIdleMic, isIos() ? KEEP_OPEN_IPHONE_MS : KEEP_OPEN_MS) };
}

function releaseMic(stream: MediaStream): void {
  if (isIos()) close(stream); else keepIdle(stream);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.hidden) closeIdleMic(); });
}

/**
 * Push-to-talk recorder: start() on button press, stop() on release.
 * Captures raw PCM via Web Audio and encodes a 16kHz mono WAV in the browser,
 * so no server-side transcoding (and no ffmpeg dependency) is needed.
 *
 * Uses ScriptProcessorNode: deprecated but universally supported, including on
 * the cheap Android phones this app targets. Swap for an AudioWorklet later if
 * lab results show glitches.
 */
export class PushToTalkRecorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private small: SmallRecorder | null = null;
  private startedAt = 0;
  private peak = 0;
  private watch = 0;
  /** The start was lost. */
  private late = false;
  /** Loudness of each bit of sound, for telling when someone has stopped talking. */
  private levels: { at: number; loud: number }[] = [];
  private using = false;

  async start(): Promise<void> {
    this.chunks = [];
    this.peak = 0;
    this.late = false;
    this.levels = [];
    this.using = true;
    inUse++;
    try {
      this.stream = await openMic();
    } catch (error) {
      this.free();
      throw error;
    }
    this.small = SmallRecorder.start(this.stream);
    this.startedAt = performance.now();
    this.listen();
    // An iPhone sometimes opens the mic yet passes no sound on here. Connect again.
    this.watch = window.setTimeout(() => {
      if (this.chunks.length || !this.stream) return;
      note("no sound from mic, connecting again", { audio: this.ctx?.state }, true);
      this.late = true;
      this.unplug();
      this.listen();
    }, NO_SOUND_MS);
  }

  private free(): void {
    if (this.using) { this.using = false; inUse--; }
  }

  /**
   * For a quick tap: resolves when the person has spoken and stopped, or has said
   * nothing. The shop's own noise is the level to beat, so a loud shop still works.
   */
  untilQuiet(): Promise<void> {
    const began = performance.now();
    return new Promise((done) => {
      let spokeAt = 0, lastLoud = 0;
      const look = window.setInterval(() => {
        const now = performance.now(), heard = this.levels;
        const sorted = heard.map((l) => l.loud).sort((a, b) => a - b);
        const noise = sorted[Math.floor(sorted.length * 0.2)] ?? 0;
        // Never above a third of the loudest moment: someone may talk without a break.
        const voice = Math.max(0.03, Math.min(noise * 2.5, this.peak * 0.35));
        for (const l of heard) if (l.loud > voice) { spokeAt ||= l.at; lastLoud = Math.max(lastLoud, l.at); }
        const over = now - began > LONGEST_MS || !this.stream
          || (spokeAt ? now - lastLoud > PAUSE_MS : now - began > NOBODY_MS);
        if (over) { window.clearInterval(look); done(); }
      }, 100);
    });
  }

  private listen(): void {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    this.ctx = new Ctx();
    // It can start out paused, and then records nothing at all.
    if (this.ctx.state !== "running") void this.ctx.resume?.().catch(() => undefined);
    this.source = this.ctx.createMediaStreamSource(this.stream!);
    this.processor = this.ctx.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);
      const loud = loudest(copy);
      if (loud > this.peak) this.peak = loud;
      this.levels.push({ at: performance.now(), loud });
      this.chunks.push(copy);
    };
    this.source.connect(this.processor);
    this.processor.connect(this.ctx.destination);
  }

  private unplug(): void {
    this.processor?.disconnect();
    this.source?.disconnect();
    if (this.ctx && this.ctx.state !== "closed") void this.ctx.close();
    this.processor = null;
    this.source = null;
    this.ctx = null;
  }

  /** Stop capture, release the mic, and return the encoded recording. */
  async stop({ compact = false } = {}): Promise<Recording> {
    const durationMs = performance.now() - this.startedAt;
    const inputRate = this.ctx?.sampleRate ?? 48000, audio = this.ctx?.state;
    window.clearTimeout(this.watch);
    this.unplug();
    const small = (await this.small?.finish()) ?? null;
    this.small = null;
    if (this.stream) releaseMic(this.stream);

    const merged = mergeChunks(this.chunks);
    let resampled = downsample(merged, inputRate, TARGET_SAMPLE_RATE);
    // Most of it is missing, or it is dead silent, but the compressed copy was
    // recorded separately: use that.
    const missing = this.late || resampled.length / TARGET_SAMPLE_RATE < Math.min(durationMs / 1000 - 0.5, durationMs / 2000);
    if (small && durationMs > 400 && (missing || this.peak < 0.003)) {
      const other = await fromSmall(small).catch((error) => { note("second copy FAILED", { error }); return null; });
      const peak = other ? loudest(other) : 0;
      note("recording had gaps, tried the second copy", { got: resampled.length / TARGET_SAMPLE_RATE, held: durationMs / 1000, wasLoud: this.peak, audio, rate: inputRate, now: (other?.length ?? 0) / TARGET_SAMPLE_RATE, loud: peak }, true);
      if (other && other.length > resampled.length / 2 && peak > this.peak / 2) { resampled = other; this.peak = peak; }
    }
    const wavBuffer = (compact ? encodeMuLawWav : encodeWav)(resampled, TARGET_SAMPLE_RATE);
    const wav = new Blob([wavBuffer], { type: "audio/wav" });

    this.stream = null;
    this.chunks = [];
    this.free();

    return {
      wav,
      base64: arrayBufferToBase64(wavBuffer),
      durationMs,
      small,
      samples: resampled,
      peak: this.peak,
    };
  }

  get isRecording(): boolean {
    return this.processor !== null;
  }
}

const NO_SOUND_MS = 450;
// A quick tap: how long a pause ends the question, and how long to wait for one.
const PAUSE_MS = 1000, NOBODY_MS = 4000, LONGEST_MS = 9000;

function loudest(x: Float32Array): number {
  let top = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > top) top = a; }
  return top;
}

/** The compressed copy as plain 16 kHz sound. Needs no running audio system. */
async function fromSmall(small: NonNullable<Recording["small"]>): Promise<Float32Array> {
  const bytes = Uint8Array.from(atob(small.base64), (c) => c.charCodeAt(0));
  const buf = await new OfflineAudioContext(1, 1, TARGET_SAMPLE_RATE).decodeAudioData(bytes.buffer);
  return downsample(buf.getChannelData(0), buf.sampleRate, TARGET_SAMPLE_RATE);
}

function mergeChunks(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function isRecordingSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    (typeof window !== "undefined" &&
      !!(window.AudioContext ||
        (window as unknown as { webkitAudioContext?: unknown })
          .webkitAudioContext))
  );
}
