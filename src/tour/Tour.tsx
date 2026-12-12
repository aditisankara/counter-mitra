import { useLayoutEffect, useState } from "react";
import { captionFor, TOUR_LANGS, TOUR_UI } from "./captions";
import type { TourApi } from "./useTour";

// A dim backdrop + a spotlight cut-out over the current target, plus a caption
// card (progress dots + language + one line + Next/Skip). The overlay never traps
// the user: the root is pointer-events:none, so only the caption's own buttons
// are clickable and the real UI underneath (e.g. the hold button on the live
// step) keeps working. Captions are spoken by useTour; the text here is the
// always-on offline fallback.

const PAD = 10; // spotlight padding around the target, px
const SCRIM = "rgba(35, 20, 15, 0.78)";

type Rect = { top: number; left: number; width: number; height: number; round: boolean };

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
  const ui = TOUR_UI[lang];
  const isLast = index + 1 >= total;

  // Place the caption clear of the spotlight: at the bottom unless the target is
  // in the lower half of the screen (then at the top, clear of it).
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const atTop = rect ? rect.top + rect.height / 2 > vh * 0.5 : false;
  const captionPos: React.CSSProperties = rect
    ? atTop
      ? { top: "calc(12px + env(safe-area-inset-top))", left: 16, right: 16 }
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
        lang={lang}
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
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <div className="tour-dots" aria-hidden="true">
            {Array.from({ length: total }).map((_, i) => <span key={i} className={i === index ? "on" : ""} />)}
          </div>
          {!step.pickLanguage && (
            <div className="tour-langs" role="group" aria-label="Language">
              {TOUR_LANGS.map((l) => (
                <button key={l} lang={l} aria-pressed={l === lang} onClick={() => api.setLanguage(l)}>{TOUR_UI[l].name}</button>
              ))}
            </div>
          )}
        </div>

        <div style={{ fontSize: 19, fontWeight: 600, lineHeight: 1.45 }}>
          {step.pickLanguage
            ? TOUR_LANGS.map((l) => <div key={l} lang={l}>{captionFor(l, step.caption).line}</div>)
            : cap.line}
        </div>

        {step.pickLanguage && (
          <div className="tour-pick">
            {TOUR_LANGS.map((l) => (
              <button key={l} lang={l} onClick={() => { api.setLanguage(l); api.next(); }}>{TOUR_UI[l].name}</button>
            ))}
          </div>
        )}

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
              {ui.skip}
            </button>
          )}
          {!step.pickLanguage && (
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
              {isLast ? ui.start : ui.next}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
