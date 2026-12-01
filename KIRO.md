# How DeadReckon was built with Kiro

DeadReckon needed two things that rarely sit together: **exact maths** (a nomogram that is wrong by 5% can harm a patient) and **a strong look** (a séance-themed web app plus a sheet clean enough to laminate). We used Kiro to keep both honest: steering for the source of truth, specs for the plan, hooks for guard rails, and custom agents for review.

Everything below lives in [`.kiro/`](.kiro) and is committed. Raw Kiro CLI transcripts are in [`.kiro/logs/`](.kiro/logs).

---

## 1. Steering: the maths lives in one file

| File | Inclusion | Why it exists |
|---|---|---|
| [`product.md`](.kiro/steering/product.md) | always | Who it's for (wards, field, classrooms), what "done" means, and the rule that the printed sheet is clean black on white with no Halloween on paper. |
| [`tech.md`](.kiro/steering/tech.md) | always | TypeScript strict, pure engine, no `eval`, `Result` errors, millimetre units. |
| [`structure.md`](.kiro/steering/structure.md) | always | Where code goes, so specs name real files. |
| [`nomography.md`](.kiro/steering/nomography.md) | `fileMatch` on `src/engine/**`, `src/render/**`, `tests/**` | **The source of truth for the geometry**: separable forms, scale moduli, where the answer scale sits, pivot lines, tick spacing, the accuracy certificate. "If code disagrees with it, the code is wrong." |
| [`design-language.md`](.kiro/steering/design-language.md) | `fileMatch` on UI and styles | The "Séance" palette, type, motion and accessibility rules. |
| [`testing.md`](.kiro/steering/testing.md) | `fileMatch` on tests | Which invariants must be fast-check properties, plus run counts. |

**What worked:** `fileMatch` kept the long maths file out of UI work and put it in front of Kiro whenever it touched the engine. When Kiro's first layout drifted from the steering, the fix was to point at the steering, not to re-explain the maths.

## 2. Specs: three features, written before code

We wrote a one-page brief ([`.kiro/specs/BRIEF.md`](.kiro/specs/BRIEF.md)) and asked Kiro, in spec mode, to produce requirements (EARS style), a design and a task list for each feature:

| Spec | Requirements | Tasks | Built by |
|---|---|---|---|
| [`nomogram-engine`](.kiro/specs/nomogram-engine) | R1–R8: parse, separate, scales, ticks, layout, read, certify | 10/10 ✔ | **Kiro** (see `02-impl-engine.log`) |
| [`printable-sheet`](.kiro/specs/printable-sheet) | S2-R1–R12: title block, legend, how to read, certificate, paper bounds, determinism | ✔ | Kiro wrote the spec; implemented after Kiro's credits ran out (see §6) |
| [`seance-ui`](.kiro/specs/seance-ui) | Summon, live validation, spirit-thread ruler, keyboard access, Crypt, print/SVG, offline | ✔ | Same |
| crypt-specimens | (planned) | — | Kiro hit its monthly limit on this request (`03-spec-crypt-specimens.log`) |

The specs earned their keep because the **correctness properties in each design became the test files**. For example, the engine design's Property 4 ("a straightedge through any inputs reads the true answer") is `tests/engine/layout.prop.test.ts`, and the sheet design's Properties 2, 4, 5 and 6 are `tests/render/sheet.prop.test.ts`.

## 3. Kiro implemented the engine, and its property test caught a real bug

Kiro ran all 10 engine tasks in one session (`.kiro/logs/02-impl-engine.log`), writing about 2,000 lines of TypeScript and 145 tests. Midway, the collinearity property failed with a shrunk counterexample (`xMax = 1, yMax ≈ 1`). Kiro traced it to `layout.ts`, which placed the answer scale at the midpoint whatever the scale moduli were. It fixed the bug by adding `modulus` to `ScaleFunction` and reading it in the pivot formula. From the log:

> One bug found by property test and fixed: `layout.ts` placed the output scale at the midpoint of the two input scales …

That is the workflow we wanted: steering states the invariant, the spec turns it into a property, the property finds the bug, Kiro fixes it in the same session.

## 4. Hooks: guard rails that run themselves

| Hook | Trigger | What it does |
|---|---|---|
| Engine tests on save ([`engine-guard.json`](.kiro/hooks/engine-guard.json)) | `PostFileSave` on `src/engine/**`, `tests/**` | Runs only the tests related to the saved file (`scripts/hooks/related-tests.mjs`), so a broken invariant shows up in the same turn. |
| Engine purity check | `PostFileSave` on `src/engine/**` | Rejects `document`, `window`, `Date`, `Math.random` and `eval` in the engine, so properties stay reproducible. |
| Project pulse ([`session.json`](.kiro/hooks/session.json)) | `SessionStart` | Gives the agent the current test status and open spec tasks, so it starts from facts. |
| Accuracy audit | `Stop` | Re-certifies every Crypt specimen. If any reads worse than its promised accuracy, the stop is blocked and the agent is told which one. |

The hook scripts are plain Node in [`scripts/hooks/`](scripts/hooks) and run outside Kiro too (`node scripts/hooks/accuracy-audit.mjs`).

## 5. Custom agents

- **`nomographer`** ([`.kiro/agents/nomographer.json`](.kiro/agents/nomographer.json)): a read-only reviewer that holds the nomography steering and engine spec as resources. It audits the code against the formulas and reports file:line findings with a failing input. Its first review (`04-review-engine.log`) confirmed the tests passed, then began probing the 3- and 4-input pivot geometry. It was cut off by the credit limit right where the real bugs were (see §6).
- **`print-inspector`** ([`.kiro/agents/print-inspector.json`](.kiro/agents/print-inspector.json)): uses the **Playwright MCP server** to open the app, print-preview each sheet and check margins, contrast and overflow.

## 6. Where Kiro stopped, and what we learned

We used Kiro's free tier. The monthly limit ran out after the engine implementation and three spec generations, partway through the `nomographer` review. We did not pay to continue. The remaining tasks were carried out by another coding agent (Claude Code) **working from Kiro's specs and steering**. Each spec's `tasks.md` says so at the top and lists the deviations.

The engine Kiro built passed all 145 of its own tests. Our hand-written acceptance tests on real clinical formulas ([`tests/engine/acceptance.real-formulas.test.ts`](tests/engine/acceptance.real-formulas.test.ts)) then found four gaps the specs had not pinned down:

1. **Decreasing scales** (for example `140 − age`) gave negative moduli and flipped geometry.
2. **Roots of products** (`sqrt(h*w/3600)`, the Mosteller BSA) were rejected as not separable.
3. **Three or more inputs** pushed pivot lines off the page.
4. **Ticks** were labelled only at the ends on log scales.

Each fix went back into [`nomography.md`](.kiro/steering/nomography.md) first, then into code, so the steering stays the source of truth. Later, the printable-sheet spec's **Property 2 (paper bounds)** found a fifth bug the same way: two inputs with very different spans squeezed the answer scale against one edge. The steering now says to balance moduli as hand nomographers did.

**Lesson:** generated tests check the code against the spec. You still need a few human-written tests against reality to check the spec. The best loop we found was: acceptance test → update steering → let the agent (Kiro or otherwise) fix the code against the steering → property tests keep it fixed.

## Numbers

- 6 steering files, 3 specs (a fourth was blocked by the credit limit), 4 hooks, 2 custom agents, 1 MCP server.
- 207 tests (unit, property and acceptance), about 15 s.
- 9 certified specimens; the worst promised error is ±2.5% (P = I²R).
