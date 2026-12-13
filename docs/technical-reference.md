# Counter Mitra — Technical Reference

This companion keeps the implementation and operations detail out of the submission README. For the current pitch, demo path, fallback matrix, and verified test totals, start with the [project README](../README.md).

## What works with and without API keys

**No API keys are required, and after the first visit no internet either.** Asking
by voice and spoken answers both work on the phone itself, in Kannada, Hindi and
English. A key adds a cloud service that understands more ways of speaking:

| Capability | Without API keys | With an optional API key |
|---|---|---|
| Price lookup, owner PIN, typed price/item editing, history, missing-item log, and JSON/CSV import/export | ✅ Works locally in the browser | ✅ Works the same way |
| Tap grid and saved price list | ✅ Works offline after the app has loaded once | ✅ Works offline after the app has loaded once |
| Speech-to-text | ✅ A small speech model runs on the phone, offline. Until it has been saved (about 70 MB, once), the browser's own Web Speech API is used if there is one | ✅ `SARVAM_API_KEY` enables India-tuned Sarvam STT; `WISPRFLOW_API_KEY` enables the optional enterprise Wispr adapter. If the service fails, the phone answers by itself |
| Spoken answers | ✅ Recordings that ship with the app. Any price up to ₹9,999 can be said | ✅ `SARVAM_API_KEY` adds live Sarvam speech, for items the owner adds |
| Matching an unclear item name | ✅ Uses the local deterministic/fuzzy matcher | ✅ `LLM_BASE_URL` + `LLM_API_KEY` add an LLM fallback that may select an existing item, but can never invent a price |
| Owner questions and commands | ✅ Deterministic multilingual rules, local tools, confirmations, and friendly fallback replies | ✅ Optional typed LLM tool selection and personalized grounded explanations; execution and writes remain local |

The top of the counter shows which one is in use: **STT** (listening) and **TTS**
(speaking), each **API** or **Device**. API keys stay in the backend proxy and are never sent to the browser. See
[`../.env.example`](../.env.example) for the optional settings.

**Price alerts** (Owner → Settings): every evening the server compares mandi rates with
what they were when each price was set, and tells the owner about a real rise by phone
notification or WhatsApp. It needs a free `DATA_GOV_API_KEY`. WhatsApp also needs Twilio:
see the [WhatsApp setup and test guide](twilio-whatsapp-testing.md).

**Voice price lookup for a kirana shop counter, in the shop's own language.**

Kirana prices change with every restock and live in the owner's head. When the
owner steps out, counter helpers — who often aren't comfortable reading — call
him for prices while customers wait. Counter Mitra is a counter-phone app that
answers price questions by **voice**.

A helper holds one big button, says an item and quantity in the shop's language
("quarter kg sugar" / "paav kg cheeni"), and releases. The phone **speaks the
price and shows it in large digits**, so mishearings get caught. Prices come
**only** from the owner's list — never guessed. The owner updates prices (by
voice or typing) behind a PIN; every change is read back. Everything stays on one
phone — no login, no sync.

> Built for the Scaler × Wispr Flow “India Runs on Voice” hackathon.

---

## How speech recognition works

Recognition sits behind a **swappable adapter**, so the engine is a config choice:

| Engine | Default? | Key needed | Notes |
|--------|----------|-----------|-------|
| **Sarvam AI** | ✅ primary | yes (`SARVAM_API_KEY`) | India-tuned STT; strong on regional languages + Hinglish code-mixing. |
| **On the phone** | ✅ without a key or internet | no | Shruti (Udgam Labs, Apache-2.0), a small model for Kannada, Hindi and English, run with ONNX Runtime Web. See below. |
| **Browser Web Speech** | until the model is saved | no | Free, no backend. May still need internet. |
| **Wispr Flow** | optional | enterprise | Available when enterprise Wispr API credentials are configured. |

The app is **language-agnostic**: the engine transcribes whatever is spoken, item
matching is fuzzy against the owner's own aliases (any script), and only numbers,
fractions and units use a small editable config (`src/lang`). A cloud engine
means audio leaves the phone; with the on-device one it never does.

### What the owner can say

In owner mode, hold the button and say a price, stock that came in, or both, in
English, Hindi or Kannada. It is written down at once, with the day, and can be undone:

- "Sugar is now 48 rupees a kg, and I restocked 50 kg today"
- "चीनी का दाम 48 रुपये नोट कर लो" · "ಇವತ್ತು 50 ಕೆಜಿ ಸಕ್ಕರೆ ಬಂತು"
- "Sugar 48, onion 60" · "Increase sugar by 2 rupees" · "Jeera 100 grams 35 rupees"
- "When did I last restock sugar?" · "How much sugar did I restock this month?"

`src/owner/notes` does this without any AI service: every number gets a job (price,
stock, cost, "per 100 g", "2 days ago") from the words around it. It asks first when a
price is more than double or less than half the old one, when the item is not certain,
and always when the phone is working offline. If no stock was noted, the last price
change is shown as the likely restock day. Stock notes are not a live count.

### Offline voice

`src/offline` has the whole of it; the files it needs are in `public/offline`.

- **Listening.** A small general model mishears shop words, but the shop's list is
  short and known. So the model is asked two things: what it heard, and which
  sentence made only of the shop's items, amounts and questions fits best. If they
  are close, that is the answer. If not quite, or if two items are tied, the app asks
  "did you mean…?" without a price. Otherwise it says to ask the owner.
- **Speaking.** Every item's price was recorded once in Sarvam's voice. Prices the
  owner changes are joined from recorded numbers.
- **How well it works**, on computer-spoken questions (not yet on real people):
  of 678 clear questions, 89% were answered right, 7% led to "did you mean" with the
  right item, and 1 got a wrong price. With loud hiss added: 70%, 15% and 4.
- The language picked in the walk-through decides which model listens: Kannada, or
  Hindi. Both also know English.
- After changing the item list or the phrases, run `scripts/record-voice.mjs`.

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
npm test                 # 871 tests at the latest submission check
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
[`catalogue-api.md`](catalogue-api.md).

## Install on a phone

Open the deployed HTTPS URL in Chrome on the counter phone →  **⋮ menu → Add to
Home screen**. It installs as a full-screen app, keeps the screen awake while in
use, and works offline after the first load. **More → Voice without internet** says
when voice is ready too. Run **Setup** once to
test the mic, engine, and speaker.

## Using it

**Counter (helper, default screen).** Hold the big button, say the item (and
quantity), release. The phone speaks and shows the price. No quantity → per-unit
price. Several matches (oil brands, rice grades) → tap the right one. Unknown item
→ "ask the owner" (logged). Silence → "say it again". No signal → the same, done
on the phone.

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

## When something goes wrong: the diary

The app writes down every step of every question (`src/diary/diary.ts`): which engine
listened and why, how long and loud the recording was, what was heard, the answer, the
voice used, timings and errors. It stays on the phone, works offline, and holds the last
400 entries.

It is sent to our own server (`POST /api/diary`) only where **More → Send problem
reports** is on. That is the default in the iPhone app and off for everyone else. It
never holds recordings, the PIN, keys or phone numbers. The Node server appends to
`data/diary.jsonl`; the Cloudflare Worker uses D1 (`scripts/diary.sql`). Nothing can be
read back over the web, and entries are deleted after 14 days.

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
src/db/              Dexie schema, 91 seeded items (estimated prices), price history, persistence
src/lang/            Interpretation packs (digits/fractions/units/phrases) + template
src/audio/           Push-to-talk recorder + 16kHz WAV encoder (pure, tested)
src/recognition/     Swappable adapters: Sarvam (default), Web Speech, Wispr, mock
src/parser/          normalize → numbers → fuzzy match → classify
src/counter/         Counter screen, lookup controller, resolve, tap grid, setup check
src/owner/           PIN + auto-lock, price updates, missing items, history, import/export
src/lab/             Lab recorder, stats, CSV export
public/              PWA manifest, service worker, icon
```

### Owner assistant: LLM planning, deterministic control

Owner mode uses a hybrid architecture. The model is an intent planner and
explainer, not a database client and not an autonomous agent:

```text
owner speech or text
        │
        ├── any write, confirmation, price/stock/cost note, arithmetic
        │       └── deterministic local rules + confirmation
        │
        └── read-only question (only after owner opt-in)
                └── LLM selects one read-only typed tool or asks a clarification
                            │
                            ▼
                  allowlist + argument validation
                            │
                            ▼
                  local deterministic executor
                    ├── read → grounded result
                    └── write → proposal → owner confirms → mutation
                            │
                            ▼
               deterministic factual answer
                    └── unavailable result may be warmly explained by the LLM
```

The catalogue is never included in the planning request. The model extracts the
item phrase the owner spoke; local matching resolves it against IndexedDB. A full
catalogue result is also rendered locally instead of being sent back to the model.
Other opted-in requests, up to three recent turns, selected tool arguments, and
the bounded tool result may be sent to the configured provider so it can explain
missing, stale, ambiguous, or insufficient data naturally.

Safety rules remain authoritative:

- The server accepts only allowlisted tool names and schema-valid arguments; the
  browser checks the name again before local execution.
- Smart-help routes are same-origin, rate-limited, limited to 32 KB, and require
  the configured `X-Shop-Key` (or `OWNER_ASSISTANT_TOKEN` without PostgreSQL).
- The LLM receives only the nine read-only tools. Price changes, restocking,
  cost notes, catalogue mutations, APMC setup, alert dismissal, confirmation,
  cancellation, and undo are selected and executed through deterministic rules.
- Relative changes such as “increase sugar by 2 rupees” are calculated locally
  from the current price. The model is not allowed to perform that arithmetic.
- Writes are proposals with a 60-second lifetime. Price changes, item changes,
  mandi settings, and alert dismissal require explicit owner confirmation.
- Mandi data is advisory and can never set a retail price automatically.
- APMC wholesale prices preserve the upstream unit (normally ₹/quintal) in
  tool results and owner-facing answers. They are never converted to kg or to a
  requested purchase quantity because wholesale decisions depend on scale.
- APMC commodity summaries average only rows from that commodity's latest
  observation date. Market comparisons keep each market's latest report and
  explicitly average same-day varieties, so API row order or older dates cannot
  silently change the displayed number.
- A timeout, malformed call, missing key, offline device, or rejected model call
  falls back to the deterministic rules and local response templates.
- The owner status row shows `THINK AI` when the model selected a read-only
  tool, `THINK Rules` for protected local handling, `THINK Hybrid` when local
  fallback selected a tool and AI explained unavailable data, or
  `THINK Fallback` when the local path completed the request without AI help.
- Raw transcripts are not written to server logs. Logs contain request IDs,
  timing, model status, tool names, argument keys, result status, token usage,
  and a one-way transcript fingerprint. `debug` additionally records bounded
  tool arguments, so use it only while diagnosing a trusted deployment.
- Previous answer text is never sent back to the model. Follow-up planning sees
  only the owner's bounded previous question and the read-only tool name.
- Unavailable-data phrasing requires a one-time 60-second plan token. The model
  can return only a short validated acknowledgement and the supplied recovery
  code; the factual limitation and recovery text remain deterministic.

To enable smart owner assistance, configure an OpenAI-compatible provider that
supports tool calls, then set:

```bash
LLM_BASE_URL=https://your-provider.example/v1
LLM_API_KEY=your-secret-key
LLM_MODEL=your-tool-capable-model
OWNER_ASSISTANT_ENABLED=true
OWNER_LLM_TIMEOUT_MS=8000
OWNER_LLM_LOG_LEVEL=info
# Only for deployments without PostgreSQL/shop keys:
OWNER_ASSISTANT_TOKEN=replace-with-a-long-random-token
```

The key stays on the backend. Smart assistance is still off on each phone until
the owner taps **Smart help: off** and accepts the disclosure. Turning it off
revokes that device's opt-in; deterministic owner commands continue to work.

### Demo login

The first launch shows a lightweight **Connect your shop** screen. It is a demo
device-binding flow, not production user authentication: any non-empty username
and password work. The backend maps that mock login to the shop configured by
the server-only `DEMO_LOGIN_SHOP_KEY` environment variable and returns a signed,
seven-day demo-session token. The browser stores the display name and signed
token—not the database key—and reuses the session for catalogue sync and Smart
Help. Owner → Settings → **Log out / change shop** clears the stored session.

For a hosted hackathon deployment, provision the same secret in
`DEMO_SHOP_KEYS` and `DEMO_LOGIN_SHOP_KEY`. Do **not** use `VITE_SHOP_KEY` for
this shortcut: `VITE_*` values are compiled into public browser JavaScript.

## Done criteria

- ✅ Replies arrive quickly (REST single-shot; measure real latency in the Lab per phone/network).
- ✅ Prices come only from the list (parser never produces a price).
- ✅ Updates are read back and can be undone; doubtful ones need a yes first.
- ✅ Prices persist across days and reboots (persistent IndexedDB).
- ✅ Tap lookup works offline, and so does voice.
- ✅ Tests and build pass on a fresh clone.

## Out of scope

Billing, totals, inventory, payments, accounts, syncing, remote price updates,
native app, hardware.
