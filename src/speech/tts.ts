// Sarvam cloud TTS: a real regional voice for the spoken reply, via the backend
// proxy (/api/tts holds the key). Falls back to the device voice when it's off,
// offline, or playback is blocked.

import { note } from "../diary/diary";
import { coolMic, warmMic } from "../audio/recorder";
import { arrayBufferToBase64, encodeWav } from "../audio/wav";
import { recorded, type HowRecorded } from "../offline/voice";
import { fetchEngines, noteServer, paidHeaders, retryAfterOf, speechServiceResting } from "./engines";

// Phones (iPhones above all) only let a page make sound from a player the person
// has touched into life, and a reply is ready a second after the finger lifts. So
// one player is started silently on the first touch, then reused for every reply.
let player: HTMLAudioElement | null = null;
let latest = 0;

const TOUCHES = ["pointerup", "touchend", "click"] as const;

function unlock(): void {
  player ??= new Audio();
  if (!player.paused) return;
  player.src = `data:audio/wav;base64,${arrayBufferToBase64(encodeWav(new Float32Array(800)))}`;
  player.play().then(
    () => TOUCHES.forEach((t) => document.removeEventListener(t, unlock, true)),
    () => undefined, // not a touch the browser accepts: the next one tries again
  );
}

/** Call once, early. */
export function unlockVoiceOnTouch(): void {
  TOUCHES.forEach((t) => document.addEventListener(t, unlock, true));
}

export function stopTts(): void {
  latest++;
  player?.pause();
}

/** Is Sarvam TTS configured on the backend? */
export async function ttsAvailable(baseUrl = ""): Promise<boolean> {
  return Boolean((await fetchEngines(baseUrl))?.tts?.configured);
}

// The same few replies are spoken all day, so keep recent audio on the phone.
// The text carries the price, so a changed price never plays an old recording.
const CLIP_CACHE = "counter-mitra-voice-v1";
const MAX_CLIPS = 300;
const clips = new Map<string, string>();

const clipKey = (text: string, language: string) => `/voice/${language}/${encodeURIComponent(text)}`;
const clipStore = async () => (typeof caches === "undefined" ? null : caches.open(CLIP_CACHE).catch(() => null));

async function savedClip(text: string, language: string): Promise<string | null> {
  const key = clipKey(text, language);
  const inMemory = clips.get(key);
  if (inMemory) return inMemory;
  const saved = await (await (await clipStore())?.match(key))?.text();
  if (saved) clips.set(key, saved);
  return saved ?? null;
}

/** Fetch Sarvam's version for next time, without making anyone wait now. */
export function saveVoiceForLater(text: string, language: string, baseUrl = ""): void {
  void voiceClip(text, language, baseUrl, 15_000).catch(() => undefined);
}

async function voiceClip(text: string, language: string, baseUrl: string, waitMs: number): Promise<string | null> {
  const saved = await savedClip(text, language);
  if (saved) return saved;
  if (speechServiceResting()) return null; // the phone's own voice speaks instead
  const key = clipKey(text, language);
  const store = await clipStore();

  const t = performance.now();
  const res = await fetch(`${baseUrl}/api/tts`, {
    method: "POST",
    headers: paidHeaders(),
    body: JSON.stringify({ text, language }),
    signal: AbortSignal.timeout(waitMs),
  });
  noteServer(true, res.status, retryAfterOf(res));
  note("api tts", { status: res.status, ms: performance.now() - t });
  if (!res.ok) return null;
  const data = (await res.json()) as { audio?: string; format?: string };
  if (!data.audio) return null;
  const url = `data:audio/${data.format === "mp3" ? "mpeg" : "wav"};base64,${data.audio}`;
  clips.set(key, url);
  if (store) {
    void (async () => {
      await store.put(key, new Response(url));
      const keys = await store.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_CLIPS)).map((k) => store.delete(k)));
    })().catch(() => undefined);
  }
  return url;
}

let playing: string | null = null;

async function play(url: string): Promise<void> {
  stopTts();
  if (playing?.startsWith("blob:")) URL.revokeObjectURL(playing);
  playing = url;
  player ??= new Audio();
  coolMic();
  player.onended = warmMic; // ready for the next question
  player.src = url;
  // Rejects if autoplay is blocked.
  await player.play().catch((error) => { note("sound NOT PLAYED", { error }); throw error; });
}

/** Speak `text` if Sarvam has said exactly this before. */
export async function speakSaved(text: string, language: string): Promise<boolean> {
  try {
    const request = ++latest;
    const url = await savedClip(text, language);
    if (!url) return false;
    if (request === latest) await play(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Speak `text` from the recordings that ship with the app: no internet, no key.
 * Resolves false if they cannot say it.
 */
export async function speakRecorded(text: string, language: string, how: HowRecorded): Promise<boolean> {
  try {
    const request = ++latest;
    const sound = await recorded(text, language, how);
    if (!sound) return false;
    if (request !== latest) return true;
    await play(URL.createObjectURL(sound));
    return true;
  } catch {
    return false;
  }
}

/**
 * Speak `text` in `language` (BCP-47, e.g. "kn-IN") via Sarvam. Resolves true if
 * audio actually started playing, false if it failed (caller then uses device TTS).
 */
export async function speakSarvam(
  text: string,
  language: string,
  baseUrl = "",
  waitMs = 15_000,
): Promise<boolean> {
  try {
    const request = ++latest;
    const url = await voiceClip(text, language, baseUrl, waitMs);
    if (!url) return false;
    // Something newer was said, or it was cancelled, while this was loading.
    if (request !== latest) return true;
    await play(url);
    return true;
  } catch {
    return false;
  }
}
