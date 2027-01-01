# Agent Instructions for jonasjlc.github.io

## Project

This is a static Astro 7 site deployed to GitHub Pages from `main`. Read `README.md` before changes. Keep changes dependency free unless the task explicitly requires a dependency.

The public landing page is `src/pages/index.astro`; its editable content is `src/content/site.ts`. Shared components and styles are in `src/components/` and `src/styles/`. The private gift reveal is `src/pages/gave/index.astro`, with editable content in `src/content/gift.ts`, browser behavior in `src/scripts/gave.ts`, and page-specific styling in `src/styles/gave.css`.

The advent gift reveal is `src/pages/gave/advent/index.astro` at `/gave/advent/`, with content in `src/content/advent.ts`, behaviour in `src/scripts/advent.ts` (a copy of `gave.ts`, so keep fixes in sync) and styles in `src/styles/advent.css`. It is unlisted like `/gave/`.

The Ferieplan app lives at `/ferie/`: page in `src/pages/ferie/index.astro`, React code in `src/components/ferie/`, styles in `src/styles/ferie.css`. It is unlisted (noindex) and must not be linked from the homepage unless asked.

The Strandparken household app lives at `/strandparken/`: page in `src/pages/strandparken/index.astro`, React code in `src/components/strandparken/`, styles and design tokens in `src/styles/strandparken.css` (the only place raw colours, radii, shadows and fonts may appear). It is unlisted (noindex) and must not be linked from the homepage unless asked. Design source of truth: `docs/superpowers/specs/2026-11-12-strandparken-ui-design.md`.

The iPhone widget for `/strandparken/` is `scriptable/strandparken-today.js`, a script for the Scriptable app that Indstillinger › Widget copies. It cannot read the CSS tokens, so it holds its own copy of the palette; its data comes from `supabase/functions/widget-today/`. The plain widget never gets health data. Only the widget whose Parameter is `sundhed` asks for it (`?sundhed=1`), and it gets the key owner's own kcal, steps, habits and next action (ADR-16), nothing else.

The AeroPress brew guide at `/aeropress/` is one self-contained static file, `public/aeropress/index.html` (inline styles, script and fonts; edit it directly). It is unlisted (noindex) and must not be linked from the homepage unless asked.

The New Year speech game at `/nytaarstale/` is one self-contained static file, `public/nytaarstale/index.html` (the 13 questions are the `Q` array in its script). It keeps its state in local storage under `nytaarstale-13-v1`. It is unlisted (noindex) and must not be linked from the homepage unless asked.

`public/jeopardy/` contains generated output from the sibling Jeopardy project. Do not edit it directly. Optional gift images belong in `public/gave/assets/` and must be locally hosted and optimized.

## Rules

- Preserve the Astro static-hosting layout and use generated Astro asset URLs instead of hardcoded bundle names.
- Keep HTML semantic, responsive, and accessible. Every page needs a viewport tag and descriptive metadata.
- Do not link the public homepage to `/gave/` unless explicitly asked.
- Do not add frameworks, client islands, runtime dependencies, secrets, private URLs, generated debug output, or unrelated assets. The one exception is `/ferie/`, which is a React island (`src/pages/ferie/index.astro`, `src/components/ferie/`) using Tailwind and shadcn/ui; keep React and Tailwind confined to that route and to `src/styles/ferie.css`. `/strandparken/` is the second exception, built the same way (`src/pages/strandparken/index.astro`, `src/components/strandparken/`, `src/styles/strandparken.css`); React, Tailwind and shadcn/ui stay confined to `/ferie/` and `/strandparken/`. `/ferie/` and `/strandparken/` also use `@supabase/supabase-js`, with one shared client and sign-in in `src/lib/supabase/`; only the public URL and publishable key may be committed (`src/lib/supabase/config.ts`), never a service_role or secret key. Schema changes go in `supabase/migrations/`.
- Preserve unrelated working-tree changes. Stage only files belonging to the task.
- Read `.github/workflows/pages.yml` when changing CI; it installs with the frozen lockfile, runs the Astro build, and verifies `dist/gave/index.html`, `dist/gave/advent/index.html`, `dist/ferie/index.html` and `dist/strandparken/index.html`.
- `.github/workflows/forslag.yml` builds, reviews and merges new Forslag issues without a person looking. Its merge job has the list of paths it may merge; do not widen that list or remove a check unless asked.

## Git and deployment

The owner authorizes coherent commits and pushes directly to `main` for requested work. Verify each checkpoint before pushing it. Do not force-push or overwrite unrelated work. Commit messages use:

```text
<type>(scope): <description>

[- body]
```

Do not add AI co-author trailers. GitHub Pages deploys the `dist/` artifact after a successful push to `main`; verify workflow status separately when deployment status matters.

## Verification

Use Node 22.23.4+ and pnpm 10.33.2. In native PowerShell, set `$env:ASTRO_TELEMETRY_DISABLED = '1'` and run `pnpm exec astro check`, `pnpm exec astro build`, and `pnpm exec astro preview` rather than package scripts that use POSIX environment assignments. Run `pnpm install --frozen-lockfile` before local checks when dependencies are absent.

For `/gave/`, test the preview at `/gave/` and `/gave`; desktop and narrow layouts; keyboard focus; reduced motion; answer and hint paths; refresh recovery; restart; local-storage failure; and browser console output. Confirm `dist/gave/index.html` is nonempty after a build.
