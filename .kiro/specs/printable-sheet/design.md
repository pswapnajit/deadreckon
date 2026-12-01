# Design Document: printable-sheet

## Overview

The printable-sheet feature converts the engine's output — a `NomogramGeometry` and `AccuracyCertificate` — into a complete, self-contained SVG document that works on paper with no app. The feature lives entirely in `src/render/` and is split across two files:

- **`svg.ts`** renders the nomogram geometry itself into an SVG `<g>` fragment: scale lines, tick marks, tick labels, pivot lines, and the worked-example isopleth. It knows nothing about the surrounding page.
- **`sheet.ts`** builds the outer SVG document: it calls `svg.ts`, then wraps the fragment with the title block, formula, variable summaries, accuracy certificate, medical safety note, "how to read" instructions, and footer. It also provides `exportSVG` and `printSheet` for the UI layer.

Neither module touches the DOM, `window`, `document`, or any browser API during rendering; all content is built by string composition and returned as `Result<string>`. This keeps both modules testable in Vitest without a browser.

## Stack Justification

No new runtime dependencies are introduced. The existing stack — TypeScript strict, Vite, Vitest, fast-check — covers everything. SVG is built by string composition (tagged-template helpers) rather than the DOM, so no JSDOM or similar test dependency is needed.

Font embedding uses base64-encoded woff2 data URIs from the files already in `public/fonts/`. The encoding is done at build time by a small Vite plugin (or by reading the files synchronously in a Node build step into a generated TypeScript constant module `src/render/fonts.ts`). No new runtime library is required; Node's `fs.readFileSync` and `Buffer.from(...).toString('base64')` are sufficient in the build script.

The mm-to-SVG-user-unit conversion factor is `PX_PER_MM = 96 / 25.4` throughout all render code. No other conversion factor may be used anywhere in `src/render/`.

## Caller-Supplied Metadata Type (SheetMeta)

```typescript
/**
 * Caller-supplied metadata that travels alongside NomogramGeometry into the renderer.
 * None of these fields affect the mathematical positions of scales; they affect
 * only the textual content of the title block, instructions, and footer.
 */
type SheetMeta = {
  /** Short human-readable title shown at the top of the sheet. */
  title: string;
  /** The original formula text as entered by the user. */
  formula: string;
  /** Maps each variable name to its display unit string, e.g. { age: 'years', dose: 'mg' }. */
  units: Record<string, string>;
  /** Maps each variable name to its [min, max] range, matching the engine's ranges. */
  ranges: Record<string, [number, number]>;
  /**
   * When present, an isopleth is drawn through these input values.
   * The object must contain values for every non-pivot variable in the geometry.
   * Missing keys cause the isopleth to be silently omitted.
   */
  exampleInputs?: Record<string, number>;
  /**
   * When true, a medical safety note is rendered in the title block.
   * Never suppressed by any rendering mode.
   */
  isMedical: boolean;
  /** Determines @page CSS size rule and SVG width/height attributes. */
  paperSize: PaperSize;
};
```

---

## Module: `src/render/svg.ts`

### Purpose

Converts a `NomogramGeometry` into a plain SVG `<g>` fragment string. The caller (sheet.ts) wraps this fragment in an `<svg>` root with the correct `viewBox`, `width`, and `height`. This module has no knowledge of the title block, certificate, or instructions.

### Conversion Constant

```typescript
/** SVG user units per millimetre. Never use any other factor in src/render/. */
const PX_PER_MM = 96 / 25.4;

function mm(v: number): number { return v * PX_PER_MM; }
```

All coordinate computations in this module use `mm()` to convert. The inverse (`px / PX_PER_MM`) is never needed inside render code; the engine owns all mm values.

### Key Function Signatures

```typescript
/**
 * Converts a NomogramGeometry into an SVG <g> fragment string containing
 * scale lines, ticks, pivot lines, and (optionally) a worked-example isopleth.
 *
 * Invariant (S2-R1.2, S2-R12.1, S2-R12.2):
 *   Every coordinate in the output equals the corresponding engine mm value
 *   multiplied by PX_PER_MM, within 0.001 px.
 *
 * Invariant (S2-R1.10, S2-R10.1):
 *   Every coordinate in the output lies within the paper's printable area.
 *
 * Returns { ok: false } if any element position falls outside the paper bounds,
 * or if computing isopleth positions fails.
 */
function renderGeometry(
  geometry: NomogramGeometry,
  meta: Pick<SheetMeta, 'exampleInputs' | 'units'>,
  mode: 'screen' | 'print'
): Result<string>;

/**
 * Renders a single scale column (vertical line + all ticks + labels).
 * Side convention: labels appear to the left for even-indexed columns
 * and to the right for odd-indexed columns (output scale is always last).
 */
function renderScaleColumn(
  col: ScaleColumn,
  index: number,
  originY: number,   // drawingOriginMm.y × PX_PER_MM
  height: number,    // drawingHeightMm × PX_PER_MM
  mode: 'screen' | 'print'
): string;

/**
 * Renders a pivot line as a dashed vertical segment with no ticks or labels.
 */
function renderPivotLine(
  pivot: PivotLine,
  mode: 'screen' | 'print'
): string;

/**
 * Computes the SVG positions of the worked-example isopleth and renders it
 * as a dashed polyline with value annotations at each scale intersection.
 *
 * Returns { ok: false } if any required variable is missing from exampleInputs,
 * or if scale.position() fails for any input value.
 */
function renderIsopleth(
  geometry: NomogramGeometry,
  exampleInputs: Record<string, number>,
  mode: 'screen' | 'print'
): Result<string>;
```

### Scale Line Rendering

Each `ScaleColumn` produces a vertical `<line>` element:

```
x1 = x2 = mm(col.xMm)
y1 = mm(drawingOriginMm.y)
y2 = mm(drawingOriginMm.y + drawingHeightMm)
stroke-width = "0.3"  (mm-equivalent)
```

In print mode: `stroke="#000000"`. In screen mode: `class="scale-line"` (no inline colour).

### Tick Rendering

For each `Tick` in `col.ticks.ticks`:

| Level | Tick length | Stroke width |
|-------|-------------|--------------|
| `major` | 4 mm | 0.3 mm |
| `mid`   | 3 mm | 0.25 mm |
| `minor` | 2 mm | 0.2 mm |

Tick marks are horizontal `<line>` elements. The y-coordinate of both endpoints is `mm(tick.positionMm)`. The x-coordinates depend on the column's side convention:

- **Even-indexed columns** (left input scales): tick extends to the left. `x1 = mm(col.xMm) - tickLengthMm`, `x2 = mm(col.xMm)`.
- **Odd-indexed columns** (right input scales): tick extends to the right. `x1 = mm(col.xMm)`, `x2 = mm(col.xMm) + tickLengthMm`.
- **Last column** (output scale): tick extends both ways, halved. `x1 = mm(col.xMm) - tickLengthMm/2`, `x2 = mm(col.xMm) + tickLengthMm/2`.

### Tick Label Rendering

Only ticks whose `label` is not `null` receive a `<text>` element:

```
y = mm(tick.positionMm)
dominant-baseline = "middle"
font-family = "JetBrains Mono, monospace"
font-size = "2.8"   (SVG user units ≈ 0.74 mm — readable at print scale)
```

For even-indexed columns: `text-anchor="end"`, `x = mm(col.xMm) - tickLengthMm - 1` (1 mm gap).
For odd-indexed columns: `text-anchor="start"`, `x = mm(col.xMm) + tickLengthMm + 1`.
For the last column: `text-anchor="start"`, `x = mm(col.xMm) + tickLengthMm/2 + 1`.

In print mode: `fill="#000000"`. In screen mode: `class="tick-label"`.

### Pivot Line Rendering

Each `PivotLine` produces a vertical `<line>` with `stroke-dasharray` set to `mm(2) mm(2)` (2 mm dash, 2 mm gap). No tick marks, no labels.

```
x1 = x2 = mm(pivot.xMm)
y1 = mm(pivot.yMinMm)
y2 = mm(pivot.yMaxMm)
stroke-dasharray = "{mm(2)} {mm(2)}"
```

In print mode: `stroke="#000000"`. In screen mode: `class="pivot-line"`.

### Isopleth Rendering

The worked-example isopleth connects the input values on all non-pivot scales to the computed output value via a straight dashed line.

**Algorithm:**

1. For each non-pivot `ScaleColumn` in `geometry.columns`, look up the value from `exampleInputs[col.variable]`. If the variable is the output variable, it is derived from `readIsopleth`; skip it initially.
2. Call `col.scale.position(value)` for each known input. If any call returns `{ ok: false }`, return `{ ok: false }` from `renderIsopleth`.
3. Each known position gives a point `(mm(col.xMm), mm(positionMm))`.
4. The isopleth is a single straight line through the two outermost input points (for two-input nomograms) or a polyline through pivot intersections (for multi-stage nomograms). The pivot intersection y-coordinate is determined by linear interpolation between the two adjacent stage points, evaluated at the pivot x-coordinate.
5. The output scale intersection is derived from the same linear interpolation.
6. Draw the full line as a `<polyline>` or sequence of `<line>` elements with `stroke-dasharray="{mm(4)} {mm(3)}"`.
7. At each scale crossing, render a small `<text>` annotation with the rounded numeric value, offset 2 mm from the scale line to avoid overlap with tick labels.

For output-scale intersection annotations, format the value using `toPrecision(4)` (four significant figures) unless the value is a whole number, in which case use the integer.

Stroke properties: `stroke-width="0.5"` mm-equivalent. In print mode: `stroke="#000000"`. In screen mode: `class="isopleth"`.

---

## Module: `src/render/sheet.ts`

### Purpose

Assembles the complete SVG document from the `svg.ts` geometry fragment plus all surrounding page content (title block, instructions, certificate, medical note, footer). Also exposes `exportSVG` and `printSheet` for the UI layer.

### Key Function Signatures

```typescript
/**
 * Produces a complete, well-formed SVG document string for the given geometry,
 * certificate, and metadata.
 *
 * The returned string begins with:
 *   <?xml version="1.0" encoding="UTF-8"?>
 * followed by an <svg> element with correct xmlns, width (in mm), height (in mm),
 * and viewBox (in px).
 *
 * Invariant (S2-R12.3, S2-R12.4): deterministic — identical inputs produce
 * identical output strings with no timestamps, random IDs, or mutable state.
 *
 * Invariant (S2-R8.4): the output never contains a <script> element.
 *
 * Returns { ok: false } if renderGeometry fails or if any required field of
 * SheetMeta is missing.
 */
function renderSheet(
  geometry: NomogramGeometry,
  certificate: AccuracyCertificate,
  meta: SheetMeta
): Result<string>;

/**
 * Triggers a browser download of the SVG string as a file named
 * "{meta.title}.svg". Creates a Blob URL, clicks a temporary <a> element,
 * and immediately revokes the URL. No network calls.
 *
 * This function is the ONLY function in src/render/ that may touch the DOM.
 * It is excluded from property tests and called only from src/ui/.
 */
function exportSVG(svgString: string, filename: string): void;

/**
 * Calls window.print(). The @media print CSS (owned by the UI layer) hides
 * all UI chrome and forces pure black-on-white output from the sheet SVG.
 * This function must only be called from src/ui/.
 */
function printSheet(): void;
```

### SVG Document Structure

The full document produced by `renderSheet` has this structure:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="{widthMm}mm" height="{heightMm}mm"
     viewBox="0 0 {widthPx} {heightPx}">
  <style>
    @font-face { ... Fraunces ... }
    @font-face { ... JetBrains Mono ... }
    /* print-mode overrides live in the UI's @media print stylesheet,
       not here, so the SVG file works stand-alone and in-browser */
  </style>
  <rect .../>                    <!-- white background for standalone rendering -->
  <!-- TITLE BLOCK -->
  <g class="title-block">
    <text ...>title</text>
    <text ...>formula</text>
    <!-- per-variable unit/range lines -->
    <!-- certificate summary (± warning prefix) -->
    <!-- medical safety note if isMedical -->
  </g>
  <!-- NOMOGRAM GEOMETRY (from svg.ts) -->
  <g class="nomogram">
    <!-- from renderGeometry() -->
  </g>
  <!-- HOW TO READ INSTRUCTIONS -->
  <g class="instructions">
    <!-- numbered steps -->
  </g>
  <!-- FOOTER -->
  <text class="footer" ...>...</text>
</svg>
```

### SVG Coordinate System

The SVG viewport origin (`0, 0`) is the top-left corner of the page. All engine mm values are converted to SVG user units using `PX_PER_MM = 96 / 25.4`. The `<svg>` element carries:

```
width  = "{paper.widthMm}mm"
height = "{paper.heightMm}mm"
viewBox = "0 0 {paper.widthMm * PX_PER_MM} {paper.heightMm * PX_PER_MM}"
```

The drawing area starts at `mm(geometry.drawingOriginMm.y)` from the top (below the 50 mm title block). Every y-coordinate passed to `svg.ts` already accounts for this offset because `drawingOriginMm.y` is set by the engine's `layout()` function.

Margins are `mm(paper.marginMm)` on all sides. No element may be placed outside:
- x: `[mm(marginMm), mm(widthMm − marginMm)]`
- y: `[mm(marginMm), mm(heightMm − marginMm)]`

### Title Block Layout

The title block occupies `y ∈ [mm(marginMm), mm(titleBlockMm)]` (a 50 mm band). Content is stacked from top to bottom with fixed allocation:

| Row | Content | Height allocation |
|-----|---------|-------------------|
| 1 | Title (`SheetMeta.title`) | 10 mm |
| 2 | Formula (`SheetMeta.formula`) | 7 mm |
| 3 | Variable lines (one per non-pivot column) | 5 mm each, max 3 variables shown |
| 4 | Certificate summary | 7 mm |
| 5 | Medical note (when `isMedical`) | 7 mm (squeezes variable rows if needed) |

Each row is a `<text>` element with its y-coordinate set to the bottom of its allocation band. If the computed total height exceeds the 50 mm band, font sizes are reduced proportionally until they fit, with a minimum of 1.5 mm cap-height.

**Title:** `font-family="Fraunces, serif"`, `font-size="{mm(5)}"` (≈ 18.9 px for A4). In print mode: `fill="#000000"`.

**Formula:** `font-family="JetBrains Mono, monospace"`, `font-size="{mm(3.5)}"`. In print mode: `fill="#000000"`.

**Variable lines:** `font-family="JetBrains Mono, monospace"`, `font-size="{mm(2.8)}"`. Format: `"name (unit): min – max"`. If `units[name]` is absent, format as `"name: min – max"`.

**Certificate:** `font-family="JetBrains Mono, monospace"`, `font-size="{mm(2.5)}"`. If `warnAbove5Percent` is true, prepend `"⚠ "` in screen mode and `"WARNING: "` in print mode. A thin `<line>` separator is drawn between the formula row and the certificate row.

**Medical note:** `font-family="JetBrains Mono, monospace"`, `font-weight="bold"`, `font-size="{mm(3)}"`. Text: `"⚠ Verify against your local protocol before clinical use."`. Rendered in a `<rect>` border with 1 mm padding. Always present in both modes when `isMedical` is true.

### "How to Read" Instructions

The instructions region occupies the vertical space between the bottom of the drawing area and the footer. Generated automatically from the geometry:

**For a two-input nomogram (no pivot lines):**
1. `"1. Find your {col[0].label} value on the left scale."`
2. `"2. Find your {col[1].label} value on the right scale."`
3. `"3. Lay a straightedge across both marks."`
4. `"4. Read {outputCol.label} where the straightedge crosses the middle scale."`

**For each additional pivot stage** (one per `PivotLine`), insert after the alignment step:

`"N. Mark where the straightedge crosses the pivot line, then use that mark as one end for the next alignment."`

Steps are rendered as `<text>` elements, `font-family="JetBrains Mono, monospace"`, `font-size="{mm(2.5)}"`, line-height `mm(4)`. If all steps exceed the available space, font size is reduced proportionally to `font-size="{mm(1.5)}"` minimum.

### Footer

A single `<text>` element at y = `mm(paper.heightMm − paper.marginMm)` (flush with the bottom margin):

```
DeadReckon  ·  {paperSizeLabel}  ·  {formula truncated to 60 chars}
```

`font-family="JetBrains Mono, monospace"`, `font-size="{mm(2)}"`, `text-anchor="middle"`, `x = mm(paper.widthMm / 2)`. In print mode: `fill="#000000"`. The footer appears in both screen and print output; it is never hidden by CSS.

The footer text does **not** include a timestamp or generation date, so the output remains deterministic (required by S2-R12.3).

---

## Font Embedding

The SVG must be self-contained so that:
1. A downloaded SVG file renders correctly when opened directly in a browser (offline).
2. The accuracy-labelled nomogram is usable on a clinic wall with no app.

Both `Fraunces.woff2` and `JetBrains Mono.woff2` are embedded as `@font-face` declarations inside a `<style>` block at the top of the SVG, using base64-encoded data URIs:

```css
@font-face {
  font-family: 'Fraunces';
  src: url('data:font/woff2;base64,{BASE64_FRAUNCES}') format('woff2');
  font-display: block;
}
@font-face {
  font-family: 'JetBrains Mono';
  src: url('data:font/woff2;base64,{BASE64_JETBRAINS}') format('woff2');
  font-display: block;
}
```

The base64 strings are generated at build time and stored as TypeScript string constants in `src/render/fonts.ts` (a generated file, committed after each `npm run build`). This keeps the render module pure (no `fs` calls at runtime) and keeps bundles predictable.

The italic variant (`Fraunces-Italic.woff2`) is not embedded by default; it is used only on-screen via the UI stylesheet.

---

## Architecture

```mermaid
graph TD
    A[SheetMeta] --> C
    B[NomogramGeometry<br/>from engine/layout.ts] --> C
    E[AccuracyCertificate<br/>from engine/certify.ts] --> C
    B --> D[svg.ts<br/>renderGeometry]
    A --> D
    D --> C[sheet.ts<br/>renderSheet]
    E --> C
    C --> F[Result&lt;string&gt;<br/>SVG document]
    F --> G[exportSVG<br/>browser download]
    F --> H[printSheet<br/>window.print]
    F --> I[UI: display in &lt;img&gt;<br/>or inline &lt;svg&gt;]
```

## Components and Interfaces

| Module | Exports |
|--------|---------|
| `svg.ts` | `PX_PER_MM`, `renderGeometry`, `renderScaleColumn`, `renderPivotLine`, `renderIsopleth` |
| `sheet.ts` | `SheetMeta`, `renderSheet`, `exportSVG`, `printSheet` |

Dependency rule: `sheet.ts` imports `svg.ts`; `svg.ts` imports engine types from `src/engine/` only. Neither module imports from `src/ui/`.

## Data Models

### `SheetMeta`

Defined above. The `exampleInputs` field is optional; its absence silently suppresses isopleth rendering.

### Rendering modes

```typescript
type RenderMode = 'screen' | 'print';
```

In `'print'` mode: all strokes and fills are `#000000`; no `class` attributes that reference CSS variables are emitted. In `'screen'` mode: `class` attributes are emitted instead of inline colours so the UI stylesheet applies the Séance palette.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: mm-to-px coordinate round-trip

*For any* `NomogramGeometry`, every x-coordinate of a rendered scale line in the SVG output equals `column.xMm × PX_PER_MM` within 0.001 px, and every y-coordinate of a rendered tick equals `tick.positionMm × PX_PER_MM` within 0.001 px.

**Validates: Requirements S2-R1.2, S2-R12.1, S2-R12.2**

### Property 2: Paper bounds invariant

*For any* valid `NomogramGeometry` and `SheetMeta`, every coordinate produced by `renderSheet` lies within `[mm(marginMm), mm(widthMm − marginMm)]` horizontally and `[mm(marginMm), mm(heightMm − marginMm)]` vertically.

**Validates: Requirements S2-R10.1, S2-R10.2**

### Property 3: Element count matches geometry

*For any* `NomogramGeometry`, `renderGeometry` produces exactly `geometry.columns.length` vertical scale lines and `geometry.pivotLines.length` pivot lines in its output fragment.

**Validates: Requirements S2-R1.1**

### Property 4: Certificate always present

*For any* valid `NomogramGeometry`, `AccuracyCertificate`, and `SheetMeta` for which `renderSheet` returns `{ ok: true }`, the returned SVG string contains the `AccuracyCertificate.summary` text.

**Validates: Requirements S2-R3.1, S2-R3.3**

### Property 5: Determinism / idempotence

*For any* valid `NomogramGeometry`, `AccuracyCertificate`, and `SheetMeta`, calling `renderSheet` twice with identical arguments produces bit-for-bit identical output strings.

**Validates: Requirements S2-R12.3, S2-R12.4**

### Property 6: Well-formed SVG output

*For any* valid inputs, when `renderSheet` returns `{ ok: true }`, the returned string begins with `<?xml version="1.0" encoding="UTF-8"?>`, contains exactly one `<svg` root element, every opened tag is closed, and the string contains no `<script` elements.

**Validates: Requirements S2-R8.1, S2-R8.4**

### Property 7: Valid geometry always renders without error

*For any* `NomogramGeometry` produced by the engine's `layout()` function (guaranteed to have all positions within paper bounds), `renderGeometry` returns `{ ok: true }`.

**Validates: Requirements S2-R10.2**

---

## Error Handling

All render functions return `Result<string>`. When an engine function called internally returns `{ ok: false }`, the render function propagates the error unchanged. This allows the UI to display the original plain-language engine error without wrapping.

Render-layer errors (as opposed to engine errors) arise in two cases:

1. **Out-of-bounds element**: a `ScaleColumn.xMm` or computed tick y-position lies outside the paper's printable area. The render function returns `{ ok: false, error: "Scale 'var' at Xmm falls outside the paper's printable area [marginMm, widthMm − marginMm]. This is a layout bug; please report it." }`.

2. **Missing example input**: an `exampleInputs` record omits a variable required for the isopleth. Rather than returning an error (the sheet is otherwise valid), the isopleth is silently omitted and `renderGeometry` still returns `{ ok: true }`. This matches S2-R4.4 and S2-R4.5.

The `exportSVG` and `printSheet` functions do not return `Result`; they are fire-and-forget UI helpers that the caller invokes only after `renderSheet` has already succeeded.

---

## Testing Strategy

### Unit Tests (`svg.test.ts`, `sheet.test.ts`)

Each module has a worked-example test file. All examples use a known two-input linear geometry (`z = x + y` with `x ∈ [0, 10]`, `y ∈ [0, 10]`, A4 paper) so expected SVG coordinates are human-verifiable.

**`svg.test.ts`:**
- Renders the linear geometry in print mode; asserts the output contains `<line` elements at the correct x-coordinates (computed by hand: `xMm × PX_PER_MM`).
- Renders in screen mode; asserts `class="scale-line"` is present and no inline `stroke="#000000"` appears.
- Renders a geometry with one pivot line; asserts `stroke-dasharray` is present on the pivot element.
- Renders with `exampleInputs` set; asserts the SVG contains the dashed isopleth polyline and value annotations.
- Renders with `exampleInputs` missing a variable; asserts `renderGeometry` still returns `{ ok: true }` and no isopleth element is present.

**`sheet.test.ts`:**
- Calls `renderSheet` with the linear geometry and asserts the output starts with `<?xml`.
- Asserts the output contains the title string, formula string, and both variable range lines.
- Asserts the certificate summary text appears in the output.
- Calls with `isMedical: true`; asserts the safety note text appears.
- Calls with `isMedical: false`; asserts the safety note text does not appear.
- Asserts the footer text contains "DeadReckon".
- Calls `renderSheet` twice with the same arguments; asserts the two strings are identical.

### Property-Based Tests (`svg.prop.test.ts`, `sheet.prop.test.ts`)

Uses fast-check with `numRuns: 200`. All generators draw valid geometry values: `xMm` within `[marginMm, widthMm − marginMm]`, `positionMm` within `[drawingOriginMm.y, drawingOriginMm.y + drawingHeightMm]`.

**`svg.prop.test.ts`:**
- **Property 1 (mm-to-px round-trip):** `fc.record({ geometry: validGeometry() })` → parse x-attributes from the output with a regex; verify each equals `column.xMm * PX_PER_MM` within 0.001. Same for tick y-coordinates.
- **Property 3 (element count):** `fc.record({ geometry: validGeometry() })` → count `<line` occurrences; verify count equals `columns.length + pivotLines.length` (excluding tick marks, identified by their attribute pattern).
- **Property 7 (valid geometry always renders):** `fc.record({ geometry: layoutProducedGeometry() })` → verify `renderGeometry` returns `{ ok: true }`.

**`sheet.prop.test.ts`:**
- **Property 2 (paper bounds):** `fc.record({ geometry: validGeometry(), meta: validMeta() })` → extract all numeric x/y attributes from the returned SVG using a regex; verify each is within the printable area bounds in px.
- **Property 4 (certificate always present):** `fc.record({ geometry, cert, meta })` → verify the returned string contains `cert.summary`.
- **Property 5 (determinism):** `fc.record({ geometry, cert, meta })` → call `renderSheet` twice; assert strings are equal.
- **Property 6 (well-formed SVG):** `fc.record({ ... })` → verify: starts with `<?xml`, contains `<svg`, does not contain `<script`, every `<g` has a matching `</g`.

Tag each property test with a comment referencing the design property:
```typescript
// Feature: printable-sheet, Property 1: mm-to-px coordinate round-trip
```
