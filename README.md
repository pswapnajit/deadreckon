# DeadReckon

**The nomogram is dead. Long live the nomogram.**

DeadReckon resurrects the *nomogram*, the paper "computer" that engineers, navigators and doctors used for about ninety years before pocket calculators killed it. Type any formula. DeadReckon draws a print-ready sheet that calculates with a straightedge and no power, and certifies how accurately it can be read.

**Live app:** https://pswapnajit.github.io/deadreckon/ (no sign-up; works offline after your first visit)
**Demo video:** https://youtu.be/IIS-B7FE28w (1:44)
**Devpost:** https://devpost.com/software/deadreckon-x4gi5q
**Kiroween 2026 category:** Resurrection

![DeadReckon](docs/hero.png)

## Why

Some of the places that most need a quick, correct calculation have no calculator at hand:

- **Wards without infusion pumps.** Gravity drips are set by counting drops. A laminated drip-rate nomogram gives drops per minute from volume and time through every power cut, with no keypad to mistype.
- **Field work.** Battery sizing, cable heating and dosing on a sheet that survives rain once it's laminated.
- **Classrooms.** A nomogram shows the whole function at once. Swing the ruler and you *see* how the answer responds.

## What it does

| | |
|---|---|
| **Summon** | Type `rate = v * 20 / t`, name the units and ranges, and the sheet draws itself. Up to five inputs; three or more chain through dashed pivot lines. |
| **Spirit thread** | Drag the ember pins (or use the arrow keys) and a live straightedge reads the answer. Drag the *answer* and it solves backwards for an input. |
| **Certificate** | Every sheet states its worst-case reading error at the printed size (for example "±0.6% on A4"), assuming a straightedge placed to ±0.25 mm. Over 5%, DeadReckon warns you and suggests a fix. |
| **Paper first** | The printed sheet stands alone: formula, legend with units and ranges, numbered reading steps, a worked example drawn on the scales, the certificate, and a safety note on medical charts. A4 or US Letter, exact millimetres. |
| **The Crypt** | Nine certified specimens: IV drip rate (fixed and any giving set), child paracetamol volume, Mosteller BSA, Cockcroft–Gault, BMI, off-grid battery size, electrical power, and dead reckoning. |
| **Share** | The whole sheet lives in the URL. Copy a link and anyone gets the same chart. Export SVG for any print shop. |

## How it works

1. **Parse** with a hand-written recursive-descent parser (no `eval`).
2. **Separate** the formula into `f(z) = f1(x1) + f2(x2) + …`: sums directly, products through logarithms, with powers and roots of products distributed (`sqrt(h*w/3600)` → `½ln h + ½ln w − ½ln 3600`).
3. **Lay out** parallel scales so that the line through any two inputs crosses the answer scale at the true value. Each stage combines moduli `m = m1·m2/(m1+m2)` at `x = D·m1/(m1+m2)`, and spacing for 3–5 inputs is searched to keep every line at least 12 mm apart.
4. **Tick** each non-linear scale adaptively: nice steps (1, 2, 5 × 10ᵏ) refined per interval so labels stay at least 7 mm apart and minor ticks at least 1 mm.
5. **Certify** by sampling the answer scale and converting ±0.25 mm of straightedge error into a relative error.

Everything is pure TypeScript in `src/engine/`, covered by **207 tests including fast-check property tests**. The key property is the one a nurse relies on: *a straightedge through any inputs reads the true answer* (relative error below 1e-9 before ink).

## Built with Kiro

See [KIRO.md](KIRO.md) for the full story. In short: steering files hold the product, tech and **nomography maths**; three specs (engine, printable sheet, séance UI) carry EARS requirements, designs and task lists; hooks re-run related tests and an engine-purity check on every save and re-certify every specimen before the agent stops; custom agents review the geometry (`nomographer`) and inspect print output through the Playwright MCP server (`print-inspector`).

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 207 unit, property and acceptance tests
npm run build    # static site in dist/
```

## Safety

DeadReckon is an aid, not a medical device. Medical sheets print a reminder to check against local protocol and with a second person. Always print at 100% scale; "fit to page" shrinks the scales and voids the certificate.

## Licence

MIT. Fonts: Fraunces and JetBrains Mono (SIL Open Font License 1.1).
