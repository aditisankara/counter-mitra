# Design canvas — Counter Mitra (Counter & Owner + intro tour)

Source files for the **Claude Design** canvas that the app's UI was designed from.
These are a point-in-time snapshot of the design mockups, kept in the repo so the
canvas is reproducible from git. They are the *spec*, not the running app — the
design is realised in code under `src/` (see `src/styles.css` for the theme and
`src/tour/` for the walk-through).

- **Live canvas:** https://claude.ai/artifact/UwG9rCupSx6Bdip5nrJSoN
- **Written brief for the tour:** [`../walkthrough-design-brief.md`](../walkthrough-design-brief.md)

## What's here

`canvas.json` is the index (frame positions, order, section labels). Each
`*.dc.html` is one artboard — a self-contained Design Component page (the Claude
Design authoring format). They are **not** wired into the app build and are not
imported anywhere; open them on the canvas above to view/edit.

| Group | Artboards |
|-------|-----------|
| Foundations | `Main.dc.html` — palette, type, iconography, the hero button |
| Counter mode | `CounterIdle` · `CounterListening` · `CounterAnswer` (reply-in-language) · `CounterMore` (which-one / tap grid) |
| Owner mode (3 pillars) | `OwnerLock` · `OwnerPrices` · `OwnerAlerts` (4 mandi signals) · `OwnerSettings` (reply-language hero) |
| Intro tour | `TourWelcome` · `TourTryIt` (live hero) · `TourOwnerAlerts` · `TourDone` |

## Notes

- The mockups show a **light "grocery-fresh" theme** (cream + leaf-green). The app
  has since been restyled to match it (`src/styles.css`).
- The **Owner 3-pillar** layout (Prices / Alerts / Settings) is the design target;
  the shipped owner mode still uses its original tabs until that refactor lands.
- Regional-language strings in the artboards are illustrative and still need a
  native-speaker `VERIFY` pass, same as the rest of the app.
