import { useState, type FormEvent } from "react";
import { db } from "./db/db";
import { saveDemoCatalogueSession } from "./sync/catalogueSync";

/**
 * Demo-only device connection. This is deliberately not presented as secure
 * account authentication: any non-empty credentials connect to the server's
 * environment-bound demo shop without exposing its real key.
 */
export default function LoginPage({ onConnected }: { onConnected: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const name = username.trim();
    const key = password.trim();
    if (!name || !key) { setError("Enter a username and password."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/demo/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: name, password: key }),
      });
      const body = await response.json().catch(() => ({})) as { username?: string; sessionToken?: string; message?: string };
      if (!response.ok || !body.sessionToken) throw new Error(body.message || "Could not connect the demo shop.");
      await saveDemoCatalogueSession(body.username || name, body.sessionToken);
      onConnected();
    } catch (cause) {
      await db.settings.update("singleton", { catalogueShopKey: "", catalogueDemoToken: "", catalogueUsername: "" });
      setError(cause instanceof Error ? cause.message : "Could not connect this shop. Check the password and try again.");
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <p className="login-mark" aria-hidden="true">CM</p>
        <h1 id="login-title">Connect your shop</h1>
        <p className="muted">Sign in once on this device to load and save your catalogue.</p>
        <form onSubmit={(event) => void submit(event)}>
          <label className="field">
            Username
            <input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Shop owner" autoFocus />
          </label>
          <label className="field">
            Password
            <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Shop password" />
            <small>For this hackathon demo, any non-empty password works.</small>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary wide-btn" type="submit" disabled={busy || !username.trim() || !password.trim()}>
            {busy ? "Connecting…" : "Continue"}
          </button>
        </form>
        <p className="login-note">Demo login only—this is not production user authentication.</p>
      </section>
    </main>
  );
}
