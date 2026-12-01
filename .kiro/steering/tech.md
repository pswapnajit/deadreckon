---
inclusion: always
---
# Tech steering

## Stack (do not add to it without a written reason in the spec's design.md)
- **TypeScript (strict)**, **Vite**, no UI framework. Plain DOM modules plus SVG.
- **Vitest** for tests and **fast-check** for property-based tests.
- Fonts are self-hosted OFL files in `public/fonts/`. No runtime CDN calls.
- Deployed as a static site to **GitHub Pages** by `.github/workflows/pages.yml`.

## Hard rules
- **No runtime network calls.** The app must work offline after first load (a service worker caches the shell).
- **The engine is pure.** `src/engine/**` must not touch the DOM, `window`, `document` or time. Every engine function is deterministic, so property tests can drive it.
- **No `eval`, no `new Function`.** Formulas are parsed by our own recursive-descent parser in `src/engine/parse.ts`.
- **Numbers:** use plain `number`. Guard every `Math.log`, division and root against invalid domains and return a typed error (`{ ok: false, error }`) instead of `NaN`.
- **Units:** every printed length is in millimetres inside the engine. Convert to SVG user units only in `src/render/`.
- Keep bundles small. The whole app should stay under 150 kB gzipped, fonts excluded.

## Commands
- `npm run dev`: dev server
- `npm test`: unit and property tests once (CI uses this)
- `npm run build`: type-check and production build into `dist/`

## Error handling
User-facing errors are plain sentences that say what happened and what to do, for example: "`age` must stay below 140 for `(140 - age)` to be positive. Narrow its range."
