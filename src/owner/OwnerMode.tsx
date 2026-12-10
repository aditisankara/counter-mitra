import { useEffect, useState } from "react";
import { db, getSettings } from "../db/db";
import { listPacks } from "../lang";
import { useOwner } from "./useOwner";
import ListEditor from "./sections/ListEditor";
import VoiceUpdate from "./sections/VoiceUpdate";
import MissingItems from "./sections/MissingItems";
import PriceHistory from "./sections/PriceHistory";
import DataIO from "./sections/DataIO";
import MandiNudges from "./sections/MandiNudges";

type SectionKey = "prices" | "voice" | "missing" | "mandi" | "history" | "data";

export default function OwnerMode() {
  const owner = useOwner();

  if (!owner.ready) return <div className="owner-gate card">Loading…</div>;
  if (!owner.hasPin) return <SetPin onSet={owner.setPin} />;
  if (!owner.unlocked) return <EnterPin onUnlock={owner.unlock} />;

  return <OwnerHome lock={owner.lock} touch={owner.touch} />;
}

function OwnerHome({ lock, touch }: { lock: () => void; touch: () => void }) {
  const [section, setSection] = useState<SectionKey>("prices");
  const tabs: { key: SectionKey; label: string }[] = [
    { key: "prices", label: "Prices" },
    { key: "voice", label: "Voice" },
    { key: "missing", label: "Missing" },
    { key: "mandi", label: "Mandi" },
    { key: "history", label: "History" },
    { key: "data", label: "Data" },
  ];

  return (
    <div className="owner" onPointerDown={touch} onKeyDown={touch}>
      <div className="owner-bar">
        <strong>Owner mode</strong>
        <button className="danger" onClick={lock}>🔒 Lock</button>
      </div>
      <LangPicker />
      <ReplyLangPicker />
      <div className="owner-tabs">
        {tabs.map((t) => (
          <button key={t.key} className={section === t.key ? "active" : ""} onClick={() => setSection(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="owner-body">
        {section === "prices" && <ListEditor onChange={touch} />}
        {section === "voice" && <VoiceUpdate onChange={touch} />}
        {section === "missing" && <MissingItems onChange={touch} />}
        {section === "mandi" && <MandiNudges onChange={touch} />}
        {section === "history" && <PriceHistory />}
        {section === "data" && <DataIO onChange={touch} />}
      </div>
    </div>
  );
}

function LangPicker() {
  const [packId, setPackId] = useState<string | null>(null);
  useEffect(() => {
    getSettings().then((s) => setPackId(s.langPackId));
  }, []);
  if (packId == null) return null;
  return (
    <div className="lang-picker">
      <label>
        Language pack
        <select
          value={packId}
          onChange={async (e) => {
            const v = e.target.value;
            setPackId(v);
            await db.settings.update("singleton", { langPackId: v });
          }}
        >
          {listPacks().map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
      </label>
      <span className="muted">Reopen the Counter after changing.</span>
    </div>
  );
}

function ReplyLangPicker() {
  const [val, setVal] = useState<string | null>(null);
  useEffect(() => {
    getSettings().then((s) => setVal(s.replyLanguage ?? "auto"));
  }, []);
  if (val == null) return null;
  return (
    <div className="lang-picker">
      <label>
        Reply voice
        <select
          value={val}
          onChange={async (e) => {
            const v = e.target.value as "auto" | "en" | "hi" | "kn";
            setVal(v);
            await db.settings.update("singleton", { replyLanguage: v });
          }}
        >
          <option value="auto">Auto (detected)</option>
          <option value="kn">Kannada (ಕನ್ನಡ)</option>
          <option value="hi">Hindi (हिंदी)</option>
          <option value="en">English</option>
        </select>
      </label>
      <span className="muted">Language the counter speaks + shows the reply in.</span>
    </div>
  );
}

function SetPin({ onSet }: { onSet: (pin: string) => Promise<void> }) {
  const [first, setFirst] = useState("");
  const [confirm, setConfirm] = useState("");
  const [stage, setStage] = useState<"first" | "confirm">("first");
  const [err, setErr] = useState<string | null>(null);

  const onSubmit = async (pin: string) => {
    if (stage === "first") {
      setFirst(pin);
      setStage("confirm");
    } else {
      if (pin === first) {
        await onSet(pin);
      } else {
        setErr("PINs didn’t match. Start again.");
        setFirst(""); setConfirm(""); setStage("first");
      }
    }
  };

  return (
    <PinPad
      title={stage === "first" ? "Set an owner PIN" : "Re-enter the PIN"}
      value={stage === "first" ? first : confirm}
      setValue={stage === "first" ? setFirst : setConfirm}
      onSubmit={onSubmit}
      error={err}
    />
  );
}

function EnterPin({ onUnlock }: { onUnlock: (pin: string) => Promise<boolean> }) {
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const onSubmit = async (pin: string) => {
    const ok = await onUnlock(pin);
    if (!ok) {
      setErr("Wrong PIN.");
      setValue("");
    }
  };

  return <PinPad title="Enter owner PIN" value={value} setValue={setValue} onSubmit={onSubmit} error={err} />;
}

function PinPad({
  title, value, setValue, onSubmit, error,
}: {
  title: string;
  value: string;
  setValue: (v: string) => void;
  onSubmit: (pin: string) => void;
  error: string | null;
}) {
  const press = (d: string) => value.length < 8 && setValue(value + d);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  return (
    <div className="pinpad">
      <h2>{title}</h2>
      <div className="pin-dots">
        {Array.from({ length: Math.max(4, value.length) }).map((_, i) => (
          <span key={i} className={i < value.length ? "dot on" : "dot"} />
        ))}
      </div>
      {error && <p className="err">{error}</p>}
      <div className="pin-keys">
        {keys.map((k) => <button key={k} onClick={() => press(k)}>{k}</button>)}
        <button className="pin-clear" onClick={() => setValue("")}>C</button>
        <button onClick={() => press("0")}>0</button>
        <button className="pin-back" onClick={() => setValue(value.slice(0, -1))}>⌫</button>
      </div>
      <button className="secondary big-action" disabled={value.length < 4} onClick={() => onSubmit(value)}>
        OK
      </button>
      <p className="muted pin-note">At least 4 digits. The PIN is stored hashed on this phone only.</p>
    </div>
  );
}
