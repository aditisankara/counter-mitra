import { useEffect, useState } from "react";
import { requestPersistentStorage } from "./db/db";
import { seedIfEmpty } from "./db/seed";
import LabPage from "./lab/LabPage";

// Views grow over the milestones. M1 ships the Lab. Counter + Owner come next.
type View = "lab" | "counter" | "owner";

function currentView(): View {
  const h = window.location.hash.replace("#", "");
  return h === "counter" || h === "owner" ? h : "lab";
}

export default function App() {
  const [view, setView] = useState<View>(currentView());
  const [boot, setBoot] = useState<string>("starting…");

  useEffect(() => {
    (async () => {
      const persisted = await requestPersistentStorage();
      const seeded = await seedIfEmpty();
      setBoot(
        `storage ${persisted ? "persistent" : "best-effort"} · ` +
          (seeded ? `seeded ${seeded} items` : "items already present"),
      );
    })();
    const onHash = () => setView(currentView());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="app">
      <nav className="top-nav">
        <a href="#lab" className={view === "lab" ? "active" : ""}>Lab</a>
        <a href="#counter" className={view === "counter" ? "active" : ""}>Counter</a>
        <a href="#owner" className={view === "owner" ? "active" : ""}>Owner</a>
        <span className="boot muted">{boot}</span>
      </nav>

      {view === "lab" && <LabPage />}
      {view === "counter" && (
        <Placeholder title="Counter screen" milestone="Milestone 3" />
      )}
      {view === "owner" && (
        <Placeholder title="Owner mode" milestone="Milestone 4" />
      )}
    </div>
  );
}

function Placeholder({ title, milestone }: { title: string; milestone: string }) {
  return (
    <div className="placeholder card">
      <h2>{title}</h2>
      <p className="muted">Coming in {milestone}.</p>
    </div>
  );
}
