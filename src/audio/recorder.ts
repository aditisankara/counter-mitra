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
// lost. So it stays open briefly between questions, then closes itself. Not on
// iPhone/iPad, where an open mic makes the spoken reply very quiet.
const KEEP_OPEN_MS = 20_000;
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

async function openMic(): Promise<MediaStream> {
  if (idle) {
    const { stream, timer } = idle;
    window.clearTimeout(timer);
    idle = null;
    if (stream.getAudioTracks().some((t) => t.readyState === "live" && !t.muted)) return stream;
    close(stream);
  }
  return navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
}

function releaseMic(stream: MediaStream): void {
  closeIdleMic();
  if (isIos() || document.hidden) { close(stream); return; }
  idle = { stream, timer: window.setTimeout(closeIdleMic, KEEP_OPEN_MS) };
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

  async start(): Promise<void> {
    this.chunks = [];
    this.peak = 0;
    this.stream = await openMic();
    this.small = SmallRecorder.start(this.stream);
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    this.ctx = new Ctx();
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.processor = this.ctx.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);
      for (let i = 0; i < copy.length; i++) {
        const a = Math.abs(copy[i]);
        if (a > this.peak) this.peak = a;
      }
      this.chunks.push(copy);
    };
    this.source.connect(this.processor);
    this.processor.connect(this.ctx.destination);
    this.startedAt = performance.now();
  }

  /** Stop capture, release the mic, and return the encoded recording. */
  async stop({ compact = false } = {}): Promise<Recording> {
    const durationMs = performance.now() - this.startedAt;
    const inputRate = this.ctx?.sampleRate ?? 48000;

    this.processor?.disconnect();
    this.source?.disconnect();
    const small = (await this.small?.finish()) ?? null;
    this.small = null;
    if (this.stream) releaseMic(this.stream);
    if (this.ctx && this.ctx.state !== "closed") void this.ctx.close();

    const merged = mergeChunks(this.chunks);
    const resampled = downsample(merged, inputRate, TARGET_SAMPLE_RATE);
    const wavBuffer = (compact ? encodeMuLawWav : encodeWav)(resampled, TARGET_SAMPLE_RATE);
    const wav = new Blob([wavBuffer], { type: "audio/wav" });

    this.ctx = null;
    this.source = null;
    this.processor = null;
    this.chunks = [];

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
