// Map an ISO 639-1 code (or an already-regioned tag) to a BCP-47 tag the
// Web Speech API accepts. Indian locales default to the -IN region.

const IN_REGION: Record<string, string> = {
  hi: "hi-IN", en: "en-IN", ta: "ta-IN", te: "te-IN", mr: "mr-IN",
  bn: "bn-IN", gu: "gu-IN", kn: "kn-IN", ml: "ml-IN", pa: "pa-IN",
  ur: "ur-IN", or: "or-IN", as: "as-IN",
};

export function toBcp47(code: string | undefined, fallback = "hi-IN"): string {
  if (!code) return fallback;
  if (code.includes("-")) return code; // already a full tag
  return IN_REGION[code] ?? `${code}-IN`;
}
