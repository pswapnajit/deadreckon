# Implementation Plan: seance-ui

> **Status (Dec 1, 2026).** Kiro wrote this spec. Kiro's free monthly credits ran out before it could start the tasks, so they were carried out by another coding agent (Claude Code) working from this file and the steering docs. Deviations: summon logic lives in `src/ui/app.ts` (no separate `summon.ts`); the service worker is `public/sw.js`; DOM-level unit tests (optional tasks marked `*`) were not written. Share-link round-trip tests are in `tests/ui/state.test.ts`. The ruler also solves backwards (drag the answer), which this spec did not ask for.


## Overview

This plan builds the séance UI in seven dependency-ordered groups: (1) CSS foundation and app scaffold, (2) service worker, (3) the Summon form and live validation, (4) nomogram display and summoning animation, (5) the spirit-thread ruler, (6) the Crypt specimen library, and (7) print/export/share plus accessibility polish. Each group builds on the previous; no step leaves orphaned code that isn't wired into the running app.

## Tasks

- [x] 1. Create CSS token file and global styles
  - Create `src/styles/tokens.css` with all eight palette custom properties (`--ink-0` through `--blood`), `@font-face` declarations for Fraunces (regular and italic) and JetBrains Mono pointing to `public/fonts/*.woff2`, global box-sizing reset, body background and font defaults, always-visible `:focus-visible` ring in `--ember`, print-media overrides hiding all UI chrome, and `prefers-reduced-motion` overrides disabling animations.
  - _Requirements: S3-R8.1, S3-R8.2, S3-R8.4, S3-R8.9_

- [x] 2. Create app shell scaffold (`app.ts`, `index.html`)
  - Create `src/ui/app.ts` defining the `AppState` type and `DEFAULT_STATE`, the `state` singleton, the `setState(patch)` / `render(state)` functions (stubs calling empty per-module update functions), and the `writeHash` / `readHash` utilities.
  - Update `index.html` to import `tokens.css` and `main.ts`, and add the top-level DOM scaffold: `<header>` with app title "DeadReckon" and tagline, `<nav>` with Summon and Crypt navigation buttons, `<main>` containing a `.summon-panel` and a `.crypt-panel` (one visible at a time), a `.cert-banner`, a `.medical-banner`, a `.nomogram-container`, and an `aria-live="polite"` region.
  - Wire `main.ts` to call `initApp()` from `app.ts` on `DOMContentLoaded`.
  - _Requirements: S3-R1.3, S3-R1.4, S3-R1.5, S3-R1.8, S3-R2.1_

- [x] 3. Implement URL hash serialisation
  - Implement `writeHash(state)` in `app.ts`: JSON-stringify the `HashPayload` fields, base64url-encode, write to `window.location.hash` via `history.replaceState`.
  - Implement `readHash()`: decode the hash on page load, validate schema version `v=1`, return the parsed `HashPayload` or `null`.
  - In `initApp()`, call `readHash()` on `DOMContentLoaded` and merge the result into `AppState` before first render.
  - Add a 300 ms debounce wrapper around `writeHash` for transient edits (formula keystrokes, range changes, ruler drag).
  - _Requirements: S3-R1.5, S3-R1.6_
  - [x]* 3.1 Write unit tests for hash round-trip
    - Test that serialising a known `AppState` and deserialising produces deep-equal fields.
    - Test that a malformed hash string returns `null` without throwing.
    - _Requirements: S3-R1.5_

- [x] 4. Implement view routing
  - In `app.ts`, implement `setView(view: View)`: toggle `hidden` attribute on `.summon-panel` and `.crypt-panel` based on `state.view`.
  - Wire the two `<nav>` buttons to call `setState({ view: 'summon' | 'crypt' })`.
  - Ensure the `<nav>` buttons set `aria-current="page"` on the active view button.
  - _Requirements: S3-R1.3, S3-R1.4_

- [x] 5. Implement service worker (`sw.ts`)
  - Create `src/sw.ts` with a versioned `CACHE_NAME`, `install` event that opens the cache and adds the `PRECACHE_URLS` list, `activate` event that deletes old-version caches, and `fetch` event handler that responds cache-first with network fallback.
  - Add a Vite plugin (or build script hook) in `vite.config.ts` that generates the `PRECACHE_URLS` array from the build manifest and injects it into the compiled `sw.js`.
  - Register the service worker in `app.ts` on `window load`.
  - _Requirements: S3-R1.1, S3-R1.2_

- [x] 6. Implement formula input and live validation (`summon.ts`)
  - Create `src/ui/summon.ts` exporting `initSummonForm(container: HTMLElement, setState: SetState)`.
  - Render a `<form>` containing a labelled `<input type="text" id="formula">` with placeholder `z = x + y`, a `<output>` for the detected output variable name, and a `<button type="submit">` "Summon" button (initially disabled).
  - Attach an `input` event listener to the formula field that starts a 300 ms debounce timer.
  - On debounce fire: call `parse(formula)`. On parse error, show the error string in a `role="alert"` `<p>` adjacent to the formula input using `--blood` colour, and hide variable cards. On parse success, call `separate` from the engine, show separate error if any, or call `renderVariableCards(form)` and enable the Summon button if all cards are valid.
  - _Requirements: S3-R2.1, S3-R2.2, S3-R2.3, S3-R2.4, S3-R2.5, S3-R2.6, S3-R2.10, S3-R2.11_
  - [ ]* 6.1 Write unit tests for formula input validation
    - Valid formula `z = x + y` → variable cards rendered, Summon enabled.
    - Invalid formula `z = x ++ y` → error element has `role="alert"`, Summon disabled.
    - Unseparable formula `z = x * y + x` (mixes variables in one additive term) → separability error shown.
    - _Requirements: S3-R2.3, S3-R2.5_

- [x] 7. Implement variable cards (`summon.ts`)
  - Add `renderVariableCards(form: SeparableForm)` inside `summon.ts`: for each non-output variable in `form.terms`, create a `<fieldset class="var-card">` with `<legend>`, numeric `min` / `max` inputs, text `unit` input, and optional `example` input. The output variable gets a read-only `<output>` display, not a card.
  - Pre-populate card inputs from `AppState.variables` if the variable already has a saved config.
  - Validate on each card input change: `min < max`, both values are finite numbers, example (if entered) is within `[min, max]`. Show inline errors in `--blood` on the card; disable Summon while any card is invalid.
  - On any valid card change, store the new config in `AppState.variables` and trigger `setState` with the updated variables after a 300 ms debounce, which triggers re-render (S3-R3.7).
  - _Requirements: S3-R3.1, S3-R3.2, S3-R3.3, S3-R3.4, S3-R3.5, S3-R3.6, S3-R3.7, S3-R3.8_
  - [ ]* 7.1 Write unit tests for variable card validation
    - `min >= max` → error on card, Summon disabled.
    - Non-numeric min → error on card.
    - Example value outside range → warning on card, `exampleInputs` excludes that variable.
    - _Requirements: S3-R3.2, S3-R3.3, S3-R3.6_

- [x] 8. Implement the full Summon pipeline (`summon.ts`)
  - Add `onSummon()` handler on form submit: call `parse` → `separate` → `layout` → `certify` → `renderSheet` in sequence, stopping and showing the error at the first failure. On success, call `setState({ currentGeometry, currentCertificate, currentSvg, isopleths: computeInitialIsopleths(geometry) })`.
  - `computeInitialIsopleths(geometry)` returns one `IsopleathPosition` per column, each set to the column's midpoint `(rangeMin + rangeMax) / 2`.
  - Build `SheetMeta` from `AppState`: `title`, `formula`, `units`, `ranges`, `exampleInputs` (from non-warned example values), `isMedical`, `paperSize`.
  - _Requirements: S3-R2.7, S3-R2.8, S3-R2.9_
  - [ ]* 8.1 Write unit tests for the full Summon pipeline
    - `z = x + y` with valid ranges → `state.currentSvg` is non-null and starts with `<?xml`.
    - `layout` failure (paper too narrow) → error shown in nomogram area, `state.currentSvg` is null.
    - _Requirements: S3-R2.7, S3-R2.8_

- [x] 9. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement nomogram display and cert banner (`app.ts`)
  - Add `updateNomogram(state)` in `app.ts`: set `.nomogram-container` innerHTML to `state.currentSvg` (or clear it on null). Guard against XSS by confirming the SVG comes from `renderSheet` (the string is engine-produced, not user HTML).
  - Add `updateCertBanner(state)`: when `currentCertificate` is non-null, write the `summary` text into `.cert-banner`; apply `--blood` colour if `warnAbove5Percent` is true, `--ghost` otherwise.
  - Add `updateMedicalBanner(state)`: show the medical banner `"Verify against your local protocol before clinical use."` when `state.isMedical` is true; hide it otherwise. The banner must be present in both screen and print modes — do not use `display:none` in the print stylesheet for this element.
  - Apply a soft box-shadow vignette to `.nomogram-container` via CSS and ensure the container scales the SVG proportionally with `max-width: 100%` and `height: auto` on the inner `<svg>`.
  - _Requirements: S3-R4.1, S3-R4.4, S3-R4.6, S3-R4.7, S3-R4.8, S3-R6.4_
  - [ ]* 10.1 Write unit tests for display / banner logic
    - `currentGeometry = null` → Print and Export buttons have `disabled` attribute.
    - `warnAbove5Percent = true` → cert banner text uses `--blood` colour class.
    - `isMedical = true` → medical banner is in DOM and not hidden.
    - _Requirements: S3-R4.6, S3-R4.7, S3-R6.4, S3-R7.6_

- [x] 11. Implement summoning animation (`app.ts`, `tokens.css`)
  - In `updateNomogram`, after inserting the SVG, add class `is-summoning` to the nomogram container. This class triggers a CSS animation on `.scale-line` elements: set `stroke-dasharray` to the element's total length, animate `stroke-dashoffset` from full length to 0 over 900 ms (staggered per column using CSS animation-delay). Tick marks use a `fade-in` animation starting after the lines finish.
  - Add a `transitionend` / `animationend` listener to remove the `is-summoning` class after all animations complete.
  - In `tokens.css` under `@media (prefers-reduced-motion: reduce)`, override `.scale-line` and `.tick-mark` animations to `animation: none; opacity: 1` so the nomogram appears instantly.
  - _Requirements: S3-R4.2, S3-R4.3_

- [x] 12. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Implement the spirit-thread ruler overlay (`ruler.ts`)
  - Create `src/ui/ruler.ts` exporting `initRuler(overlayContainer: HTMLElement, setState: SetState)` and `ruler.update(state: AppState)`.
  - In `initRuler`, create an `<svg id="ruler-overlay">` absolutely positioned over the nomogram container, with matching `viewBox` and `pointer-events="all"`.
  - Add a `<defs>` block containing a `feDropShadow` glow filter. Apply the filter to the spirit-thread line. Suppress it under `prefers-reduced-motion` via a media-query CSS rule.
  - Render one `<circle class="scale-handle" tabindex="0">` per scale column at the current isopleth position.
  - In `ruler.update(state)`: resize the overlay to match the displayed SVG's bounding rect; update the spirit-thread `<line>` endpoints; reposition each scale handle circle.
  - _Requirements: S3-R5.1, S3-R5.5, S3-R5.9_

- [x] 14. Implement ruler drag and pointer events (`ruler.ts`)
  - Attach `pointerdown`, `pointermove`, `pointerup` listeners to the overlay SVG.
  - On pointer event: find the nearest scale column by x-coordinate, convert the pointer y to `positionMm` using the displayed SVG's CSS scale factor and `PX_PER_MM`, clamp to `[column.scale.rangeMin, column.scale.rangeMax]`.
  - Call `readIsopleth(geometry, { scaleIndex, positionMm }, otherKnown)` from the engine.
  - On `{ ok: true }`: call `setState({ isopleths: updatedPositions })`, which triggers `ruler.update` and updates the aria-live region.
  - On `{ ok: false }`: write the error string to the aria-live region; do not change isopleth positions.
  - Implement solve-for-any-variable: when the user drags on the output scale (last column), use the result's input positions as the known values.
  - _Requirements: S3-R5.2, S3-R5.3, S3-R5.4, S3-R5.8, S3-R5.10_
  - [ ]* 14.1 Write unit tests for ruler drag clamping
    - Drag position below `rangeMin` → clamped to `rangeMin`.
    - Drag position above `rangeMax` → clamped to `rangeMax`.
    - _Requirements: S3-R5.8_

- [x] 15. Implement ruler keyboard navigation and aria-live (`ruler.ts`)
  - Add `keydown` event listeners to each `.scale-handle` circle: ArrowUp advances the value by one tick step, ArrowDown retreats by one tick step, Home jumps to `domainMin`, End jumps to `domainMax`. Each key press calls `setState` with the updated `isopleths`.
  - After every position change (drag or keyboard), update the `aria-live="polite"` region within 100 ms. Format: `"{outputVar} = {value} {unit}"`, or `"{inputVar} = {value} {unit}  →  {outputVar} = {value} {unit}"` in solve-for mode.
  - _Requirements: S3-R5.6, S3-R5.7_
  - [ ]* 15.1 Write unit tests for keyboard navigation and aria-live
    - ArrowUp on focused handle → position advances by one tick step.
    - Home → position is at `domainMin`.
    - After position change → aria-live region text is updated.
    - _Requirements: S3-R5.6, S3-R5.7_

- [x] 16. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 17. Implement the Crypt specimen library (`crypt.ts`)
  - Create `src/ui/crypt.ts` exporting `initCrypt(container: HTMLElement, setState: SetState, specimens: Specimen[])`.
  - Render specimen cards as `<article class="specimen-card" tabindex="0" role="button">` elements inside a CSS grid. Each card contains the specimen title (`<h3>`), formula (`<code>`), description (`<p>`), and a `.medical-badge` span (shown only when `isMedical: true`).
  - Attach `click` and `keydown` (Enter/Space) listeners to each card. On activation, call `setState` with all specimen fields plus `view: 'summon'`.
  - Import all specimens from `src/specimens/index.ts` using static imports (no dynamic import at runtime).
  - Highlight the active specimen card with `--ember` border when `state.specimenId === s.id`.
  - _Requirements: S3-R6.1, S3-R6.2, S3-R6.3, S3-R6.5, S3-R6.6, S3-R6.7_
  - [ ]* 17.1 Write unit tests for the Crypt
    - All specimens rendered as cards.
    - Medical specimen card has `.medical-badge` element.
    - Card activation calls `setState` with correct fields and `view: 'summon'`.
    - _Requirements: S3-R6.1, S3-R6.2, S3-R6.3_

- [x] 18. Implement print and SVG export (`app.ts`)
  - Add `updateButtons(state)` in `app.ts`: enable/disable the Print and Export SVG buttons based on `state.currentSvg !== null`. When disabled, set `title` attribute to `"Enter a valid formula first."`.
  - Wire the Print button click to call `printSheet()` from `render/sheet.ts`.
  - Wire the Export SVG button click to call `exportSVG(state.currentSvg!, deriveFilename(state.title))` from `render/sheet.ts`.
  - Add a paper-size `<select>` control (options A4 / Letter) in the Summon panel; on change, call `setState({ paperSize })` and re-summon to re-render at the new size.
  - In `tokens.css`, ensure the `@media print` block includes `@page { size: 210mm 297mm; margin: 0; }` for A4 (a second `@page` rule or dynamic injection via `app.ts` for Letter).
  - _Requirements: S3-R7.1, S3-R7.2, S3-R7.3, S3-R7.4, S3-R7.5, S3-R7.6, S3-R1.7_
  - [ ]* 18.1 Write unit tests for buttons and export
    - `currentSvg = null` → both buttons have `disabled` attribute.
    - `currentSvg` is set → both buttons are enabled.
    - _Requirements: S3-R7.6_

- [x] 19. Accessibility audit and polish
  - Audit all interactive controls for keyboard reachability: Tab order must include formula input, all variable card inputs, Summon button, paper-size select, Print button, Export button, nav buttons, and specimen cards.
  - Ensure all `<input>` and `<select>` elements have associated `<label>` elements (using `for`/`id`).
  - Ensure error messages use `aria-describedby` to link error `<p>` elements to their parent input, or carry `role="alert"`.
  - Run a contrast check: body text (`--bone` on `--ink-0`) must meet 7:1; interactive control text must meet 4.5:1.
  - Add `aria-label` attributes to icon-only controls and to the nomogram container.
  - _Requirements: S3-R8.2, S3-R8.3, S3-R8.4, S3-R8.5, S3-R8.6, S3-R8.8_

- [x] 20. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Tasks 1–5 are foundational: nothing else compiles cleanly until they exist.
- The Ruler (tasks 13–15) depends on a rendered nomogram (task 10) being in the DOM; complete tasks 8–10 first.
- The service worker (task 5) only precaches files that exist in `dist/`; it must be developed alongside the build configuration, not before `vite.config.ts` is settled.
- All engine and render imports in `src/ui/` are pure function calls; no DOM types leak into `src/engine/` or `src/render/`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["4", "5"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["6.1"] },
    { "id": 5, "tasks": ["7.1"] },
    { "id": 6, "tasks": ["8.1"] },
    { "id": 7, "tasks": ["9"] },
    { "id": 8, "tasks": ["10.1", "11"] },
    { "id": 9, "tasks": ["12"] },
    { "id": 10, "tasks": ["13"] },
    { "id": 11, "tasks": ["14.1"] },
    { "id": 12, "tasks": ["15.1"] },
    { "id": 13, "tasks": ["16"] },
    { "id": 14, "tasks": ["17.1", "18.1"] },
    { "id": 15, "tasks": ["19"] },
    { "id": 16, "tasks": ["20"] }
  ]
}
```
