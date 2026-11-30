// Short non-speech tones so state is signalled by SOUND as well as colour + icon
// (helpers who don't read rely on these). Uses WebAudio; silent if unavailable.

let ctx: AudioContext | null = null;

function ensureCtx(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function beep(freq: number, ms: number, type: OscillatorType = "sine"): void {
  const ac = ensureCtx();
  if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.value = freq;
  o.connect(g);
  g.connect(ac.destination);
  const t = ac.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
  o.start(t);
  o.stop(t + ms / 1000);
}

export const sounds = {
  listen: () => beep(880, 90),
  answer: () => beep(660, 150),
  multiple: () => beep(560, 120, "triangle"),
  unknown: () => beep(200, 240, "square"),
  silence: () => beep(330, 160, "triangle"),
};
