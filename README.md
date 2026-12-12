# Counter Mitra

## What works with and without API keys

**No API keys are required to install, run, or use the core app.** The practical
difference is which voice services are available:

| Capability | Without API keys | With an optional API key |
|---|---|---|
| Price lookup, owner PIN, typed price/item editing, history, missing-item log, and JSON/CSV import/export | ✅ Works locally in the browser | ✅ Works the same way |
| Tap grid and saved price list | ✅ Works offline after the app has loaded once | ✅ Works offline after the app has loaded once |
| Speech-to-text | ✅ Uses the browser's Web Speech API when the browser supports it; this may still require internet access | ✅ `SARVAM_API_KEY` enables India-tuned Sarvam STT; `WISPRFLOW_API_KEY` enables the optional enterprise Wispr adapter |
| Spoken answers | ✅ Uses the device/browser voice | ✅ `SARVAM_API_KEY` enables Sarvam text-to-speech, with device speech as fallback |
| Matching an unclear item name | ✅ Uses the local deterministic/fuzzy matcher | ✅ `LLM_BASE_URL` + `LLM_API_KEY` add an LLM fallback that may select an existing item, but can never invent a price |

If the browser has no Web Speech support and no cloud speech key is configured,
voice input is unavailable, but the tap grid and the rest of the local app still
work. API keys stay in the backend proxy and are never sent to the browser. See
[`.env.example`](.env.example) for the optional settings.

WhatsApp delivery is not implemented yet; mandi price nudges currently appear
only inside Owner mode. See the [Twilio WhatsApp status and test guide](docs/twilio-whatsapp-testing.md)
for the credentials, Sandbox setup, test cases, and remaining implementation.

**Voice price lookup for a kirana shop counter, in the shop's own language.**

Kirana prices change with every restock and live in the owner's head. When the
owner steps out, counter helpers — who often aren't comfortable reading — call
him for prices while customers wait. Counter Mitra is a counter-phone app that
answers price questions by **voice**.

A helper holds one big button, says an item and quantity in the shop's language
("quarter kg sugar" / "paav kg cheeni"), and releases. The phone **speaks the
price and shows it in large digits**, so mishearings get caught. Prices come
**only** from the owner's list — never guessed. The owner updates prices (by
voice or typing) behind a PIN; every change is confirmed. Everything stays on one
phone — no login, no sync.

> **Status:** Milestones 1–5 complete. 182 tests. Built for the Scaler × Wispr
> Flow "India Runs on Voice" hackathon.

---

## How speech recognition works

Recognition sits behind a **swappable adapter**, so the engine is a config choice:

| Engine | Default? | Key needed | Notes |
|--------|----------|-----------|-------|
| **Sarvam AI** | ✅ primary | yes (`SARVAM_API_KEY`) | India-tuned STT; strong on regional languages + Hinglish code-mixing. |
| **Browser Web Speech** | fallback | no | Free, no backend. Used automatically when Sarvam has no key / is unreachable. |
| **Wispr Flow** | optional | enterprise | Available when enterprise Wispr API credentials are configured. |

The app is **language-agnostic**: the engine transcribes whatever is spoken, item
matching is fuzzy against the owner's own aliases (any script), and only numbers,
fractions and units use a small editable config (`src/lang`). Any cloud engine
means audio leaves the phone; only the tap grid is fully on-device.

---

## Quick start (Docker — one command)

```bash
docker compose up --build
```

Open **http://localhost:3000**. The app loads with **no keys**, using the
browser's Web Speech API. To enable Sarvam, add `SARVAM_API_KEY` to a `.env` file
(compose reads it automatically) — the key stays server-side and is never needed
to boot.

## Local development

```bash
npm install
cp .env.example .env     # optional — add SARVAM_API_KEY, or leave blank for Web Speech
npm run dev:all          # web app on :5173 + proxy on :8787
```

## Checks

```bash
npm run typecheck
npm test                 # 182 tests
npm run build
```

## Deployment

The whole app is one Node process that serves the built web app and the `/api/*`
proxy on one port. Deploy the Docker image anywhere that runs containers, or:

```bash
npm run build
PORT=3000 SARVAM_API_KEY=... node server/index.mjs
```

Put it behind HTTPS (voice capture and PWA install require a secure origin).
Set `SARVAM_API_KEY` in the environment; without it the app still runs on Web
Speech.

### Optional shared catalogue database

The deployed server can also connect to a managed PostgreSQL database for a
multishop catalogue. Local IndexedDB remains the offline store; PostgreSQL is
optional, and leaving `DATABASE_URL` unset preserves the original local-only
behaviour.

Set these deployment variables:

```bash
DATABASE_URL=postgresql://...
DEMO_SHOP_KEYS=shop-one=a-long-demo-key,shop-two=another-long-demo-key
```

The server runs `server/migrations/*.sql` on startup and provisions each demo
shop. Catalogue requests use `X-Shop-Key`; every query is scoped to the matching
shop. The demo keys are hashed in PostgreSQL and are intentionally a temporary
authentication mechanism. API details for the web and iOS clients are in
[`docs/catalogue-api.md`](docs/catalogue-api.md).

## Install on a phone

Open the deployed HTTPS URL in Chrome on the counter phone →  **⋮ menu → Add to
Home screen**. It installs as a full-screen app, keeps the screen awake while in
use, and works offline (the tap grid) after the first load. Run **Setup** once to
test the mic, engine, and speaker.

## Using it

**Counter (helper, default screen).** Hold the big button, say the item (and
quantity), release. The phone speaks and shows the price. No quantity → per-unit
price. Several matches (oil brands, rice grades) → tap the right one. Unknown item
→ "ask the owner" (logged). Silence → "say it again". No signal → the **tap grid**
(fully offline).

**Owner (PIN).** Set a PIN (auto-locks after 5 min). Update prices by voice
("sugar is now forty eight" → repeat → confirm), or add a loose item by voice
("kesar, one gram, 300 rupees" → review → confirm). English, Hindi and Kannada
item names are supported, with common spice aliases preloaded. Use the typed editor for corrections. **Missing**
lists what helpers asked for but isn't stocked, with one-tap add. **Data**
exports/imports the list (JSON) and exports the lookup log (CSV). **History** shows
every price change. Helpers can never change prices.

**Lab (`#lab`).** Record real helpers, run clips through an engine, judge each,
and export accuracy + latency as a spreadsheet — and compare engines. These
transcripts become parser test cases.

## Adding a language

1. Copy `src/lang/packs/template.ts` to a new file, give it a unique `id`.
2. Fill in the fields:
   - `recognitionLanguages` — ISO 639-1 codes (e.g. `["ta"]`); passed to the STT engine.
   - `ttsLocales` — BCP-47 for the device voice fallback (e.g. `["ta-IN","en-IN"]`).
   - `digitMap` — native digit glyphs → ASCII.
   - `fractionWords`, `unitWords` — the words that carry quantity. **Most important.**
   - `numberWords` — usually sparse; the engine returns digits for most numbers.
   - `yesWords`, `noWords`, `cancelWords`, `updateKeywords`, `phrases`.
3. **Don't invent spellings.** Tag anything uncertain `// VERIFY:` and have a
   native speaker confirm before shop use.
4. Register it in `src/lang/index.ts` (`PACKS`).

The transliteration helper (`src/parser/translit.ts`) romanises Devanagari; for
other scripts, rely on dual-script aliases or extend it.

## Architecture

```
server/index.mjs     One Node server: serves the built app + /api proxy (holds keys)
src/db/              Dexie schema, 86 seeded items (estimated prices), price history, persistence
src/lang/            Interpretation packs (digits/fractions/units/phrases) + template
src/audio/           Push-to-talk recorder + 16kHz WAV encoder (pure, tested)
src/recognition/     Swappable adapters: Sarvam (default), Web Speech, Wispr, mock
src/parser/          normalize → numbers → fuzzy match → classify
src/counter/         Counter screen, lookup controller, resolve, tap grid, setup check
src/owner/           PIN + auto-lock, price updates, missing items, history, import/export
src/lab/             Lab recorder, stats, CSV export
public/              PWA manifest, service worker, icon
```

## Done criteria

- ✅ Replies arrive quickly (REST single-shot; measure real latency in the Lab per phone/network).
- ✅ Prices come only from the list (parser never produces a price).
- ✅ Updates need confirmation (voice read-back + tick).
- ✅ Prices persist across days and reboots (persistent IndexedDB).
- ✅ Tap lookup works offline.
- ✅ Tests and build pass on a fresh clone.

## Out of scope

Billing, totals, inventory, payments, accounts, syncing, remote price updates,
native app, hardware.
