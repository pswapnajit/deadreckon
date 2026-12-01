# Design Document: nomogram-engine

## Overview

The nomogram engine is the pure mathematical core of DeadReckon. It takes a formula string and variable ranges, determines whether the formula is separable into a supported collinear parallel-scale form, and produces a `NomogramGeometry` value that describes every scale position in millimetres. It also reads isopleths (two known scale positions → third value) and issues an accuracy certificate bounding the worst-case reading error across the printed sheet. No DOM, `window`, `document`, or time APIs are touched anywhere in `src/engine/**`; every function is deterministic so that fast-check properties can drive it without any setup.

The design follows `nomography.md` exactly. The two supported forms are additive (`z = c + g1(x1) + g2(x2) + ...`) and multiplicative (`z = k * g1(x1) * g2(x2) * ...`), with three-or-more inputs handled by pairwise pivot lines.

## Stack Justification

No new runtime dependencies are added. The existing stack (`TypeScript strict`, `Vite`, `Vitest`, `fast-check`) is sufficient for all engine work. `fast-check` is listed in the tech steering and covers all property tests. The recursive-descent parser replaces `eval`/`new Function` as required.

## Shared Result Type

Every function that can fail returns a discriminated union rather than throwing or returning `NaN`:

```typescript
type Result<T> = { ok: true; value: T } | { ok: false; error: string };
```

Error strings are plain sentences addressed to the user (see tech.md error handling convention).

---

## Module: `src/engine/ast.ts`

### Purpose

Defines the AST node union, plus three pure functions that operate on any node: `evaluate`, `variables`, and `toString`.

### Types

```typescript
// Leaf: numeric literal
type Num = { kind: 'Num'; value: number };

// Leaf: variable reference
type Var = { kind: 'Var'; name: string };

// Binary operator: +, -, *, /, ^
type BinOp = {
  kind: 'BinOp';
  op: '+' | '-' | '*' | '/' | '^';
  left: ASTNode;
  right: ASTNode;
};

// Unary negation
type UnaryOp = { kind: 'UnaryOp'; op: '-'; operand: ASTNode };

// Built-in function calls: ln, log, sqrt, abs, sin, cos, tan, exp
type Call = { kind: 'Call'; fn: string; arg: ASTNode };

type ASTNode = Num | Var | BinOp | UnaryOp | Call;
```

### Key Functions

```typescript
/**
 * Evaluates the AST with the given variable binding.
 * Guards every Math.log, division, and root against invalid domains.
 * Invariant (R1.3): evaluate(parse(src), env) equals the mathematical value.
 */
function evaluate(node: ASTNode, env: Record<string, number>): Result<number>;

/**
 * Returns the set of variable names referenced in the AST.
 */
function variables(node: ASTNode): Set<string>;

/**
 * Serialises the AST back to a canonical formula string.
 * Invariant (R1.4, parse round-trip): parse(toString(ast)) is structurally equal to ast.
 */
function toString(node: ASTNode): string;
```

### Algorithm: `evaluate`

Structural recursion over node kind. The error-guarded cases:

- `BinOp '/'`: denominator must be non-zero; return `{ ok: false, error: "Division by zero in '...'." }` otherwise.
- `BinOp '^'`: left operand negative with a non-integer right operand is a domain error.
- `Call 'ln'` / `Call 'log'`: argument must be strictly positive.
- `Call 'sqrt'`: argument must be non-negative.

---

## Module: `src/engine/parse.ts`

### Purpose

Converts a formula string into an `ASTNode` using a hand-written recursive-descent parser. `eval` and `new Function` are forbidden by tech.md.

### Grammar (informal)

```
expr    = additive
additive = multiplicative ( ('+' | '-') multiplicative )*
multiplicative = unary ( ('*' | '/') unary )*
unary   = '-' unary | power
power   = primary ( '^' unary )*        // right-associative
primary = NUMBER | IDENT '(' expr ')' | IDENT | '(' expr ')'
```

### Key Function

```typescript
/**
 * Parses a formula string into an ASTNode.
 * Returns { ok: false, error } on any syntax error with a human-readable message
 * that includes the character position and the unexpected token.
 */
function parse(source: string): Result<ASTNode>;
```

### Algorithm

The parser maintains a cursor index into the source string. Each grammar rule is a function that advances the cursor and returns the sub-tree or a `Result` error:

1. `parseExpr` calls `parseAdditive`.
2. `parseAdditive` calls `parseMultiplicative`, then loops while the next token is `+` or `-`, building left-associative `BinOp` nodes.
3. `parseMultiplicative` does the same for `*` and `/`.
4. `parseUnary` handles leading `-`.
5. `parsePower` handles `^` right-associatively by recursing into `parseUnary`.
6. `parsePrimary` handles: numeric literals (regex `[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?`), function calls (`ident '(' expr ')'`), bare variable names (`ident`), and parenthesised sub-expressions.

Whitespace is consumed before each token. Unrecognised characters produce an error at the character position.

---

## Module: `src/engine/separate.ts`

### Purpose

Analyses an AST and determines whether it separates into a supported form. Returns a `SeparableForm` or a user-readable error explaining which sub-expression mixes two variables.

### Types

```typescript
/**
 * A single term in the separable decomposition.
 * fnOfVar is a function of exactly one variable (or a constant for 'const' terms).
 */
type Term = {
  variable: string | 'const';   // 'const' for a pure numeric constant
  node: ASTNode;                 // the sub-expression involving only this variable
};

/**
 * The separable form returned by separate().
 * kind 'sum': f_out(z) = term_1(x1) + term_2(x2) + ... + constant
 * kind 'product': f_out(z) = k * term_1(x1) * term_2(x2) * ...  (all factors > 0)
 *   For 'product', the caller must verify strict positivity over the ranges before use.
 */
type SeparableForm = {
  kind: 'sum' | 'product';
  outputVar: string;
  terms: Term[];                 // excludes the constant; one entry per input variable
  constant: number;              // additive constant c, or multiplicative constant k (as ln(k) for product)
};
```

### Key Function

```typescript
/**
 * Attempts to decompose the right-hand side of a formula (the expression
 * that equals the output variable) into a SeparableForm.
 *
 * Strategy:
 *   1. Try additive separation: collect top-level '+'/'-' terms; each term
 *      must reference at most one variable.
 *   2. If that fails, try multiplicative separation: collect top-level '*'/'/'
 *      factors; each factor must reference at most one variable; check all are
 *      strictly positive (symbolic domain check using the provided ranges).
 *   3. Otherwise return { ok: false, error } naming the offending sub-expression.
 */
function separate(
  rhs: ASTNode,
  outputVar: string,
  ranges: Record<string, [number, number]>
): Result<SeparableForm>;
```

### Algorithm: Additive Separation

1. Flatten the AST at the top `+`/`-` level into a list of `(sign, sub-expression)` pairs.
2. For each sub-expression, call `variables()`. If `variables().size > 1`, return an error naming the sub-expression.
3. Each sub-expression whose `variables().size === 0` contributes to the constant.
4. Collect one `Term` per unique variable; if a variable appears in more than one term, combine them (keep both sub-expressions as a sum, since they are single-variable).

### Algorithm: Multiplicative Separation

1. Flatten top `*`/`/` factors (treating `a/b` as `a * b^-1`).
2. Each factor must touch at most one variable.
3. Apply `ln` to each factor's sub-expression to convert to additive form.
4. Verify via interval arithmetic (or by sampling the range at 100 points) that every factor is strictly positive. If not, report "Factor `expr` is not strictly positive over its range."

---

## Module: `src/engine/scales.ts`

### Purpose

Encapsulates one scale: the bijection between a variable's value and its vertical position in millimetres. The scale function is derived from the term's sub-expression `f(x)` and the two-input geometry formulas from `nomography.md`.

### Types

```typescript
/**
 * A compiled scale.
 * position: value → mm (height from scale origin)
 * value:    mm    → value (inverse, via bisection — see read.ts)
 *
 * Invariant (R4.1): position is strictly monotone over [domainMin, domainMax].
 * Invariant (R4.2): value(position(x)) === x within 1e-12 relative error.
 */
type ScaleFunction = {
  domainMin: number;
  domainMax: number;
  rangeMin: number;    // position(domainMin), mm
  rangeMax: number;    // position(domainMax), mm
  position(v: number): Result<number>;
  value(mm: number): Result<number>;
};
```

### Key Function

```typescript
/**
 * Builds a ScaleFunction for a single term f(x) over [xMin, xMax],
 * scaled to fit within [0, heightMm].
 *
 * For an additive term: position(x) = modulus * (f(x) - f(xMin))
 *   where modulus = heightMm / (f(xMax) - f(xMin))
 * For a multiplicative term: same formula applied to ln(f(x)).
 *
 * Checks strict monotonicity by sampling 50 points; returns an error if violated.
 */
function buildScale(
  term: Term,
  xMin: number,
  xMax: number,
  heightMm: number,
  kind: 'sum' | 'product'
): Result<ScaleFunction>;
```

The `value(mm)` inverse uses bisection (implemented in `read.ts`'s `bisect` helper, re-exported for use here) rather than a closed-form inverse, so it works for arbitrary non-linear `f(x)`.

---

## Module: `src/engine/ticks.ts`

### Purpose

Generates tick marks and labels for a `ScaleFunction`. Implements the tick algorithm from `nomography.md` exactly: candidate steps `{1, 2, 5} × 10^k`, spacing constraints enforced per segment.

### Types

```typescript
type Tick = {
  value: number;
  positionMm: number;
  label: string | null;   // null for unlabelled minor/mid ticks
  level: 'major' | 'mid' | 'minor';
};

type TickSet = {
  ticks: Tick[];
  /** True if both range endpoints are labelled (R4.6). */
  endsLabelled: boolean;
};
```

### Key Function

```typescript
/**
 * Generates ticks for the given scale.
 *
 * Rules (from nomography.md):
 * - Candidate steps: {1, 2, 5} × 10^k for k such that the step fits the range.
 * - Minor ticks: positions at least 1.0 mm apart.
 * - Major ticks: labelled ticks at least 7.0 mm apart.
 * - Both domain endpoints always labelled.
 * - Labels use the fewest significant digits that distinguish neighbours.
 *
 * Invariant (R4.4): tick positions strictly increase.
 * Invariant (R4.5): adjacent labelled ticks ≥ 7 mm apart.
 */
function generateTicks(scale: ScaleFunction): Result<TickSet>;
```

### Algorithm

1. Compute the physical height of the scale in mm: `scale.rangeMax - scale.rangeMin`.
2. For each candidate step `s`, compute positions of all ticks that fall in `[domainMin, domainMax]`.
3. Convert each tick value to mm using `scale.position`.
4. Accept a step level if the minimum inter-tick distance in mm meets the constraint.
5. Assign the coarsest level that fits as the major level; the next two powers-of-ten finer are mid and minor.
6. Determine labels: start from both endpoints (forced), then fill in remaining majors if spacing ≥ 7 mm.
7. Format labels: for each pair of adjacent labelled values, find the smallest number of significant digits `d` such that `toPrecision(d)` produces different strings.

---

## Module: `src/engine/layout.ts`

### Purpose

Takes a `SeparableForm`, per-variable ranges, and a paper size, and assembles the complete `NomogramGeometry`: the horizontal and vertical position of every scale line, their scales, and the pivot lines connecting stages.

### Types

```typescript
type PaperSize = 'A4' | 'Letter';

type PaperDimensions = {
  widthMm: number;    // A4: 210, Letter: 215.9
  heightMm: number;   // A4: 297, Letter: 279.4
  marginMm: number;   // 12 on all sides
  titleBlockMm: number; // 50 mm reserved at top
};

/** One scale column in the final layout. */
type ScaleColumn = {
  xMm: number;             // horizontal position (left edge of usable area = 0)
  scale: ScaleFunction;
  ticks: TickSet;
  variable: string | 'pivot' | 'output';
  label: string;           // display name
};

/** An unlabelled pivot line connecting two stages. */
type PivotLine = {
  xMm: number;
  yMinMm: number;
  yMaxMm: number;
};

type NomogramGeometry = {
  paper: PaperDimensions;
  columns: ScaleColumn[];
  pivotLines: PivotLine[];
  /** Usable drawing area: starts below title block. */
  drawingOriginMm: { x: number; y: number };
  drawingHeightMm: number;
};
```

### Key Function

```typescript
/**
 * Lays out a collinear parallel-scale nomogram for the given separable form.
 *
 * Steps:
 *   1. Compute usable height H = paper height - 2×margin - titleBlock.
 *   2. For each input term, build a ScaleFunction over height H.
 *   3. For 2 inputs: place x-scale at x=0, y-scale at x=D, output at x = D*m1/(m1+m2).
 *      D is chosen to fit all columns in the usable width.
 *   4. For 3+ inputs: pair the first two into an intermediate pivot line, then recurse.
 *      Each stage adds ~2 column widths; ensure no overlapping scales.
 *   5. Build the output scale last.
 *   6. Generate TickSets for all labelled scales.
 *
 * Returns an error if any scale is not strictly monotone, if the formula is a
 * constant (no variables), or if the paper is too narrow for the number of stages.
 */
function layout(
  form: SeparableForm,
  ranges: Record<string, [number, number]>,
  paper: PaperSize
): Result<NomogramGeometry>;
```

### Algorithm: Two-Input Geometry

Given terms for variables `x` (index 0) and `y` (index 1):

1. `u = f1(x)`, `u_min = f1(x_min)`, `u_max = f1(x_max)`
2. `v = f2(y)`, `v_min = f2(y_min)`, `v_max = f2(y_max)`
3. Moduli: `m1 = H / (u_max - u_min)`, `m2 = H / (v_max - v_min)`
4. x-scale position: `y_mm(x) = m1 * (f1(x) - u_min)`
5. y-scale position: `y_mm(y) = m2 * (f2(y) - v_min)`
6. Output scale modulus: `m_out = m1 * m2 / (m1 + m2)`; output position `y_mm(w) = m_out * (w - u_min - v_min)`
7. Output scale x-position: `D * m1 / (m1 + m2)` where `D` is the inter-scale spacing in mm.

### Algorithm: Pivot Line Construction (3+ Inputs)

1. Pair inputs 0 and 1 → Stage 1: x-scale, intermediate pivot scale R, y-scale (R is unlabelled).
2. Treat R as the "left scale" of Stage 2 along with input 2.
3. Repeat until all inputs are consumed.
4. The last stage's right scale is the output scale.
5. Horizontal spacing: each stage occupies `D` mm; total width must not exceed `paper.widthMm - 2 × margin`.

---

## Module: `src/engine/read.ts`

### Purpose

Implements isopleth reading: given two known scale positions (in mm), computes the value on the third scale where the straight line through those two positions intersects.

### Key Functions

```typescript
/**
 * Given known positions on two scales (in mm from their origins),
 * returns the value on the third (output) scale.
 *
 * Uses the collinearity property: for the two-input geometry,
 * the y-intercept on the output scale is determined algebraically.
 * For multi-stage nomograms, propagates through pivot lines stage by stage.
 *
 * Invariant (R6.1): read(geometry, s1, pos1, s2, pos2) equals formula(val1, val2)
 * within 1e-9 relative error when pos1 = scale1.position(val1) and
 * pos2 = scale2.position(val2).
 */
function readIsopleth(
  geometry: NomogramGeometry,
  knownA: { scaleIndex: number; positionMm: number },
  knownB: { scaleIndex: number; positionMm: number }
): Result<{ scaleIndex: number; positionMm: number; value: number }>;

/**
 * Bisection root-finder. Finds x in [lo, hi] such that f(x) ≈ 0.
 * f must be continuous and change sign between lo and hi.
 * Stops when |hi - lo| / max(|lo|, |hi|, 1) < 1e-12.
 *
 * Used by ScaleFunction.value() and by readIsopleth for multi-stage cases.
 */
function bisect(
  f: (x: number) => number,
  lo: number,
  hi: number,
  maxIter?: number
): Result<number>;
```

### Algorithm: Collinearity Intersection

For the two-input two-line geometry:
- Scale A is at horizontal position `xA` mm; scale B at `xB` mm.
- Output scale is at `xOut` mm.
- A known point has coordinates `(xA, posA)` and `(xB, posB)`.
- The y-coordinate at `xOut` is: `posA + (posB - posA) * (xOut - xA) / (xB - xA)`.
- Invert this position to a value using `outputScale.value(yOut)` (bisection).

For multi-stage nomograms: resolve the intermediate pivot line position first (pivot line acts like an intermediate scale), then apply the two-input formula to the remaining stage.

---

## Module: `src/engine/certify.ts`

### Purpose

Computes the accuracy certificate for a completed `NomogramGeometry`. The certificate bounds the worst-case reading error a person makes when aligning a straightedge to ±0.25 mm.

### Types

```typescript
type AccuracyCertificate = {
  worstCaseRelativeError: number;  // as a fraction, e.g. 0.008 for 0.8%
  worstCasePercent: string;        // "0.8%" (rounded to 1 decimal)
  sampleCount: number;             // always ≥ 200
  warnAbove5Percent: boolean;
  /** Human-readable summary for the printed sheet. */
  summary: string;                 // e.g. "Reads to ±0.8% anywhere on this sheet at A4."
};
```

### Key Function

```typescript
/**
 * Certifies the worst-case reading error across the nomogram output scale.
 *
 * Method (from nomography.md):
 *   1. Sample ≥ 200 uniformly-spaced values of z over [z_min, z_max].
 *   2. For each sample z, compute the local slope s = dY/dz (mm/unit) using
 *      a central finite difference with h = (z_max - z_min) / 2000.
 *   3. Reading error at z: 0.25 / |s|.
 *   4. Relative reading error at z: (0.25 / |s|) / |z|.
 *   5. Take the worst case across all samples.
 *   6. If worst case > 0.05 (5%), set warnAbove5Percent = true and suggest
 *      narrowing ranges or using a larger paper size.
 *
 * Invariant (R7.1): worstCaseRelativeError is a finite non-negative number.
 */
function certify(geometry: NomogramGeometry): Result<AccuracyCertificate>;
```

---

## Architecture

```mermaid
graph TD
    A[parse.ts<br/>source string → ASTNode] --> B[ast.ts<br/>evaluate / variables / toString]
    B --> C[separate.ts<br/>ASTNode → SeparableForm]
    C --> D[scales.ts<br/>Term → ScaleFunction]
    D --> E[ticks.ts<br/>ScaleFunction → TickSet]
    D --> F[layout.ts<br/>SeparableForm + ranges + paper → NomogramGeometry]
    E --> F
    F --> G[read.ts<br/>two positions → third value]
    F --> H[certify.ts<br/>NomogramGeometry → AccuracyCertificate]
```

## Sequence: Formula to Printed Sheet

```mermaid
sequenceDiagram
    participant UI as ui/summon.ts
    participant P  as parse.ts
    participant S  as separate.ts
    participant L  as layout.ts
    participant C  as certify.ts
    participant R  as render/svg.ts

    UI->>P: parse(formulaString)
    P-->>UI: Result<ASTNode>
    UI->>S: separate(rhs, outputVar, ranges)
    S-->>UI: Result<SeparableForm>
    UI->>L: layout(form, ranges, paper)
    L-->>UI: Result<NomogramGeometry>
    UI->>C: certify(geometry)
    C-->>UI: Result<AccuracyCertificate>
    UI->>R: renderSheet(geometry, certificate, meta)
    R-->>UI: SVG string
```

## Components and Interfaces

Each engine module is a TypeScript file exporting one or more pure functions and the types those functions consume or produce. The dependency order is strictly linear; no circular imports exist.

| Module | Exports |
|--------|---------|
| `ast.ts` | `ASTNode`, `Num`, `Var`, `BinOp`, `UnaryOp`, `Call`, `evaluate`, `variables`, `toString` |
| `parse.ts` | `parse` |
| `separate.ts` | `Term`, `SeparableForm`, `separate` |
| `scales.ts` | `ScaleFunction`, `buildScale` |
| `ticks.ts` | `Tick`, `TickSet`, `generateTicks` |
| `layout.ts` | `PaperSize`, `PaperDimensions`, `ScaleColumn`, `PivotLine`, `NomogramGeometry`, `layout` |
| `read.ts` | `bisect`, `readIsopleth` |
| `certify.ts` | `AccuracyCertificate`, `certify` |

The shared `Result<T>` type is defined in `src/engine/ast.ts` and re-exported from each module.

## Data Models

### `Result<T>`

```typescript
type Result<T> = { ok: true; value: T } | { ok: false; error: string };
```

### `ASTNode`

```typescript
type ASTNode = Num | Var | BinOp | UnaryOp | Call;
type Num     = { kind: 'Num'; value: number };
type Var     = { kind: 'Var'; name: string };
type BinOp   = { kind: 'BinOp'; op: '+' | '-' | '*' | '/' | '^'; left: ASTNode; right: ASTNode };
type UnaryOp = { kind: 'UnaryOp'; op: '-'; operand: ASTNode };
type Call    = { kind: 'Call'; fn: 'ln'|'log'|'sqrt'|'abs'|'sin'|'cos'|'tan'|'exp'; arg: ASTNode };
```

### `SeparableForm`

```typescript
type Term = { variable: string | 'const'; node: ASTNode };
type SeparableForm = {
  kind: 'sum' | 'product';
  outputVar: string;
  terms: Term[];
  constant: number;
};
```

### `ScaleFunction`

```typescript
type ScaleFunction = {
  domainMin: number; domainMax: number;
  rangeMin: number; rangeMax: number;   // mm
  position(v: number): Result<number>;
  value(mm: number): Result<number>;
};
```

### `NomogramGeometry`

```typescript
type ScaleColumn = { xMm: number; scale: ScaleFunction; ticks: TickSet; variable: string; label: string };
type PivotLine   = { xMm: number; yMinMm: number; yMaxMm: number };
type NomogramGeometry = {
  paper: PaperDimensions;
  columns: ScaleColumn[];
  pivotLines: PivotLine[];
  drawingOriginMm: { x: number; y: number };
  drawingHeightMm: number;
};
```

### `AccuracyCertificate`

```typescript
type AccuracyCertificate = {
  worstCaseRelativeError: number;
  worstCasePercent: string;
  sampleCount: number;
  warnAbove5Percent: boolean;
  summary: string;
};
```

## Correctness Properties

Each property maps to a fast-check property test named with the R-prefixed ID.

### Property 1: Parse evaluation correctness (R1.3)

For all well-typed `env`, `evaluate(parse(src), env)` equals the mathematical value within floating-point precision.

**Validates: Requirements 1.3**

### Property 2: Parse round-trip (R1.4)

For all `ast`, `parse(toString(ast))` is structurally equal to `ast`.

**Validates: Requirements 1.4**

### Property 3: Evaluation agreement (R2.1)

For all `(form, x, y)` in range, the sum of evaluated terms equals `evaluate(originalRhs, {x, y})` within 1e-9 relative error.

**Validates: Requirements 2.1**

### Property 4: Scale inverse (R3.1)

For all `scale` and `v` in `[domainMin, domainMax]`, `scale.value(scale.position(v))` equals `v` within 1e-12 relative error.

**Validates: Requirements 3.1**

### Property 5: Scale monotonicity (R3.2)

`scale.position` is strictly monotone: for all `v1 < v2` in domain, `position(v1) ≠ position(v2)` and the ordering is consistent.

**Validates: Requirements 3.2**

### Property 6: Tick ordering (R4.4)

For all `TickSet`, `ticks[i].positionMm < ticks[i+1].positionMm` for all consecutive `i`.

**Validates: Requirements 4.4**

### Property 7: Labelled tick spacing (R4.5)

For all adjacent labelled ticks in a `TickSet`, `|positionMm[i+1] - positionMm[i]| ≥ 7.0 mm`.

**Validates: Requirements 4.5**

### Property 8: Collinearity invariant (R5.1)

For all `(x, y)` in range, the line through the x-scale and y-scale points crosses the output scale at `formula(x, y)` within 1e-9 relative error.

**Validates: Requirements 5.1**

### Property 9: Isopleth reading correctness (R6.1)

For all `(val1, val2)` in range, `readIsopleth` returns a value equal to `formula(val1, val2)` within 1e-9 relative error.

**Validates: Requirements 6.1**

### Property 10: Certificate finiteness (R7.1)

`certify(geometry).worstCaseRelativeError` is a finite non-negative number.

**Validates: Requirements 7.1**

### Property 11: Paper bounds (R9.1)

Every `ScaleColumn.xMm` and every computed y-position in mm satisfies the paper-bounds constraint (margin ≤ position ≤ paper dimension − margin).

**Validates: Requirements 9.1**

## Error Handling

All engine functions return `Result<T>`. The `error` string in a failure is a plain sentence addressed to the user (per tech.md):

| Scenario | Error message pattern |
|----------|----------------------|
| Parse syntax error | `"Unexpected token 'X' at position N. Expected a number, variable, or '('."` |
| Unknown function | `"Unknown function 'X'. Supported functions: ln, log, sqrt, abs, sin, cos, tan, exp."` |
| Non-separable term | `"The sub-expression 'X' mixes variables 'A' and 'B' and cannot be separated. Rewrite as separate terms."` |
| Division by zero | `"Division by zero in 'expr'. Ensure the denominator is non-zero across its range."` |
| Log domain error | `"'ln(expr)' is undefined when 'expr' ≤ 0. Ensure the argument stays positive across its range."` |
| Sqrt domain error | `"'sqrt(expr)' is undefined when 'expr' < 0. Ensure the argument is non-negative across its range."` |
| Non-monotone scale | `"Scale for 'var' is not strictly monotone over [min, max]. Check that f(var) is a one-to-one function on this interval."` |
| Paper too narrow | `"A N-input nomogram needs at least X mm of usable width; paper provides Y mm. Try a larger paper size."` |
| Accuracy warning | `"Worst-case reading error is P% — above the 5% threshold. Narrow the ranges or use a larger paper size."` |

## Testing Strategy

### Unit Testing (`*.test.ts`)

Each module has a worked-example test file. Examples are chosen to be human-verifiable:
- `parse.test.ts`: parse `"z = x + y"`, `"z = x * y"`, `"z = ln(x) + sqrt(y)"`, error cases.
- `ast.test.ts`: evaluate simple trees, verify `variables()` and `toString()`.
- `separate.test.ts`: separate `x + y`, `x * y`, `ln(x) + sqrt(y)`, mixed-variable error.
- `scales.test.ts`: build a linear scale, verify specific position values, verify inverse.
- `ticks.test.ts`: verify tick count and spacing on a known scale.
- `layout.test.ts`: two-input layout of `z = x + y` on A4; verify column positions.
- `read.test.ts`: read isopleth for `z = x + y` at known inputs.
- `certify.test.ts`: certify a linear scale (should give a small, known error).

### Property-Based Testing (`*.prop.test.ts`)

Uses fast-check with `numRuns: 200`. Generators draw from valid domains (min < max, log args > 0). Each property test name includes its requirement ID, e.g. `it('R1.4: parse round-trip', ...)`. The properties are listed in the Correctness Properties section above. On failure, the shrunk counter-example is kept as a permanent example test.
