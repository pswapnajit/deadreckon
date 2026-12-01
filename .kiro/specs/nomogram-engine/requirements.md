# Requirements Document

## Introduction

The nomogram engine is the pure mathematical core of DeadReckon. It converts a formula string and variable ranges into a print-ready `NomogramGeometry` and an accuracy certificate. All computations are deterministic and DOM-free, enabling exhaustive property-based testing.

The engine covers eight modules: formula parsing (`parse.ts`), AST evaluation (`ast.ts`), separability analysis (`separate.ts`), functional scales (`scales.ts`), tick generation (`ticks.ts`), nomogram layout (`layout.ts`), isopleth reading (`read.ts`), and the accuracy certificate (`certify.ts`).

## Requirements

### R1: Formula Parsing

**R1.1** The system shall parse a formula string into an AST using a recursive-descent parser with no use of `eval` or `new Function`.

**R1.2** The parser shall support numeric literals (integer, decimal, scientific notation), variable names (alphanumeric identifiers), binary operators `+`, `-`, `*`, `/`, `^` (right-associative), unary negation, parenthesised sub-expressions, and built-in function calls: `ln`, `log`, `sqrt`, `abs`, `sin`, `cos`, `tan`, `exp`.

**R1.3** When a formula is syntactically valid, `evaluate(parse(src), env)` shall equal the mathematical value of the formula within floating-point precision for any well-typed variable binding `env`. *(fast-check property)*

**R1.4** The round-trip property shall hold: for any AST produced by `parse`, `parse(toString(ast))` shall be structurally equal to the original AST. *(fast-check property)*

**R1.5** When the parser encounters a syntax error, it shall return `{ ok: false, error }` with a message that names the unexpected token and its character position in the source string.

**R1.6** The parser shall normalise whitespace (spaces, tabs) between tokens and treat it as insignificant.

---

### R2: Separability Analysis

**R2.1** `separate` shall determine whether the right-hand side of a formula is separable into an additive form `f1(x1) + f2(x2) + ... + constant` or a multiplicative form `k * g1(x1) * g2(x2) * ...` where every factor is a function of at most one variable. For any in-range inputs, the sum of evaluated terms shall equal the original expression within 1e-9 relative error. *(fast-check property)*

**R2.2** For the additive route, `separate` shall collect all top-level `+`/`-` terms. Each term that references more than one variable shall cause `separate` to return `{ ok: false, error }` naming the offending sub-expression.

**R2.3** For the multiplicative route, `separate` shall collect all top-level `*`/`/` factors and verify via range sampling (at least 100 points per factor) that every factor remains strictly positive. If any factor is not strictly positive, `separate` shall return `{ ok: false, error }` explaining why.

**R2.4** `separate` shall fold pure-constant terms (expressions with no variable references) into the `constant` field of `SeparableForm`.

**R2.5** `separate` shall return `{ ok: false, error }` with a plain-language explanation when neither additive nor multiplicative separation is possible.

---

### R3: Functional Scales

**R3.1** `buildScale` shall produce a `ScaleFunction` whose `value(position(v))` returns `v` within 1e-12 relative error for all `v` in `[domainMin, domainMax]`. *(fast-check property)*

**R3.2** `buildScale` shall verify that the scale function is strictly monotone over its domain by sampling at least 50 points. If the function is not strictly monotone, `buildScale` shall return `{ ok: false, error }` naming the variable and range. *(fast-check property)*

**R3.3** For an additive term `f(x)`, the position in mm shall equal `modulus * (f(x) - f(xMin))` where `modulus = heightMm / (f(xMax) - f(xMin))`.

**R3.4** For a multiplicative term, `buildScale` shall apply the additive formula to `ln(f(x))`.

**R3.5** `ScaleFunction.position` shall return `{ ok: false, error }` when the input value is outside `[domainMin, domainMax]` or when the underlying function hits a domain error (division by zero, log of non-positive value, sqrt of negative value).

**R3.6** `ScaleFunction.value` shall use bisection to invert the scale function, stopping when relative error is below 1e-12. It shall return `{ ok: false, error }` when the mm position is outside `[rangeMin, rangeMax]`.

---

### R4: Tick Generation

**R4.1** `generateTicks` shall produce ticks at positions derived from candidate steps `{1, 2, 5} × 10^k` for integer `k`, chosen so that minor ticks are at least 1.0 mm apart at the printed size.

**R4.2** `generateTicks` shall produce labelled major ticks that are at least 7.0 mm apart at the printed size.

**R4.3** `generateTicks` shall always label both endpoints of the domain (the values at `domainMin` and `domainMax`), even if the spacing constraint would otherwise suppress one of them.

**R4.4** The positions of all ticks in the returned `TickSet` shall be strictly increasing. *(fast-check property)*

**R4.5** The positions of all labelled ticks in the returned `TickSet` shall be at least 7.0 mm apart. *(fast-check property)*

**R4.6** `generateTicks` shall format labels using the fewest significant digits that produce distinct strings for neighbouring labelled ticks.

**R4.7** `generateTicks` shall assign ticks to three levels: `major` (labelled), `mid`, and `minor` (unlabelled). The mid and minor levels are the two next-finer steps within the range.

---

### R5: Layout (Geometry)

**R5.1** For every pair of input values `(x, y)` within their ranges, the straight line through the x-scale point `(xScale.xMm, xScale.position(x))` and the y-scale point `(yScale.xMm, yScale.position(y))` shall cross the output scale at `outputScale.position(formula(x, y))` within 1e-9 relative error (the collinearity invariant). *(fast-check property)*

**R5.2** For the two-input case, `layout` shall place the x-scale at horizontal position 0, the y-scale at horizontal position `D`, and the output scale at horizontal position `D * m1 / (m1 + m2)`, where `m1 = H / (u_max - u_min)` and `m2 = H / (v_max - v_min)`.

**R5.3** For formulas with three or more inputs, `layout` shall use pivot lines. The first two inputs form Stage 1 with an unlabelled intermediate pivot scale. The intermediate scale feeds Stage 2 along with the third input, and so on. Each stage uses the two-input geometry.

**R5.4** `layout` shall lay out stages left to right with no overlapping scales. If the total width exceeds the usable paper width, it shall return `{ ok: false, error }` naming the paper size and the minimum required width.

**R5.5** `layout` shall reject formulas that produce a constant output (no variable terms) with an appropriate error.

**R5.6** `layout` shall use the following paper dimensions and derive the usable drawing area:
- A4 portrait: 210 × 297 mm, 12 mm margins, 50 mm title block.
- US Letter portrait: 215.9 × 279.4 mm, 12 mm margins, 50 mm title block.

**R5.7** `layout` shall generate `TickSet` values for all labelled scale columns (input scales and output scale) but not for unlabelled pivot lines.

---

### R6: Isopleth Reading

**R6.1** `readIsopleth` shall, given positions on two scales, return the value on the third scale where the straight line through those two positions intersects, within 1e-9 relative error when the input positions are exact scale positions of valid values. *(fast-check property)*

**R6.2** For multi-stage nomograms, `readIsopleth` shall propagate through each stage's pivot line in sequence.

**R6.3** `readIsopleth` shall return `{ ok: false, error }` when the two known scales are not in the same stage and no valid propagation path exists.

**R6.4** `bisect` shall find the root of a continuous sign-changing function on `[lo, hi]` within 1e-12 relative tolerance, stopping after at most 100 iterations.

**R6.5** `bisect` shall return `{ ok: false, error }` if `f(lo)` and `f(hi)` have the same sign (no guaranteed root).

---

### R7: Accuracy Certificate

**R7.1** `certify` shall sample at least 200 uniformly spaced output values across `[z_min, z_max]` and compute a worst-case relative reading error. The result shall be a finite non-negative number. *(fast-check property)*

**R7.2** For each sample point `z`, `certify` shall estimate the local slope `s = dY/dz` (mm per unit) using a central finite difference, then compute the absolute reading error as `0.25 / |s|` and the relative reading error as `(0.25 / |s|) / |z|`.

**R7.3** `certify` shall set `warnAbove5Percent: true` and include a corrective suggestion in the `summary` string when the worst-case relative error exceeds 5%.

**R7.4** `certify` shall format the `summary` as a complete sentence suitable for printing on the sheet, for example: `"Reads to ±0.8% anywhere on this sheet at A4."`.

**R7.5** `certify` shall return `{ ok: false, error }` if the output scale has zero range (constant output formula).

---

### R8: Error Handling

**R8.1** Every engine function that can fail shall return `Result<T> = { ok: true; value: T } | { ok: false; error: string }`. No engine function shall throw an exception or return `NaN`, `Infinity`, or `undefined`.

**R8.2** Error strings shall be plain sentences addressed to the user that name what went wrong and what the user can do to fix it.

**R8.3** Domain-protection guards shall wrap every `Math.log` call (argument must be strictly positive), every division (denominator must be non-zero), and every `Math.sqrt` call (argument must be non-negative). Violations shall produce a `Result` error rather than a `NaN` result.

**R8.4** When a user-facing error references a variable by name, the engine shall use the variable name exactly as it appears in the formula string.

---

### R9: Performance and Purity

**R9.1** Every element position computed by `layout` shall satisfy the paper-bounds constraint: `margin ≤ x ≤ paper.widthMm − margin` and `margin ≤ y ≤ paper.heightMm − margin`. *(fast-check property)*

**R9.2** No function in `src/engine/**` shall reference `window`, `document`, `navigator`, `fetch`, `XMLHttpRequest`, `Date`, or any other browser or time API. All engine functions shall be deterministic given the same inputs.

**R9.3** The complete test suite for the engine (all `*.test.ts` and `*.prop.test.ts` files) shall finish in under 20 seconds. Property tests shall use `numRuns: 200` unless a specific property requires more coverage.

**R9.4** Each fast-check property test name shall begin with the requirement ID it exercises, for example `it('R3.1: scale inverse', ...)`.

**R9.5** When a property test fails and fast-check produces a shrunk counter-example, that counter-example shall be recorded as a permanent worked-example test in the corresponding `*.test.ts` file.

## Glossary

| Term | Definition |
|------|-----------|
| **Nomogram** | A printed chart of parallel scales on which a straightedge alignment reads off the result of a formula. |
| **Collinear parallel-scale nomogram** | A nomogram where all scales are parallel vertical lines and a straight line through any two input points intersects the output scale at the correct result. |
| **Separable form** | A formula rewritten as `f_out(z) = f_1(x_1) + f_2(x_2) + ...` (additive) or as a product of single-variable factors (multiplicative, converted to additive via logarithms). |
| **Modulus** | The scale factor `m = H / (f_max - f_min)` that maps the function range to the physical height `H` of the scale in mm. |
| **Pivot line** | An unlabelled intermediate scale used when a formula has three or more inputs. The user aligns a straightedge twice, meeting on the pivot line. |
| **Isopleth** | The straight line drawn across the nomogram scales for a specific set of input values. |
| **Accuracy certificate** | A statement of the worst-case reading error across the whole nomogram output scale, expressed as a relative percentage at the printed paper size. |
| **AST** | Abstract Syntax Tree — the structured in-memory representation of a parsed formula. |
| **Result<T>** | A discriminated union `{ ok: true; value: T } \| { ok: false; error: string }` used instead of exceptions or NaN for error propagation. |
| **fast-check** | The property-based testing library used for all engine property tests. |
