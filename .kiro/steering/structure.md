---
inclusion: always
---
# Structure steering

```
src/
  engine/          pure math, no DOM
    parse.ts       formula text -> AST (recursive descent)
    ast.ts         AST types, evaluate(), variables(), toString()
    separate.ts    AST -> separable form { kind: 'sum' | 'product', terms }
    scales.ts      functional scales: value <-> position (mm)
    ticks.ts       tick and label generation on non-linear scales
    layout.ts      separable form + ranges + paper -> Nomogram geometry
    read.ts        isopleth reading: two known scales -> third value
    certify.ts     accuracy certificate (worst-case reading error)
  render/
    svg.ts         Nomogram geometry -> SVG string (print and screen)
    sheet.ts       full printable sheet: title block, instructions, example
  ui/              DOM only; imports engine and render, never the reverse
    app.ts, summon.ts (formula form), crypt.ts (specimen library), ruler.ts (drag isopleth)
  specimens/       curated formulas with ranges, units and notes (data only)
  main.ts
tests/             mirrors src/; *.test.ts for examples, *.prop.test.ts for properties
```

- One concept per file. Files over ~300 lines are a smell; split them.
- `ui` may import `engine` and `render`. `render` may import `engine`. `engine` imports nothing outside itself.
- Public engine functions have a short doc comment that states the invariant a property test checks.
