# Counter Mitra

Voice price lookup for a kirana shop counter, in the shop's own language.

A helper holds one big button, says an item and quantity ("quarter kg sugar" /
"paav kg cheeni"), and the phone **speaks and shows** the price — read only from
the owner's list, never guessed. Owner mode (PIN) is the only way prices change,
and every change is confirmed. Everything (prices, logs) stays on one phone.

## Speech recognition

Recognition sits behind a **swappable adapter**, so the engine is a config choice:

| Engine | Default? | Key needed | Notes |
|--------|----------|-----------|-------|
| **Sarvam AI** | ✅ primary | yes (`SARVAM_API_KEY`) | India-tuned STT; strong on regional languages + Hinglish code-mixing. Audio → backend proxy. |
| **Browser Web Speech** | fallback | no | Free, no backend. Used when Sarvam has no key / is unreachable, and offline-ish on many Androids. |
| **Wispr Flow** | optional | yes (enterprise) | Kept wired in case Wispr grants hackathon API access. Not available self-serve as of this build. |

Any cloud engine means voice audio leaves the phone; only the tap grid is fully
on-device. Sarvam keeps audio in India.

> **Status:** Milestones 1–4 complete — lab recorder + data layer, the parser,
> the counter screen (voice lookup, tap-grid fallback, setup check, installable
> PWA), and owner mode (PIN, voice/typed price updates, missing items, history,
> import/export). 109 tests. Polish + README pass (M5) follows.

## Owner mode

Open **Owner** and set a PIN (stored hashed on the phone; auto-locks after 5
minutes). Update prices by voice ("sugar is now forty eight" → the app repeats it
→ confirm), or type them in the list editor. The **Missing** tab lists items
helpers asked for that aren't stocked, with one-tap add as a new item or an alias.
**Data** exports/imports the price list (JSON) and exports the lookup log (CSV).
**History** shows every price change. Helpers (the counter screen) can never
change prices.

## Using it (counter)

Open the app (the **Counter** screen is the default). Hold the big button, say an
item and quantity in the shop's language ("quarter kg sugar" / "paav kg cheeni"),
and release — the phone speaks the price and shows it in large digits. No quantity
gives the per-unit price. Several matches (oil brands, rice grades) appear as
buttons. Unknown items say "ask the owner" and are logged. No signal or repeated
failures → use the **Tap grid** (works fully offline). **Setup** tests the mic,
engine, and speaker. Add to home screen to install it.

---

## Run with Docker (one command)

```bash
docker compose up --build
```

Then open **http://localhost:3000**. The main screen loads with **no keys**,
using the browser's Web Speech API. To enable the Sarvam engine, add
`SARVAM_API_KEY` to a `.env` file (compose reads it automatically) or export it —
the key stays server-side and is never required to boot.

> Needs Docker Desktop / the Docker daemon running. One image builds the web app
> and runs a Node server that serves it and the `/api/*` proxy on port 3000.

## Setup (local dev)

```bash
npm install
cp .env.example .env     # optional — add your Sarvam key, or leave blank for Web Speech
```

`.env`:

```
SARVAM_API_KEY=...       # from the Sarvam dashboard (₹100 free credits). Server-side only.
```

The key is used **only** by the backend proxy (`server/index.mjs`) and is never
sent to the browser. With no key, the app still works using the browser's Web
Speech API — just pick that engine in the Lab.

## Run (dev)

```bash
npm run dev:all          # web app (:5173) + backend proxy (:8787) together
```

Or separately: `npm run server` and `npm run dev`. Open http://localhost:5173 .

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## The Lab (Milestone 1)

`#lab` (the default view). Pick an engine, record real helpers saying real
orders, judge each transcript, and export a spreadsheet of accuracy + latency
(incl. % under the 1.5s target). Compare Sarvam vs Web Speech on your own clips.
These transcripts become parser test cases in Milestone 2.

## Project layout

```
server/index.mjs        Backend proxy: /api/sarvam, /api/wispr, /api/health (holds keys)
src/db/                  Dexie schema, types, ~30 seeded items, price history
src/lang/                Interpretation config (packs): digits, fractions, units,
                         yes/no/cancel, phrases. One default pack + a template.
src/audio/               Push-to-talk recorder + 16kHz WAV encoder (pure, tested)
src/recognition/         Swappable adapters: Sarvam (default), Web Speech, Wispr, mock
src/lab/                 Lab recorder page, stats, CSV export
```

## Adding a language

Copy `src/lang/packs/template.ts`, give it a unique `id`, fill in the fields
(don't invent spellings — tag anything uncertain `// VERIFY:` and have a native
speaker confirm), and register it in `src/lang/index.ts`. Because the STT engine
usually returns digits for spoken numbers, you mostly need fraction and unit
words, not a full number-word table. Fuller guide lands with Milestone 5.

## Out of scope

Billing, totals, inventory, payments, accounts, syncing, remote price updates,
AI fallback, voice-added items, native app, hardware.
