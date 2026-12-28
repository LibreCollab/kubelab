## ADDED Requirements

### Requirement: Editorial visual design system
The web interface SHALL use an editorial neutral dark and light visual system aligned with LibreCollab's `ddia.librecollab.org` design language: warm charcoal dark surfaces, warm paper light surfaces, serif display headings paired with sans body prose and monospace technical metadata, monochrome ink primary actions, and semantic status colors meeting WCAG 2.1 AA contrast.

#### Scenario: Dark theme uses warm editorial surfaces and accessible contrast
- **WHEN** a learner loads the roadmap, lesson player, sandbox, practice queue, or exam views in the default dark theme
- **THEN** surfaces render with the warm neutral dark palette, primary actions use high-contrast monochrome ink styling, semantic accents are reserved for interactive states and status indicators, and pages pass serious axe accessibility checks without horizontal overflow at 390px

#### Scenario: Light theme uses warm paper surfaces and accessible contrast
- **WHEN** a learner switches to the light theme via the header theme toggle
- **THEN** surfaces render with the warm paper palette, terminal and interactive chrome update to matching light colors, and rendered views pass serious axe accessibility checks

#### Scenario: Offline study degrades typography cleanly
- **WHEN** external font stylesheets are unavailable offline
- **THEN** headings, prose, and terminal text fall back cleanly to Georgia, system sans, and system monospace without blocking rendering or causing layout overflow

## MODIFIED Requirements

### Requirement: Accessible dark and light theme toggle
The primary header SHALL provide a keyboard-accessible theme toggle switching between dark and light themes via `data-theme`, persisting the learner's preference in `localStorage`, and updating the document `theme-color` metadata and terminal color theme in sync.

#### Scenario: Toggling to light theme persists across reload
- **WHEN** a learner activates the theme toggle button in the header
- **THEN** `document.documentElement.dataset.theme` switches to `"light"`, `<meta name="theme-color">` updates to the light background color, the terminal theme switches to light, the page meets WCAG 2.1 AA contrast, and the theme persists after page reload

#### Scenario: Toggling back to dark theme restores dark surfaces
- **WHEN** a learner in light theme activates the theme toggle button again
- **THEN** `document.documentElement.dataset.theme` switches to `"dark"`, `<meta name="theme-color">` updates to the dark background color, and dark surfaces and terminal colors are restored
