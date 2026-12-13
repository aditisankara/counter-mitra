import { useEffect, useState } from "react";
import EngineBadge from "../components/EngineBadge";
import Icon from "../components/Icon";
import ItemPrice from "../items/ItemPrice";
import { rupees } from "../items/search";
import { deviceId, setSharing, sharing } from "../diary/diary";
import { earsProblem, watchEars, type EarsState } from "../offline/ears";
import { Tour, useTour, counterTour } from "../tour";
import SetupCheck from "./SetupCheck";
import { sounds } from "./sounds";
import TapGrid from "./TapGrid";
import { useCounter, type CounterApi, type Phase } from "./useCounter";
import { useWakeLock } from "./useWakeLock";

type View = "counter" | "grid" | "setup";

/**
 * The helper's screen: one round button, one small display above it, and three
 * quiet links below. Everything that isn't asking a price lives behind a link.
 */
export default function CounterScreen() {
  const c = useCounter();
  const [view, setView] = useState<View>("counter");
  const [moreOpen, setMoreOpen] = useState(false);
  useWakeLock(view === "counter");

  // First-run walk-through for the helper. Auto-starts once the list is seeded;
  // its live step auto-advances when the counter answers (phase "answered").
  const tour = useTour({
    steps: counterTour,
    seenKey: "tourSeenAt",
    autoStart: c.ready && c.items.length > 0,
    phase: c.phase,
  });

  // State-change SOUND (pairs with colour + words; never colour alone).
  useEffect(() => {
    const map: Partial<Record<Phase, () => void>> = {
      listening: sounds.listen,
      answered: sounds.answer,
      multiple: sounds.multiple,
      suggest: sounds.multiple,
      unknown: sounds.unknown,
      silence: sounds.silence,
    };
    // A price the owner has not checked sounds different from a checked one.
    if (c.phase === "answered" && c.answer?.unchecked) sounds.unchecked();
    else map[c.phase]?.();
  }, [c.phase, c.answer]);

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

  const listening = c.phase === "listening";
  const choosing = c.phase === "multiple" || c.phase === "suggest";
  const micClass = `mic${choosing ? " small" : ""}${listening ? " live" : ""}${c.phase === "opening" ? " opening" : ""}${c.phase === "thinking" ? " busy" : ""}`;

  return (
    <div className="counter">
      <header className="counter-head">
        <h1>Counter</h1>
        <EngineBadge stt={c.stt} tts={c.tts} />
      </header>

      <div className={`display${choosing ? " tall" : ""}`} data-tour="price" aria-live="polite">
        <Display c={c} />
      </div>

      <div className="mic-zone">
        {c.canAsk || listening ? (
          <button
            data-tour="hold"
            className={micClass}
            aria-label={listening ? "Listening. Release to ask" : "Hold and speak"}
            disabled={!c.ready || c.phase === "thinking"}
            onPointerDown={(e) => {
              // Capture, so the release still counts if the layout shifts mid-press.
              e.currentTarget.setPointerCapture(e.pointerId);
              void c.start();
            }}
            onPointerUp={() => void c.stop()}
            onPointerCancel={() => void c.stop()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <Icon name="mic" />
          </button>
        ) : (
          // No connection, and offline voice is not saved yet: the same button opens the list.
          <button data-tour="hold" className="mic offline" aria-label="Pick an item from the list" onClick={() => setView("grid")}>
            <Icon name="list" />
          </button>
        )}
      </div>

      <nav className="counter-foot">
        <button data-tour="tapgrid" onClick={() => setView("grid")}><Icon name="list" />Items</button>
        <a href="#owner" data-tour="owner"><Icon name="lock" />Owner</a>
        <button aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}><Icon name="more" />More</button>
      </nav>

      {moreOpen && (
        <MoreSheet
          onClose={() => setMoreOpen(false)}
          onTour={() => { setMoreOpen(false); tour.replay(); }}
          onSetup={() => { setMoreOpen(false); setView("setup"); }}
        />
      )}
      <Tour api={tour} />
    </div>
  );
}

function Display({ c }: { c: CounterApi }) {
  const a = c.answer;
  if (c.phase === "answered" && a?.item) {
    return (
      <>
        <p className="d-item">{a.displayName ?? a.item.name}</p>
        <p className={`d-price${a.unchecked ? " unchecked" : ""}`} data-testid="counter-price">{rupees(a.priceRupees ?? 0)}</p>
        <p className="d-note">{a.quantityLabel ?? `per ${a.item.baseUnit}`}</p>
        {a.unchecked && <p className="d-unchecked" data-testid="counter-price-unchecked"><b aria-hidden="true">?</b>{a.unchecked}</p>}
      </>
    );
  }
  if (c.phase === "suggest" && a?.item) {
    return (
      <>
        <p className="d-note">Did you mean</p>
        <p className="d-item">{a.displayName ?? a.item.name}?</p>
        <div className="actions">
          <button className="primary" onClick={() => void c.confirmSuggestion()}>Yes</button>
          <button onClick={() => void c.rejectSuggestion()}>No</button>
        </div>
      </>
    );
  }
  if (c.phase === "multiple") {
    return (
      <>
        <p className="d-item">{c.unsure ? "Did you mean one of these?" : "Which one?"}</p>
        <div className="item-list">
          {c.candidates.map((it) => (
            <button key={it.id} className="item-row" onClick={() => void c.pick(it)}>
              <span className="item-name">{it.name}</span>
              {!c.unsure && <ItemPrice item={it} />}
            </button>
          ))}
        </div>
        {c.unsure && <div className="actions"><button onClick={() => void c.rejectSuggestion()}>None of these</button></div>}
      </>
    );
  }
  if (c.phase === "opening") return <p className="d-hint">Wait, opening the mic…</p>;
  if (c.phase === "listening") return <p className="d-hint strong">Listening…</p>;
  if (c.phase === "thinking") return <p className="d-hint">Finding the price…</p>;
  if (c.phase === "unknown") {
    const spoken = a?.phrase;
    const translated = spoken && /[^\u0000-ɏ -⁯]/.test(spoken);
    return <Notice title={spoken ?? "Ask the owner"} note={translated ? "Ask the owner" : undefined} />;
  }
  if (!c.canAsk) return <Notice title="No internet" note={c.gettingReady ? "Voice will be ready in a few seconds" : "Pick the item instead"} />;
  if (c.phase === "silence") return <Notice title="Say it again" note="Nothing was heard" />;
  if (c.phase === "error") {
    return /NotAllowed|Permission/i.test(c.errorText ?? "")
      ? <Notice title="Microphone is blocked" note="Allow it in your browser settings" />
      : <Notice title="Voice isn’t working right now" note={c.gettingReady ? "It will be ready shortly. Pick the item instead" : "Pick the item instead, or hold and try again"} />;
  }
  return <p className="d-hint">{c.ready ? "Hold and ask a price" : "Loading…"}</p>;
}

function Notice({ title, note }: { title: string; note?: string }) {
  return (
    <>
      <p className="d-item warn">{title}</p>
      {note && <p className="d-note">{note}</p>}
    </>
  );
}

const OFFLINE_TEXT: Record<EarsState, string> = {
  off: "Voice without internet: not saved yet",
  getting: "Voice without internet: saving…",
  ready: "Voice without internet: ready",
  failed: "Voice without internet: not working",
};

function OfflineStatus() {
  const [state, setState] = useState<EarsState>("off");
  useEffect(() => watchEars(setState), []);
  return <p className="sheet-note">{OFFLINE_TEXT[state]}{state === "failed" && earsProblem() ? ` (${earsProblem()})` : ""}</p>;
}

/** Says what is sent before anyone turns it on. */
function ProblemReports() {
  const [on, setOn] = useState(sharing);
  return (
    <>
      <button aria-pressed={on} onClick={() => { setSharing(!on); setOn(!on); }}>Send problem reports: {on ? "on" : "off"}</button>
      <p className="sheet-note">Sends what was asked and what went wrong, never the recording. This phone: {deviceId}</p>
    </>
  );
}

function MoreSheet({ onClose, onTour, onSetup }: { onClose: () => void; onTour: () => void; onSetup: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="More" onClick={(e) => e.stopPropagation()}>
        <button autoFocus onClick={onTour}>Show me how</button>
        <button onClick={onSetup}>Check mic and speaker</button>
        <a href="#lab">Lab</a>
        <OfflineStatus />
        <ProblemReports />
        <button className="sheet-close" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

