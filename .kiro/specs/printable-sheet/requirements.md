# Requirements Document

## Introduction

The printable-sheet feature converts a completed `NomogramGeometry` and `AccuracyCertificate` (produced by the nomogram engine) into a self-contained, print-exact SVG sheet. The sheet works on paper without any app: it carries the title, formula, variable units and ranges, numbered "how to read" steps, a worked-example isopleth, the accuracy certificate, an optional medical safety note, and a footer. It prints clean black on white at exact millimetre dimensions on A4 and US Letter paper.

The feature lives entirely in `src/render/` and is split across two files: `svg.ts` renders the nomogram geometry itself (scale lines, ticks, pivot lines), and `sheet.ts` assembles the full printable sheet from the rendered geometry plus all surrounding content.

## Glossary

| Term | Definition |
|------|------------|
| **Renderer** | The `src/render/` layer that converts engine geometry into SVG strings. It may import engine types but must not import `src/ui/`. |
| **Sheet** | The complete SVG document produced by `sheet.ts`: one page, all content, ready to print or download. |
| **SVG user unit** | One pixel in the SVG coordinate system. The Renderer converts millimetres to SVG user units using a fixed factor of `96 / 25.4 ≈ 3.7795` px/mm (CSS reference pixel at 96 dpi). |
| **Title block** | The top 50 mm of the sheet reserved for title, formula, variable summaries, and certificate. |
| **Worked-example isopleth** | A dashed straight line drawn across all scales at a caller-specified set of input values, with annotated value labels at each scale intersection. |
| **Medical safety note** | A visible text block stating "Verify against your local protocol before clinical use" rendered when the sheet is flagged as a medical specimen. |
| **Footer** | A single line of small text at the bottom margin carrying attribution and generation metadata. |
| **Screen mode** | SVG rendered for on-screen display: may carry class attributes for CSS theming (colour, glow). |
| **Print mode** | SVG rendered for printing: pure black (`#000000`) strokes and fills, no colour, no background, exact mm dimensions. |
| **`@page` rule** | A CSS at-rule in the accompanying print stylesheet that sets the paper size, orientation, and zero margins so the browser prints the sheet at declared mm dimensions. |
| **NomogramGeometry** | The engine output type describing all scale columns, pivot lines, and paper dimensions in millimetres. |
| **AccuracyCertificate** | The engine output type carrying the worst-case reading error and a human-readable summary string. |
| **SheetMeta** | Caller-supplied metadata: title string, formula string, per-variable unit strings, an optional medical flag, and an optional example input record. |
| **Result\<T\>** | Discriminated union `{ ok: true; value: T } | { ok: false; error: string }` used for all fallible operations. |

## Requirements

### S2-R1: SVG Geometry Rendering (`svg.ts`)

**User Story:** As a developer integrating the render layer, I want `svg.ts` to convert a `NomogramGeometry` into an accurate SVG fragment so that the positions and proportions of all scale lines, ticks, and labels match the engine's millimetre values exactly.

#### Acceptance Criteria

1. WHEN `renderGeometry` is called with a `NomogramGeometry`, THE Renderer SHALL produce an SVG `<g>` element containing one vertical line per `ScaleColumn` and one vertical line per `PivotLine`, positioned at the `xMm` values converted to SVG user units using the factor `96 / 25.4` px/mm.

2. THE Renderer SHALL convert every millimetre value from the engine to SVG user units by multiplying by `96 / 25.4`, and SHALL NOT use any other conversion factor anywhere in `src/render/`.

3. FOR EVERY `ScaleColumn`, THE Renderer SHALL render all ticks in its `TickSet` as horizontal line segments whose y-position equals the tick's `positionMm` converted to SVG user units, with tick lengths of 2 mm (minor), 3 mm (mid), and 4 mm (major).

4. FOR EVERY labelled tick in a `TickSet`, THE Renderer SHALL render the tick's `label` string as an SVG `<text>` element positioned to the left of the scale line for even-indexed columns and to the right for odd-indexed columns, with a 1 mm gap between the tick end and the text anchor.

5. THE Renderer SHALL render `PivotLine` entries as dashed vertical lines (stroke-dasharray `2 2` mm-equivalent) with no tick marks and no labels.

6. WHEN `renderGeometry` is called in print mode, THE Renderer SHALL set all stroke and fill colours to `#000000` and SHALL NOT emit any class attributes that reference screen-only CSS variables.

7. WHEN `renderGeometry` is called in screen mode, THE Renderer SHALL emit class attributes on scale lines, ticks, and labels so that the UI stylesheet can apply the Séance palette without modifying SVG source.

8. THE Renderer SHALL set the SVG `viewBox` to `0 0 {widthPx} {heightPx}` where `widthPx` and `heightPx` are the paper dimensions in mm multiplied by `96 / 25.4`, and SHALL set explicit `width` and `height` attributes in millimetres using CSS units (e.g. `width="210mm"`).

9. IF a `ScaleColumn.xMm` value or any computed tick y-position in mm falls outside the interval `[paper.marginMm, paper.widthMm − paper.marginMm]` (for x) or `[paper.marginMm, paper.heightMm − paper.marginMm]` (for y), THEN THE Renderer SHALL return `{ ok: false, error }` naming the out-of-bounds element. *(fast-check property — paper bounds invariant)*

10. FOR ALL valid `NomogramGeometry` values, every SVG element position in the output SHALL lie within the paper's printable area after mm-to-SVG-unit conversion, with no element clipped by the page boundary. *(fast-check property — paper bounds invariant)*

---

### S2-R2: Title Block

**User Story:** As a user printing a nomogram, I want the top of the sheet to show the title, formula, and variable summaries so that the printed sheet is fully self-describing without needing the app.

#### Acceptance Criteria

1. THE Sheet SHALL reserve the top `paper.titleBlockMm` millimetres (50 mm) for the title block and SHALL NOT draw any scale line or tick within that region.

2. THE Sheet SHALL render the `SheetMeta.title` string in the title block using the display font (Fraunces in screen mode; a fallback serif in print mode) at a point size equivalent to at least 5 mm cap-height.

3. THE Sheet SHALL render the `SheetMeta.formula` string in the title block below the title, using the monospace font (JetBrains Mono in screen mode; a fallback monospace in print mode), at a point size equivalent to at least 3.5 mm cap-height.

4. FOR EACH variable in `NomogramGeometry.columns` that is not a pivot, THE Sheet SHALL render one line in the title block containing the variable name, its unit string from `SheetMeta.units`, and its range `[domainMin, domainMax]` formatted as `"name (unit): min – max"`.

5. IF `SheetMeta.units` omits a unit for a variable, THE Sheet SHALL render the variable line without a unit string rather than showing a blank or an error.

6. THE Sheet SHALL lay out all title-block text so that no two text elements overlap, reducing font size proportionally if the total content height exceeds the available title-block height.

---

### S2-R3: Accuracy Certificate Block

**User Story:** As a user who relies on the nomogram for critical calculations, I want the accuracy certificate printed on the sheet so that I can judge the chart's precision without returning to the app.

#### Acceptance Criteria

1. THE Sheet SHALL render `AccuracyCertificate.summary` as a text element within the title block, visually distinct from the formula line (smaller point size, or a separating rule line).

2. WHEN `AccuracyCertificate.warnAbove5Percent` is `true`, THE Sheet SHALL render the certificate text with a warning prefix — `"⚠ "` in screen mode, `"WARNING: "` in print mode — before the `summary` string.

3. THE Sheet SHALL include the certificate block on every sheet without exception; a sheet without a certificate block SHALL be considered malformed.

4. WHEN `AccuracyCertificate.warnAbove5Percent` is `false`, THE Sheet SHALL render the certificate text without any warning prefix or indicator.

---

### S2-R4: Worked-Example Isopleth

**User Story:** As a user learning to read the nomogram, I want a worked example drawn on the sheet so that I can see exactly how to align the straightedge before using it myself.

#### Acceptance Criteria

1. WHEN `SheetMeta.example` is provided, THE Sheet SHALL compute the position of the example isopleth by calling the engine's `readIsopleth` with the provided input values, and SHALL draw a straight dashed line connecting all scale intersection points from the leftmost to the rightmost scale column.

2. THE Sheet SHALL annotate each scale intersection of the example isopleth with the numeric value at that intersection, rendered as a small SVG `<text>` element adjacent to the dashed line, offset 2 mm from the scale line to avoid overlap with tick labels.

3. THE Sheet SHALL render the example isopleth as a dashed line with stroke-dasharray `4 3` mm-equivalent in both screen and print modes.

4. WHEN `SheetMeta.example` is provided and the engine's `readIsopleth` returns `{ ok: false }`, THE Sheet SHALL omit the isopleth entirely and SHALL include an empty placeholder region rather than returning an error from the sheet renderer.

5. WHEN `SheetMeta.example` is not provided, THE Sheet SHALL omit the isopleth region entirely and SHALL still produce a valid sheet.

6. THE isopleth line SHALL be drawn on top of (higher z-order than) all scale lines and tick marks so that the dashed line remains visible at every crossing.

---

### S2-R5: "How to Read" Instructions

**User Story:** As a user who has never used a nomogram, I want step-by-step reading instructions printed on the sheet so that I can use it correctly without any external reference.

#### Acceptance Criteria

1. THE Sheet SHALL render a numbered list of "how to read" steps in the lower portion of the sheet, below the drawing area and above the footer, with each step on a separate line.

2. THE Sheet SHALL generate reading steps automatically from the `NomogramGeometry`: for a two-input nomogram, one step naming each input scale and one step naming the output scale; for nomograms with pivot lines, one additional step per pivot line instructing the user to mark the intersection point on the pivot line and use it in the next alignment.

3. THE Sheet SHALL render "how to read" steps using the monospace font at a point size equivalent to at least 2.5 mm cap-height.

4. WHEN the sheet paper size is A4, THE Sheet SHALL fit the "how to read" steps within a region that does not extend beyond `paper.heightMm − paper.marginMm` from the top of the page.

5. WHEN the computed height of all "how to read" steps exceeds the available space below the drawing area, THE Sheet SHALL reduce the font size proportionally until all steps fit, with a minimum cap-height of 1.5 mm.

---

### S2-R6: Medical Safety Note

**User Story:** As a clinician using a medical specimen nomogram, I want a prominent safety note on the printed sheet so that I am reminded to verify the result against my local protocol before acting on it.

#### Acceptance Criteria

1. WHEN `SheetMeta.isMedical` is `true`, THE Sheet SHALL render the text `"Verify against your local protocol before clinical use."` as a visually prominent block within the title block, clearly separated from the formula and certificate text.

2. WHEN `SheetMeta.isMedical` is `true`, THE Sheet SHALL render the medical safety note in both screen and print modes, never suppressed by any rendering flag.

3. WHEN `SheetMeta.isMedical` is `false` or absent, THE Sheet SHALL omit the medical safety note entirely and SHALL NOT reserve space for it.

4. THE medical safety note text SHALL be rendered at a point size equivalent to at least 3 mm cap-height and SHALL use bold weight to distinguish it from surrounding text.

---

### S2-R7: Footer

**User Story:** As a user archiving printed sheets, I want a footer on each sheet so that I can identify the tool that produced it and the paper size it was designed for.

#### Acceptance Criteria

1. THE Sheet SHALL render a single-line footer at `paper.heightMm − paper.marginMm` from the top (i.e. flush with the bottom margin) containing the text `"DeadReckon"`, the paper size identifier (`"A4"` or `"Letter"`), and the formula string truncated to 60 characters if longer.

2. THE Sheet SHALL render the footer using the monospace font at a point size equivalent to at least 2 mm cap-height.

3. THE footer SHALL appear in both screen and print modes and SHALL NOT be hidden by any CSS rule applied to the sheet SVG element.

---

### S2-R8: SVG Export

**User Story:** As a user who wants to archive or share a nomogram, I want to download the sheet as an SVG file so that I can store it, send it, or print it later without needing the app.

#### Acceptance Criteria

1. WHEN `renderSheet` is called, THE Renderer SHALL return a `Result<string>` where the `value` is a complete, well-formed SVG document string beginning with `<?xml version="1.0" encoding="UTF-8"?>` and a `<svg>` root element with the correct `xmlns` attribute.

2. THE exported SVG string SHALL be self-contained: all fonts referenced SHALL be embedded as `<style>` blocks with `@font-face` declarations pointing to the self-hosted `public/fonts/` woff2 files via relative URL, so the file renders correctly when opened directly in a browser.

3. THE Renderer SHALL NOT make any network calls during SVG generation. All content required to render the sheet SHALL be passed in through `NomogramGeometry`, `AccuracyCertificate`, and `SheetMeta` arguments.

4. THE exported SVG string SHALL be valid according to the SVG 1.1 specification: all elements SHALL be properly closed, all attribute values SHALL be quoted, and no `<script>` elements SHALL be present.

---

### S2-R9: Print-to-PDF via Browser

**User Story:** As a user who wants a physical copy of the nomogram, I want to print the sheet from the browser and have it come out at exact millimetre dimensions so that the scale lines and ticks are accurate enough to use with a real straightedge.

#### Acceptance Criteria

1. THE Sheet SVG element SHALL carry `width` and `height` attributes set to the paper dimensions in CSS millimetre units (e.g. `width="210mm" height="297mm"`) so that the browser renders the sheet at exact physical size without user scaling.

2. THE accompanying print stylesheet (`@media print`) SHALL include an `@page` rule that sets `size` to `210mm 297mm` for A4 or `215.9mm 279.4mm` for Letter, with `margin: 0`, so that the browser's default page margins do not add additional white space that would shift the printed content.

3. WHEN the browser's `window.print()` is invoked, THE Sheet SHALL be the only visible content: all UI elements outside the sheet SVG SHALL be hidden by the print stylesheet using `display: none`.

4. THE print stylesheet SHALL remove all screen-only decorations from the sheet SVG: background fills, glow filters, and colour classes SHALL be overridden to produce a pure black (`#000000`) on white (`#ffffff`) result.

5. THE Sheet SHALL not require JavaScript to execute during printing; all content SHALL be present in the DOM before `window.print()` is called.

---

### S2-R10: Paper Bounds Invariant

**User Story:** As a developer and as a user, I want every element on the sheet to stay within the printable area so that nothing is clipped when the sheet is printed on its declared paper size.

#### Acceptance Criteria

1. FOR ALL valid `NomogramGeometry` and `SheetMeta` combinations, every SVG element's bounding box SHALL lie within `[paper.marginMm, paper.widthMm − paper.marginMm]` horizontally and `[paper.marginMm, paper.heightMm − paper.marginMm]` vertically, after mm-to-SVG-unit conversion. *(fast-check property)*

2. FOR ALL valid `NomogramGeometry` values produced by the engine's `layout` function, calling `renderGeometry` SHALL return `{ ok: true }` without any out-of-bounds error. *(fast-check property — corollary of engine paper-bounds guarantee)*

3. THE Renderer SHALL NOT apply any CSS transform, translate, or scale to the sheet SVG element that would shift elements outside the declared paper dimensions.

4. WHEN `renderSheet` returns `{ ok: true }`, the caller SHALL be guaranteed that printing the returned SVG at its declared `width` and `height` on its declared paper size will not clip any content.

---

### S2-R11: Module Purity and Dependency Rules

**User Story:** As a developer maintaining the codebase, I want `src/render/` to remain free of UI and DOM dependencies so that the render layer can be tested without a browser environment.

#### Acceptance Criteria

1. THE `src/render/svg.ts` and `src/render/sheet.ts` modules SHALL NOT import from `src/ui/` or reference `window`, `document`, `navigator`, `fetch`, or any other browser API.

2. THE Renderer MAY construct SVG content by string concatenation or by building an in-memory tree of plain objects, but SHALL NOT use `document.createElement` or any DOM API to construct the SVG output.

3. THE Renderer SHALL import engine types from `src/engine/` only; it SHALL NOT call engine functions that perform layout or geometry computation. All geometry is passed in as a completed `NomogramGeometry`.

4. WHEN `renderSheet` is imported in a Node.js or Vitest environment with no DOM, THE Renderer SHALL execute correctly and return an SVG string without throwing any reference errors.

---

### S2-R12: Round-Trip and Structural Correctness

**User Story:** As a developer writing tests, I want the SVG output to be structurally verifiable so that I can confirm the rendered positions match the engine's millimetre values without visual inspection.

#### Acceptance Criteria

1. FOR ALL `ScaleColumn` values in a `NomogramGeometry`, the x-coordinate of the rendered scale line SVG element SHALL equal `column.xMm * (96 / 25.4)` within floating-point rounding (less than 0.001 px error). *(fast-check property)*

2. FOR ALL labelled `Tick` values in a `TickSet`, the y-coordinate of the rendered tick SVG element SHALL equal `tick.positionMm * (96 / 25.4)` within floating-point rounding (less than 0.001 px error). *(fast-check property)*

3. WHEN `renderSheet` is called with the same `NomogramGeometry`, `AccuracyCertificate`, and `SheetMeta` inputs, THE Renderer SHALL return an identical SVG string on every call (deterministic output with no timestamps, random IDs, or mutable state). *(fast-check property — idempotence)*

4. FOR ALL valid input combinations, `renderSheet` called twice with the same arguments SHALL produce bit-for-bit identical output strings. *(fast-check property — idempotence)*

