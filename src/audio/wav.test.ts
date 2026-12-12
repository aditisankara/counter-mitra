import { describe, expect, it } from "vitest";
import { arrayBufferToBase64, downsample, encodeMuLawWav, encodeWav, muLaw } from "./wav";

describe("downsample", () => {
  it("returns input unchanged when target >= input rate", () => {
    const input = new Float32Array([0, 0.5, -0.5, 1]);
    expect(downsample(input, 16000, 16000)).toBe(input);
    expect(downsample(input, 8000, 16000)).toBe(input);
  });

  it("halves the length when halving the rate", () => {
    const input = new Float32Array(100).fill(0.25);
    const out = downsample(input, 32000, 16000);
    expect(out.length).toBe(50);
    expect(out[0]).toBeCloseTo(0.25, 5);
  });
});

describe("encodeWav", () => {
  it("writes a valid 44-byte header with RIFF/WAVE markers", () => {
    const samples = new Float32Array([0, 1, -1, 0.5]);
    const buf = encodeWav(samples, 16000);
    const view = new DataView(buf);
    const str = (o: number, n: number) =>
      String.fromCharCode(...new Uint8Array(buf, o, n));
    expect(str(0, 4)).toBe("RIFF");
    expect(str(8, 4)).toBe("WAVE");
    expect(str(36, 4)).toBe("data");
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16000); // sample rate
    expect(view.getUint16(34, true)).toBe(16); // bits per sample
    expect(buf.byteLength).toBe(44 + samples.length * 2);
  });

  it("clamps samples and converts to int16", () => {
    const buf = encodeWav(new Float32Array([2, -2]), 16000); // out of range
    const view = new DataView(buf);
    expect(view.getInt16(44, true)).toBe(0x7fff); // +full scale
    expect(view.getInt16(46, true)).toBe(-0x8000); // -full scale
  });
});

describe("arrayBufferToBase64", () => {
  it("round-trips bytes", () => {
    const bytes = new Uint8Array([72, 105]); // "Hi"
    const b64 = arrayBufferToBase64(bytes.buffer);
    expect(b64).toBe("SGk=");
  });
});

describe("encodeMuLawWav", () => {
  it("matches the G.711 reference values", () => {
    expect([0, 1000, -1000, 32767, -32768].map(muLaw)).toEqual([0xff, 0xce, 0x4e, 0x80, 0x00]);
  });
  it("is about half the size, with a correct header and even length", () => {
    const samples = new Float32Array(1601).fill(0.2);
    const buf = encodeMuLawWav(samples);
    const view = new DataView(buf);
    expect(buf.byteLength % 2).toBe(0);
    expect(view.getUint32(4, true)).toBe(buf.byteLength - 8);
    expect(view.getUint16(20, true)).toBe(7);
    expect(view.getUint32(54, true)).toBe(1601);
    expect(buf.byteLength).toBeLessThan(encodeWav(samples).byteLength * 0.52);
  });
});
