# VertexOS 2.0 — Development Progress

**Branch:** `feat/vertex-os-2.0`  
**Repository:** `https://github.com/pedrolimoes/vertex-os`

## Phase 0: Repository Audit — Completed
- **Stack:** Next.js 15.5.19 (App Router), React 19, TypeScript 5.7.3, Tailwind CSS 3.4.17, Radix UI, Framer Motion, Lucide Icons, JSZip.
- **Typecheck:** `npx tsc --noEmit` passes with 0 errors.
- **Lint:** `npm run lint` (`next lint`) prompts interactively because no ESLint config exists yet.
- **Dev Server & Browser Audit (`http://localhost:3000`):**
  - Zero console errors, zero runtime errors, zero failed network requests across `/`, `/studio`, `/studio/generator`, `/studio/editor`, `/studio/templates`, `/studio/settings`, `/studio/connectors`.
  - **Critical UI Bug Found:** On `/` (landing page), hero subtext, embedded Meridian Coatings preview, and lower "The discovery" section render with near-black text on a dark `#0a0a0a` background.
  - **Architecture:**
    - `lib/llm.ts`, `lib/providers.ts`: OpenAI-compatible pass-through + mock engine mode (`vss:provider-settings` in `localStorage`).
    - `lib/storage.ts`, `lib/idb-images.ts`: LocalStorage projects + IndexedDB images.
    - `lib/design-brief.ts`, `lib/design-dna.ts`, `lib/blueprint-generator.ts`, `lib/industry-engine.ts`: Deterministic + LLM-assisted website generation pipeline.
    - `lib/export-zip.ts`: Exports generated site as Next.js + Tailwind ZIP.
    - `app/api/generate/route.ts`, `app/api/edit/route.ts`: Server-side API routes for generation & editing.

## Implementation Plan
1. **Phase 1: AI Agent Mode**
   - Implement structured agent tools (`read_file`, `list_directory`, `create_file`, `edit_file`, `search_project`, `check_diagnostics`, `run_validation`) scoped to the active project's virtual/workspace file tree with a permission system.
   - Add streaming agent API route (`/api/agent`) with plan → execute → review loop, tool call status streaming, cancellation (`AbortController`), and error recovery.
2. **Phase 2: Professional Development Workspace**
   - Fix `/` landing page contrast bug.
   - Upgrade `/studio/editor` into a full multi-panel IDE workspace: collapsible file explorer, code editor, interactive preview (desktop/tablet/mobile), AI agent activity & chat panel, build/error indicators, version history, and light/dark theme toggle.
3. **Phase 3: Visual Website Editing**
   - Click-to-select elements in preview, edit text/colors/typography/spacing/images, undo/redo stack, and persist changes to project source.
4. **Phase 4: AI Provider Improvements**
   - Add Anthropic Claude native support, dynamic model discovery, streaming, rate-limit/error handling, token usage & cost estimation, and fallback provider support.
5. **Phase 5: Project Management & Version History**
   - Rename/duplicate/delete/search projects, auto-save, recoverable snapshots, file diffs, restore versions, reliable export/import.
6. **Phase 6: Templates & Generation Quality**
   - Expand templates (SaaS, Restaurant, Portfolio, E-commerce, DevTools, Dashboard, Local Business).
7. **Phase 7–10: Security Audit, Automated Tests, GitHub Actions CI, Documentation & Release Candidate**
   - Unit/integration tests (Vitest), Playwright E2E tests, `.eslintrc.json` + GitHub Actions CI, updated `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, and release notes.

## Next Steps
- Commit Phase 0 audit & `PROGRESS.md`.
- Begin Phase 1 (AI Agent Mode) and fix the `/` landing page contrast bug.
