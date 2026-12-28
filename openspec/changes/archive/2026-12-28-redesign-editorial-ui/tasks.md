# Tasks

## 1. Design Tokens, Typography, and Shell

- [x] 1.1 Update `packages/ui/src/styles/tokens.css`, `packages/ui/src/styles/reset.css`, `packages/ui/src/components/button.module.scss`, and `packages/ui/src/components/card.module.scss` to the warm charcoal/paper editorial palette, `Newsreader` + `Inter` + `JetBrains Mono` typography tokens, monochrome ink buttons, and flat architectural radii/borders; verify with `pnpm lint` and `pnpm typecheck`.
- [x] 1.2 Load `Newsreader`, `Inter`, and `JetBrains Mono` in `apps/web/index.html` (preserving existing canonical/OG/Twitter metadata), update `apps/web/src/lib/theme.ts`, `apps/web/public/manifest.webmanifest`, and `apps/web/public/favicon.svg`, and restyle `apps/web/src/styles/app.css` and `apps/web/src/routes/__root.tsx` (flat calm background, restrained geometric mark + serif wordmark, clean nav and theme toggle without decorative `pre-alpha` pill); verify with `pnpm lint` and `pnpm test`.
- [x] 1.3 Update `AGENTS.md` and `openspec/config.yaml` design language notes to document the editorial visual system; verify with `pnpm spec:validate`.

## 2. Roadmap Landing Page

- [x] 2.1 Redesign `apps/web/src/routes/index.tsx` and `apps/web/src/routes/index.module.scss` to remove AI-style tropes (pill eyebrow, two-tone H1 accent, tilted floating 3D mockup with window dots/pills, offset shadows, HUD corner brackets) in favor of an editorial hero, flat command transcript preview, hairline-divided metrics strip, clean progress bar, and crisp architectural unit/certification cards preserving top-aligned lesson lists; verify with `pnpm lint` and Playwright `e2e/roadmap.spec.ts`.

## 3. Lesson, Sandbox, Practice, and Certification Routes

- [x] 3.1 Redesign `apps/web/src/routes/lesson.$lessonId.tsx` and `apps/web/src/routes/lesson.module.scss` with `Newsreader` theory headings (removing `// ` prefixes and `▸` custom bullets), comfortable `68ch` prose styling, flat architectural panels without corner brackets or offset shadows, calm status indicator (no pulsing dot), and semantic emerald/cobalt feedback; verify with `pnpm lint` and Playwright `e2e/terminal.spec.ts`.
- [x] 3.2 Redesign `apps/web/src/routes/sandbox.module.scss` and `apps/web/src/routes/certification.module.scss` to match the editorial token system (flat borders, serif headings, monochrome primary actions, semantic pass/warn/fail borders, crisp segmented/pill-free preset buttons); verify with `pnpm lint` and Playwright `e2e/sandbox.spec.ts` and `e2e/exams.spec.ts`.

## 4. Terminal and Interactive Components

- [x] 4.1 Update `apps/web/src/components/Terminal.tsx` and `terminal.module.scss` dark/light xterm palettes to match `#131316` / `#fdfcfa` canvas surfaces and editorial ANSI accents; verify with Playwright `e2e/terminal.spec.ts`.
- [x] 4.2 Redesign `apps/web/src/components/cluster-map.module.scss`, `cluster-scene.module.scss`, `manifest-editor.module.scss`, and `kubectl-cheatsheet.module.scss` with DDIA's scoped `18px` dot-grid inspection canvas, crisp architectural cards, semantic status accents, and clean drawer controls; verify with `pnpm lint`.

## 5. Full Verification and Accessibility

- [x] 5.1 Add/update Playwright checks in `e2e/sandbox.spec.ts` to verify toggling between dark and light theme updates `<meta name="theme-color">` and passes axe checks in both modes; verify with `pnpm check`, `pnpm build`, and `pnpm test:e2e`.

## Workflow follow-up

- Review the local UI and spec changes with the user, then archive `redesign-editorial-ui` once approved.
