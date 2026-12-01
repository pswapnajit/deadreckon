---
inclusion: fileMatch
fileMatchPattern: ["src/engine/**", "src/render/**", "tests/**"]
---
# Nomography: domain steering

This file is the source of truth for the math. If code disagrees with it, the code is wrong.

## Supported forms
DeadReckon draws **collinear parallel-scale nomograms** for any formula that separates into

    f_out(z) = f_1(x_1) + f_2(x_2) + ... + f_n(x_n)        (n >= 2)

Two routes reach that form:
1. **Additive:** `z = c + g1(x1) + g2(x2) + ...` gives `f_out(z) = z - c` and `f_i = g_i`.
2. **Multiplicative:** `z = k * g1(x1) * g2(x2) * ...` with every factor strictly positive over its range. Take logs: `f_out(z) = ln z - ln k` and `f_i = ln g_i`. Powers, roots and quotients are products (`x / y = x * y^-1`).

A term or factor may be **any expression of one variable**, for example `(140 - age)`, `sqrt(h)` or `w^0.425`. Constants fold into `c` or `k`. A term that mixes two variables (for example `x*y + y`) is **not separable**. Report it and do not draw.

## Geometry for two inputs (the building block)
Let the inputs be `u = f_1(x)` and `v = f_2(y)` with output `w = u + v`.
- The x-scale is a vertical line at horizontal position 0. A point sits at height `m1 * (u - u_min)`.
- The y-scale is a vertical line at horizontal position `D`. A point sits at height `m2 * (v - v_min)`.
- The output scale sits at horizontal position `D * m1 / (m1 + m2)`. A point sits at height `(m1*m2/(m1+m2)) * (w - u_min - v_min)`.
- Choose moduli `m1 = H / (u_max - u_min)` and `m2 = H / (v_max - v_min)` so both input scales fill the usable height `H`.
- **Balance the moduli.** If one modulus is more than 3× the smallest, the output scale crowds against one input. Shorten that scale to `m = 3 * m_min` and centre it vertically (offset `(H - m*(u_max-u_min))/2`, folded into `u_min` so the combination formulas are unchanged). Hand nomographers did the same.
- With 3 to 5 inputs, keep the formula's order if every line is at least 18 mm apart; otherwise try every order of combination and keep the roomiest.

**Invariant (must be property-tested):** for every x and y in range, the straight line through the x-point and the y-point crosses the output scale exactly at the height of `z = formula(x, y)`, within 1e-9 relative error before rounding to paper.

## Three or more inputs: pivot lines
Combine inputs pairwise. `f_1 + f_2 = t` goes onto an **unlabelled pivot line** R. Then `t + f_3 = f_out` uses R as its left scale. The user draws two straight lines that meet on R. Each stage reuses the two-input geometry. Lay the stages out left to right so no scales overlap.

## Reading back (inverse)
`read.ts` takes the positions of two points, intersects their line with the third scale, and inverts that scale's function numerically. Use bisection on a monotone function and stop at 1e-12 relative tolerance. Every scale function must be strictly monotone over its range; check it during layout and report "not monotone" otherwise.

## Ticks on non-linear scales
- Candidate steps are `{1, 2, 5} * 10^k` at major, mid and minor levels.
- Pick ticks **per segment** so that minor ticks stay at least **1.0 mm** apart and labelled major ticks at least **7 mm** apart at the printed size. Log scales therefore get denser steps in each decade where there is room.
- Always label both range ends. Never let labels overlap.
- Format labels with the fewest significant digits that tell neighbours apart.

## Accuracy certificate
A person reads a straightedge to about **±0.25 mm**. For a point z on the output scale with local slope `s = dY/dz` (mm per unit), the reading error is `0.25 / |s|`. Sample at least 200 points across the range and report the worst-case **relative** error as a percentage ("Reads to ±0.8% anywhere on this sheet at A4"). If the worst case is over 5%, warn and suggest narrowing ranges or using a larger paper size.

## Paper
A4 portrait (210 x 297 mm) and US Letter (215.9 x 279.4 mm), with 12 mm margins. The title block, instructions and certificate take the top 50 mm. Scales use the rest.
