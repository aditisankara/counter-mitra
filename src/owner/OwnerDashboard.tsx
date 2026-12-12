import { useEffect, useState, type ReactNode } from "react";
import { db, getSettings } from "../db/db";
import { listPacks } from "../lang";
import { ownerTour, Tour, useTour } from "../tour";
import DataIO from "./sections/DataIO";
import ListEditor from "./sections/ListEditor";
import MandiNudges from "./sections/MandiNudges";
import MissingItems from "./sections/MissingItems";
import PriceHistory from "./sections/PriceHistory";
import VoiceUpdate from "./sections/VoiceUpdate";
import { PinSetup } from "./PinPad";
import OwnerAssistant from "./assistant/OwnerAssistant";

type SectionKey = "prices" | "alerts" | "settings";
type SettingsPage = "menu" | "backup" | "history" | "pin";

export default function OwnerDashboard({
  lock,
  touch,
  changePin,
}: {
  lock: () => void;
  touch: () => void;
  changePin: (pin: string) => Promise<void>;
}) {
  const [section, setSection] = useState<SectionKey>("prices");
  const tour = useTour({ steps: ownerTour, seenKey: "ownerTourSeenAt", autoStart: true });
  const tabs: { key: SectionKey; label: string }[] = [
    { key: "prices", label: "Prices" },
    { key: "alerts", label: "Alerts" },
    { key: "settings", label: "Settings" },
  ];

  useEffect(() => {
    const target = tour.step?.target;
    if (target === "prices" || target === "alerts" || target === "settings") setSection(target);
  }, [tour.step]);

  return (
    <div className="owner" onPointerDown={touch} onKeyDown={touch}>
      <header className="owner-bar">
        <div><span className="owner-eyebrow">Counter Mitra</span><strong>Owner</strong></div>
        <button className="owner-lock" onClick={lock}>🔒 Lock</button>
      </header>
      <OwnerAssistant onChange={touch} />
      <nav className="owner-tabs" aria-label="Owner sections">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            data-tour={tab.key}
            className={section === tab.key ? "active" : ""}
            onClick={() => setSection(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <main className="owner-body">
        {section === "prices" && <PricesPillar onChange={touch} />}
        {section === "alerts" && <MandiNudges onChange={touch} onReviewPrice={() => setSection("prices")} />}
        {section === "settings" && (
          <SettingsPillar onChange={touch} onChangePin={changePin} onReplayTour={tour.replay} />
        )}
      </main>
      <Tour api={tour} />
    </div>
  );
}

function PricesPillar({ onChange }: { onChange: () => void }) {
  return (
    <div className="owner-stack">
      <section className="card owner-missing-card">
        <span className="section-kicker">Needs attention</span>
        <h2>Heard but not known</h2>
        <MissingItems onChange={onChange} />
      </section>
      <section className="owner-price-list">
        <span className="section-kicker">Your catalogue</span>
        <h2>Prices</h2>
        <ListEditor onChange={onChange} />
      </section>
      <details className="card owner-disclosure">
        <summary>Add or update by voice</summary>
        <p className="muted">Review what was heard before saving. Typed add is always available above.</p>
        <VoiceUpdate onChange={onChange} />
      </details>
    </div>
  );
}

function SettingsPillar({
  onChange,
  onChangePin,
  onReplayTour,
}: {
  onChange: () => void;
  onChangePin: (pin: string) => Promise<void>;
  onReplayTour: () => void;
}) {
  const [page, setPage] = useState<SettingsPage>("menu");
  if (page === "backup") return <SettingsDetail title="Backup & restore" onBack={() => setPage("menu")}><DataIO onChange={onChange} /></SettingsDetail>;
  if (page === "history") return <SettingsDetail title="Price history" onBack={() => setPage("menu")}><PriceHistory /></SettingsDetail>;
  if (page === "pin") {
    return (
      <SettingsDetail title="Change PIN" onBack={() => setPage("menu")}>
        <PinSetup firstTitle="Enter a new PIN" onSet={async (pin) => { await onChangePin(pin); setPage("menu"); }} />
      </SettingsDetail>
    );
  }
  return (
    <div className="settings-pillar">
      <ReplyLanguageHero />
      <LanguagePackPicker />
      <div className="settings-list">
        <SettingsRow title="Change PIN" detail="Choose a new owner PIN" onClick={() => setPage("pin")} />
        <SettingsRow title="Backup & restore" detail="Export, import, or reset your catalogue" onClick={() => setPage("backup")} />
        <SettingsRow title="Price history" detail="See recent catalogue price changes" onClick={() => setPage("history")} />
        <SettingsRow title="Show me how" detail="Replay the owner walk-through" onClick={onReplayTour} />
      </div>
    </div>
  );
}

function SettingsDetail({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return <div className="settings-detail"><button className="settings-back" onClick={onBack}>← Settings</button><h2>{title}</h2>{children}</div>;
}

function SettingsRow({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return <button className="settings-row" onClick={onClick}><span><strong>{title}</strong><small>{detail}</small></span><span aria-hidden="true">›</span></button>;
}

function ReplyLanguageHero() {
  const [value, setValue] = useState<"auto" | "en" | "hi" | "kn" | null>(null);
  useEffect(() => { void getSettings().then((settings) => setValue(settings.replyLanguage ?? "auto")); }, []);
  if (value == null) return <div className="card">Loading language settings…</div>;
  const save = async (next: "auto" | "en" | "hi" | "kn") => {
    setValue(next);
    await db.settings.update("singleton", { replyLanguage: next });
  };
  return (
    <section className="reply-language-hero">
      <div className="reply-language-copy">
        <span className="section-kicker">Spoken answers</span>
        <h2>Answer in the asking language</h2>
        <p>When enabled, Counter Mitra replies in the language it hears.</p>
      </div>
      <button type="button" role="switch" aria-checked={value === "auto"} className={`language-switch ${value === "auto" ? "on" : ""}`} onClick={() => void save(value === "auto" ? "en" : "auto")}><span /></button>
      <div className="language-chips" aria-label="Fixed reply language">
        {([ ["en", "English"], ["hi", "हिंदी"], ["kn", "ಕನ್ನಡ"] ] as const).map(([code, label]) => (
          <button key={code} className={value === code ? "active" : ""} onClick={() => void save(code)}>{label}</button>
        ))}
      </div>
      <p className="muted language-help">Choose a fixed reply language, or enable automatic replies with the switch.</p>
    </section>
  );
}

function LanguagePackPicker() {
  const [packId, setPackId] = useState<string | null>(null);
  useEffect(() => { void getSettings().then((settings) => setPackId(settings.langPackId)); }, []);
  if (packId == null) return null;
  return (
    <section className="card language-pack-setting">
      <label>Recognition language pack
        <select value={packId} onChange={async (event) => { const next = event.target.value; setPackId(next); await db.settings.update("singleton", { langPackId: next }); }}>
          {listPacks().map((pack) => <option key={pack.id} value={pack.id}>{pack.label}</option>)}
        </select>
      </label>
      <p className="muted">Reopen Counter after changing this setting.</p>
    </section>
  );
}
