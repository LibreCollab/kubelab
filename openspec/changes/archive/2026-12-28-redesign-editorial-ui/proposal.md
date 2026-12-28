# Proposal

## Why

Kubelab's current dark-slate, neon-mint, arcade-shadow visual language leans heavily on tropes commonly associated with AI-generated developer landing pages: full-page radial neon glows, tilted floating 3D terminal mockups with macOS traffic lights, HUD corner brackets on every card, neo-brutalist offset drop shadows, decorative pill tags, and `// ` heading prefixes. Aligning Kubelab with the calm, editorial-architectural visual system established for `ddia.librecollab.org` will make Kubelab feel coherent across LibreCollab and genuinely crafted for long-form technical study.

## What Changes

- Replace the dark-slate/neon-mint arcade token system in `packages/ui` with the LibreCollab editorial neutral palette: warm charcoal dark surfaces (`#111113`–`#1f1f24`, warm off-white text `#eceae4`) and warm paper light surfaces (`#faf9f6`–`#ffffff`, zinc ink text `#18181b`), monochrome ink primary actions, cobalt blue (`#60a5fa` dark / `#1d4ed8` light) technical accent, and WCAG 2.1 AA semantic emerald/amber/coral tokens reserved strictly for status and feedback.
- Pair `Newsreader` (editorial serif for display and section headings) with `Inter` (clean body prose) and `JetBrains Mono` (metadata, kickers, code, and terminal) via Google Fonts with clean Georgia / system-ui / Menlo fallbacks for offline use.
- Remove decorative AI-style UI chrome across all routes and components: full-page radial glow and dot grid, `5px 5px 0` offset shadows, `0 3px 0` 3D push-button edges, card HUD corner brackets (`::before`/`::after`), `// ` heading prefixes, custom `▸` list bullets, pulsing `live` indicators, and the tilted floating hero mockup with macOS window dots and pill chips.
- Scope the subtle dot-grid canvas (`18px`) strictly to interactive inspection/topology stages (cluster map and change scene) while keeping page backgrounds flat and calm.
- Redesign the home/roadmap hero, progress panel, hairline-divided project metrics strip, unit/certification cards, lesson workspace, sandbox workspace, practice queue, certification roadmaps, knowledge/hands-on exams, xterm terminal themes, manifest editor, cheatsheet, and favicon/PWA theme metadata.
- Update repository design documentation (`AGENTS.md` and `openspec/config.yaml`) to record the editorial visual language while keeping CSS Modules/Sass, strict TypeScript, and no Tailwind.

### Explicit Non-Goals

- No changes to the Kubernetes simulator (`packages/sim`), lesson YAML/Markdown content (`packages/content`), routing paths, IndexedDB progress schema, or Go API (`apps/api`).
- No layout overhaul to a persistent left sidebar shell; Kubelab keeps its top header and two-column sticky terminal lesson workspace.
- No new npm dependencies or Tailwind CSS.

## Capabilities

### New Capabilities

### Modified Capabilities

- `platform-delivery`: Update the visual theme and presentation requirements for the editorial dark/light palette, typography, monochrome primary actions, and WCAG 2.1 AA contrast across dark and light modes.

## Impact

- `packages/ui/src/styles/tokens.css`, `reset.css`, `packages/ui/src/components/button.module.scss`, `card.module.scss`
- `apps/web/index.html`, `apps/web/public/favicon.svg`, `apps/web/public/manifest.webmanifest`
- `apps/web/src/lib/theme.ts`, `apps/web/src/styles/app.css`, `apps/web/src/routes/__root.tsx`, `apps/web/src/routes/index.tsx`, `index.module.scss`, `lesson.$lessonId.tsx`, `lesson.module.scss`, `certification.module.scss`, `sandbox.module.scss`
- `apps/web/src/components/Terminal.tsx`, `terminal.module.scss`, `cluster-map.module.scss`, `cluster-scene.module.scss`, `manifest-editor.module.scss`, `kubectl-cheatsheet.module.scss`
- `AGENTS.md`, `openspec/config.yaml`
