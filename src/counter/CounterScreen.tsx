import { useEffect, useState } from "react";
import type { Item } from "../db/types";
import { useCounter, type Phase } from "./useCounter";
import { useWakeLock } from "./useWakeLock";
import { sounds } from "./sounds";
import TapGrid from "./TapGrid";
import SetupCheck from "./SetupCheck";
import { Tour, useTour, counterTour } from "../tour";

type View = "counter" | "grid" | "setup";

const STATE: Record<Phase, { cls: string; icon: string; label: string }> = {
  idle: { cls: "s-idle", icon: "🎤", label: "Hold & speak" },
  listening: { cls: "s-listen", icon: "🎤", label: "Listening…" },
  thinking: { cls: "s-think", icon: "…", label: "…" },
  answered: { cls: "s-answer", icon: "✓", label: "" },
  multiple: { cls: "s-multiple", icon: "?", label: "Which one?" },
  suggest: { cls: "s-multiple", icon: "🤖", label: "Did you mean…?" },
  unknown: { cls: "s-unknown", icon: "✋", label: "Ask the owner" },
  silence: { cls: "s-silence", icon: "↻", label: "Say it again" },
  error: { cls: "s-error", icon: "!", label: "Try again" },
};

export default function CounterScreen() {
  const c = useCounter();
  const [view, setView] = useState<View>("counter");
  useWakeLock(view === "counter");

  // First-run walk-through for the helper. Auto-starts once the list is seeded;
  // its live step auto-advances when the counter answers (phase "answered").
  const tour = useTour({
    steps: counterTour,
    seenKey: "tourSeenAt",
    autoStart: c.ready && c.items.length > 0,
    phase: c.phase,
  });

  // State-change SOUND (pairs with colour + icon; never text alone).
  useEffect(() => {
    const map: Partial<Record<Phase, () => void>> = {
      listening: sounds.listen,
      answered: sounds.answer,
      multiple: sounds.multiple,
      suggest: sounds.multiple,
      unknown: sounds.unknown,
      silence: sounds.silence,
    };
    map[c.phase]?.();
  }, [c.phase]);

  if (view === "grid") {
    return (
      <TapGrid
        items={c.items}
        onTap={(it) => {
          void c.tap(it);
          setView("counter");
        }}
        onBack={() => setView("counter")}
      />
    );
  }
  if (view === "setup") return <SetupCheck onBack={() => setView("counter")} />;

  const st = STATE[c.phase];
  const a = c.answer;

  return (
    <div className="counter">
      {!c.online && (
        <div className="offline-banner">
          ⚠ No internet — voice is off. Use the tap grid.
        </div>
      )}

      <div className={`display ${st.cls}`} data-tour="price">
        {c.phase === "answered" && a?.item ? (
          <AnswerView
            name={a.displayName ?? a.item.name}
            price={a.priceRupees ?? 0}
            qty={a.quantityLabel}
            unit={a.item.baseUnit}
          />
        ) : c.phase === "suggest" && a?.item ? (
          <div className="suggest">
            <div className="suggest-q">
              <span className="big-icon">🤖</span> Did you mean
            </div>
            <div className="suggest-item">{a.displayName ?? a.item.name}?</div>
            <div className="suggest-price muted">
              ₹{a.priceRupees} {a.quantityLabel ? `for ${a.quantityLabel}` : `per ${a.item.baseUnit}`}
            </div>
            <div className="confirm-actions">
              <button className="secondary big-action" onClick={() => void c.confirmSuggestion()}>✓ Yes</button>
              <button className="big-action" onClick={() => void c.rejectSuggestion()}>✗ No</button>
            </div>
          </div>
        ) : c.phase === "multiple" ? (
          <div className="variants">
            <div className="variant-title">
              <span className="big-icon">{st.icon}</span> {st.label}
            </div>
            <div className="variant-grid">
              {c.candidates.map((it: Item) => (
                <button key={it.id} className="variant-btn" onClick={() => void c.pick(it)}>
                  <span>{it.name}</span>
                  <span className="v-price">₹{Math.round(it.pricePerUnit)}/{it.baseUnit}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="status">
            <span className="big-icon">{st.icon}</span>
            <span className="status-label">
              {c.phase === "unknown" && a ? a.phrase : st.label}
            </span>
          </div>
        )}
      </div>

      <button
        data-tour="hold"
        className={`hold-btn ${st.cls}`}
        disabled={!c.ready || !c.online || c.phase === "thinking"}
        onPointerDown={() => void c.start()}
        onPointerUp={() => void c.stop()}
        onPointerLeave={() => c.phase === "listening" && void c.stop()}
      >
        <span className="hold-icon">{c.phase === "listening" ? "●" : "🎤"}</span>
        <span className="hold-label">
          {!c.ready
            ? "Loading…"
            : !c.online
              ? "No internet"
              : c.phase === "listening"
                ? "Release to ask"
                : "Hold & speak"}
        </span>
      </button>

      <div className="counter-foot">
        <button data-tour="tapgrid" onClick={() => setView("grid")}>▦ Tap grid</button>
        <button onClick={tour.replay}>❔ Show me how</button>
        <span className="engine muted">{c.engineLabel}</span>
        <button onClick={() => setView("setup")}>⚙ Setup</button>
      </div>

      <Tour api={tour} />
    </div>
  );
}

function AnswerView({
  name, price, qty, unit,
}: {
  name: string;
  price: number;
  qty: string | null;
  unit: string;
}) {
  return (
    <div className="answer">
      <div className="answer-item">{name}</div>
      <div className="answer-price">₹{price}</div>
      <div className="answer-qty muted">{qty ? `for ${qty}` : `per ${unit}`}</div>
    </div>
  );
}
