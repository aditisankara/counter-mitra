import { useLayoutEffect, useState } from "react";
import { captionFor } from "./captions";
import type { TourIcon } from "./steps";
import type { TourApi } from "./useTour";

// A dim backdrop + a spotlight cut-out over the current target, plus a caption
// card (icon + one line + progress dots + Next/Skip). The overlay never traps
// the user: the root is pointer-events:none, so only the caption's own buttons
// are clickable and the real UI underneath (e.g. the hold button on the live
// step) keeps working. Captions are spoken by useTour; the text here is the
// always-on offline fallback.

const PAD = 10; // spotlight padding around the target, px
const SCRIM = "rgba(35, 20, 15, 0.78)";

type Rect = { top: number; left: number; width: number; height: number; round: boolean };

function Icon({ name }: { name: TourIcon }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "mic":
      return (<svg {...common}><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0" /><path d="M12 17v4" /></svg>);
    case "hand":
      return (<svg {...common}><path d="M8 11V5a2 2 0 0 1 4 0v6" /><path d="M12 11V4a2 2 0 0 1 4 0v7" /><path d="M16 11V6a2 2 0 0 1 4 0v9a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.6L4 15a2 2 0 0 1 3.3-2.2L8 13" /></svg>);
    case "rupee":
      return (<svg {...common}><path d="M7 5h10M7 9h10M15 5c0 4-3 6-7 6l6 8" /></svg>);
    case "grid":
      return (<svg {...common}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>);
    case "lock":
      return (<svg {...common}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>);
    case "check":
      return (<svg {...common}><path d="M20 6 9 17l-5-5" /></svg>);
  }
}

export default function Tour({ api }: { api: TourApi }) {
  const { step, index, total, lang } = api;
  const [rect, setRect] = useState<Rect | null>(null);

  // Measure the current target. Re-measure on step change, resize and scroll.
  useLayoutEffect(() => {
    if (!step) return;
    if (!step.target) {
      setRect(null);
      return;
    }
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height, round: getComputedStyle(el).borderTopLeftRadius === "50%" });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    const t = window.setTimeout(measure, 60); // after any layout settle
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.clearTimeout(t);
    };
  }, [step]);

  if (!step) return null;

  const cap = captionFor(lang, step.caption);
  const isLast = index + 1 >= total;

  // Place the caption clear of the spotlight: at the bottom unless the target is
  // in the lower half of the screen (then at the top, below the app nav).
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const atTop = rect ? rect.top + rect.height / 2 > vh * 0.5 : false;
  const captionPos: React.CSSProperties = rect
    ? atTop
      ? { top: 64, left: 16, right: 16 }
      : { bottom: 24, left: 16, right: 16 }
    : { top: "50%", left: 16, right: 16, transform: "translateY(-50%)" };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Walk-through"
      style={{ position: "fixed", inset: 0, zIndex: 1000, pointerEvents: "none" }}
    >
      {/* Scrim + spotlight */}
      {rect ? (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            borderRadius: rect.round ? "50%" : 20,
            boxShadow: `0 0 0 9999px ${SCRIM}`,
            outline: "3px solid var(--accent)",
            outlineOffset: 2,
            transition: "all .18s ease",
          }}
        />
      ) : (
        <div aria-hidden="true" style={{ position: "fixed", inset: 0, background: SCRIM }} />
      )}

      {/* Caption card */}
      <div
        style={{
          position: "fixed",
          ...captionPos,
          pointerEvents: "auto",
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 18,
          padding: 18,
          boxShadow: "0 18px 40px rgba(35,20,15,.35)",
          maxWidth: 520,
          margin: "0 auto",
          color: "var(--ink)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <span
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: "var(--accent)",
              color: "var(--accent-ink)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flex: "none",
            }}
          >
            <Icon name={step.icon} />
          </span>
          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>
            Step {index + 1} of {total}
          </span>
        </div>

        <div style={{ fontSize: 19, fontWeight: 600, lineHeight: 1.35 }}>{cap.line}</div>

        {cap.example && (
          <div
            style={{
              display: "inline-block",
              marginTop: 10,
              background: "var(--accent)",
              color: "var(--accent-ink)",
              fontWeight: 700,
              padding: "7px 13px",
              borderRadius: 999,
              fontSize: 16,
            }}
          >
            “{cap.example}”
          </div>
        )}

        {step.live && (
          <div style={{ marginTop: 10, fontSize: 13, color: "var(--muted)" }}>
            Listening for your price… this moves on by itself when it answers.
          </div>
        )}

        {/* Progress dots */}
        <div style={{ display: "flex", gap: 6, margin: "14px 0 4px" }} aria-hidden="true">
          {Array.from({ length: total }).map((_, i) => (
            <span
              key={i}
              style={{
                width: i === index ? 22 : 7,
                height: 7,
                borderRadius: 999,
                background: i === index ? "var(--accent)" : "var(--line)",
                transition: "width .18s ease",
              }}
            />
          ))}
        </div>

        {/* Controls */}
        <div style={{ display: "flex", gap: 12, marginTop: 14 }}>
          {!isLast && (
            <button
              onClick={api.skip}
              style={{
                flex: "none",
                padding: "0 18px",
                height: 52,
                borderRadius: 14,
                border: "1px solid var(--line)",
                background: "transparent",
                color: "var(--muted)",
                fontSize: 16,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Skip
            </button>
          )}
          <button
            onClick={api.next}
            style={{
              flex: 1,
              height: 52,
              borderRadius: 14,
              border: "none",
              background: "var(--accent)",
              color: "var(--accent-ink)",
              fontSize: 18,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {isLast ? "Start using it" : step.live ? "Skip this try" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
