# Build brief for Kiro spec mode

This brief is the human input that starts each spec. The steering files hold the product, tech, structure, domain math and design rules. Kiro writes `requirements.md` (EARS), `design.md` and `tasks.md` from it.

## Spec 1: `nomogram-engine`
The pure math core in `src/engine/`: formula parser, separability analysis, functional scales, tick generation, layout for 2 to 4 inputs (pivot lines), isopleth reading and the accuracy certificate. Follow `.kiro/steering/nomography.md` exactly. Every acceptance criterion that states an invariant must become a fast-check property test.

## Spec 2: `printable-sheet`
`src/render/`: turn engine geometry into a print-exact SVG sheet (A4 and Letter) with a title block, formula, units, ranges, a dashed worked-example isopleth, "how to read" steps, the accuracy certificate and a small footer. Clean black on white. Also export SVG and print-to-PDF.

## Spec 3: `seance-ui`
`src/ui/`: the haunted app shell. "Summon" a nomogram from a formula with live validation, variable range and unit inputs, the "Crypt" library of curated specimens, a live draggable isopleth ruler ("spirit thread") with keyboard support and an `aria-live` readout, solve-for-any-variable, print and share-by-URL (state in the hash). Offline via a service worker. Follow `.kiro/steering/design-language.md`.

## Spec 4: `crypt-specimens`
Curated specimens with sources and safety notes: IV drip rate (gtt/min), paediatric paracetamol volume by weight, Mosteller BSA, BMI, Cockcroft-Gault creatinine clearance, Ohm's law power, solar battery sizing, and one teaching specimen. Each must pass the accuracy certificate at A4.
