# Implementation Plan: nomogram-engine

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6", "7"] },
    { "id": 6, "tasks": ["8"] },
    { "id": 7, "tasks": ["9"] },
    { "id": 8, "tasks": ["10"] }
  ]
}
```

```
1 (scaffold)
└── 2 (ast.ts)
    └── 3 (parse.ts)
        └── 4 (separate.ts)
            └── 5 (scales.ts)
                ├── 6 (ticks.ts)
                └── 7 (read.ts)
                    └── 8 (layout.ts)
                        └── 9 (certify.ts)
                            └── 10 (integration)
```

## Overview

Ordered implementation tasks for the nomogram engine. Each module task covers implementation, worked-example tests, and property-based tests. Tasks are sequenced so each module only depends on modules completed in earlier tasks.

## Tasks

- [x] 1. Scaffold project (Vite + TypeScript strict + Vitest + fast-check)
  - Initialise a Vite project at the workspace root with `npm create vite@latest` or by writing `vite.config.ts`, `tsconfig.json` (strict mode), `package.json` by hand.
  - Configure `tsconfig.json` with `"strict": true`, `"module": "ESNext"`, `"target": "ES2022"`, and path aliases for `src/`.
  - Add Vitest as the test runner: install `vitest` and `@vitest/ui`; add a `vitest.config.ts` that sets `testTimeout: 20000`.
  - Install `fast-check` as a dev dependency.
  - Add npm scripts: `"dev": "vite"`, `"test": "vitest run"`, `"build": "tsc && vite build"`.
  - Create the `src/engine/`, `src/render/`, `src/ui/`, `src/specimens/`, and `tests/` directory structure per `structure.md`.
  - Verify `npm test` exits cleanly (no test files yet, just zero failures).
  - _Requirements: R9.2, R9.3_

- [x] 2. Implement `src/engine/ast.ts` — AST types, evaluate, variables, toString
  - Define the `Result<T>` type and export it.
  - Define and export the `ASTNode` discriminated union (`Num`, `Var`, `BinOp`, `UnaryOp`, `Call`) exactly as specified in `design.md`.
  - Implement `evaluate(node, env)`: structural recursion; guard `Math.log` (arg > 0), division (denom ≠ 0), `Math.sqrt` (arg ≥ 0), power with negative base and non-integer exponent.
  - Implement `variables(node)`: returns `Set<string>` of all `Var` names in the tree.
  - Implement `toString(node)`: serialises back to a canonical formula string with minimal parentheses.
  - Write `tests/engine/ast.test.ts`: test `evaluate` for `Num`, `Var`, `BinOp`, all operators, `Call` for each supported function, and each domain-error guard.
  - Write `tests/engine/ast.prop.test.ts`: no properties yet (round-trip requires `parse`; added in Task 3).
  - _Requirements: R8.1, R8.2, R8.3_

- [x] 3. Implement `src/engine/parse.ts` — recursive-descent parser
  - Implement `parse(source)` following the grammar in `design.md`: `additive → multiplicative → unary → power → primary`.
  - Support all operators, all built-in functions listed in R1.2, and parenthesised sub-expressions.
  - Return `{ ok: false, error }` on any syntax error, naming the unexpected token and character position.
  - Write `tests/engine/parse.test.ts`: parse `"z + w"`, `"x * y"`, `"ln(x) + sqrt(y)"`, `"a^2 + b^2"`, nested parentheses, scientific notation literals, and three syntax-error cases.
  - Write `tests/engine/parse.prop.test.ts`:
    - Property R1.4 (round-trip): generate random ASTs, serialise with `toString`, re-parse, check structural equality. `numRuns: 200`.
    - Property R1.3 (evaluation agreement): generate a valid source string and random env, compare `evaluate(parse(src))` to direct evaluation.
  - Add a doc comment to `parse` stating the round-trip invariant.
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R1.6_

- [x] 4. Implement `src/engine/separate.ts` — separability analysis
  - Implement `separate(rhs, outputVar, ranges)`:
    - Try additive separation: flatten `+`/`-` terms, check each touches at most one variable.
    - Try multiplicative separation: flatten `*`/`/` factors, verify strict positivity over ranges by sampling 100 points.
    - Fold pure-constant sub-expressions into `constant`.
    - Return `{ ok: false, error }` with a named offending sub-expression if neither route succeeds.
  - Define and export `Term` and `SeparableForm` types.
  - Write `tests/engine/separate.test.ts`: separate `x + y`, `x * y`, `2*x + 3*y + 1`, `ln(x) + sqrt(y)`, `a^2 + b^2`, and a mixed-variable error case `x*y + y`.
  - Write `tests/engine/separate.prop.test.ts`:
    - Property R2.1 (evaluation agreement): for a randomly generated separable additive formula, verify sum of terms equals full evaluate within 1e-9 relative error. `numRuns: 200`.
  - Add doc comments stating the evaluation-agreement invariant.
  - _Requirements: R2.1, R2.2, R2.3, R2.4, R2.5_

- [x] 5. Implement `src/engine/scales.ts` — functional scales
  - Implement `buildScale(term, xMin, xMax, heightMm, kind)`:
    - Compute `u_min = f(xMin)`, `u_max = f(xMax)` (using `evaluate`).
    - For `kind === 'product'` apply `ln` to convert to additive form.
    - Compute modulus `m = heightMm / (u_max - u_min)`.
    - Implement `position(v)` using `m * (f(v) - u_min)`; return error for domain violations.
    - Implement `value(mm)` using `bisect` (from `read.ts`'s export, or implement a local `bisect` that is re-exported from `read.ts` in Task 7).
    - Sample 50 points to verify strict monotonicity; return error if violated.
  - Write `tests/engine/scales.test.ts`: build a linear scale `f(x) = x` over `[0, 100]`, verify `position(50)`, verify `value(position(50)) === 50`; build a log scale `f(x) = ln(x)` and verify similarly.
  - Write `tests/engine/scales.prop.test.ts`:
    - Property R3.1 (inverse): for a valid scale and random `v` in domain, `value(position(v)) ≈ v`. `numRuns: 200`.
    - Property R3.2 (monotonicity): for a valid scale and `v1 < v2`, `position(v1) < position(v2)`. `numRuns: 200`.
  - Add doc comments stating the inverse and monotonicity invariants.
  - _Requirements: R3.1, R3.2, R3.3, R3.4, R3.5, R3.6_

- [x] 6. Implement `src/engine/ticks.ts` — tick generation
  - Implement `generateTicks(scale)`:
    - Enumerate candidate steps `{1, 2, 5} × 10^k` for `k` covering the value range.
    - For each candidate step, map tick values to mm positions via `scale.position`.
    - Select the coarsest step whose minor ticks are ≥ 1.0 mm apart; label ticks that are ≥ 7.0 mm apart.
    - Force both endpoints to be labelled.
    - Format labels with the minimum significant digits to distinguish neighbours.
    - Return `{ ok: false, error }` only if the scale range is degenerate (zero height).
  - Write `tests/engine/ticks.test.ts`: verify tick count, labelled-tick positions, and endpoint labels on a known linear scale `[0, 100]` at 200 mm height.
  - Write `tests/engine/ticks.prop.test.ts`:
    - Property R4.4 (ordering): tick positions strictly increase. `numRuns: 200`.
    - Property R4.5 (spacing): labelled ticks ≥ 7.0 mm apart. `numRuns: 200`.
  - Add doc comments for the ordering and spacing invariants.
  - _Requirements: R4.1, R4.2, R4.3, R4.4, R4.5, R4.6, R4.7_

- [x] 7. Implement `src/engine/read.ts` — bisection and isopleth reading
  - Implement and export `bisect(f, lo, hi, maxIter?)`:
    - Verify sign change; return error if `f(lo)` and `f(hi)` have the same sign.
    - Iterate bisection stopping at 1e-12 relative tolerance or 100 iterations.
  - Implement `readIsopleth(geometry, knownA, knownB)`:
    - Identify the two scale columns by index.
    - Compute the y-intercept at the output scale using the collinearity formula.
    - Invert the output scale position to a value using `bisect`.
    - For multi-stage nomograms, propagate pivot-line intersections stage by stage.
  - Backfill `scales.ts`: replace the placeholder `bisect` stub (if any) with an import from `read.ts`.
  - Write `tests/engine/read.test.ts`: for `z = x + y` with known `x = 3, y = 4`, verify `readIsopleth` returns `z ≈ 7` (using a layout built in the test).
  - Write `tests/engine/read.prop.test.ts`:
    - Property R6.1 (isopleth accuracy): for random `(val1, val2)` in range, `readIsopleth(...).value ≈ formula(val1, val2)` within 1e-9 relative error. `numRuns: 200`.
  - Add doc comment for the isopleth accuracy invariant.
  - _Requirements: R6.1, R6.2, R6.3, R6.4, R6.5_

- [x] 8. Implement `src/engine/layout.ts` — nomogram geometry
  - Implement `layout(form, ranges, paper)`:
    - Look up paper dimensions and derive usable height `H` and usable width.
    - Build `ScaleFunction` for each term via `buildScale`.
    - For 2 inputs: place columns using the two-input geometry formulas (x=0, x=D, x=D*m1/(m1+m2)).
    - For 3+ inputs: recurse pairwise, adding pivot lines between stages; check total width ≤ usable width.
    - Build `TickSet` for each labelled column via `generateTicks`.
    - Return `NomogramGeometry`.
  - Write `tests/engine/layout.test.ts`:
    - Two-input `z = x + y` on A4: verify column x-positions, scale moduli, and that the collinearity formula holds for one spot-check `(x=10, y=20)`.
    - Three-input `z = x + y + w` on A4: verify a pivot line exists and column count is 4.
  - Write `tests/engine/layout.prop.test.ts`:
    - Property R5.1 (collinearity): for random `(x, y)` in range, the geometric collinearity invariant holds. `numRuns: 200`.
    - Property R9.1 (paper bounds): every column `xMm` and computed y-position is within paper margins. `numRuns: 200`.
  - Add doc comments for the collinearity and paper-bounds invariants.
  - _Requirements: R5.1, R5.2, R5.3, R5.4, R5.5, R5.6, R5.7, R9.1_

- [x] 9. Implement `src/engine/certify.ts` — accuracy certificate
  - Implement `certify(geometry)`:
    - Identify the output scale column.
    - Sample ≥ 200 uniformly spaced output values across `[z_min, z_max]`.
    - For each sample, estimate slope `s = dY/dz` via central finite difference.
    - Compute absolute reading error `0.25 / |s|` and relative error divided by `|z|`.
    - Record worst-case relative error.
    - Set `warnAbove5Percent` if worst case > 0.05; build `summary` sentence.
    - Return error if output scale has zero range.
  - Write `tests/engine/certify.test.ts`: certify a linear `z = x + y` layout on A4; check `worstCaseRelativeError` is a small finite positive number; check `warnAbove5Percent === false`; verify `summary` is a non-empty string.
  - Write `tests/engine/certify.prop.test.ts`:
    - Property R7.1 (finiteness): for any valid geometry, `worstCaseRelativeError` is finite and ≥ 0. `numRuns: 200`.
  - Add doc comment for the finiteness invariant.
  - _Requirements: R7.1, R7.2, R7.3, R7.4, R7.5_

- [x] 10. Integration test — end-to-end formula to geometry and certificate
  - Write `tests/engine/integration.test.ts` covering three full pipelines:
    - Additive: `z = x + y` with `x ∈ [0, 100]`, `y ∈ [0, 50]` on A4. Verify geometry columns, accuracy certificate is finite and < 5%, isopleth reading for one known triple.
    - Multiplicative: `P = V * I` (Ohm's law power) with `V ∈ [1, 240]`, `I ∈ [0.1, 20]` on Letter. Verify separation produces `kind: 'product'`; verify certificate.
    - Three-input: `z = a + b + c` with uniform ranges on A4. Verify one pivot line exists; verify collinearity of a known triple.
  - Verify total test-suite runtime is under 20 seconds (`npm test` clock time).
  - Fix any regressions revealed by integration testing.
  - _Requirements: R1.1–R9.5 (all)_

## Notes

- Task 7 (`read.ts`) exports `bisect`. Task 5 (`scales.ts`) needs it for `value(mm)`. To avoid a circular dependency, implement a provisional `bisect` stub in `scales.ts` during Task 5 and replace it with the import from `read.ts` when Task 7 is complete (see Task 7 backfill step).
- Keep all files under ~300 lines. If a module grows beyond that, split it per the structure steering.
- Property tests use `numRuns: 200` by default. Only increase this if a property has a very small failure domain that 200 runs would miss.
- When a property test fails, record the shrunk counter-example as a named test in the corresponding `*.test.ts` file before fixing the bug.
- All lengths inside the engine are in millimetres. Never mix mm and SVG user units in `src/engine/**`.
