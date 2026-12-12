import { useEffect, useState } from "react";
import { requestPersistentStorage } from "./db/db";
import { seedIfEmpty } from "./db/seed";
import { maybeRefreshMandi } from "./mandi/mandiData";
import LabPage from "./lab/LabPage";
import CounterScreen from "./counter/CounterScreen";
import OwnerMode from "./owner/OwnerMode";
import EngineBadge from "./components/EngineBadge";

// The counter is the helper's default screen. Lab + Owner are secondary.
type View = "counter" | "lab" | "owner";

function currentView(): View {
  const h = window.location.hash.replace("#", "");
  return h === "lab" || h === "owner" ? h : "counter";
}

export default function App() {
  const [view, setView] = useState<View>(currentView());

  useEffect(() => {
    void requestPersistentStorage();
    // Seed first, then (once) try the daily mandi refresh. The 24h guard + the
    // "no state configured" guard make this a no-op on most opens and whenever
    // the feature isn't set up, so it's safe to fire on every launch.
    void seedIfEmpty().then(() => maybeRefreshMandi());
    const onHash = () => setView(currentView());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="app">
      <nav className="top-nav">
        <a href="#counter" className={view === "counter" ? "active" : ""}>Counter</a>
        <a href="#lab" className={view === "lab" ? "active" : ""}>Lab</a>
        <a href="#owner" data-tour="owner" className={view === "owner" ? "active" : ""}>Owner</a>
        <EngineBadge />
      </nav>

      {view === "counter" && <CounterScreen />}
      {view === "lab" && <LabPage />}
      {view === "owner" && <OwnerMode />}
    </div>
  );
}
