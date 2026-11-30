import {
  TARGET_SAMPLE_RATE,
  arrayBufferToBase64,
  downsample,
  encodeWav,
} from "./wav";

export interface Recording {
  /** Complete 16kHz mono 16-bit WAV. */
  wav: Blob;
  /** Base64 of the WAV bytes, ready for the Wispr proxy. */
  base64: string;
  /** Recorded length in ms. */
  durationMs: number;
  /** Peak absolute amplitude 0..1 — used to detect silence. */
  peak: number;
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
  private startedAt = 0;
  private peak = 0;

  async start(): Promise<void> {
    this.chunks = [];
    this.peak = 0;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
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
  async stop(): Promise<Recording> {
    const durationMs = performance.now() - this.startedAt;
    const inputRate = this.ctx?.sampleRate ?? 48000;

    this.processor?.disconnect();
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    if (this.ctx && this.ctx.state !== "closed") await this.ctx.close();

    const merged = mergeChunks(this.chunks);
    const resampled = downsample(merged, inputRate, TARGET_SAMPLE_RATE);
    const wavBuffer = encodeWav(resampled, TARGET_SAMPLE_RATE);
    const wav = new Blob([wavBuffer], { type: "audio/wav" });

    this.ctx = null;
    this.source = null;
    this.processor = null;
    this.chunks = [];

    return {
      wav,
      base64: arrayBufferToBase64(wavBuffer),
      durationMs,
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
