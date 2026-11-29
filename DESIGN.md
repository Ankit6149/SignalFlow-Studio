# SignalFlow Studio — Design System (as built)

> Documented 2026-11-29 from the shipped CSS. This records the incumbent
> system, including known drift, so future work consolidates instead of
> adding a fourth dialect. Authority order and ownership live in
> `docs/STUDIO_STYLE_ARCHITECTURE.md`.

## World

Signals settle into finished copy. The visual system shows the job:
small fragments of real work on the left, ordered lines of draft text in
the middle, one clear human decision at the end. Clean white and neutral
graphite surfaces, flat hairline borders, and deep gold used only where
a signal is picked up, selected, or approved. No warm-cream canvas, no
serif display accents, no glows or gradient decoration, no tracked
all-caps kickers. Professional and human-made, on landing and in app.

## Color tokens (canonical: `frontend/app/globals.css`)

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#16181d` | Primary text |
| `--ink-soft` | `#3e434b` | Secondary text |
| `--obsidian` | `#14161a` | Dark surfaces, app icon, PWA theme |
| `--paper` | `#fafaf9` | Page canvas |
| `--paper-deep` | `#efefed` | Recessed areas |
| `--white` | `#ffffff` | Raised surfaces, text on dark |
| `--champagne` | `#d8bd7c` | The accent (brand bars, primary emphasis) |
| `--champagne-soft` | `#f0dfb4` | Selection, soft fills |
| `--sage` | `#aab5a0` | Muted supporting tone |
| `--coral` | `#c9785d` | Warm alert accent (never small body text: 2.9:1) |
| `--success` | `#315f48` | Pass states |
| `--warning` | `#8b5a22` | Warning states |
| `--danger` | `#8d3e35` | Error states |

Known drift to consolidate toward the table above: landing uses
`--champ:#c5a766`, the shell uses `--champagne:#c9ad6b`, workspace CSS
uses `--app-accent:#8b6a28`, and `#c7a967` appears as a fourth champagne.
Workspace module CSS is still mostly hard-coded color; new rules must
use tokens. There is no dark scheme; `colorScheme` is light.

## Typography

- One family everywhere: DM Sans (400/500/600/700), including brand
  wordmark and all display headings. No serif accents, no italic
  headline phrases. Headings are 600 weight, tight tracking, left-aligned.
- Body text must hold 4.5:1 contrast; the incumbent 8–11px muted
  metadata at 38–58% ink does not and is being retired pattern by pattern.

## Brand mark

Three champagne bars, descending length, rotated −8°, on an obsidian
rounded square (`frontend/app/icon.svg`). PWA PNGs in
`frontend/public/icons/` are rasterized from it; the maskable variant is
full-bleed with the glyph at ~62% inside the safe zone.

## CSS architecture (enforced by tests — do not add global layers)

1. `globals.css` — tokens, reset, root containment, shared primitives.
2. `app-workspace.css` — shell, navigation, page frames, panels,
   controls, secondary workspaces, shared responsive behavior.
3. `studio-product.css` — Source / Destinations / Review composition.
4. Component `*.module.css` — one surface's own rules.

All product selectors are scoped under `.app-shell`. Landing and legal
pages stay component-scoped and must not redefine Studio controls.

## Layout rules

- Standard workspace width `min(76rem, 88vw)`; Source/Destinations up to
  `88rem`; Review `min(86rem, 90vw)`. Single column on tablet/mobile.
- One primary action per decision point; at most four visible options
  before grouping or progressive disclosure.
- Primary touch targets should reach 44px on coarse pointers (several
  incumbent 32–42px controls are known debt).
- Errors use `role="alert"`, successes `role="status"`; status is never
  color-only; keyboard focus stays visible; motion honors
  `prefers-reduced-motion` inside `.app-shell`.

## Voice in UI copy

Plain outcomes over system nouns. Controls name their action
("Prepare for review", "Capture a Signal"). Errors name the problem and
the recovery ("Unlock owner access… then try again"). Internal terms —
canonical, snapshot IDs, GP numbers, exact-revision machinery — belong
behind Details, never as headline copy.
