// Pure audio helpers: downsample Float32 PCM and encode a 16kHz mono 16-bit WAV.
// Kept free of browser APIs so they can be unit-tested in Node.

export const TARGET_SAMPLE_RATE = 16000;

/**
 * Linear-interpolation downsample of mono Float32 samples to `targetRate`.
 * If the source rate is already <= target, returns the input unchanged.
 */
export function downsample(
  input: Float32Array,
  inputRate: number,
  targetRate = TARGET_SAMPLE_RATE,
): Float32Array {
  if (targetRate >= inputRate) return input;
  const ratio = inputRate / targetRate;
  const outLength = Math.floor(input.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const i0 = Math.floor(srcPos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const frac = srcPos - i0;
    out[i] = input[i0] * (1 - frac) + input[i1] * frac;
  }
  return out;
}

/** Clamp a float sample to [-1, 1] and convert to signed 16-bit. */
function floatToInt16(sample: number): number {
  const s = Math.max(-1, Math.min(1, sample));
  return s < 0 ? s * 0x8000 : s * 0x7fff;
}

/**
 * Encode mono Float32 samples as a 16-bit PCM WAV at `sampleRate`.
 * Returns an ArrayBuffer containing a complete WAV file (44-byte header + data).
 */
export function encodeWav(
  samples: Float32Array,
  sampleRate = TARGET_SAMPLE_RATE,
): ArrayBuffer {
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 8 * bytesPerSample, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    view.setInt16(offset, floatToInt16(samples[i]), true);
  }
  return buffer;
}

/** One 16-bit sample as 8-bit G.711 mu-law, the format phone calls use. */
export function muLaw(sample: number): number {
  const sign = sample < 0 ? 0x80 : 0;
  const s = Math.min(32635, Math.abs(sample)) + 132;
  let exponent = 7;
  for (let mask = 0x4000; exponent > 0 && !(s & mask); mask >>= 1) exponent--;
  return ~(sign | (exponent << 4) | ((s >> (exponent + 3)) & 0x0f)) & 0xff;
}

/** Like encodeWav but mu-law: half the bytes to upload, same clarity for speech. */
export function encodeMuLawWav(samples: Float32Array, sampleRate = TARGET_SAMPLE_RATE): ArrayBuffer {
  const size = samples.length;
  const pad = size & 1; // RIFF chunks have an even length
  const buffer = new ArrayBuffer(58 + size + pad);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 50 + size + pad, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 18, true);
  view.setUint16(20, 7, true); // mu-law
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  view.setUint16(36, 0, true);
  writeStr(38, "fact");
  view.setUint32(42, 4, true);
  view.setUint32(46, size, true);
  writeStr(50, "data");
  view.setUint32(54, size, true);
  for (let i = 0; i < size; i++) view.setUint8(58 + i, muLaw(Math.trunc(floatToInt16(samples[i]))));
  return buffer;
}

/** Base64-encode an ArrayBuffer (works in browser and Node). */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (typeof btoa === "function") {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  // Node fallback (tests) — accessed via globalThis to avoid needing node types here.
  const g = globalThis as unknown as {
    Buffer?: { from(b: Uint8Array): { toString(enc: string): string } };
  };
  if (g.Buffer) return g.Buffer.from(bytes).toString("base64");
  throw new Error("No base64 encoder available (no btoa, no Buffer).");
}
