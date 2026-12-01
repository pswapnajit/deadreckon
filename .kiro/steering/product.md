---
inclusion: always
---
# DeadReckon: product steering

## One line
DeadReckon resurrects the **nomogram**, the paper "computer" engineers and doctors used from 1884 until the pocket calculator killed it. You type a formula; DeadReckon draws a print-ready, accuracy-verified nomogram that calculates with a straightedge and no power.

## Who it is for (in priority order)
1. **Nurses and clinicians in low-resource settings.** IV drip rates, weight-based paediatric doses and body-surface-area calculations on wards where infusion pumps, phones or calculators are missing, banned or dead. A laminated nomogram on the wall works through every power cut.
2. **Field engineers, technicians and preppers.** Ohm's law, solar battery sizing and pipe flow in the field, offline.
3. **Teachers and students.** A nomogram shows a whole function at once. Sliding the ruler shows sensitivity ("double the weight, what happens to the dose?") in a way a calculator hides.

## Product principles
- **Trust is the product.** Every nomogram carries an accuracy certificate: the worst-case reading error across its whole range at the printed size. Never draw a chart we cannot verify.
- **Paper first.** The printed sheet must be complete on its own: title, formula, units, ranges, a worked example isopleth and "how to read" instructions. Nothing on the sheet may need the app.
- **Zero friction.** No sign-up, no server, no API keys. Everything runs in the browser and works offline after first load.
- **Honest scope.** If a formula is not separable into a supported nomogram form, say so plainly and explain why. Do not guess.
- **Safety.** Medical specimens carry a visible "verify against your local protocol" note. DeadReckon is an aid, not a medical device.

## The Halloween layer
The app wears a "séance" costume: summoning a nomogram from a formula, the crypt of specimens, a glowing isopleth "spirit thread". The costume lives in the screen UI only. **Printed output is always clean black on white**, because it has to work on a clinic wall.

## Out of scope (for the hackathon)
Accounts, cloud sync, collaborative editing, non-separable formulas (for example wind chill), curved-scale or grid nomograms.
