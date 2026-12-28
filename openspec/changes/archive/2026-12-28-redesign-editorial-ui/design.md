# Design

## Context

See `proposal.md` for motivation. Kubelab shares UI tokens (`packages/ui/src/styles/tokens.css`, `reset.css`) and primitives (`Button`, `Card`) with `apps/web`, where each route and interactive component styles itself via CSS Modules/Sass (`*.module.scss`) plus global shell styles in `apps/web/src/styles/app.css`. The terminal (`Terminal.tsx`) uses xterm.js with hardcoded JS theme objects (`DARK_THEME`, `LIGHT_THEME`) synchronized via a `MutationObserver` on `document.documentElement[data-theme]`. Playwright E2E suites enforce:

- Zero serious/critical `@axe-core/playwright` violations across every lesson, home (dark and light), sandbox, exams, practice, certification roadmaps, and cluster change scene.
- Top-alignment of `[data-testid^="unit-lessons-"]` across cards in the first roadmap row (`< 2px` delta at `1280x900`).
- Sticky terminal panel in interactive lessons (`y < 100` while scrolled at `1280x700`).
- Zero horizontal overflow at `390x844` across routes.

## Goals / Non-Goals

**Goals:**
- Bring Kubelab visually into the same LibreCollab editorial family as `ddia.librecollab.org` while keeping its interactive CLI-first learning layout intact.
- Eliminate visual patterns associated with generic AI-generated developer pages (neon glow washes, tilted floating 3D terminal mockups, macOS window dots, HUD corner brackets, neo-brutalist offset drop shadows, `// ` fake code-comment prefixes, and pill badge clutter).
- Keep all cross-package data flow (`packages/ui` CSS custom properties → `apps/web` CSS Modules & `Terminal.tsx`), simulator semantics, and test selectors completely backwards-compatible.
- Guarantee WCAG 2.1 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text/UI) across both warm charcoal dark and warm paper light themes.

**Non-Goals:**
- Changing simulator behavior (`packages/sim`), curriculum/exam content (`packages/content`), routes, or Go API (`apps/api`).
- Adopting a persistent left-sidebar reader layout (Kubelab's split-screen theory + sticky terminal rail benefits from full horizontal width).
- Adding new npm dependencies (such as Tailwind or `@fontsource`).

## Decisions

### 1. Token Architecture in `packages/ui/src/styles/tokens.css`
- **Choice**: Adopt `ddia.librecollab.org`'s warm neutral dark (`#111113` bg, `#151518` elevated, `#18181c` card/surface, `#1f1f24` subtle, `#131316` canvas, `#26262c`/`#35353e` borders, `#eceae4`/`#c8c6bf`/`#93929c` text) and warm paper light (`#faf9f6` bg, `#f4f2ec` elevated, `#ffffff` surface, `#f1efe8` subtle, `#fdfcfa` canvas, `#e6e3da`/`#d3cec2` borders, `#18181b`/`#3f3f46`/`#64646e` text). Add monochrome ink button tokens (`--color-ink-btn`, `--color-ink-btn-hover`, `--color-ink-btn-fg`), serif display token (`--font-serif`), dot canvas token (`--color-dot`), and explicit semantic status tokens (`--color-success`, `--color-success-soft`, `--color-warning`, `--color-warning-soft`, `--color-danger`, `--color-danger-soft`, `--color-accent`, `--color-accent-soft`) where `--color-accent` is cobalt blue (`#60a5fa` dark / `#1d4ed8` light) and `--color-success` is emerald (`#4ade80` dark / `#146c35` light).
- **Accessibility adjustment**: DDIA's `--text-dim` (`#6b6a75` dark / `#8a8a96` light) falls under `4.5:1` on surface backgrounds. For `--color-subtle`, use `#8e8d98` (dark, ~`5.4:1` on `#18181c`) and `#5f5f6a` (light, ~`5.7:1` on `#f1efe8`), and `#9a4708` for light-mode warning (~`5.5:1`), ensuring every small monospace label passes axe-core `color-contrast`.
- **Alternatives considered**: Keeping neon mint green (`#4ad99b`) on warm charcoal. Rejected because neon mint is a core visual cue of the previous arcade/AI aesthetic, whereas cobalt blue matches both `ddia.librecollab.org` and Kubernetes' own identity while leaving emerald purely for pass/running states.

### 2. Typography via Google Fonts with Graceful Offline Fallbacks
- **Choice**: Load `Newsreader` (500, 600, italic 400), `Inter` (400, 500, 600, 700), and `JetBrains Mono` (400, 500, 600) in `apps/web/index.html`, identical to `ddia.librecollab.org`, with `Georgia, "Times New Roman", serif`, system sans, and Menlo/SFMono fallbacks.
- **Alternatives considered**: Bundling `@fontsource/*` packages. Rejected to avoid adding dependencies and bloating the PWA precache; offline PWA still renders cleanly with Georgia / system-ui / Menlo.

### 3. Hero & Surface Redesign (De-AI-ifying Chrome)
- **Choice**:
  - Replace the two-column tilted floating terminal hero with a calm editorial header block (restrained mono kicker, full-ink `Newsreader` H1 without accent-colored trailing words, italic/muted editorial lede, monochrome ink primary CTA, understated inline metadata, and a flat live-style command transcript strip—or clean single-column editorial hero paired with a crisp flat architectural terminal/cluster preview without 3D perspective, float animation, traffic-light dots, or fake `live` pulse).
  - Replace the 3 boxed offset-shadow stat cards with DDIA's hairline-divided `.metrics-row` strip.
  - Replace neo-brutalist `5px 5px 0` shadows and green `18px` HUD corner brackets on unit cards, lesson panels, and certification cards with flat `1px solid var(--color-border)` / `var(--color-border-strong)` architectural containers (`border-radius: 8px–10px`), using subtle `2px` left rules only where hierarchy calls for it (active/current lesson, theory callouts, exam review status).
  - Remove `::before { content: "// " }` headings and custom `▸` list bullets in lesson theory; render clean `Newsreader` headings and native prose lists with comfortable `68ch` measure and `1.7` line-height.
  - Scope the subtle `18px` dot grid (`--color-dot`) strictly to the interactive `ClusterMap` body and `ClusterScene` stage (`--color-canvas`), leaving the page background flat `--color-bg`.
  - Remove the decorative `pre-alpha` pill badge from the top header (or tone down header chrome cleanly) and replace the pill-shaped `K` arcade brand block with a restrained geometric mark + `Newsreader` wordmark matching `ddia.librecollab.org`.

### 4. Terminal Theme & PWA Metadata Sync
- **Choice**: Update `DARK_THEME` (`#131316` canvas bg, `#eceae4` fg, `#60a5fa` cursor, `#4ade80` green, `#f59e0b` yellow, `#f87171` red) and `LIGHT_THEME` (`#fdfcfa` canvas bg, `#18181b` fg, `#1d4ed8` cursor, `#146c35` green) in `Terminal.tsx`, update `theme.ts` (`#111113` / `#faf9f6`), `manifest.webmanifest`, `index.html`, and `favicon.svg` (warm dark `#141417` tile with `#303038` border and cobalt/warm-white Kubernetes node/hex mark matching DDIA's favicon craft).

## Risks / Trade-offs

- **Contrast regressions in light or dark mode** → Mitigated by calculating contrast ratios upfront (`>= 4.5:1` for all text tokens) and running the full Playwright `@axe-core/playwright` suite on dark and light modes.
- **Unit card top-alignment test (`roadmap.spec.ts`)** → Mitigated by preserving uniform title/description block sizing (`min-height` with fixed line-height) inside `.unitCard` so `[data-testid^="unit-lessons-"]` aligns within `< 2px` across cards in a row.
- **Sticky terminal bounding-box test (`terminal.spec.ts`)** → Mitigated by keeping the top header compact (`<= 60px`) and `.terminalRail` sticky at `top: 76px` (`< 100px`).
- **Pre-existing dirty worktree files (`apps/web/index.html`, `og-image.png`, `robots.txt`)** → Mitigated by preserving all existing OG/Twitter/canonical tags in `apps/web/index.html` and leaving untracked files untouched.
