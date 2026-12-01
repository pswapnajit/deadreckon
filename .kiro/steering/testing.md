---
inclusion: fileMatch
fileMatchPattern: ["tests/**", "src/engine/**"]
---
# Testing steering

- Every engine module has two test files: `x.test.ts` (worked examples a human can check by hand) and `x.prop.test.ts` (fast-check properties).
- Properties come from the requirements' acceptance criteria. Put the requirement ID in the test name, for example `it('R3.2: isopleth hits the true output', ...)`.
- Generators must respect the domain: draw ranges with `min < max`, keep log factors strictly positive, and draw coefficients away from zero.
- On a failing property, keep the shrunk counter-example as a permanent example test.
- Core properties:
  1. **Parse round-trip:** `parse(print(ast))` equals `ast` structurally.
  2. **Evaluation agreement:** the separable form evaluates to the same value as the original AST (relative error < 1e-9).
  3. **Collinearity:** the isopleth through any two inputs hits the output scale at the true value (relative error < 1e-9).
  4. **Inverse:** `read(position(z)) == z` for every scale.
  5. **Monotone ticks:** tick positions strictly increase with value, and labelled ticks keep the minimum spacing.
  6. **Paper bounds:** every drawn element sits inside the printable area.
- Tests must run in under 20 seconds in total. Use `numRuns: 200` unless a property needs more.
