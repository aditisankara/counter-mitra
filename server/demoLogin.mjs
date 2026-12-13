import { createHmac, timingSafeEqual } from "node:crypto";

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Demo-only signed session. The password is intentionally not authenticated. */
export function issueDemoSession(secret, username, now = Date.now()) {
  if (!secret) throw new Error("Demo login is not configured.");
  const payload = encode({ u: String(username).trim().slice(0, 80), exp: now + 7 * 86_400_000 });
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyDemoSession(secret, token, now = Date.now()) {
  if (!secret || typeof token !== "string") return null;
  const [payload, supplied, extra] = token.split(".");
  if (!payload || !supplied || extra) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(supplied, "base64url"); } catch { return null; }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof parsed.u === "string" && Number.isFinite(parsed.exp) && parsed.exp >= now
      ? { username: parsed.u, expiresAt: parsed.exp }
      : null;
  } catch { return null; }
}
