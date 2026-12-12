// Sarvam cloud TTS: a real regional voice for the spoken reply, via the backend
// proxy (/api/tts holds the key). Falls back to the device voice when it's off,
// offline, or playback is blocked.

import { fetchEngines } from "./engines";

let current: HTMLAudioElement | null = null;
let latest = 0;

export function stopTts(): void {
  latest++;
  if (current) {
    current.pause();
    current = null;
  }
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

async function voiceClip(text: string, language: string, baseUrl: string): Promise<string | null> {
  const key = `/voice/${language}/${encodeURIComponent(text)}`;
  const inMemory = clips.get(key);
  if (inMemory) return inMemory;
  const store = typeof caches === "undefined" ? null : await caches.open(CLIP_CACHE).catch(() => null);
  const saved = await (await store?.match(key))?.text();
  if (saved) { clips.set(key, saved); return saved; }

  const res = await fetch(`${baseUrl}/api/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language }),
  });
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

/**
 * Speak `text` in `language` (BCP-47, e.g. "kn-IN") via Sarvam. Resolves true if
 * audio actually started playing, false if it failed (caller then uses device TTS).
 */
export async function speakSarvam(
  text: string,
  language: string,
  baseUrl = "",
): Promise<boolean> {
  try {
    const request = ++latest;
    const url = await voiceClip(text, language, baseUrl);
    if (!url) return false;
    // Something newer was said, or it was cancelled, while this was loading.
    if (request !== latest) return true;
    stopTts();
    const audio = new Audio(url);
    current = audio;
    await audio.play(); // rejects if autoplay is blocked
    return true;
  } catch {
    return false;
  }
}
