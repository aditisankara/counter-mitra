import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Icon from "../components/Icon";
import PageHead from "../components/PageHead";
import { db, getSettings } from "../db/db";
import type { Item, OwnerLanguage, Settings } from "../db/types";
import ItemSearchList from "../items/ItemSearchList";
import { listPacks } from "../lang";
import { syncAlerts } from "../alerts/alerts";
import { getNudges } from "../mandi/mandiData";
import { amount } from "./notes/replies";
import { lastRestock, stockFacts } from "./notes/store";
import { ownerTour, Tour, useTour } from "../tour";
import OwnerAssistant from "./assistant/OwnerAssistant";
import { PinSetup } from "./PinPad";
import DataIO from "./sections/DataIO";
import { AddItemPage, EditItemPage } from "./sections/ItemPages";
import MandiNudges from "./sections/MandiNudges";
import MissingItems from "./sections/MissingItems";
import PriceAlerts from "./sections/PriceAlerts";
import Stock from "./sections/Stock";
import PriceHistory from "./sections/PriceHistory";
import { saveCatalogueShopKey, syncCatalogue } from "../sync/catalogueSync";

type Page =
  | { name: "home" | "review" | "missing" | "add" | "settings" | "backup" | "history" | "pin" | "alerts" | "stock" }
  | { name: "item"; id: number; from: "home" | "review" };

const HOME: Page = { name: "home" };

/**
 * Owner mode is one page: the voice assistant on top, then what needs a look,
 * then search and the item list. Everything else is one tap away and comes back
 * to the same scroll position.
 */
export default function OwnerDashboard({ lock, exit, touch, changePin }: {
  lock: () => void;
  exit: () => void;
  touch: () => void;
  changePin: (pin: string) => Promise<void>;
}) {
  const [page, setPage] = useState<Page>(HOME);
  const [version, setVersion] = useState(0);
  const [items, setItems] = useState<Item[] | null>(null);
  const [restocked, setRestocked] = useState<Map<number, string>>(new Map());
  const [reviewCount, setReviewCount] = useState(0);
  const [missingCount, setMissingCount] = useState(0);
  const homeScroll = useRef(0);
  const tour = useTour({ steps: ownerTour, seenKey: "ownerTourSeenAt", autoStart: true });

  const changed = useCallback(() => { touch(); setVersion((v) => v + 1); }, [touch]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [all, nudges, missing] = await Promise.all([db.items.orderBy("name").toArray(), getNudges(), db.missing.count()]);
      if (!alive) return;
      setItems(all); setReviewCount(nudges.length); setMissingCount(missing);
      // Told, or worked out from the last price change.
      const { restocks, changes } = await stockFacts();
      if (!alive) return;
      setRestocked(new Map(all.flatMap((i) => {
        const last = lastRestock(i.id as number, restocks, changes);
        if (!last) return [];
        const date = new Date(last.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        return [[i.id as number, last.quantity === null ? `Price changed ${date}` : `Last stock ${date}, ${amount(last.quantity, i.baseUnit, "en")}`] as const];
      })));
    })();
    return () => { alive = false; };
  }, [version]);

  // The server compares against these prices, so tell it soon after any change.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void syncAlerts().then((v) => v && getNudges().then((n) => setReviewCount(n.length))).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [version]);

  const go = (next: Page) => {
    if (page.name === "home") homeScroll.current = window.scrollY;
    setPage(next);
  };
  useLayoutEffect(() => { window.scrollTo(0, page.name === "home" ? homeScroll.current : 0); }, [page]);

  const home = page.name === "home";
  const toHome = () => go(HOME);
  const toSettings = () => go({ name: "settings" });

  return (
    <div className="owner" onPointerDown={touch} onKeyDown={touch}>
      {/* Home stays mounted so the conversation, search and scroll survive. */}
      <div hidden={!home}>
        <header className="owner-head">
          <button className="icon-btn" aria-label="Back to counter" onClick={exit}><Icon name="back" /></button>
          <h1>Owner</h1>
          <button className="icon-btn" data-tour="settings" aria-label="Settings" onClick={toSettings}><Icon name="settings" /></button>
          <button className="icon-btn" aria-label="Lock" onClick={lock}><Icon name="lock" /></button>
        </header>
        <OwnerAssistant version={version} visible={home} onChange={changed} />

        <main className="owner-body">
          <nav className="rows" data-tour="alerts">
            <Row title="Prices to review" count={reviewCount} onClick={() => go({ name: "review" })} />
            <Row title="Stock that came in" onClick={() => go({ name: "stock" })} />
            <Row title="Asked for, not on your list" count={missingCount} onClick={() => go({ name: "missing" })} />
          </nav>
          <div className="section-head" data-tour="prices">
            <h2>Items {items && <span>{items.length}</span>}</h2>
            <button className="text-btn" onClick={() => go({ name: "add" })}>Add item</button>
          </div>
          {items && (items.length > 0
            ? <ItemSearchList items={items} note={(it) => restocked.get(it.id as number)} onPick={(it) => go({ name: "item", id: it.id as number, from: "home" })} />
            : <p className="muted">Your list is empty. Add your first item to start answering prices.</p>)}
        </main>
      </div>

      {page.name === "review" && (
        <Sub title="Prices to review" onBack={toHome}>
          <MandiNudges onChange={changed} onReviewPrice={(id) => go({ name: "item", id, from: "review" })} />
        </Sub>
      )}
      {page.name === "stock" && <Sub title="Stock that came in" onBack={toHome}><Stock onChange={changed} /></Sub>}
      {page.name === "missing" && <Sub title="Not on your list" onBack={toHome}><MissingItems onChange={changed} /></Sub>}
      {page.name === "item" && (
        <EditItemPage key={page.id} id={page.id} onBack={() => go({ name: page.from })} onSaved={() => { changed(); go({ name: page.from }); }} />
      )}
      {page.name === "add" && <AddItemPage onBack={toHome} onChange={changed} onSaved={() => { changed(); toHome(); }} />}
      {page.name === "settings" && (
        <Sub title="Settings" onBack={toHome}>
          <SettingsPage
            open={(name) => go({ name })}
            onChange={changed}
            onReplayTour={() => { homeScroll.current = 0; toHome(); tour.replay(); }}
          />
        </Sub>
      )}
      {page.name === "backup" && <Sub title="Backup and restore" onBack={toSettings}><DataIO onChange={changed} /></Sub>}
      {page.name === "history" && <Sub title="Price history" onBack={toSettings}><PriceHistory /></Sub>}
      {page.name === "alerts" && <Sub title="Price alerts" onBack={toSettings}><PriceAlerts onChange={changed} /></Sub>}
      {page.name === "pin" && (
        <Sub title="Change PIN" onBack={toSettings}>
          <PinSetup firstTitle="Enter a new PIN" onSet={async (pin) => { await changePin(pin); toSettings(); }} />
        </Sub>
      )}
      <Tour api={tour} />
    </div>
  );
}

function Sub({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return <div className="page"><PageHead title={title} onBack={onBack} />{children}</div>;
}

function Row({ title, count = 0, onClick }: { title: string; count?: number; onClick: () => void }) {
  return (
    <button className="row" onClick={onClick}>
      <span>{title}</span>
      {count > 0 && <b>{count}</b>}
      <Icon name="next" />
    </button>
  );
}

function SettingsPage({ open, onChange, onReplayTour }: {
  open: (page: "backup" | "history" | "pin" | "alerts") => void;
  onChange: () => void;
  onReplayTour: () => void;
}) {
  const [s, setS] = useState<Settings | null>(null);
  const [shopKey, setShopKey] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [pendingSync, setPendingSync] = useState(0);
  useEffect(() => {
    void Promise.all([getSettings(), db.catalogueSyncOutbox.count()]).then(([settings, count]) => {
      setS(settings); setShopKey(settings.catalogueShopKey ?? import.meta.env.VITE_SHOP_KEY ?? ""); setPendingSync(count);
    });
  }, []);
  if (!s) return <p className="muted">Loading…</p>;

  const save = async (patch: Partial<Settings>) => {
    setS({ ...s, ...patch });
    await db.settings.update("singleton", patch);
    onChange();
  };

  const runSync = async () => {
    setSyncing(true);
    try {
      if (shopKey.trim() !== (s.catalogueShopKey ?? "")) await saveCatalogueShopKey(shopKey);
      else await syncCatalogue();
    } catch { /* status is persisted and shown below */ }
    const [settings, count] = await Promise.all([getSettings(), db.catalogueSyncOutbox.count()]);
    setS(settings); setPendingSync(count); setSyncing(false); onChange();
  };

  const disconnectSync = async () => {
    await db.settings.update("singleton", { catalogueShopKey: "", catalogueSyncError: null });
    setShopKey(""); setS({ ...s, catalogueShopKey: "", catalogueSyncError: null }); onChange();
  };

  return (
    <>
      <h2 className="group">Language</h2>
      <div className="rows">
        <label className="row">
          <span>Counter replies in</span>
          <select value={s.replyLanguage ?? "auto"} onChange={(e) => void save({ replyLanguage: e.target.value as Settings["replyLanguage"] })}>
            <option value="auto">Same as asked</option>
            <option value="en">English</option>
            <option value="hi">हिंदी</option>
            <option value="kn">ಕನ್ನಡ</option>
          </select>
        </label>
        <label className="row">
          <span>Assistant speaks</span>
          <select value={s.ownerLanguage ?? s.tourLanguage ?? "en"} onChange={(e) => void save({ ownerLanguage: e.target.value as OwnerLanguage })}>
            <option value="en">English</option>
            <option value="hi">हिंदी</option>
            <option value="kn">ಕನ್ನಡ</option>
          </select>
        </label>
        <label className="row">
          <span>Recognition</span>
          <select value={s.langPackId} onChange={(e) => void save({ langPackId: e.target.value })}>
            {listPacks().map((pack) => <option key={pack.id} value={pack.id}>{pack.label}</option>)}
          </select>
        </label>
      </div>

      <h2 className="group">Shop data</h2>
      <div className="rows">
        <Row title="Price alerts" onClick={() => open("alerts")} />
        <Row title="Price history" onClick={() => open("history")} />
        <Row title="Backup and restore" onClick={() => open("backup")} />
        <label className="row">
          <span>Demo market data<small>Clearly labelled sample history; never mixed with live rates</small></span>
          <input type="checkbox" role="switch" className="switch" checked={s.ownerDemoMode ?? false} onChange={(e) => void save({ ownerDemoMode: e.target.checked })} />
        </label>
      </div>

      <h2 className="group">Cloud catalogue</h2>
      <div className="card">
        <p className="muted">PostgreSQL is the durable catalogue; this device keeps an offline copy and retries unsynced edits.</p>
        <label className="field">
          Shop key
          <input type="password" autoComplete="off" value={shopKey} placeholder="Configured DEMO_SHOP_KEYS secret" onChange={(e) => setShopKey(e.target.value)} />
        </label>
        <button className="primary wide-btn" disabled={syncing || !shopKey.trim()} onClick={() => void runSync()}>
          {syncing ? "Syncing…" : s.catalogueLastSyncedAt ? "Sync now" : "Connect and migrate"}
        </button>
        {s.catalogueLastSyncedAt && <p className="muted">Last synced {new Date(s.catalogueLastSyncedAt).toLocaleString()}{pendingSync ? ` · ${pendingSync} pending` : " · all changes saved"}</p>}
        {s.catalogueSyncError && <p className="error">{s.catalogueSyncError}</p>}
        {s.catalogueShopKey && <button className="text-btn wide-btn" onClick={() => void disconnectSync()}>Disconnect cloud catalogue</button>}
      </div>

      <h2 className="group">Help and security</h2>
      <div className="rows">
        <Row title="Change PIN" onClick={() => open("pin")} />
        <Row title="Show me how" onClick={onReplayTour} />
      </div>
    </>
  );
}
