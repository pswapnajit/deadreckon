# Implementation Plan: printable-sheet

> **Status (Dec 1, 2026).** Kiro wrote this spec. Kiro's free monthly credits ran out before it could start the tasks, so they were carried out by another coding agent (Claude Code) working from this file and the steering docs. Deviations: rendering emits millimetre user units directly (no px conversion, so Property 1 is moot); `exportSVG`/`printSheet` live in `src/ui/app.ts`; fonts are loaded by the app rather than embedded. Properties 2, 4, 5 and 6 are in `tests/render/sheet.prop.test.ts`. Property 2 found a real layout bug (scales crowded together when input ranges differ a lot), fixed in `layout.ts` by balancing moduli.


## Overview

Implement `src/render/svg.ts` and `src/render/sheet.ts` — the two modules that convert a completed `NomogramGeometry` and `AccuracyCertificate` into a self-contained, print-exact SVG sheet. The implementation follows the design document top-to-bottom: shared infrastructure first, then the geometry fragment renderer, then the full sheet assembler, then export helpers, then tests.

No engine code is written here; all engine types (`NomogramGeometry`, `AccuracyCertificate`, `ScaleColumn`, `PivotLine`, `TickSet`, `Tick`, `ScaleFunction`, `PaperDimensions`, `Result`) are imported from `src/engine/`.

## Tasks

- [x] 1. Create shared render infrastructure
  - Create `src/render/fonts.ts`: read `public/fonts/Fraunces.woff2` and `public/fonts/JetBrains Mono.woff2` at build time and export them as `BASE64_FRAUNCES` and `BASE64_JETBRAINS` string constants. Add a `scripts/embed-fonts.mjs` Node script that generates this file using `fs.readFileSync` + `Buffer.from(...).toString('base64')`, and wire it as a Vite `buildStart` plugin hook in `vite.config.ts` so the file is regenerated before every build.
  - Create `src/render/types.ts`: define and export `SheetMeta`, `RenderMode`, and re-export `PaperSize` from `src/engine/layout.ts`. `SheetMeta` must match the design exactly (title, formula, units, ranges, exampleInputs?, isMedical, paperSize).
  - Create `src/render/index.ts` as a barrel that re-exports everything from `svg.ts`, `sheet.ts`, and `types.ts` once those files exist (can start as an empty file).
  - _Requirements: S2-R8.1, S2-R11.1, S2-R11.4_

- [x] 2. Implement coordinate conversion and SVG template helpers in `svg.ts`
  - Create `src/render/svg.ts`.
  - Export `PX_PER_MM = 96 / 25.4` and the `mm(v: number): number` helper.
  - Add a minimal tagged-template helper `svg` (or plain string-building functions) used by all subsequent render functions in this file — no DOM, no `document`.
  - Add the `renderGeometry` function signature (stub returning `{ ok: true, value: '<g></g>' }`) so downstream tasks can import and call it.
  - _Requirements: S2-R1.2, S2-R11.1, S2-R11.2_

- [x] 3. Implement scale line and tick rendering in `svg.ts`
  - Implement `renderScaleColumn`: emit one vertical `<line>` per column at `x = mm(col.xMm)`, spanning `y1 = mm(drawingOriginMm.y)` to `y2 = mm(drawingOriginMm.y + drawingHeightMm)`. Apply print/screen mode colour/class convention.
  - Implement tick rendering inside `renderScaleColumn`: for each `Tick` in `col.ticks.ticks` emit a horizontal `<line>` at `y = mm(tick.positionMm)`. Use the side convention (left for even-indexed columns, right for odd-indexed, bilateral-halved for the last column). Tick lengths: minor 2 mm, mid 3 mm, major 4 mm; stroke widths: 0.2/0.25/0.3 mm.
  - Implement label rendering inside `renderScaleColumn`: for each tick whose `label` is not null, emit a `<text>` element with `dominant-baseline="middle"`, `font-family="JetBrains Mono, monospace"`, `font-size="{mm(2.8)}"`, positioned 1 mm beyond the tick end. Apply text-anchor and x-position per column side convention.
  - _Requirements: S2-R1.1, S2-R1.3, S2-R1.4, S2-R1.6, S2-R1.7_

- [x] 4. Implement pivot line rendering in `svg.ts`
  - Implement `renderPivotLine`: emit a dashed vertical `<line>` at `x = mm(pivot.xMm)`, `y1 = mm(pivot.yMinMm)`, `y2 = mm(pivot.yMaxMm)`, with `stroke-dasharray="{mm(2)} {mm(2)}"`, no ticks, no labels. Apply print/screen mode convention.
  - _Requirements: S2-R1.5, S2-R1.6, S2-R1.7_

- [x] 5. Implement isopleth rendering in `svg.ts`
  - Implement `renderIsopleth`: for each non-pivot `ScaleColumn`, look up `exampleInputs[col.variable]`; call `col.scale.position(value)` to get the y position. If any required value is missing or `position()` fails, silently return `{ ok: true, value: '' }` (isopleth omitted — not an error). Compute the output scale intersection via linear interpolation at the output x-coordinate. Draw a `<polyline>` or `<line>` sequence with `stroke-dasharray="{mm(4)} {mm(3)}"`, `stroke-width="0.5"`. At each scale crossing, emit a `<text>` annotation (value formatted with `toPrecision(4)` or integer) offset 2 mm from the scale line.
  - Wire `renderIsopleth` into `renderGeometry`: when `meta.exampleInputs` is present, call `renderIsopleth` and append its fragment; when absent, skip.
  - _Requirements: S2-R4.1, S2-R4.2, S2-R4.3, S2-R4.4, S2-R4.5, S2-R4.6_

- [x] 6. Complete `renderGeometry` with bounds checking in `svg.ts`
  - Wire `renderScaleColumn` and `renderPivotLine` into `renderGeometry`. Iterate `geometry.columns` with their index and emit each column fragment; iterate `geometry.pivotLines` and emit each pivot fragment.
  - Before emitting any element, verify that `col.xMm` lies within `[paper.marginMm, paper.widthMm − paper.marginMm]` and each tick `positionMm` lies within `[paper.marginMm, paper.heightMm − paper.marginMm]`. If any check fails, return `{ ok: false, error: "Scale '...' at Xmm falls outside the paper's printable area [marginMm, widthMm − marginMm]. This is a layout bug; please report it." }`.
  - Wrap the collected fragments in `<g class="nomogram">...</g>` and return `{ ok: true, value: ... }`.
  - _Requirements: S2-R1.1, S2-R1.9, S2-R1.10, S2-R10.1, S2-R10.2_

- [x] 7. Checkpoint — verify svg.ts compiles and passes type-check
  - Run `npm run build` (type-check only); fix any TypeScript errors in `src/render/svg.ts` and `src/render/types.ts`. Ensure all exported symbols match the signatures in the design document.
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implement the SVG document skeleton and `<style>` block in `sheet.ts`
  - Create `src/render/sheet.ts`.
  - Implement the top-level `renderSheet` function stub: accept `(geometry, certificate, meta)`, validate that all required `SheetMeta` fields are present, and return `{ ok: false }` if any are missing.
  - Implement `buildStyleBlock`: emit a `<style>` block containing the two `@font-face` declarations with base64 data URIs from `src/render/fonts.ts`.
  - Implement `buildSvgRoot`: emit the `<?xml ...?>` header and the `<svg xmlns=... width="{widthMm}mm" height="{heightMm}mm" viewBox="0 0 {widthPx} {heightPx}">` opening tag.
  - Emit a `<rect width="100%" height="100%" fill="#ffffff"/>` for standalone rendering.
  - _Requirements: S2-R8.1, S2-R8.2, S2-R8.3, S2-R8.4, S2-R9.1_

- [x] 9. Implement the title block in `sheet.ts`
  - Implement `buildTitleBlock`: lay out five row types within the top `titleBlockMm` (50 mm) band.
    - Row 1 — title: `<text>` at Fraunces, `font-size="{mm(5)}"`.
    - Row 2 — formula: `<text>` at JetBrains Mono, `font-size="{mm(3.5)}"`.
    - Row 3 — variable lines: one `<text>` per non-pivot column, format `"name (unit): min – max"` or `"name: min – max"` when unit absent; JetBrains Mono, `font-size="{mm(2.8)}"`.
    - Row 4 — certificate: `<text>` at JetBrains Mono, `font-size="{mm(2.5)}"`, prepend `"⚠ "` / `"WARNING: "` when `warnAbove5Percent`; draw a thin `<line>` separator above.
    - Row 5 — medical note: when `meta.isMedical`, emit a bold `<text>` in a `<rect>` border at JetBrains Mono, `font-weight="bold"`, `font-size="{mm(3)}"`, text `"⚠ Verify against your local protocol before clinical use."`. Always present in both modes.
  - If the stacked rows exceed 50 mm, reduce font sizes proportionally to a minimum of 1.5 mm cap-height.
  - Apply print/screen colour convention (inline `fill="#000000"` vs `class` attribute).
  - _Requirements: S2-R2.1, S2-R2.2, S2-R2.3, S2-R2.4, S2-R2.5, S2-R2.6, S2-R3.1, S2-R3.2, S2-R3.3, S2-R3.4, S2-R6.1, S2-R6.2, S2-R6.3, S2-R6.4_

- [x] 10. Implement the "how to read" instructions in `sheet.ts`
  - Implement `buildInstructions`: generate numbered step strings from `geometry`. For a two-input nomogram (no pivot lines): four steps — find left-scale value, find right-scale value, lay straightedge, read output. For each `PivotLine`, insert a "mark pivot intersection and use it for the next alignment" step between the relevant alignment steps.
  - Render steps as `<text>` elements, JetBrains Mono, `font-size="{mm(2.5)}"`, line-height `mm(4)`.
  - If all steps exceed the space between drawing-area bottom and footer, reduce `font-size` proportionally to a minimum of `mm(1.5)`.
  - _Requirements: S2-R5.1, S2-R5.2, S2-R5.3, S2-R5.4, S2-R5.5_

- [x] 11. Implement the footer in `sheet.ts`
  - Implement `buildFooter`: emit a single `<text>` at `y = mm(paper.heightMm − paper.marginMm)`, `x = mm(paper.widthMm / 2)`, `text-anchor="middle"`, JetBrains Mono, `font-size="{mm(2)}"`. Content: `"DeadReckon  ·  {paperSizeLabel}  ·  {formula truncated to 60 chars}"`. No timestamp.
  - Apply print/screen colour convention.
  - _Requirements: S2-R7.1, S2-R7.2, S2-R7.3_

- [x] 12. Wire all blocks into `renderSheet` in `sheet.ts`
  - Call `renderGeometry` from `svg.ts`; propagate its `{ ok: false }` result if it fails.
  - Assemble the full SVG string: XML header + `<svg>` root + `<style>` block + background rect + title block `<g>` + nomogram `<g>` (from `renderGeometry`) + instructions `<g>` + footer `<text>` + closing `</svg>`.
  - Return `{ ok: true, value: svgString }`.
  - _Requirements: S2-R8.1, S2-R8.4, S2-R10.3, S2-R10.4, S2-R12.3, S2-R12.4_

- [x] 13. Implement `exportSVG` and `printSheet` in `sheet.ts`
  - **DOM-touching functions** — called only from `src/ui/`.
  - Implement `exportSVG(svgString: string, filename: string): void`: create a `Blob` from the SVG string with MIME type `image/svg+xml`, create an object URL, programmatically click a temporary `<a>` element with `download` set to `filename`, then immediately revoke the object URL. No network calls.
  - Implement `printSheet(): void`: call `window.print()`. Document clearly that the caller must ensure the `@media print` stylesheet is active.
  - Export both functions from `sheet.ts`; add a JSDoc note that they are the **only** functions in `src/render/` allowed to touch the DOM.
  - _Requirements: S2-R8.1, S2-R9.3, S2-R9.5, S2-R11.1_

- [x] 14. Checkpoint — full build and type-check
  - Run `npm run build`; fix all TypeScript errors across `src/render/`. Confirm `src/render/fonts.ts` is generated correctly (non-empty base64 strings). Ensure all tests pass, ask the user if questions arise.

- [x] 15. Write example unit tests for `svg.ts` (`tests/render/svg.test.ts`)
  - Create `tests/render/svg.test.ts` using the standard linear geometry fixture: `z = x + y`, `x ∈ [0, 10]`, `y ∈ [0, 10]`, A4 paper. All expected SVG coordinates are computed by hand as `xMm × PX_PER_MM`.
  - [ ]* 15.1 Write unit tests for scale line rendering
    - Render the linear geometry in print mode; assert each `<line>` x-attribute equals `column.xMm * PX_PER_MM` within 0.001.
    - Render in screen mode; assert `class="scale-line"` is present and no inline `stroke="#000000"` appears on scale lines.
    - _Requirements: S2-R1.1, S2-R1.2, S2-R1.6, S2-R1.7, S2-R12.1_
  - [ ]* 15.2 Write unit tests for pivot line rendering
    - Render a geometry with one pivot line; assert the pivot `<line>` has `stroke-dasharray` and no `<text>` label.
    - _Requirements: S2-R1.5_
  - [ ]* 15.3 Write unit tests for isopleth rendering
    - Render with `exampleInputs` set to `{ x: 3, y: 4 }`; assert the SVG contains a dashed polyline and value annotation `"7"`.
    - Render with `exampleInputs` missing the `y` variable; assert `renderGeometry` returns `{ ok: true }` and no isopleth element is present.
    - _Requirements: S2-R4.1, S2-R4.2, S2-R4.3, S2-R4.5_

- [x] 16. Write example unit tests for `sheet.ts` (`tests/render/sheet.test.ts`)
  - Create `tests/render/sheet.test.ts` using the same linear geometry fixture as task 15.
  - [ ]* 16.1 Write structural unit tests for `renderSheet`
    - Call `renderSheet` with the fixture; assert the output starts with `<?xml`.
    - Assert the output contains the fixture title string, formula string, and both variable range lines.
    - Assert the footer text contains `"DeadReckon"`.
    - _Requirements: S2-R7.1, S2-R8.1, S2-R2.2, S2-R2.3, S2-R2.4_
  - [x]* 16.2 Write certificate and medical note unit tests
    - Assert `AccuracyCertificate.summary` appears in the output.
    - Call with `isMedical: true`; assert the safety note text appears.
    - Call with `isMedical: false`; assert the safety note text does not appear.
    - _Requirements: S2-R3.1, S2-R3.3, S2-R6.1, S2-R6.3_
  - [x]* 16.3 Write determinism unit test
    - Call `renderSheet` twice with identical arguments; assert the two strings are identical.
    - _Requirements: S2-R12.3, S2-R12.4_

- [x] 17. Write property-based tests for `svg.ts` (`tests/render/svg.prop.test.ts`)
  - Create `tests/render/svg.prop.test.ts`. Use `numRuns: 200`. All generators draw valid geometry: `xMm` within `[marginMm, widthMm − marginMm]`, `positionMm` within drawing bounds. Tag each test with the property number from the design.
  - [ ]* 17.1 Write Property 1: mm-to-px coordinate round-trip
    - `fc.record({ geometry: validGeometry() })` → parse x-attributes from the output; verify each equals `column.xMm * PX_PER_MM` within 0.001. Same for tick y-coordinates.
    - **Property 1: mm-to-px coordinate round-trip**
    - **Validates: Requirements S2-R1.2, S2-R12.1, S2-R12.2**
  - [ ]* 17.2 Write Property 3: element count matches geometry
    - `fc.record({ geometry: validGeometry() })` → count vertical scale `<line>` elements (identified by their attribute pattern, excluding tick marks); verify count equals `columns.length + pivotLines.length`.
    - **Property 3: element count matches geometry**
    - **Validates: Requirements S2-R1.1**
  - [ ]* 17.3 Write Property 7: valid geometry always renders without error
    - `fc.record({ geometry: layoutProducedGeometry() })` (geometry guaranteed within bounds by the engine's `layout()`) → verify `renderGeometry` returns `{ ok: true }`.
    - **Property 7: valid geometry always renders without error**
    - **Validates: Requirements S2-R10.2**

- [x] 18. Write property-based tests for `sheet.ts` (`tests/render/sheet.prop.test.ts`)
  - Create `tests/render/sheet.prop.test.ts`. Use `numRuns: 200`. Use the same valid-geometry generators as task 17. Tag each test with the property number from the design.
  - [x]* 18.1 Write Property 2: paper bounds invariant
    - `fc.record({ geometry: validGeometry(), meta: validMeta() })` → extract all numeric x/y attributes from the returned SVG using a regex; verify each is within the printable area bounds in px.
    - **Property 2: paper bounds invariant**
    - **Validates: Requirements S2-R10.1, S2-R10.2**
  - [x]* 18.2 Write Property 4: certificate always present
    - `fc.record({ geometry, cert, meta })` → verify the returned SVG string contains `cert.summary`.
    - **Property 4: certificate always present**
    - **Validates: Requirements S2-R3.1, S2-R3.3**
  - [x]* 18.3 Write Property 5: determinism / idempotence
    - `fc.record({ geometry, cert, meta })` → call `renderSheet` twice; assert the two strings are identical.
    - **Property 5: determinism / idempotence**
    - **Validates: Requirements S2-R12.3, S2-R12.4**
  - [x]* 18.4 Write Property 6: well-formed SVG output
    - `fc.record({ geometry, cert, meta })` → verify the string starts with `<?xml`, contains `<svg`, does not contain `<script`, and every `<g` has a matching `</g>`.
    - **Property 6: well-formed SVG output**
    - **Validates: Requirements S2-R8.1, S2-R8.4**

- [x] 19. Final checkpoint — all tests pass
  - Run `npm test`; fix any failing unit or property tests. Ensure the full build succeeds with `npm run build`. Ask the user if any questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Task 13 (`exportSVG`, `printSheet`) is the **only** place in `src/render/` that may touch the DOM; all other render tasks are pure string composition
- The `src/render/fonts.ts` file is generated at build time by `scripts/embed-fonts.mjs` and committed; it must exist before any test that imports `sheet.ts` runs
- All property tests use fast-check with `numRuns: 200` per testing.md steering
- Each property test name includes its requirement ID, e.g. `it('S2-R12.3: determinism', ...)`
- Engine types are imported from `src/engine/`; no engine computation is performed in this spec

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4", "5"] },
    { "id": 4, "tasks": ["6"] },
    { "id": 5, "tasks": ["7"] },
    { "id": 6, "tasks": ["8"] },
    { "id": 7, "tasks": ["9", "10", "11"] },
    { "id": 8, "tasks": ["12"] },
    { "id": 9, "tasks": ["13"] },
    { "id": 10, "tasks": ["14"] },
    { "id": 11, "tasks": ["15.1", "15.2", "15.3", "16.1", "16.2", "16.3"] },
    { "id": 12, "tasks": ["17.1", "17.2", "17.3", "18.1", "18.2", "18.3", "18.4"] },
    { "id": 13, "tasks": ["19"] }
  ]
}
```
