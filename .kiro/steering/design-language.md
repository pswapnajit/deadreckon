---
inclusion: fileMatch
fileMatchPattern: ["src/ui/**", "src/render/**", "src/styles/**", "index.html"]
---
# Design language: "Séance"

## Mood
A candle-lit drafting room where a dead instrument is called back to life. Elegant and eerie, never cartoonish. Think 19th-century engineering plates seen by candlelight, not plastic pumpkins.

## Screen palette (CSS custom properties in `src/styles/tokens.css`)
- `--ink-0: #0b0a10` background (near-black violet)
- `--ink-1: #15131d` panels; `--ink-2: #221f2e` raised
- `--bone: #e9e2d0` primary text and paper (aged bone)
- `--bone-dim: #a59d8a` secondary text
- `--ember: #ff8a3d` the one accent: actions, the live isopleth ("spirit thread") and focus rings
- `--ghost: #9fe8d0` success, verified certificate
- `--blood: #e0524a` errors only
Contrast: body text at least 7:1 on `--ink-0`, controls at least 4.5:1.

## Type
- Display: **Fraunces** (OFL), optical size high, slight wonk, for titles only.
- UI and numbers: **JetBrains Mono** (OFL). Numbers are tabular.

## The sheet on screen
The nomogram is shown as a sheet of aged bone paper floating in the dark, lit by a soft vignette. The isopleth is an ember-coloured line with a faint glow that follows the pointer or touch. Values read off live in a small brass-style readout.

## Motion
- "Summoning": when a formula becomes valid, scales draw themselves top to bottom (stroke-dash animation, at most 900 ms). Ticks fade in after.
- Respect `prefers-reduced-motion`: no draw-on, no glow pulse.

## Print
`@media print` drops all costume: pure black on white, no glow, no background, exact millimetre sizing. Hide everything except the sheet.

## Accessibility
- Every control works by keyboard. The ruler can be moved with arrow keys after focusing a scale (Up/Down nudges the value).
- The live reading is announced through an `aria-live="polite"` region.
- Never use colour alone to carry meaning.
