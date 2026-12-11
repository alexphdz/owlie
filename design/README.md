# Owlie frontend design system

Screens reference: the Claude Design canvas https://claude.ai/artifact/Ea4kiPyHUh5ACy5s6HrRCG (states 4.1–4.5, mobile report, components).

Source of truth for foundations: the Claude Design system **Owlie — Signal & Clarity** at https://claude.ai/artifact/2uTZpNVccP54eDkJQoDMUb. This folder is its export for the product, plus the thin product layer that maps Owlie's states onto it. Change foundations there, then copy `tokens.json` / `tokens.css` back here; never hand-edit values in `tokens.css`.

```
design/
├── tokens.json        # the tokens (colour, type, spacing, radius, stroke) — exported as-is
├── tokens.css         # CSS custom properties + @font-face + type classes — generated from tokens.json
├── owlie.css          # product layer: layout, controls, StatusIndicator, timeline, verdict (tokens only)
├── fonts/             # Space Grotesk, Geist, Geist Mono (woff2, SIL OFL)
└── assets/logos/      # symbol, favicon, wordmark, lockup (+ inverse variants)
```

`index.html` loads `design/tokens.css` then `design/owlie.css`. Nothing in the page declares a raw colour, font or size that a token already provides.

## Foundations in one screen

| Family | Tokens | Rules |
|---|---|---|
| Colour | `surface`, `surface-subtle`, `text`, `text-muted`, `border`, `border-strong`, `accent`, `on-accent`, `accent-subtle`, `focus-ring` | White dominates (~65%). `accent` (Electric Blue) for one primary action per view, the active item and the focal point. Never tint panels blue. No gradients, glows, shadows. |
| Status | `status-{investigating,healthy,attention,critical,unknown}` + `-surface` | Always icon **and** word, never colour alone. Red only when something is actually critical. |
| Type | `--font-brand` Space Grotesk (brand headlines only), `--font-sans` Geist (all UI), `--font-mono` Geist Mono (ids, timestamps, services, logs) | Classes `.product-h1…h3`, `.body-l/m/s`, `.caption`, `.technical`, `.technical-label`. Sentence case. |
| Spacing | `space-1…9` = 4, 8, 12, 16, 24, 36, 48, 72, 96 px | Panel padding `space-4`, group gaps `space-5`. White space is a brand colour. |
| Radius | `radius-none/sm/md/full` = 0, 4, 6, 9999 px | `radius-md` is the maximum for rectangles. No pills except dots. |
| Stroke | `stroke-icon` 2px | Lucide icons only (lucide-static 1.89.0), 16/20/24 px, `currentColor`. |
| Focus | 2px `focus-ring` outline, 2px offset | On every interactive element. |

Dark theme: set `data-theme="dark"` on `<html>`. Every token flips; `accent` becomes Signal Blue.

## Product mapping (the part that is Owlie-specific)

### Incident status → StatusIndicator

| Incident status | State | Icon | Label |
|---|---|---|---|
| `investigating` | `investigating` | `loader-circle` (spins) | Investigating |
| `reported` | neutral (`neutral-100` ground, `text`) | `file-text` | Reported |
| `escalated` | `attention` | `triangle-alert` | Escalated |
| `resolved` | `healthy` | `circle-check` | Resolved |

Badge: `.badge .badge-<tone>` (`radius-sm`, 14px icon, `body-s`; `caption` size in lists).

### Severity → StatusIndicator

| Severity | State |
|---|---|
| `low` | neutral, `circle-help` |
| `medium` | neutral, `circle-alert` |
| `high` | `attention`, `triangle-alert` |
| `critical` | `critical`, `circle-x` |

### Wake a human

`.wake` is a full-width `accent` block (Electric Blue, `on-accent` text, `bell-ring`, the answer in `display-m`). `.wake-no` is the same block on `neutral-100` with `bell-off`. It is the one accent fill in a report. An escalation shows `.human` instead: `status-attention-surface` with `user-round`, "A human is needed".

### Timeline step kinds

| Kind | Icon | Treatment |
|---|---|---|
| `search` | `scan-search` | round node, `neutral-500` outline; matches as outlined mono chips `#id · 0.99`, ≥ 0.91 with `border-strong` + `text` |
| `hypothesis` | `git-branch` | round node, `text` outline |
| `discard` | `circle-x` | round node, `neutral-300` outline; text `text-muted` (honesty, not error) |
| `confirm` | `circle-check` | **square** node filled `accent`; kicker in `accent`; text weight 500 |
| `report` | `file-text` | square node filled `text` |
| `escalate` | `bell-ring` | square node filled `status-attention` |

24px nodes on a 1px `border` rail: round while reasoning, square at a conclusion. No left-border cards, no panels: the three regions are separated by hairlines.

### Voice

Sentence case everywhere. No exclamation marks, no "URGENT", no emoji. Technical values (`#14`, `checkout-api`, timestamps, similarity) in `--font-mono`. Owlie is written "Owlie" in copy; the lowercase `owlie` exists only in the wordmark.

## Still in the Claude Design system, not exported here

The three brand graphics (Signal Within Noise, Hypothesis Engine, Resolution Through Clarity), the full 43-icon Lucide set and the brand boards. Pull them from the artifact's Assets when a marketing or empty-state surface needs them.
