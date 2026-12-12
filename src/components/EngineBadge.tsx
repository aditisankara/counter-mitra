export type EngineKind = "api" | "device" | "off";

const LABEL: Record<EngineKind, string> = { api: "API", device: "Device", off: "Off" };

/**
 * Shows, at a glance, what is doing the work: the cloud API (Sarvam) or the
 * device itself, for speech to text (STT) and for the spoken reply (TTS).
 */
export default function EngineBadge({ stt, tts }: { stt: EngineKind | null; tts: EngineKind | null }) {
  return (
    <p className="engine-badge">
      {([["STT", stt], ["TTS", tts]] as const).map(([name, kind]) => (
        <span key={name}>
          <i className={kind === "api" ? "api" : ""} />
          {name} <b>{kind ? LABEL[kind] : "…"}</b>
        </span>
      ))}
    </p>
  );
}
