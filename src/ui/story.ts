export const STORY_HTML = `
<h1>Why resurrect a dead calculator?</h1>
<p class="lede">For about ninety years, from Maurice d’Ocagne’s <em>Traité de nomographie</em> (1899) to the 1970s, engineers, navigators and doctors did their sums with a ruler laid across three printed scales. Pocket calculators killed the nomogram. DeadReckon digs it back up, because some places still have no calculator, no charge and no signal when it counts.</p>

<h2>Who it is for</h2>
<ul>
  <li><strong>Nurses on wards without infusion pumps.</strong> Gravity drips are set by counting drops. A laminated drip-rate nomogram on the wall gives drops per minute from volume and time, through every power cut, with no keypad to mistype.</li>
  <li><strong>Field workers.</strong> Battery sizing, cable heating and flow rates, offline, on a sheet that survives rain once it’s laminated.</li>
  <li><strong>Teachers.</strong> A nomogram shows the whole function at once. Swing the ruler and you <em>see</em> that doubling the weight doubles the dose, which a calculator hides.</li>
</ul>

<h2>How it works</h2>
<p>Type a formula such as <code>rate = v * 20 / t</code>. DeadReckon parses it (no <code>eval</code>), proves it can be written as a sum of single-variable terms, taking logarithms of products, and lays out parallel scales so that a straight line through any two inputs crosses the answer at the true value. Three or more inputs chain through dashed pivot lines, just as the old masters drew them.</p>
<blockquote>Every sheet carries an accuracy certificate: the worst-case reading error anywhere on its scales, assuming you can place a straightedge to ±0.25 mm. If a chart can’t be read to within 5%, DeadReckon says so and tells you how to fix it.</blockquote>

<h2>How we know the maths is right</h2>
<p>The geometry is covered by property-based tests (fast-check) that throw thousands of random formulas, ranges and inputs at it. The core property is the one a nurse relies on: <em>the straightedge reads the true answer</em> to within one part in a billion before ink. Every specimen in the Crypt is re-certified on every build.</p>

<h2>Safety</h2>
<p>Medical sheets print a reminder to check against local protocol and a second person. DeadReckon is an aid, not a medical device. Print at 100% scale. “Fit to page” shrinks the scales and voids the certificate.</p>

<h2>Built with Kiro</h2>
<p>DeadReckon was built spec-first in Kiro for Kiroween 2026: steering files hold the nomography maths, specs turn it into EARS requirements and tasks, hooks re-run the property tests on every save, and a custom reviewer agent audits the geometry. The full story is in the repository’s <code>.kiro</code> folder and <code>KIRO.md</code>.</p>
`;
