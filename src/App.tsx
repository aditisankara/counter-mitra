import { useEffect, useState } from "react";
import { requestPersistentStorage } from "./db/db";
import { seedIfEmpty } from "./db/seed";
import { maybeRefreshMandi } from "./mandi/mandiData";
import LabPage from "./lab/LabPage";
import CounterScreen from "./counter/CounterScreen";
import OwnerMode from "./owner/OwnerMode";
import PageHead from "./components/PageHead";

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
    // Seed first, then (once) try the daily mandi refresh. The 24h guard + the
    // "no state configured" guard make this a no-op on most opens and whenever
    // the feature isn't set up, so it's safe to fire on every launch.
    void seedIfEmpty()
      .finally(() => setSeeded(true))
      .then(() => maybeRefreshMandi());
    const onHash = () => { setView(currentView()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (!seeded) return null;

  return (
    <div className="app">
      {view === "counter" && <CounterScreen />}
      {view === "lab" && (
        <div className="page wide">
          <PageHead title="Lab" onBack={goCounter} />
          <LabPage />
        </div>
      )}
      {view === "owner" && <OwnerMode onExit={goCounter} />}
    </div>
  );
}
