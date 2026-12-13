import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { warmMic } from "./audio/recorder";
import { getSettings, requestPersistentStorage } from "./db/db";
import { addLaterItems, addLaterNames, seedIfEmpty } from "./db/seed";
import { maybeRefreshMandi } from "./mandi/mandiData";
import CounterScreen from "./counter/CounterScreen";
import PageHead from "./components/PageHead";
import { syncCatalogue } from "./sync/catalogueSync";
import LoginPage from "./LoginPage";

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

async function prepareShop(): Promise<void> {
  await syncCatalogue().catch(() => false);
  await seedIfEmpty();
  await addLaterItems();
  await addLaterNames();
  await syncCatalogue().catch(() => false);
  await maybeRefreshMandi();
}

export default function App() {
  const [view, setView] = useState<View>(currentView());
  const [loginChecked, setLoginChecked] = useState(false);
  const [connected, setConnected] = useState(false);
  // Screens read the item list once on mount, so wait for the first-run seed.
  const [seeded, setSeeded] = useState(false);
  const booted = useRef(false);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void requestPersistentStorage();
    void getSettings().then(async (settings) => {
      const hasKey = Boolean(settings.catalogueDemoToken?.trim() || (settings.catalogueShopKey ?? import.meta.env.VITE_SHOP_KEY ?? "").trim());
      const hasDemoIdentity = Boolean(settings.catalogueUsername?.trim());
      const rememberedLogin = hasKey && hasDemoIdentity;
      setConnected(rememberedLogin); setLoginChecked(true);
      if (rememberedLogin) await prepareShop().finally(() => setSeeded(true));
    });
  }, []);

  useEffect(() => {
    const prefetch = window.setTimeout(() => { void loadOwner().catch(() => undefined); }, 4000);
    const onHash = () => { setView(currentView()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    const onShow = () => { if (!document.hidden) warmMic(); };
    const warm = window.setTimeout(onShow, 800);
    document.addEventListener("visibilitychange", onShow);
    return () => { window.clearTimeout(prefetch); window.clearTimeout(warm); document.removeEventListener("visibilitychange", onShow); window.removeEventListener("hashchange", onHash); };
  }, []);

  if (!loginChecked) return null;
  if (!connected) return <LoginPage onConnected={() => {
    setConnected(true); setSeeded(false);
    void prepareShop().finally(() => setSeeded(true));
  }} />;
  if (!seeded) return <p className="login-loading">Loading your shop…</p>;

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
