# Requirements Document

## Introduction

The séance UI is the haunted app shell for DeadReckon. It lives entirely in `src/ui/` and wires the pure engine and render layers into a usable, accessible, offline-capable browser application. Users type a formula, configure variable ranges and units, and watch a print-ready nomogram materialise in front of them. A draggable "spirit thread" isopleth lets them read values live. The "Crypt" specimen library provides curated formulas for immediate use. Everything works offline after first load; the full current state is stored in the URL hash for sharing and bookmarking.

This spec covers four DOM modules (`app.ts`, `summon.ts`, `crypt.ts`, `ruler.ts`), a CSS token file (`src/styles/tokens.css`), and a service worker (`src/sw.ts`).

## Glossary

| Term | Definition |
|------|------------|
| **App** | The root module `src/ui/app.ts` that owns the app-level state, the hash serialiser, and the view router. |
| **Summon_Form** | The formula-entry and variable-configuration UI implemented in `src/ui/summon.ts`. |
| **Crypt** | The specimen library browser implemented in `src/ui/crypt.ts`. |
| **Ruler** | The draggable spirit-thread isopleth overlay implemented in `src/ui/ruler.ts`. |
| **Spirit_Thread** | The ember-coloured isopleth line drawn by the Ruler over the displayed nomogram. |
| **AppState** | The plain TypeScript object that holds the current formula, ranges, units, example values, paper size, active isopleth positions, and view name. |
| **Hash** | The URL fragment (`window.location.hash`) used to serialise and restore AppState without a server. |
| **Specimen** | A curated formula object in `src/specimens/` with title, formula, variable ranges, units, an optional example, and an optional medical flag. |
| **Summoning_Animation** | The stroke-dasharray draw-on animation that reveals scale lines top-to-bottom when a valid nomogram is first rendered, with a duration of at most 900 ms. |
| **Solve_For** | The mode in which the user drags the Spirit_Thread on the output scale and the UI computes one of the input values. |
| **Service_Worker** | The script at `src/sw.ts` that caches the app shell on first load and serves it offline. |
| **PaperSize** | A string enum `'A4' | 'Letter'` that the user selects and that propagates to the render layer. |
| **Result** | Discriminated union `{ ok: true; value: T } \| { ok: false; error: string }` shared with the engine. |

## Requirements

### S3-R1: App Shell and Offline

**User Story:** As a user in a low-resource setting, I want the app to work offline after first load so that I can produce nomograms without an internet connection.

#### Acceptance Criteria

1. WHEN the browser loads the app for the first time, THE Service_Worker SHALL register and precache the app shell (HTML, JS bundles, CSS, and self-hosted font files) so that subsequent loads succeed with no network connection.

2. WHEN the browser is offline and the user navigates to the app URL, THE Service_Worker SHALL serve the precached shell and THE App SHALL load and function without network errors.

3. THE App SHALL present a single-page layout with two named views: `'summon'` (formula entry and nomogram display) and `'crypt'` (specimen library). THE App SHALL show the `'summon'` view by default.

4. WHEN the user clicks the navigation control to switch views, THE App SHALL update the visible view without a full page reload and SHALL update the Hash to reflect the active view.

5. THE App SHALL read the Hash on initial load and restore AppState (formula, ranges, units, paper size, active view, and isopleth positions) so that a shared URL opens at the same state the sender had.

6. WHEN AppState changes (formula edit, range edit, unit edit, paper-size change, isopleth movement), THE App SHALL update the Hash within 300 ms so the browser history entry reflects the current state.

7. WHEN the user selects the paper size, THE App SHALL update AppState.paperSize to the selected value (`'A4'` or `'Letter'`) and SHALL trigger a re-render of the nomogram sheet at the new dimensions.

8. THE App SHALL display the app title "DeadReckon" and a brief tagline in the app header. The tagline SHALL be visible in screen mode and hidden by the print stylesheet.

---

### S3-R2: Formula Input and Live Validation

**User Story:** As a user, I want to type a formula and immediately see whether it is valid and separable so that I know when I can proceed to view the nomogram.

#### Acceptance Criteria

1. THE Summon_Form SHALL render a single-line text input for the formula string, labelled "Formula", with placeholder text showing an example such as `z = x + y`.

2. WHEN the user types in the formula input, THE Summon_Form SHALL call `parse` from the engine within 50 ms and display the parse result.

3. WHEN `parse` returns `{ ok: false }`, THE Summon_Form SHALL display the parse error message adjacent to the formula input using the `--blood` colour, and SHALL NOT attempt separability analysis or layout.

4. WHEN `parse` returns `{ ok: true }`, THE Summon_Form SHALL call `separate` from the engine and display the separability result.

5. WHEN `separate` returns `{ ok: false }`, THE Summon_Form SHALL display the separability error message adjacent to the formula input using the `--blood` colour, and SHALL NOT attempt layout.

6. WHEN both `parse` and `separate` succeed, THE Summon_Form SHALL display a list of variable cards (see S3-R3) for every non-output variable and SHALL enable the "Summon" action.

7. WHEN the user submits the formula (by pressing Enter or clicking the Summon button), THE Summon_Form SHALL call `layout` and `certify` from the engine using the current ranges and paper size, then call `renderSheet` from the render layer, and display the returned SVG in the nomogram display area.

8. IF `layout` or `certify` returns `{ ok: false }`, THEN THE Summon_Form SHALL display the error message in the nomogram display area using the `--blood` colour and SHALL NOT display a partial nomogram.

9. IF `renderSheet` returns `{ ok: false }`, THEN THE Summon_Form SHALL display the render error message in the nomogram display area.

10. WHILE the formula input is empty, THE Summon_Form SHALL display a prompt to enter a formula and SHALL NOT show variable cards or error messages.

11. THE Summon_Form SHALL debounce live validation at 300 ms after the last keystroke so that partial formula edits during typing do not trigger `separate` or `layout` on every character.

---

### S3-R3: Variable Configuration

**User Story:** As a user, I want to configure the range and unit for each variable in my formula so that the nomogram is calibrated for my use case.

#### Acceptance Criteria

1. WHEN the formula is successfully parsed and separated, THE Summon_Form SHALL render one variable card per non-output variable. Each card SHALL contain: the variable name, a numeric minimum input, a numeric maximum input, a text unit input, and an optional example-value input.

2. WHEN the user edits a range minimum or maximum, THE Summon_Form SHALL validate that minimum is strictly less than maximum. IF the constraint is violated, THE Summon_Form SHALL display an inline error on the affected card using the `--blood` colour.

3. THE Summon_Form SHALL accept only finite numeric values for range inputs. WHEN a non-numeric or non-finite value is entered, THE Summon_Form SHALL display an inline error on the card.

4. WHEN the formula specifies an output variable, THE Summon_Form SHALL render a read-only display showing the output variable name; it SHALL NOT show range or unit inputs for the output variable.

5. WHEN the user enters a unit string for a variable, THE Summon_Form SHALL store it in AppState.units and include it in SheetMeta when calling `renderSheet`.

6. WHEN the user enters an example value for a variable, THE Summon_Form SHALL validate that it lies within the configured `[min, max]` range. IF the value is outside the range, THE Summon_Form SHALL display an inline warning and SHALL NOT include that variable's example value in `SheetMeta.exampleInputs`.

7. WHEN all variable cards have valid ranges and the formula is separable, THE Summon_Form SHALL automatically re-run validation and re-render the nomogram within 500 ms of any range, unit, or example value change.

8. THE Summon_Form SHALL preserve per-variable configuration (ranges, units, example values) in AppState so that switching to the Crypt view and returning does not lose the user's entries.

---

### S3-R4: Nomogram Display

**User Story:** As a user, I want to see the rendered nomogram sheet displayed on-screen in screen mode so that I can inspect it before printing.

#### Acceptance Criteria

1. WHEN `renderSheet` returns `{ ok: true }`, THE App SHALL insert the returned SVG string into the nomogram display area as inline SVG and SHALL apply the screen-mode Séance palette through CSS class selectors.

2. WHEN a new nomogram is rendered after a formula change, THE App SHALL trigger the Summoning_Animation: scale lines SHALL draw themselves from top to bottom using a stroke-dasharray transition over at most 900 ms, and tick marks SHALL fade in after the lines complete.

3. WHERE the user has `prefers-reduced-motion` enabled, THE App SHALL skip the Summoning_Animation and display the nomogram immediately at full opacity with no stroke-dash transition.

4. THE App SHALL display the nomogram as a bone-coloured sheet (`--bone` background) floating in the dark (`--ink-0` page background) with a soft box-shadow vignette.

5. WHEN the nomogram display area is narrower than the SVG's declared width, THE App SHALL scale the displayed SVG proportionally using CSS so the full sheet is visible without horizontal scrolling, while preserving the SVG's aspect ratio.

6. WHEN the accuracy certificate has `warnAbove5Percent: true`, THE App SHALL show the certificate warning text using the `--blood` colour in a banner above the nomogram display.

7. WHEN the accuracy certificate has `warnAbove5Percent: false`, THE App SHALL show the certificate summary text using the `--ghost` colour in the same banner area.

8. THE App SHALL display a "Print" button and an "Export SVG" button adjacent to the nomogram. Both buttons SHALL be disabled when no valid nomogram has been rendered.

---

### S3-R5: Spirit Thread — Isopleth Ruler

**User Story:** As a user, I want to drag a straight ruler across the nomogram to read off a computed value live so that I can explore the formula interactively.

#### Acceptance Criteria

1. WHEN a valid nomogram is displayed, THE Ruler SHALL overlay an ember-coloured straight line (`--ember`) across all scale columns, representing the current isopleth position.

2. THE Ruler SHALL be draggable: WHEN the user clicks or touches the Spirit_Thread or any point on the nomogram SVG, THE Ruler SHALL update its position to pass through the pointer position on the nearest scale column, call `readIsopleth` from the engine, and update the live readout.

3. THE Ruler SHALL support solve-for-any-variable: WHEN the user drags on the output scale column, THE Ruler SHALL compute the corresponding input scale intersection values and display them in the `aria-live` region.

4. WHEN the user drags on any input scale column, THE Ruler SHALL compute the output value and display it in the `aria-live` region.

5. THE Ruler SHALL render the Spirit_Thread as an ember-coloured line with a faint box-shadow glow (CSS `filter: drop-shadow`). WHERE `prefers-reduced-motion` is active, THE Ruler SHALL suppress the glow effect and render a plain ember-coloured line without shadow.

6. WHEN the user focuses a scale column's interactive region using keyboard Tab navigation, THE Ruler SHALL make that scale's position indicator focusable and SHALL allow the user to move it with ArrowUp and ArrowDown keys, adjusting the value by one tick step per keypress.

7. WHEN the Ruler position changes by any means (drag or keyboard), THE Ruler SHALL update an `aria-live="polite"` region within 100 ms with a plain-language string of the form `"{outputVar} = {value} {unit}"`, or the full set of values when in solve-for mode.

8. THE Ruler SHALL clamp drag positions to the scale's `[rangeMin, rangeMax]` in mm; it SHALL NOT allow the Spirit_Thread to be dragged outside the printed scale line.

9. WHEN the nomogram changes (new formula or new ranges), THE Ruler SHALL reset to the midpoint of each scale so the initial Spirit_Thread position is always valid.

10. WHEN `readIsopleth` returns `{ ok: false }`, THE Ruler SHALL display the error string in the `aria-live` region and SHALL NOT crash or leave the Spirit_Thread in an indeterminate position.

---

### S3-R6: Crypt Specimen Library

**User Story:** As a user who does not know what formula to type, I want to browse a library of curated nomograms and load one with a click so that I can immediately use a verified specimen.

#### Acceptance Criteria

1. THE Crypt SHALL display all specimen objects from `src/specimens/` as a grid or list of cards. Each card SHALL show the specimen's title, formula string, and a one-line description.

2. WHEN the user clicks a specimen card, THE Crypt SHALL load the specimen's formula, ranges, units, example inputs, and medical flag into AppState and SHALL switch the active view to `'summon'`, triggering a full re-render.

3. WHEN a specimen has `isMedical: true`, THE Crypt SHALL display a prominent visual indicator on its card (the text `"Medical — verify protocol"` in `--ember` colour) so that medical specimens are identifiable before loading.

4. WHEN the user loads a medical specimen, THE App SHALL display the medical safety note text `"Verify against your local protocol before clinical use."` in a prominent banner above the nomogram display area in both screen and print modes.

5. THE Crypt SHALL support keyboard navigation: Tab moves between cards, Enter or Space activates the focused card.

6. WHEN the Crypt is opened while a formula is already in AppState, THE Crypt SHALL show the current state of that formula's title (if from a specimen) as the active selection, so the user can see which specimen is loaded.

7. THE Crypt view SHALL be reachable via the `'crypt'` Hash value and SHALL be restorable from that Hash on page load.

---

### S3-R7: Print and SVG Export

**User Story:** As a user who wants a physical copy of the nomogram, I want to print the sheet or download it as an SVG so that I have an offline copy that works with no power.

#### Acceptance Criteria

1. WHEN the user clicks the "Print" button, THE App SHALL call `printSheet` from the render layer, which triggers `window.print()`.

2. WHEN `window.print()` is called, THE App's print stylesheet (`@media print`) SHALL hide all UI elements except the nomogram SVG, SHALL override all screen-mode colours to pure black on white, and SHALL remove glow effects, so that the printed sheet is clean black on white.

3. THE App's print stylesheet SHALL include an `@page` rule that sets `size: 210mm 297mm` for A4 or `size: 215.9mm 279.4mm` for Letter and sets `margin: 0`, matching AppState.paperSize.

4. WHEN the user clicks the "Export SVG" button, THE App SHALL call `exportSVG` from the render layer with a filename derived from the sheet title and SHALL trigger a browser download of the SVG file.

5. THE exported SVG SHALL be the same string returned by `renderSheet` with embedded fonts, so the file renders correctly when opened offline in any SVG-capable browser.

6. WHEN no nomogram has been rendered yet (AppState contains no geometry), THE App SHALL keep both the Print and Export buttons disabled and SHALL display a tooltip explaining that a valid formula must be entered first.

---

### S3-R8: Accessibility and Design Language

**User Story:** As a user with motor or visual impairments, I want the entire app to be operable by keyboard and to meet contrast requirements so that I can use DeadReckon without barriers.

#### Acceptance Criteria

1. THE App SHALL apply the Séance palette CSS custom properties from `src/styles/tokens.css` as the global colour scheme: `--ink-0` (#0b0a10) for page background, `--bone` (#e9e2d0) for primary text and the sheet surface, `--ember` (#ff8a3d) for actions and the Spirit_Thread, `--ghost` (#9fe8d0) for success states, and `--blood` (#e0524a) for errors.

2. THE App SHALL ensure body text achieves a contrast ratio of at least 7:1 against `--ink-0`, and interactive controls achieve at least 4.5:1.

3. THE App SHALL ensure all interactive controls (formula input, range inputs, unit inputs, Summon button, Print button, Export button, specimen cards, view navigation, Ruler drag handles) are reachable and operable by keyboard Tab and Enter/Space without a mouse.

4. THE App SHALL render visible focus rings on all interactive elements using the `--ember` colour at all times (focus rings SHALL NOT be suppressed by `outline: none`).

5. WHEN the Spirit_Thread is dragged or moved by keyboard, THE Ruler SHALL update the `aria-live="polite"` region with the current reading within 100 ms so that screen-reader users receive the value.

6. WHEN an error message is displayed (parse error, range error, layout error), THE App SHALL ensure the error is associated with its input via `aria-describedby` or rendered in an `role="alert"` region so that screen readers announce it without user action.

7. WHERE `prefers-reduced-motion` is set, THE App SHALL suppress: the Summoning_Animation stroke-dash draw-on, the Spirit_Thread glow pulse, and any other CSS transition or animation longer than 200 ms, substituting an immediate display.

8. THE App SHALL use semantic HTML: `<main>` for the primary content area, `<nav>` for view navigation, `<form>` for the Summon_Form, `<button>` for all actions, and appropriate `<label>` elements associated with every input.

9. THE App SHALL apply the Fraunces font for display headings and JetBrains Mono for all numeric and code text without loading these fonts from any CDN; they SHALL be served from `public/fonts/` via the CSS `@font-face` declarations in `src/styles/tokens.css`.
