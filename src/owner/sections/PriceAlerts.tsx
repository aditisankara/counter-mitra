import { useEffect, useState } from "react";
import { phoneSupport, savedAlerts, sendTest, setWhatsapp, syncAlerts, turnOffPhone, turnOnPhone, type AlertsView } from "../../alerts/alerts";
import { db, getSettings } from "../../db/db";
import type { Settings } from "../../db/types";

const PROBLEM: Record<string, string> = {
  blocked: "Notifications are blocked for this app. Allow them in your phone’s settings, then try again.",
  "no-app": "Close the app, open it again, then try once more.",
  "too-soon": "Wait half a minute before sending another test.",
  server: "Could not reach the server. Check your internet and try again.",
};

/** Owner only: be told about a rise in mandi rates without opening the app. */
export default function PriceAlerts({ onChange }: { onChange: () => void }) {
  const [set, setSet] = useState<Settings | null>(null);
  const [view, setView] = useState<AlertsView | null>(savedAlerts()?.view ?? null);
  const [phone, setPhone] = useState(savedAlerts()?.phone ?? false);
  const [number, setNumber] = useState(savedAlerts()?.whatsapp ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const support = phoneSupport();

  useEffect(() => {
    void getSettings().then(setSet);
    void syncAlerts().then((v) => v && setView(v)).catch(() => undefined);
  }, []);

  const run = async (work: () => Promise<AlertsView | null>, after?: (v: AlertsView | null) => string | null) => {
    setBusy(true);
    setMsg(null);
    try {
      const v = await work();
      setView(v);
      setMsg(after?.(v) ?? null);
    } catch (e) {
      setMsg(PROBLEM[(e as Error).message] ?? PROBLEM.server);
    }
    setPhone(savedAlerts()?.phone ?? false);
    setBusy(false);
    onChange();
  };

  const saveArea = async (patch: Partial<Settings>) => {
    await db.settings.update("singleton", patch);
    setSet(await getSettings());
    await run(() => syncAlerts());
  };

  if (!set) return <p className="muted">Loading…</p>;
  const saved = savedAlerts()?.whatsapp ?? "";
  const on = phone || Boolean(saved);

  return (
    <>
      <p className="muted intro">
        Every evening, the server checks mandi rates and tells you when an item has gone up
        since you set its price. Your prices never change on their own.
      </p>

      <h2 className="group">Your area</h2>
      <label className="field">
        State
        <input type="text" defaultValue={set.mandiState ?? ""} placeholder="e.g. Karnataka" onBlur={(e) => void saveArea({ mandiState: e.target.value.trim() })} />
      </label>
      <label className="field">
        District <span className="muted">(optional)</span>
        <input type="text" defaultValue={set.mandiDistrict ?? ""} placeholder="e.g. Shivamogga" onBlur={(e) => void saveArea({ mandiDistrict: e.target.value.trim() })} />
      </label>

      <h2 className="group">Tell me on</h2>
      <div className="rows">
        <label className="row">
          <span>
            This phone
            <small>
              {support === "needs-home-screen" ? "On iPhone, first tap Share, then Add to Home Screen, and open it from there"
                : support === "none" ? "This browser cannot show notifications"
                  : support === "native" ? "iPhone decides when to check, usually once a day" : "A notification, even when the app is closed"}
            </small>
          </span>
          <input
            type="checkbox" role="switch" className="switch" checked={phone}
            disabled={busy || support === "needs-home-screen" || support === "none"}
            onChange={(e) => void run(e.target.checked ? turnOnPhone : turnOffPhone)}
          />
        </label>
      </div>
      <label className="field">
        WhatsApp number
        <input
          type="tel" inputMode="tel" autoComplete="tel" value={number} placeholder="e.g. 98765 43210"
          onChange={(e) => setNumber(e.target.value)}
          onBlur={() => number.trim() !== saved && void run(() => setWhatsapp(number), (v) => (number.trim() && !v?.whatsapp ? "That does not look like a phone number." : null))}
        />
        <small>
          {saved && view && !view.whatsappReady
            ? "Saved, but the server is not set up to message this number yet."
            : "Leave empty for no WhatsApp messages."}
        </small>
      </label>

      <button
        className="primary wide-btn" disabled={busy || !on}
        onClick={() => void run(sendTest, (v) => {
          const wa = v?.sent?.whatsapp;
          const lines = [];
          if (v?.sent?.push || (support === "native" && phone)) lines.push("Sent to this phone.");
          if (wa) lines.push(wa.ok ? "Sent on WhatsApp." : wa.reason === "not-joined" ? "WhatsApp: this number has not joined the test group yet." : "WhatsApp is not set up for this number yet.");
          return lines.join(" ") || "Nothing could be sent.";
        })}
      >
        {busy ? "One moment…" : "Send a test alert"}
      </button>
      {msg && <p className="muted" role="status">{msg}</p>}
      {on && (
        <p className="muted">
          {!view?.feedReady ? "The server has no mandi price key yet, so only test alerts will come."
            : !set.mandiState ? "Add your state above to start."
              : view.checkedAt ? `Last checked ${new Date(view.checkedAt).toLocaleString()}.` : "Not checked yet."}
        </p>
      )}
    </>
  );
}
