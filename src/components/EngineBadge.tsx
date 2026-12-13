export type EngineKind = "api" | "device" | "off";
export type PlannerKind = "ai" | "rules" | "hybrid" | "fallback";

const LABEL: Record<EngineKind, string> = { api: "API", device: "Device", off: "Off" };
const PLANNER_LABEL: Record<PlannerKind, string> = { ai: "AI", rules: "Rules", hybrid: "Hybrid", fallback: "Fallback" };

/**
 * Shows, at a glance, what is doing the work: the cloud API (Sarvam) or the
 * device itself, for speech to text (STT) and for the spoken reply (TTS).
 */
export default function EngineBadge({ stt, tts, planner }: { stt: EngineKind | null; tts: EngineKind | null; planner?: PlannerKind | null }) {
  return (
    <p className="engine-badge">
      {([["STT", stt], ["TTS", tts]] as const).map(([name, kind]) => (
        <span key={name}>
          <i className={kind === "api" ? "api" : ""} />
          {name} <b>{kind ? LABEL[kind] : "…"}</b>
        </span>
      ))}
      {planner !== undefined && (
        <span title={planner === "ai" ? "The AI selected a read-only typed tool; execution and rendering stayed deterministic" : planner === "hybrid" ? "Local fallback selected the tool and AI explained why data was unavailable" : planner === "fallback" ? "The AI was unavailable or unusable, so local rules completed the request" : "Deterministic local rules handled this protected operation"}>
          <i className={planner === "ai" ? "api" : planner === "hybrid" ? "hybrid" : planner === "fallback" ? "fallback" : ""} />
          THINK <b>{planner ? PLANNER_LABEL[planner] : "…"}</b>
        </span>
      )}
    </p>
  );
}
