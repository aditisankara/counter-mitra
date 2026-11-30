# Counter Mitra

Voice price lookup for a kirana shop counter, in the shop's own language.

A helper holds one big button, says an item and quantity ("quarter kg sugar" /
"paav kg cheeni"), and the phone **speaks and shows** the price — read only from
the owner's list, never guessed. Owner mode (PIN) is the only way prices change,
and every change is confirmed. Everything stays on one phone.

Speech→text uses the **Wispr Flow API** (100+ languages), so the app is
language-agnostic: the only language-specific knowledge is a small, editable
config for numbers, fractions and units (see `src/lang`).

> **Status:** Milestone 1 complete (lab recorder + data layer + Wispr adapter).
> Parser (M2), counter screen (M3), owner mode (M4) and polish (M5) follow.

---

## Setup

```bash
npm install
cp .env.example .env     # then edit .env and add your Wispr Flow API key
```

`.env`:

```
WISPRFLOW_API_KEY=fl-xxxxxxxx   # your Wispr Flow developer key (server-side only)
PORT=8787
```

The key is used **only** by the backend proxy (`server/index.mjs`) and is never
sent to the browser.

## Run (dev)

Two processes — the web app and the backend proxy:

```bash
npm run server     # terminal 1: Wispr proxy on :8787
npm run dev        # terminal 2: web app on :5173 (proxies /api -> :8787)
```

Or both at once:

```bash
npm run dev:all
```

Open http://localhost:5173 . Without a key the app still runs; transcription is
disabled and the lab shows "no API key".

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## The Lab (Milestone 1)

`#lab` (the default view). Record real helpers saying real orders, send them
through Wispr Flow, judge each transcript, and export a spreadsheet of accuracy
and latency. The round-trip time is measured against the 1.5s target. These
transcripts become parser test cases in Milestone 2.

## Project layout

```
server/index.mjs        Backend proxy to Wispr Flow (holds the API key)
src/db/                  Dexie schema, types, ~30 seeded items, price history
src/lang/                Interpretation config (packs): digits, fractions, units,
                         yes/no/cancel, phrases. One default pack + a template.
src/audio/               Push-to-talk recorder + 16kHz WAV encoder (pure, tested)
src/recognition/         Swappable adapter interface + Wispr REST adapter + mock
src/lab/                 Lab recorder page, stats, CSV export
```

## Adding a language

Copy `src/lang/packs/template.ts`, give it a unique `id`, fill in the fields
(don't invent spellings — tag anything uncertain `// VERIFY:` and have a native
speaker confirm), and register it in `src/lang/index.ts`. Because Wispr returns
digits for most spoken numbers, you mostly need fraction and unit words, not a
full number-word table. A fuller guide lands with Milestone 5.

## Out of scope

Billing, totals, inventory, payments, accounts, syncing, remote price updates,
AI fallback, voice-added items, native app, hardware.
