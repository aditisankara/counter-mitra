// WhatsApp through Twilio. Off unless its settings are present (see
// docs/twilio-whatsapp-testing.md). Only numbers listed in TWILIO_WHATSAPP_TO are
// ever messaged, so a stranger cannot use the public site to message people.

/** "98765 43210" or "+91 98765-43210" -> "+919876543210". Null if not a number. */
export function phoneNumber(value) {
  const s = String(value ?? "").replace(/^whatsapp:/, "").replace(/[\s()-]/g, "");
  if (/^[6-9]\d{9}$/.test(s)) return `+91${s}`;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}

export function whatsappFrom(env) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_WHATSAPP_FROM: from } = env;
  if (!sid || !token || !from) return null;
  return {
    sid, token,
    from: phoneNumber(from),
    template: env.TWILIO_WHATSAPP_CONTENT_SID || "",
    allowed: String(env.TWILIO_WHATSAPP_TO ?? "").split(",").map(phoneNumber).filter(Boolean),
  };
}

/** Returns { ok } or { ok: false, reason } with a reason safe to show the owner. */
export async function sendWhatsapp(cfg, to, notice, fetchFn = fetch) {
  if (!cfg) return { ok: false, reason: "not-set-up" };
  if (!cfg.allowed.includes(to)) return { ok: false, reason: "number-not-allowed" };
  const form = new URLSearchParams({ From: `whatsapp:${cfg.from}`, To: `whatsapp:${to}` });
  if (cfg.template) {
    // Template: {{1}} is the headline, {{2}} the details. No line breaks allowed.
    form.set("ContentSid", cfg.template);
    form.set("ContentVariables", JSON.stringify({ 1: notice.title, 2: notice.body.replace(/\s+/g, " ") }));
  } else {
    form.set("Body", `*${notice.title}*\n${notice.body}`);
  }
  try {
    const res = await fetchFn(`https://api.twilio.com/2010-04-01/Accounts/${cfg.sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${cfg.sid}:${cfg.token}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true };
    const { code } = await res.json().catch(() => ({}));
    // 63015/63016: not joined to the Sandbox, or no message from them in 24 hours.
    // The code says what is wrong (20003: token) and holds nothing private.
    console.warn(`Twilio refused a message: HTTP ${res.status}, code ${code ?? "none"}`);
    return { ok: false, reason: code === 63015 || code === 63016 ? "not-joined" : "failed", code: code ?? res.status };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
