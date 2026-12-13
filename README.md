# Counter Mitra

> A voice-first price assistant for Indian kirana counters — built for the Scaler × Wispr Flow **India Runs on Voice** hackathon.

[![Tests](https://img.shields.io/badge/tests-871%20passing-2e7d32)](#quality-and-evidence)
[![Languages](https://img.shields.io/badge/voice-English%20%7C%20Hindi%20%7C%20Kannada-f57c00)](#voice-first-by-design)
[![Offline](https://img.shields.io/badge/offline-PWA%20%2B%20on--device%20voice-1565c0)](#fallbacks-the-app-keeps-working)
[![Safety](https://img.shields.io/badge/prices-never%20guessed-6a1b9a)](#the-safety-rule)

**Track:** Small Business · **Repository:** [github.com/aditisankara/counter-mitra](https://github.com/aditisankara/counter-mitra)

Kirana prices change with every restock and often live only in the owner's head. When the owner steps away, a helper may have to call them while the customer waits. Counter Mitra turns a counter phone into a multilingual price assistant: hold one button, ask _“paav kilo cheeni?”_, and the phone speaks and displays the answer.

The important constraint is also the safety rule: **the app may understand a question with AI, but it can only answer with a price from the owner's catalogue. It never invents one.**

## Demo in 90 seconds

1. Open the app and choose English, हिंदी, or ಕನ್ನಡ.
2. On **Counter**, hold the large mic button and say an item and quantity, for example:
   - “quarter kilo sugar”
   - “आधा किलो चीनी”
   - “ಅರ್ಧ ಕೆಜಿ ಸಕ್ಕರೆ”
3. See the price in large type and hear it spoken aloud.
4. Turn off the network and ask again, or use the item grid: the counter still works.
5. Open **Owner**, set a PIN, and say “increase sugar by 2 rupees” or type a new price.
6. Confirm the proposed change, then ask the counter again.
7. In Owner mode, ask for the latest mandi rate or shop-price history, and review the simulated price-rise alert.

For a local demo:

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). For the bundled demo connection, enter any display name and use `counter-mitra-local-demo-key` as the shop key. No paid API key is required.

## Why this deserves to win

| What judges look for | Counter Mitra's evidence |
|---|---|
| **Problem relevance and impact** | Removes a real bottleneck at small-shop counters for helpers who may be less comfortable reading, typing, or using English-first software. |
| **Voice-first experience** | Push-to-talk is the primary interaction, replies are spoken, the first-run tour is narrated, and Hindi/Kannada/English plus code-mixed item aliases are supported. |
| **Technical execution** | Offline speech runs in the browser with ONNX; the app is an installable PWA; adapters make cloud speech optional; IndexedDB keeps the shop operational locally. |
| **Trust and safety** | Prices are retrieved only from owner-controlled data. Uncertain matches require confirmation; writes are PIN-protected, proposed before execution, logged, and undoable. |
| **Innovation** | A hybrid AI architecture uses models for language understanding and explanation while deterministic code owns arithmetic, permissions, data access, and every mutation. |
| **Usability and polish** | One-button counter UI, large spoken/displayed answers, guided setup, tap fallback, status badges, missing-item learning loop, diagnostics diary, and a built-in evaluation lab. |
| **Scalability** | Language packs, swappable speech adapters, optional PostgreSQL multi-shop catalogues, and a same-origin server proxy allow the same design to expand beyond one shop or language. |

## The product

### Counter mode — for the helper

- Hold to speak; release to answer.
- Ask for an item alone or with a quantity/fraction.
- Hear the answer and see it in large digits.
- Choose between close matches instead of receiving a risky answer.
- Use the item grid when speaking is inconvenient.
- Unknown requests go to the owner's **Missing items** list.

### Owner mode — for the shop owner

- PIN lock with five-minute auto-lock.
- Add items and update prices by voice or form.
- Read back and confirm sensitive changes; undo price updates.
- Record restocks and costs without pretending to be a live inventory system.
- Review shop-price history and APMC/mandi signals.
- Export/import the catalogue as JSON and lookup history as CSV.
- Receive optional browser or WhatsApp price-review alerts.
- Ask grounded questions in English, Hindi, or Kannada.

### The safety rule

The speech engine, fuzzy matcher, or optional LLM may identify an **item**. Only deterministic code can retrieve its **price** from the owner's list and calculate the requested quantity. Unknown, ambiguous, or low-confidence requests do not produce a price.

```mermaid
flowchart LR
    A[Helper speaks] --> B[Speech to text]
    B --> C[Local parser and item matcher]
    C -->|certain| D[Owner catalogue]
    C -->|uncertain| E[Confirm or choose item]
    C -->|unknown| F[Ask owner and log missing item]
    E -->|confirmed| D
    D --> G[Deterministic quantity calculation]
    G --> H[Show and speak price]
```

## Architecture

The phone is the primary system, not a thin client. Cloud services improve recognition, speech quality, market data, and optional sync; they are not required for the core counter flow.

```mermaid
flowchart TB
    subgraph Phone[Counter phone · React PWA]
        UI[Counter and Owner UI]
        VOICE[Speech adapters and on-device ONNX]
        CORE[Parser, matcher, pricing and confirmations]
        DB[(IndexedDB catalogue, history and diary)]
        SW[Service worker and bundled voices]
        UI --> VOICE --> CORE --> DB
        SW --> UI
    end

    subgraph Server[Node server · secrets stay here]
        PROXY[Rate-limited API proxy]
        ASSIST[Validated owner-assistant planner]
        SYNC[Optional catalogue sync]
    end

    VOICE -. optional .-> PROXY
    CORE -. read-only plan .-> ASSIST
    DB <-. optional .-> SYNC
    PROXY -.-> SARVAM[Sarvam / Wispr]
    ASSIST -.-> LLM[OpenAI-compatible LLM]
    CORE -. advisory only .-> MANDI[data.gov.in APMC]
    SYNC -.-> PG[(PostgreSQL)]
```

### Owner assistant: AI plans, deterministic code controls

```mermaid
flowchart TD
    A[Owner speaks or types] --> B{Protected command?}
    B -->|write, arithmetic, confirm, undo| C[Local rules]
    B -->|read-only question with opt-in| D[LLM may select one allowlisted tool]
    B -->|no cloud or no consent| E[Local rules and response templates]
    D --> F[Validate tool and arguments]
    C --> G[Local executor]
    E --> G
    F --> G
    G -->|read| H[Grounded answer with source]
    G -->|write| I[60-second proposal]
    I --> J{Owner confirms?}
    J -->|yes| K[Apply and log]
    J -->|no| L[Cancel]
```

The LLM never receives direct database access. The catalogue is not included in the planning prompt; item phrases are resolved locally. Model-selected tools are read-only. Price changes, item changes, mandi settings, alert dismissal, confirmation, cancellation, undo, and arithmetic stay deterministic.

## Fallbacks: the app keeps working

### End-to-end fallback path

```mermaid
flowchart TD
    A[Ask by voice] --> B{Cloud STT healthy?}
    B -->|yes| C[Sarvam or configured adapter]
    B -->|no| D{Offline model saved or loading?}
    D -->|yes| E[On-device Shruti ONNX]
    D -->|not saved yet and online| F[Browser Web Speech]
    D -->|voice unavailable| G[Tap item grid]
    C --> H[Local match and price lookup]
    E --> H
    F --> H
    G --> H
    H --> I{Confident match?}
    I -->|yes| J[Catalogue price]
    I -->|close| K[Confirm suggestion]
    I -->|no| L[Ask owner; never guess]
    J --> M[Bundled or saved voice]
    M -->|clip unavailable| N[Live cloud TTS]
    N -->|unavailable| O[Device voice plus large text]
```

### Complete fallback matrix

| Capability | Preferred path | Fallbacks, in order | Safe terminal state |
|---|---|---|---|
| **Speech recognition** | Sarvam India-tuned STT, or configured Wispr adapter | On-device Shruti ONNX when the server is unreachable, offline, refused, or resting → browser Web Speech while the offline model is not yet saved | Tap the item grid |
| **Speech output** | Bundled whole-response recording | Saved cloud clip → joined bundled recordings → live Sarvam TTS → bundled price-only recording → device speech synthesis | Large on-screen text remains authoritative |
| **Item matching** | Local exact/fuzzy match against names and aliases | Optional LLM may suggest one existing item ID above a confidence floor → user confirms | Show candidates or “ask the owner”; log the missing term |
| **Price calculation** | Local deterministic unit/fraction calculation | None by design | No answer if item or quantity is unsafe; a model never supplies a price |
| **Owner intent** | Deterministic multilingual rules for protected actions; optional LLM for read-only planning | Local rules and grounded response templates on timeout, malformed call, missing key, no consent, offline state, or rejected output | Ask a clarification or state that data is unavailable |
| **Owner writes** | Local proposal with explicit confirmation | Typed editor if voice is unclear | Expire after 60 seconds or cancel; never silently mutate |
| **Retail catalogue** | Local IndexedDB | Optional PostgreSQL sync; JSON backup/restore | Continue as a local-only shop when database/sync is absent |
| **Mandi/APMC data** | Live data.gov.in feed | Recent cached observations → clearly labelled demo data only when demo mode is enabled | Show unavailable/stale status; never convert wholesale advice into a retail price |
| **Price alerts** | Browser notification | Optional Twilio WhatsApp | Retain the nudge and retry after delivery failure; the price is never changed |
| **Diagnostics** | Last 400 diary entries on the phone | Optional opt-in upload to the app's server | Keep diagnostics local; never store audio, PINs, keys, or phone numbers in diary entries |
| **Connectivity/install** | HTTPS web app | Service-worker cache after first visit | Installable PWA continues locally; setup check reports mic/speaker readiness |

The UI exposes the current path instead of hiding it: **STT API/Device**, **TTS API/Device**, and **THINK AI/Rules/Hybrid/Fallback** labels show what handled the request.

## Voice-first by design

- **Languages:** English, Hindi, and Kannada, including common transliterated and code-mixed shop phrases.
- **On-device listening:** Shruti by Udgam Labs runs through ONNX Runtime Web. The selected language model is downloaded once (about 70 MB) and kept for later offline use.
- **Offline speaking:** bundled regional recordings can compose prices up to ₹9,999.
- **Narrated onboarding:** the walkthrough speaks each step and includes a real “try it” voice moment.
- **Language packs:** digits, units, fractions, confirmations, and response phrases are isolated from the core parser so another language can be added without rewriting the app.

Measured on computer-spoken test questions (a development benchmark, not a claim about real-shop users):

- 678 clear questions: **89% answered correctly**, **7% offered the correct item for confirmation**, and **1 wrong-price result**.
- With loud synthetic hiss: **70% answered correctly**, **15% offered the correct item**, and **4 wrong-price results**.

The built-in **Lab** (`#lab`) records real test clips, compares adapters, captures latency, lets a tester judge transcripts, and exports results to CSV. This is how the team can replace synthetic evidence with field evidence.

## Privacy, trust, and security

- API keys remain in the backend proxy and are never shipped to the browser.
- The owner PIN is stored as a PBKDF2-SHA-256 hash with a random salt, not plaintext.
- Counter helpers cannot change prices; Owner mode auto-locks after five minutes.
- Smart Help requires server enablement **and** explicit owner opt-in on each device.
- Model calls are allowlisted, schema-validated, size-limited, rate-limited, and time-bounded.
- Raw transcripts are not written to server logs; operational logs use a one-way fingerprint.
- Mandi data is advisory, remains in its upstream wholesale unit (normally ₹/quintal), and cannot update retail prices.
- The optional shared catalogue scopes every query to an authenticated shop key.
- The demo connection is device binding for judging, not production authentication.

## Quick start

### Docker

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Docker Compose supplies a local demo shop key; all cloud integrations remain optional.

### Local development

```bash
npm install
cp .env.example .env   # optional; the app works without cloud keys
npm run dev:all
```

- App: [http://localhost:5173](http://localhost:5173)
- API proxy: [http://localhost:8787](http://localhost:8787)

Useful optional environment variables are documented in [`.env.example`](.env.example):

| Integration | Variables | What it adds |
|---|---|---|
| Sarvam | `SARVAM_API_KEY` | India-tuned STT and live TTS |
| Wispr Flow | `WISPRFLOW_API_KEY` | Optional enterprise speech adapter |
| Smart Help | `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`, `OWNER_ASSISTANT_ENABLED=true` | Read-only intent planning and warm grounded explanations |
| APMC | `DATA_GOV_API_KEY` | Live mandi price signals |
| Shared catalogue | `DATABASE_URL`, `DEMO_SHOP_KEYS` | Isolated multi-shop PostgreSQL sync |
| WhatsApp | `TWILIO_*` | Optional price-review alerts |

## Quality and evidence

```bash
npm test
npm run typecheck
npm run build
```

Current verified result:

- **43 test files, 871 tests passing**
- TypeScript typecheck passing
- Production Vite build passing
- Tests cover parsing, multilingual owner commands, every seeded name/alias, offline phrases, prices up to ₹9,999, PIN hashing, alerts, mandi calculations, catalogue isolation, owner-tool validation, diary behavior, and fallbacks

The app also keeps an opt-in diagnostics diary recording the engine chosen, timings, transcript interpretation, result, voice path, and errors without retaining audio.

## Deployment

The production build is one Node process serving the PWA and same-origin `/api/*` proxy:

```bash
npm run build
PORT=3000 node server/index.mjs
```

Deploy behind HTTPS because microphone capture and PWA installation require a secure origin. Add only the integrations needed for that deployment; the counter remains functional without them.

On Android Chrome, open the deployed URL and choose **Add to Home screen**. Run **Setup** once to verify the microphone, active recognition engine, and speaker. **More → Voice without internet** reports whether the offline model is ready.

## Project map

```text
src/audio/          Push-to-talk capture and tested 16 kHz WAV encoder
src/recognition/    Sarvam, Wispr, Web Speech, on-device, and mock adapters
src/offline/        ONNX speech model download, cache, and inference
src/parser/         Normalization, multilingual numbers/units, fuzzy matching
src/counter/        Counter flow, deterministic lookup, tap grid, setup check
src/owner/          PIN, catalogue edits, assistant, history, import/export
src/mandi/          APMC mapping, cached rates, and price-rise nudges
src/alerts/         Browser notification and WhatsApp alert client
src/tour/           Spoken, replayable counter and owner walkthroughs
src/lab/            Voice evaluation, statistics, and CSV export
src/diary/          Privacy-bounded local diagnostics
src/db/             Dexie schema, seeded catalogue, and local persistence
server/             API proxy, validation, alerts, sync, migrations, diary
public/             PWA assets, service worker, offline models and voices
```

Additional references:

- [Technical reference](docs/technical-reference.md)
- [Catalogue API](docs/catalogue-api.md)
- [WhatsApp setup and fallback testing](docs/twilio-whatsapp-testing.md)
- [Walkthrough design brief](docs/walkthrough-design-brief.md)

## Scope boundaries

Counter Mitra is deliberately not a billing, payments, or live inventory system. It records prices and restock notes, answers price questions, and provides advisory wholesale signals. Production account provisioning, cross-device conflict resolution, and field validation with real shop helpers are the next steps beyond this hackathon build.

---

**Counter Mitra makes the shop's own knowledge available in the helper's own language — even when the network, an API, or the owner is unavailable.**
