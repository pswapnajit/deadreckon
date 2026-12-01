# Design Document: seance-ui

## Overview

The séance UI is the DOM layer of DeadReckon. It wires the pure engine (`src/engine/`) and render (`src/render/`) layers into a fully offline-capable, accessible browser application using plain TypeScript and no UI framework. The UI is split into four modules — `app.ts`, `summon.ts`, `crypt.ts`, `ruler.ts` — plus a CSS token file and a service worker. No new runtime dependencies are added.

The design follows the Séance design language: a bone-coloured nomogram sheet floating in near-black, an ember-coloured draggable isopleth, and a stroke-dash "summoning" animation that plays when a valid nomogram is first drawn.

---

## Stack Justification

No new runtime packages. The existing stack (TypeScript strict, Vite, Vitest, fast-check) is sufficient for all UI work. The rationale for each key choice:

- **No UI framework.** The UI has two views and one primary interactive element (the ruler). A framework would cost more bytes than it saves in code. Direct DOM manipulation keeps the bundle under 150 kB gzipped.
- **Service worker via Vite PWA plugin or manual `src/sw.ts`.** The manual approach (a hand-written `src/sw.ts` using the Cache Storage API) adds zero runtime bytes to the main bundle. Vite's `import.meta.glob` can generate the precache manifest at build time.
- **State as a plain object.** A single mutable `AppState` object owned by `app.ts` is passed by reference to each module that needs to read it, and each module calls a shared `setState(patch)` function that updates the object, re-renders only what changed, and serialises the state to the hash. This avoids the complexity of signals or reactive libraries while keeping update logic explicit.
- **SVG inserted as inline HTML.** `renderSheet` returns a string; `app.ts` sets `nomogramContainer.innerHTML = svgString`. This avoids a Blob URL round-trip and lets the CSS stylesheet target SVG class attributes directly.

---

## App State Model

`AppState` is defined in `src/ui/app.ts` and is the single source of truth for all UI state. It is a plain mutable object; there are no Proxy or reactive wrappers.

```typescript
type View = 'summon' | 'crypt';

type VariableConfig = {
  min: number;
  max: number;
  unit: string;
  example?: number;      // optional; must be within [min, max]
};

type IsopleathPosition = {
  scaleIndex: number;
  positionMm: number;
};

type AppState = {
  view: View;
  formula: string;
  variables: Record<string, VariableConfig>;
  paperSize: 'A4' | 'Letter';
  /** Set after a successful layout() + certify() + renderSheet() cycle. */
  currentSvg: string | null;
  /** Set after a successful layout() call. */
  currentGeometry: NomogramGeometry | null;
  /** Set after a successful certify() call. */
  currentCertificate: AccuracyCertificate | null;
  /** Active isopleth positions, one per scale column. null = not placed. */
  isopleths: IsopleathPosition[];
  /** True if the current formula was loaded from a specimen with isMedical: true. */
  isMedical: boolean;
  /** Display title — set from specimen or derived from formula. */
  title: string;
  /** Specimen ID currently loaded, if any. */
  specimenId: string | null;
};

const DEFAULT_STATE: AppState = {
  view: 'summon',
  formula: '',
  variables: {},
  paperSize: 'A4',
  currentSvg: null,
  currentGeometry: null,
  currentCertificate: null,
  isopleths: [],
  isMedical: false,
  title: '',
  specimenId: null,
};
```

### State update pattern

```typescript
function setState(patch: Partial<AppState>): void {
  Object.assign(state, patch);
  writeHash(state);
  render(state);
}
```

`render(state)` is a top-level function in `app.ts` that calls each module's update function with the parts of state they own. It is synchronous and idempotent — calling it twice with the same state produces no visible change.

---

## URL Hash Serialisation

The entire AppState is serialised into `window.location.hash` so a URL is always shareable. The format is a URI-encoded JSON string:

```
#v=<version>&s=<base64url(JSON.stringify(serialisable))>
```

Where:
- `v` is the schema version integer (currently `1`). Incompatible changes bump this.
- `s` is a base64url-encoded JSON object containing only the serialisable fields.

### Serialisable fields (hash schema v1)

```typescript
type HashPayload = {
  view: View;
  formula: string;
  variables: Record<string, VariableConfig>;
  paperSize: 'A4' | 'Letter';
  isopleths: IsopleathPosition[];
  isMedical: boolean;
  title: string;
  specimenId: string | null;
};
```

`currentSvg`, `currentGeometry`, and `currentCertificate` are excluded — they are derived from the other fields and re-computed on load.

### Encoding / decoding

```typescript
function writeHash(state: AppState): void {
  const payload: HashPayload = { ... };
  const json = JSON.stringify(payload);
  const encoded = btoa(json)
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  history.replaceState(null, '', `#v=1&s=${encoded}`);
}

function readHash(): Partial<AppState> | null {
  const raw = window.location.hash.slice(1);
  const params = new URLSearchParams(raw);
  const version = params.get('v');
  const s = params.get('s');
  if (!s || version !== '1') return null;
  try {
    const padded = s.replace(/-/g, '+').replace(/_/g, '/')
      + '=='.slice(0, (4 - s.length % 4) % 4);
    const payload: HashPayload = JSON.parse(atob(padded));
    return payload;
  } catch {
    return null;  // malformed hash — ignore and start fresh
  }
}
```

Hash writes use `history.replaceState` (not `pushState`) so that every keystroke does not create a new browser history entry. A distinct history entry is created only when the user submits a formula or loads a specimen.

### Hash update debounce

Transient edits (typing in the formula field, adjusting range inputs, dragging the ruler) debounce hash writes at 300 ms. The `writeHash` call in `setState` is wrapped in a 300 ms debounce for these transient paths. Explicit user actions (submit, load specimen, switch view) write the hash immediately.

---

## Module: `src/ui/app.ts`

### Responsibilities

- Owns `AppState` and the `setState` / `render` functions.
- Builds the DOM scaffold: `<header>`, `<nav>`, `<main>`.
- Instantiates `summon.ts`, `crypt.ts`, and `ruler.ts` by passing them DOM nodes and a `setState` callback.
- Reads the hash on `DOMContentLoaded` and merges it into the initial state.
- Registers the service worker.
- Runs the full re-render pipeline when state changes.

### Render pipeline

```
setState(patch)
  → writeHash(state)              // debounced or immediate
  → setView(state.view)           // show/hide summon vs crypt panels
  → updateCertBanner(state)       // accuracy cert warning or success banner
  → updateMedicalBanner(state)    // medical safety note if isMedical
  → updateNomogram(state)         // set nomogramContainer.innerHTML if svg changed
  → updateButtons(state)          // enable/disable Print and Export buttons
  → ruler.update(state)           // re-draw spirit thread if geometry changed
```

Each step is guarded by an equality check so it short-circuits if the relevant slice of state has not changed.

### Service worker registration

```typescript
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js');
  });
}
```

### Key exports

```typescript
export { AppState, setState, state };
```

---

## Module: `src/ui/summon.ts`

### Responsibilities

- Renders the formula input, Summon button, and variable cards.
- Runs the live validation pipeline (parse → separate → show cards).
- On submit, runs the full pipeline (parse → separate → layout → certify → renderSheet) and calls `setState` with the results.
- Maintains a debounce timer for live validation.

### Live validation pipeline

```
onFormulaInput (debounced 300 ms)
  → parse(formula)
      error → showParseError(msg)
      ok    → separate(rhs, outputVar, ranges)
                error → showSeparateError(msg)
                ok    → updateVariableCards(form)
                        → if all ranges valid: enableSummonButton()
```

The pipeline does NOT call `layout` on each keystroke — layout is called only when the user explicitly submits (Enter or Summon button click).

### Variable card rendering

Each non-output variable in the separable form gets a card rendered as a `<fieldset>` with:

```html
<fieldset class="var-card">
  <legend>{varName}</legend>
  <label>Min <input type="number" name="min" /></label>
  <label>Max <input type="number" name="max" /></label>
  <label>Unit <input type="text" name="unit" /></label>
  <label>Example <input type="number" name="example" /></label>
</fieldset>
```

If a variable card already exists in AppState (from a previous render or from a loaded specimen), the inputs are pre-populated from AppState.variables.

### Full render on submit

```typescript
async function onSummon(): Promise<void> {
  const parseResult = parse(state.formula);
  if (!parseResult.ok) { showError(parseResult.error); return; }

  const sepResult = separate(parseResult.value, outputVar, getRanges());
  if (!sepResult.ok) { showError(sepResult.error); return; }

  const layoutResult = layout(sepResult.value, getRanges(), state.paperSize);
  if (!layoutResult.ok) { showError(layoutResult.error); return; }

  const certResult = certify(layoutResult.value);
  if (!certResult.ok) { showError(certResult.error); return; }

  const meta: SheetMeta = buildMeta(state);
  const sheetResult = renderSheet(layoutResult.value, certResult.value, meta);
  if (!sheetResult.ok) { showError(sheetResult.error); return; }

  setState({
    currentGeometry: layoutResult.value,
    currentCertificate: certResult.value,
    currentSvg: sheetResult.value,
    isopleths: computeInitialIsopleths(layoutResult.value),
  });
}
```

`onSummon` is called synchronously (all engine functions are pure and fast enough for in-thread execution on a modern device). No Web Workers are used in the initial implementation.

### Detecting the output variable

When `separate` succeeds, the `SeparableForm.outputVar` field names the output variable. The Summon_Form renders that variable's name in a read-only `<output>` element, not a card with editable inputs.

---

## Module: `src/ui/crypt.ts`

### Responsibilities

- Imports all specimen objects from `src/specimens/`.
- Renders specimen cards in a CSS grid.
- On card activation (click or keyboard Enter/Space), loads the specimen into AppState and switches view to `'summon'`.

### Specimen type (expected from `src/specimens/`)

```typescript
type Specimen = {
  id: string;
  title: string;
  formula: string;
  description: string;
  variables: Record<string, VariableConfig>;
  isMedical: boolean;
  exampleInputs?: Record<string, number>;
};
```

### Card DOM structure

```html
<article class="specimen-card" tabindex="0" role="button" aria-label="{title}">
  <h3 class="specimen-title">{title}</h3>
  <code class="specimen-formula">{formula}</code>
  <p class="specimen-desc">{description}</p>
  <!-- Only when isMedical: -->
  <span class="medical-badge" aria-label="Medical specimen — verify protocol">
    Medical — verify protocol
  </span>
</article>
```

The `.medical-badge` text is coloured `--ember` and uses `font-weight: bold`.

### Loading a specimen

```typescript
function loadSpecimen(s: Specimen): void {
  setState({
    formula: s.formula,
    variables: s.variables,
    isMedical: s.isMedical,
    title: s.title,
    specimenId: s.id,
    view: 'summon',
  });
  // The view switch triggers onSummon() automatically to render the nomogram.
}
```

The active specimen card is visually highlighted (border in `--ember`) when `state.specimenId === s.id`.

---

## Module: `src/ui/ruler.ts`

### Responsibilities

- Overlays the Spirit_Thread (a straight ember line) on the displayed nomogram SVG.
- Handles pointer events (mouse and touch) for dragging.
- Handles keyboard navigation (ArrowUp / ArrowDown on focused scale handles).
- Calls `readIsopleth` to compute the live reading.
- Updates the `aria-live` region.

### DOM overlay approach

The ruler is not drawn inside the SVG returned by `renderSheet` (that SVG is stateless and deterministic). Instead, `ruler.ts` creates a transparent `<canvas>` or `<svg>` overlay element positioned absolutely over the nomogram container. When the geometry changes, the overlay is resized to match the displayed SVG's bounding rect.

The overlay SVG is a simple `<svg>` with the same `viewBox` as the nomogram and `pointer-events="all"`:

```html
<svg id="ruler-overlay"
     class="ruler-overlay"
     viewBox="0 0 {widthPx} {heightPx}"
     style="position: absolute; inset: 0; pointer-events: all;">
  <line id="spirit-thread"
        x1="0" y1="{y}" x2="{widthPx}" y2="{y2}"
        stroke="var(--ember)"
        stroke-width="1.5"
        filter="url(#glow)" />
  <!-- per-scale drag handles -->
  <circle class="scale-handle" ... />
</svg>
```

A `<defs><filter id="glow">` block applies a Gaussian blur-based `feDropShadow` for the ember glow. WHERE `prefers-reduced-motion` is set, the glow filter is not applied.

### Isopleth geometry

The spirit thread is a straight line passing through two points: the user's current drag position on one scale, and the computed intersection on the other. For the two-input case the line is fully determined by one point; for multi-stage nomograms the line passes through two adjacent scale columns per stage.

The ruler stores positions as `IsopleathPosition[]` — one entry per scale column (index + positionMm). On each drag event:

1. Identify the nearest scale column to the pointer x-coordinate.
2. Clamp the pointer y-coordinate to that column's `[rangeMin, rangeMax]` in display pixels.
3. Convert to `positionMm` using the displayed SVG's CSS scale factor and `PX_PER_MM`.
4. Call `readIsopleth(geometry, { scaleIndex: colIdx, positionMm }, otherKnown)`.
5. Update all `IsopleathPosition` entries from the result.
6. Re-draw the spirit thread line.
7. Update the aria-live region.

### Keyboard navigation

Each scale column gets a drag handle `<circle>` with `tabindex="0"`. When a handle is focused:

- ArrowUp: advance value by one tick step (from `ticks` in the column's `TickSet`).
- ArrowDown: retreat value by one tick step.
- Home: jump to `domainMin`.
- End: jump to `domainMax`.

The tick step is the smallest major tick interval in mm on that column, converted back to a value using `scale.value()`.

### Aria-live region

A `<div aria-live="polite" aria-atomic="true" class="sr-only">` is placed at the top of `<main>`. The Ruler writes to it after every position update:

```
"z = 42.3 mg/mL"
```

or in solve-for mode:

```
"x = 12.4 kg  →  z = 42.3 mg/mL"
```

---

## Module: `src/styles/tokens.css`

Defines CSS custom properties, font faces, and global resets. Imported once by `index.html`.

```css
/* Palette */
:root {
  --ink-0:    #0b0a10;
  --ink-1:    #15131d;
  --ink-2:    #221f2e;
  --bone:     #e9e2d0;
  --bone-dim: #a59d8a;
  --ember:    #ff8a3d;
  --ghost:    #9fe8d0;
  --blood:    #e0524a;
}

/* Self-hosted fonts */
@font-face {
  font-family: 'Fraunces';
  src: url('/fonts/Fraunces.woff2') format('woff2');
  font-display: swap;
}
@font-face {
  font-family: 'Fraunces';
  font-style: italic;
  src: url('/fonts/Fraunces-Italic.woff2') format('woff2');
  font-display: swap;
}
@font-face {
  font-family: 'JetBrains Mono';
  src: url('/fonts/JetBrainsMono.woff2') format('woff2');
  font-display: swap;
}

/* Global defaults */
*, *::before, *::after { box-sizing: border-box; }
body {
  background: var(--ink-0);
  color: var(--bone);
  font-family: 'JetBrains Mono', monospace;
  font-variant-numeric: tabular-nums;
}
h1, h2, h3 { font-family: 'Fraunces', serif; }

/* Focus rings — always visible */
:focus-visible { outline: 2px solid var(--ember); outline-offset: 3px; }

/* Print: strip the costume */
@media print {
  body { background: white; color: black; }
  nav, .summon-form, .crypt-panel, .cert-banner,
  .medical-banner, .print-btn, .export-btn,
  .ruler-overlay { display: none !important; }
  .nomogram-container { box-shadow: none; }
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  .scale-line { animation: none !important; }
  .tick-mark  { transition: none !important; opacity: 1 !important; }
  .glow-filter { display: none; }
}
```

---

## Service Worker: `src/sw.ts`

A minimal cache-first service worker with a versioned cache name. It is compiled by Vite as a separate entry and output to `dist/sw.js`.

### Precache list

Built at compile time by Vite using `import.meta.glob` to list all emitted asset filenames. The service worker source is regenerated by a Vite plugin hook (`generateBundle`) that writes the precache manifest into the compiled `sw.js`. The list includes:

- `/index.html`
- All JS and CSS chunks from the Vite build
- `/fonts/Fraunces.woff2`, `/fonts/Fraunces-Italic.woff2`, `/fonts/JetBrainsMono.woff2`

### Cache strategy

```typescript
const CACHE_VERSION = 'v1';
const CACHE_NAME = `deadreckon-${CACHE_VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(c => c.addAll(PRECACHE_URLS))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then(r => r ?? fetch(e.request))
  );
});
```

Cache-first means the app always loads from cache when available. Network is only used as a fallback for uncached resources. On a new deploy the `CACHE_VERSION` string is updated, the new shell is installed on the next visit, and the old cache is deleted on `activate`.

---

## Architecture

```mermaid
graph TD
    SW[sw.ts<br/>cache-first<br/>service worker]
    HTML[index.html]
    APP[app.ts<br/>AppState · setState · render pipeline]
    SUM[summon.ts<br/>formula input · variable cards · live validation]
    CRY[crypt.ts<br/>specimen cards · load specimen]
    RUL[ruler.ts<br/>spirit thread · drag · keyboard · aria-live]
    TOK[tokens.css<br/>palette · fonts · print overrides]

    ENG_PARSE[engine/parse.ts]
    ENG_SEP[engine/separate.ts]
    ENG_LAY[engine/layout.ts]
    ENG_CERT[engine/certify.ts]
    ENG_READ[engine/read.ts]

    REN_SHEET[render/sheet.ts<br/>renderSheet · exportSVG · printSheet]

    HTML --> APP
    HTML --> TOK
    APP --> SUM
    APP --> CRY
    APP --> RUL
    SUM --> ENG_PARSE
    SUM --> ENG_SEP
    SUM --> ENG_LAY
    SUM --> ENG_CERT
    SUM --> REN_SHEET
    RUL --> ENG_READ
    APP --> REN_SHEET
    SW -.precaches.-> HTML
```

---

## Sequence: User Types a Formula → Nomogram Appears

```mermaid
sequenceDiagram
    participant U  as User
    participant S  as summon.ts
    participant E  as engine
    participant R  as render/sheet.ts
    participant A  as app.ts (setState)

    U->>S: keystroke in formula input
    S->>S: start 300 ms debounce timer
    S->>E: parse(formula)
    E-->>S: Result<ASTNode>
    alt parse error
        S->>S: show error (--blood)
    else parse ok
        S->>E: separate(rhs, outputVar, ranges)
        E-->>S: Result<SeparableForm>
        alt separate error
            S->>S: show error (--blood)
        else separate ok
            S->>S: render variable cards
        end
    end
    U->>S: press Enter / click Summon
    S->>E: layout(form, ranges, paperSize)
    E-->>S: Result<NomogramGeometry>
    S->>E: certify(geometry)
    E-->>S: Result<AccuracyCertificate>
    S->>R: renderSheet(geometry, cert, meta)
    R-->>S: Result<string> (SVG)
    S->>A: setState({ currentSvg, currentGeometry, ... })
    A->>A: setNomogramHTML(svg)
    A->>A: triggerSummoningAnimation()
    A->>A: updateCertBanner(cert)
    A->>A: writeHash(state)
```

---

## Components and Interfaces

| Module | Key exports |
|--------|------------|
| `app.ts` | `AppState`, `state`, `setState`, `render` |
| `summon.ts` | `initSummonForm(container, setState)` |
| `crypt.ts` | `initCrypt(container, setState, specimens)` |
| `ruler.ts` | `initRuler(overlayContainer, setState)`, `ruler.update(state)` |
| `tokens.css` | CSS custom properties, font faces, print overrides |
| `sw.ts` | Service worker with precache list |

---

## Data Models

### `AppState`

Defined in the App State Model section above.

### `VariableConfig`

```typescript
type VariableConfig = {
  min: number;
  max: number;
  unit: string;
  example?: number;
};
```

### `HashPayload` (v1)

```typescript
type HashPayload = {
  view: 'summon' | 'crypt';
  formula: string;
  variables: Record<string, VariableConfig>;
  paperSize: 'A4' | 'Letter';
  isopleths: Array<{ scaleIndex: number; positionMm: number }>;
  isMedical: boolean;
  title: string;
  specimenId: string | null;
};
```

---

## Correctness Properties

The UI touches the DOM and is therefore not amenable to fast-check property tests. The following properties are stated as behavioural invariants; each is verified by example-based unit tests in a Vitest `jsdom` environment.

### Property 1: Hash round-trip

For any serialisable `AppState`, `readHash(writeHash(state))` produces an object whose serialisable fields are deep-equal to the original.

**Validates: Requirements S3-R1.5, S3-R1.6**

### Property 2: Render pipeline determinism

For the same `AppState`, calling `setState({})` twice in a row leaves the DOM in an identical state (idempotent render).

**Validates: Requirements S3-R2.7, S3-R4.1**

### Property 3: Error exclusivity

The nomogram display area and the error display area are mutually exclusive: when an error is shown, no SVG is in the DOM; when an SVG is shown, no error is in the DOM.

**Validates: Requirements S3-R2.8, S3-R2.9**

### Property 4: Spirit thread clamping

For any drag position, the spirit thread's y-coordinate in mm never falls outside `[scale.rangeMin, scale.rangeMax]` for the targeted scale column.

**Validates: Requirements S3-R5.8**

### Property 5: Medical banner visibility

When `AppState.isMedical` is true, the medical banner element is present in the DOM regardless of which view is active, and it is not hidden by any CSS display or visibility rule.

**Validates: Requirements S3-R6.4**

### Property 6: Buttons disabled without geometry

When `AppState.currentGeometry` is null, the Print button and Export SVG button have the `disabled` attribute.

**Validates: Requirements S3-R7.6**

---

## Error Handling

All UI error display follows these rules:
- Engine `{ ok: false, error }` strings are shown verbatim (they are already plain-language).
- Errors are displayed in the `--blood` colour.
- Error elements carry `role="alert"` or are linked to their input via `aria-describedby`.
- An error always replaces the previous error in the same slot; multiple errors do not stack.

| Scenario | Display location | Colour |
|----------|-----------------|--------|
| Parse error | Adjacent to formula input | `--blood` |
| Separability error | Adjacent to formula input | `--blood` |
| Range validation error | Inline on affected variable card | `--blood` |
| Layout or certify error | Nomogram display area | `--blood` |
| Render error | Nomogram display area | `--blood` |
| Ruler read error | `aria-live` region | `--blood` |
| Accuracy warning (>5%) | Certificate banner above nomogram | `--blood` |
| Accuracy OK | Certificate banner above nomogram | `--ghost` |

---

## Testing Strategy

### Unit tests (`*.test.ts` in `tests/ui/`)

UI tests run under Vitest with the `jsdom` environment. No property-based tests for DOM modules.

**`app.test.ts`:**
- Hash round-trip: serialise a known state, write to hash string, parse back, assert deep-equal fields.
- `setState` idempotence: call twice with same patch, assert DOM output is identical.
- Error/SVG exclusivity: set an error state, assert SVG container is empty; set SVG state, assert error container is empty.

**`summon.test.ts`:**
- Valid formula `z = x + y` with ranges → `onSummon()` populates `state.currentSvg`.
- Invalid formula → error element has `role="alert"` and contains the parse error string.
- Range validation: `min >= max` → error on card, Summon button disabled.
- Debounce: two rapid keystrokes produce one `parse()` call after 300 ms.

**`crypt.test.ts`:**
- Renders all specimens as cards.
- Medical specimen card has `.medical-badge` element.
- Click on card calls `setState` with specimen fields and sets `view: 'summon'`.

**`ruler.test.ts`:**
- Initial isopleth positions are at scale midpoints.
- Drag to `rangeMin` → position is clamped to `rangeMin`.
- Drag to beyond `rangeMax` → position is clamped to `rangeMax`.
- ArrowUp on focused handle advances by one tick step.
- `aria-live` region is updated after every position change.

**`tokens.test.ts`:** (simple sanity check)
- The CSS file contains all eight palette custom properties.
- The `@font-face` declarations reference the three correct woff2 file paths.
