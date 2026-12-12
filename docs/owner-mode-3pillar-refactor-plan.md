# Owner-mode 3-pillar refactor — plan

Collapse owner mode from its 6 tabs (**Prices · Voice · Missing · Mandi · History · Data**)
into the **3 pillars** the design calls for — **Prices · Alerts · Settings** — reusing the
existing section components. The light "grocery-fresh" theme is already applied in
`src/styles.css`, so this is structure + re-homing, not a re-skin.

**Designs (source of truth):** `docs/design/Owner{Lock,Prices,Alerts,Settings}.dc.html`
(canvas: https://claude.ai/artifact/UwG9rCupSx6Bdip5nrJSoN).
**Related:** the three mandi features are already built (see
`src/mandi/*`, and the APMC plan in `.claude/plans/`); the tour engine exists in `src/tour/`.

## Decisions (locked with the user, 2026-12-12)
- **Scope:** build **all three stages** below.
- **Languages:** keep **en / hi / kn** only. The Settings hero's Tamil chip is **omitted**
  (not shown disabled). Tamil would be real language support (parser + TTS) — a separate feature.

## Tab → pillar mapping
| Pillar | Design content | Built from |
|---|---|---|
| **Prices** | "Heard but not known" card on top → price list (bilingual rows, ₹/unit, tap-to-edit, **+ Add**) | `MissingItems` + `ListEditor`; `VoiceUpdate` folded into add/edit |
| **Alerts** | 4 signal cards: **bargaining · cheaper nearby · good time to buy · price moved** (Dismiss / Review price) | `MandiMarket` (3 features) + `MandiNudges` (the nudge) |
| **Settings** | reply-language **hero** (toggle + fallback chips) → rows: Change PIN · Backup & restore · Price history · Show me how | `ReplyLangPicker` + `LangPicker` redesigned; `DataIO`; `PriceHistory`; owner tour |

## Stage 1 — Shell + re-home (the bulk, low-risk)
- Rewrite `src/owner/OwnerMode.tsx`: green header (Owner + Lock pill), 3-pill nav, route the
  existing components into the three pillars. No behaviour change inside the sections yet.
- **Prices:** stack `MissingItems` (the amber "heard but not known" card) above `ListEditor`.
- **Alerts:** render `MandiMarket`'s signals + the `MandiNudges` price-moved card as one
  scrolling list; move the area setup (state / district / market / threshold / "Check now")
  into a **collapsible "Mandi setup"** so the signals lead (the design shows only signals).
- **Settings:** list rows that open `DataIO` (Backup & restore), `PriceHistory`, and the
  language controls; move the two language pickers off the always-visible bar into here.

## Stage 2 — New small flows the design introduces
- **Reply-language hero:** replace the `<select>` with a toggle ("Answer in the asking
  language" = `replyLanguage:"auto"`) + fallback-language chips (en/hi/kn).
- **Change PIN** flow (today the PIN is set-once) — reuse `PinPad`.
- **"Forgot PIN? Restore from a backup"** affordance on the lock screen → import.
- Align Alerts card copy to the design's fuller sentences
  ("Onion mandi rate today is ₹18/kg. Don't overpay your supplier.").

## Stage 3 — Owner tour
- Add `data-tour="prices|alerts|settings"` anchors on the pillars.
- Write real owner-tour captions (replace the placeholders in `src/tour/captions.ts`),
  wire `ownerTour` + the **"Show me how (tour)"** row in Settings.
- **Narrated-only — no live mic step** (owner mic is broken).

## Flags / gaps
- **Owner mic is still broken.** The Prices design implies voice-add; keep `VoiceUpdate`
  reachable (an "Add by voice" entry) but **not** the only add path, and no live voice step
  in the owner tour until the mic is fixed.
- **Area setup has no home in the design.** The "Mandi setup" collapsible inside Alerts is a
  fill-the-gap decision, not from the designer.
- **Lock screen** moves to the dark artboard treatment (`OwnerLock.dc.html`); the rest of
  owner mode is light.

## Verification (per stage)
- `npm run typecheck`, `npm test`, `npm run build` stay green at each stage.
- Smoke-test in the preview: enter owner mode, walk the three pillars; Alerts shows the
  demo-history buy-timing keyless; Settings language toggle + Change-PIN work; owner tour
  runs on first unlock and replays from the "Show me how" row.
