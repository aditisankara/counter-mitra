// Sarvam cloud TTS: a real regional voice for the spoken reply, via the backend
// proxy (/api/tts holds the key). Falls back to the device voice when it's off,
// offline, or playback is blocked.

let current: HTMLAudioElement | null = null;

export function stopTts(): void {
  if (current) {
    current.pause();
    current = null;
  }
}

/** Is Sarvam TTS configured on the backend? */
export async function ttsAvailable(baseUrl = ""): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    if (!res.ok) return false;
    const data = (await res.json()) as { engines?: { tts?: { configured?: boolean } } };
    return Boolean(data.engines?.tts?.configured);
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
): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { audio?: string };
    if (!data.audio) return false;
    stopTts();
    const audio = new Audio(`data:audio/wav;base64,${data.audio}`);
    current = audio;
    await audio.play(); // rejects if autoplay is blocked
    return true;
  } catch {
    return false;
  }
}
