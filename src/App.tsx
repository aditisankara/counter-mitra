import { lazy, Suspense, useEffect, useState } from "react";
import { requestPersistentStorage } from "./db/db";
import { addLaterNames, seedIfEmpty } from "./db/seed";
import { maybeRefreshMandi } from "./mandi/mandiData";
import CounterScreen from "./counter/CounterScreen";
import PageHead from "./components/PageHead";
import { syncCatalogue } from "./sync/catalogueSync";

// Only the counter loads up front. The rest is fetched once the counter is usable,
// so it is also there offline.
const loadOwner = () => import("./owner/OwnerMode");
const loadLab = () => import("./lab/LabPage");
const OwnerMode = lazy(loadOwner);
const LabPage = lazy(loadLab);

// The counter is the helper's default screen. Lab + Owner are secondary.
type View = "counter" | "lab" | "owner";

function currentView(): View {
  const h = window.location.hash.replace("#", "");
  return h === "lab" || h === "owner" ? h : "counter";
}

const goCounter = () => { window.location.hash = "counter"; };

export default function App() {
  const [view, setView] = useState<View>(currentView());
  // Screens read the item list once on mount, so wait for the first-run seed.
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    void requestPersistentStorage();
    // Pull before seeding so a new device adopts an existing PostgreSQL
    // catalogue instead of uploading the built-in defaults as extra items.
    // A brand-new shop still seeds locally, adds later catalogue entries, then
    // bootstraps the remote store before the daily mandi refresh.
    void syncCatalogue().catch(() => false)
      .then(() => seedIfEmpty())
      .then(addLaterNames)
      .then(() => syncCatalogue().catch(() => false))
      .finally(() => setSeeded(true))
      .then(() => maybeRefreshMandi());
    const prefetch = window.setTimeout(() => { void loadOwner().catch(() => undefined); }, 4000);
    const onHash = () => { setView(currentView()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    return () => { window.clearTimeout(prefetch); window.removeEventListener("hashchange", onHash); };
  }, []);

  if (!seeded) return null;

  return (
    <div className="app">
      {view === "counter" && <CounterScreen />}
      <Suspense fallback={<p className="page muted">Loading…</p>}>
        {view === "lab" && (
          <div className="page wide">
            <PageHead title="Lab" onBack={goCounter} />
            <LabPage />
          </div>
        )}
        {view === "owner" && <OwnerMode onExit={goCounter} />}
      </Suspense>
    </div>
  );
}
