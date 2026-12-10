# Counter Mitra — Walk-through / Intro mode: design brief

A design-ready spec for two first-run walk-throughs: the **Counter tour** (for the shop helper)
and the **Owner tour** (for the shop owner). Hand this to design; code follows the returned designs.

## Product context (read first)
Counter Mitra is a **voice-first price-lookup** app for a small Indian kirana shop. Target user is
semi-urban/rural and **non-tech-savvy — ease of use is paramount**. The app has two modes:

- **Counter** (default, open to anyone at the till): hold a button, say an item + quantity, the app
  **speaks and shows the price**. Prices come only from the owner's list — never guessed. Tap-grid
  fallback when offline.
- **Owner** (PIN-locked): set prices, see mandi/wholesale alerts, configure language and backups.

Design principle carried from the app: **never signal with text alone — always icon + colour + (spoken) voice.**
The tour must feel like the product, not like a generic coach-mark library.

### The signature move
Both tours **speak each step out loud in the shop's own language** (reuse the app's existing TTS /
`Speaker`, honouring the owner's "reply language" setting). A judge watching the tour is watching the
pitch. Text-only fallback when offline or TTS is unavailable.

---

## Shared mechanics (both tours)
- **Overlay:** dim backdrop + a **spotlight cut-out** over the current target element, plus a **caption
  card**. One target highlighted at a time.
- **Caption card contents:** big icon, one short line of text (spoken aloud), **progress dots**, and
  **Next** + **Skip tour** controls. Large tap targets, high contrast — same visual language as the Counter.
- **Always skippable; never shown twice** unless replayed. Each tour has its own "seen" flag in Settings
  (Dexie): `tourSeenAt` (Counter), `ownerTourSeenAt` (Owner).
- **Replay** entry point in each mode ("Show me how" / "?").
- **Localisation:** all strings run through the lang packs. English drafts below are placeholders; any
  uncertain regional phrasing must be tagged `// VERIFY:` for a native speaker.
- **Non-blocking:** the tour never traps the user; Skip always exits immediately.

Captions below are **intent drafts** — design owns final copy length and tone.

---

## TOUR A — Counter (shop helper)
**Trigger:** auto, once, on first launch after the item list is seeded, on the Counter screen.
Skippable; replayable from the Counter footer.
**Live "try it":** yes — this tour includes a real voice attempt (the money moment).

| # | Target element | Caption (intent) | Interaction / advance |
|---|---|---|---|
| 1 | Whole screen | "This is your price helper. Ask by voice — it says the price out loud." | Next |
| 2 | The hold-to-speak button | "Hold this, say the item and how much, then let go." | Next |
| 3 | The hold button (live) | "Try it: hold and say an item." e.g. *"do kilo pyaaz"* | **Auto-advance when a price answer appears** (hooks the counter's "answered" state). Fallback Next if they skip speaking. |
| 4 | The price display | "It shows and says the price — and only from your list, never a guess." | Next |
| 5 | Tap-grid button | "No internet? Tap the item here instead." | Next |
| 6 | Owner nav link | "Tap Owner to set a PIN. That's where prices are set — no one else can change them." | Next |
| 7 | — | "You're ready." | Done → sets `tourSeenAt` |

**Design notes:** step 3 is the hero — the spotlight should invite the physical "hold" gesture (consider an
animated press hint). Steps must read fine standing at a noisy counter: minimal text, the voice does the work.

---

## TOUR B — Owner (shop owner)
**Trigger:** auto, once, the **first time Owner mode is unlocked** (i.e. right after the owner sets a PIN and
enters). Skippable; replayable from inside Owner mode.
**Live "try it":** **no.** Owner-mode voice input is currently broken, so the Owner tour is **narrated
coach-marks only** — it points and explains, it does not ask the owner to speak. (Add a live price-by-voice
step later, once the owner mic is fixed.)

### Important: this tour assumes the simplified "3 pillars" owner mode
Owner mode is being cut down from 6 tabs to **3 things**. The tour is designed against that target so the
designs push the simplification forward. Mapping of today's tabs → proposed pillars:

- **Prices** — the item list + "update a price" + unrecognised ("missing") items the counter heard but
  couldn't match. *(today: Prices, Voice, Missing)*
- **Alerts** — mandi/wholesale intelligence (see below). *(today: Mandi)*
- **Settings** — reply language, PIN/lock, backup & restore, price history. *(today: language pickers, Data, History)*

> Design flag: if the designer keeps History as its own surface, the tour gains one optional stop. Default is
> to fold it under Settings/Prices.

### The Alerts pillar (what to convey in one breath)
The app reads **daily wholesale (APMC/mandi) prices** and turns them into four owner signals — all
**advisory, never auto-changing a price, never tracking stock**:
1. **Bargaining number** — today's mandi rate per kg, so the owner doesn't overpay a supplier.
2. **Cheapest nearby mandi** — where a commodity is cheaper right now.
3. **Good time to buy** — wholesale is low vs recent weeks → stock up.
4. **Price-moved nudge** — warns when wholesale shifted (±threshold) and the shop's retail price hasn't kept up.

(Features 1–3 are being built; the nudge exists. The tour copy can speak to all four as "your market alerts.")

### Steps

| # | Target element | Caption (intent) | Interaction / advance |
|---|---|---|---|
| 1 | Owner header / whole screen | "This is your private area — only you, with the PIN." | Next |
| 2 | **Prices** pillar | "Your price list. The counter can only ever say these prices. Tap any item to change it." | Next |
| 3 | (within Prices) the "missing/unheard" entry | "Words the counter heard but didn't know show up here — add them once and it learns your shop's names." | Next |
| 4 | **Alerts** pillar | "Your market alerts: today's mandi rate so you don't overpay, where it's cheaper, when to stock up, and a warning when wholesale moves and your price hasn't." | Next |
| 5 | **Settings** pillar → reply-language control | "Pick the language the counter speaks back in. This is the heart of it — your shop, your tongue." | Next |
| 6 | (within Settings) backup/restore | "Back up your list here, or move it to a new phone." | Next |
| 7 | Lock button | "Lock when you step away. Prices stay safe." | Done → sets `ownerTourSeenAt` |

**Design notes:**
- Step 4 is dense — design should consider splitting the Alerts pillar into a small **stack of 2–3 mini-cards**
  the spotlight steps through, rather than one long caption. Flag for the designer's judgement.
- Step 5 (reply language) is the emotional peak of the whole product — give it room; consider the caption
  itself being spoken in the just-selected language as a live demonstration.
- No step may require the owner to speak (mic unfixed). Keep every advance on **Next** or a tap.

---

## Out of scope (first build)
- No forced PIN inside a tour, no blocking gates, no analytics.
- No live voice step in the Owner tour until the owner mic is fixed.
- Owner tour targets the 3-pillar redesign; if the redesign isn't ready, the Owner tour ships after it.

## For the designer — deliverables wanted
1. The **overlay system**: backdrop, spotlight treatment, caption card (icon + text + progress dots +
   Next/Skip), and the replay entry buttons — in **light and dark**, at a phone width.
2. The **press/"hold" hint** animation for Counter step 3.
3. The **Alerts pillar** treatment (one caption vs mini-card stack — recommend one).
4. States: first caption, a mid-tour caption, the live "try it" waiting state, and the "Done" state.

## For engineering (after designs land)
- New `src/tour/`: a `Tour` overlay component + `useTour` hook + per-tour step registry (target
  selector/ref, caption key, optional `advanceOn` condition).
- Spotlight positioned from each target's `getBoundingClientRect()`. No new dependency (no react-joyride).
- Captions spoken via the existing `Speaker` in the current reply language; text-only fallback offline.
- Counter step 3 auto-advances on the counter's "answered" phase.
- Flags `tourSeenAt` / `ownerTourSeenAt` added to Settings (same pattern as `mandiLastFetchAt`).
- Tour strings in the lang packs; `// VERIFY:` on uncertain regional phrasing.
