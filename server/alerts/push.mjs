// Web Push, with only what Node and Cloudflare Workers share. Messages carry no
// content: the phone is woken up and asks our own server what to show, so item
// names and prices never pass through Google's or Apple's push service.

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const text = (s) => new TextEncoder().encode(s);

/** A phone gives us the address to call, so only real push services are allowed. */
const SERVICES = [/(^|\.)googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
export function isPushService(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && SERVICES.some((s) => s.test(u.hostname));
  } catch {
    return false;
  }
}

/** Our identity to the push services. Made once and kept in the store. */
export async function pushKeys(store) {
  const saved = await store.get("push-keys");
  if (saved) return saved;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const keys = {
    publicKey: b64url(await crypto.subtle.exportKey("raw", pair.publicKey)),
    privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
  };
  await store.put("push-keys", keys);
  return keys;
}

/** Returns "sent", "gone" (unsubscribed) or "failed". */
export async function wake(endpoint, keys, { contact, now, fetchFn = fetch }) {
  if (!isPushService(endpoint)) return "gone";
  const head = b64url(text(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64url(text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })));
  const key = await crypto.subtle.importKey("jwk", keys.privateKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sign = b64url(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text(`${head}.${body}`)));
  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { Authorization: `vapid t=${head}.${body}.${sign}, k=${keys.publicKey}`, TTL: "86400", Urgency: "normal" },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 404 || res.status === 410) return "gone";
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
