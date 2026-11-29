# AGENTS.md — Builder Guardrails

## Project Reality (read before writing code)
- This is **plain vanilla JavaScript (ES6+)** in static HTML. There is **no TypeScript**, no
  bundler, and no build step.
- **Never write TypeScript syntax** — no type annotations, `interface`, `type`, `as`, generics,
  or `enum` — anywhere, including inside `<script>` blocks in `index.html`. It will crash the
  app in the browser. If types help, use JSDoc comments only.
- `package.json` exposes only `start`, `dev`, and `serve`. There is **no** `typecheck`, `lint`,
  or test command. Do not run them, invent them, or add them unless the task explicitly asks.
- `js/tailwindcss.js` and `js/supabase.min.js` are vendored. Do not edit them.
- `index-mobile-standalone.html` is a separate bundled build. Changes to `index.html` do not
  propagate to it; mirror changes only when the task requires parity.

## Hard Stop: CURRENT_TASK.md
- Read `docs/CURRENT_TASK.md` before any code change.
- If its status is **IDLE**, missing, or has no explicit **Allowed files**, **STOP**. Do not
  edit, create, or delete application files, and do not infer a task. Report that no task is
  authorized and wait.
- The **Allowed files** list is exhaustive. If a required file is not listed, stop and ask.
- When the task is complete, stop. Do not start adjacent or "obvious" follow-up work.

## Non-Negotiable Constraints
- **Vendored files:** never edit `js/tailwindcss.js` or `js/supabase.min.js`.
- **Mobile build:** never edit `index-mobile-standalone.html` unless `CURRENT_TASK.md` explicitly
  lists it and asks for parity.
- **HTML escaping:** every dynamic user/state value inserted into HTML must pass through
  `sanitizeHtml()` (or be a known-safe numeric/constant). Never add raw `${...}` interpolation
  of names, notes, book titles, or other user-controlled text.
- **Print geometry:** never change A4 dimensions (`297mm × 210mm`), print margins, table layout,
  page-break rules, or `.no-print` behavior without explicit permission. Verify print preview.
- **No TypeScript and no invented tooling.** Plain JavaScript only; `package.json` has no
  `typecheck`, `lint`, or test scripts.

## Large File Protocol (critical)
- `index.html` is ~1.1 MB and `index-mobile-standalone.html` is ~1.8 MB. **Never read either
  file in full.** Do not `cat`, stream, or load the whole file into context.
- Never call the read tool on these files without `offset` and `limit`. Read only **50–150
  lines** around the target, then expand the range only if necessary.
- The top of `<style id="custom-app-styles">` holds ~900 KB of single-line base64 `@font-face`
  blocks, and `EMBEDDED_DARK_LOGO` is a base64 PNG. Never start reading from line 1 of either
  HTML file; grep for selectors, comment banners, or function names first.
- Locate code first with grep/search: start with the target function names listed in
  `docs/CURRENT_TASK.md`, then `docs/ARCHITECTURE.md` §12, element IDs, or section comments.
  Search results give you the line numbers.
- Make changes with targeted edits. Never rewrite or regenerate an entire HTML file.
- Do not read the vendored minified files `js/tailwindcss.js` or `js/supabase.min.js` at all.

## Workflow Rules
1. Always read `docs/ARCHITECTURE.md` and `docs/CURRENT_TASK.md` before writing code.
2. ONLY modify or create files explicitly listed in `docs/CURRENT_TASK.md`. If the task is
   `IDLE`, apply the Hard Stop above and make no changes.
3. Do NOT install new npm/pip packages or add dependencies/tooling unless explicitly instructed
   in the task.
4. Do NOT refactor unrelated files or change existing interfaces, data shapes, storage keys, or
   print geometry without permission.
5. Keep code minimal, plain JavaScript, and strictly aligned with existing patterns.
6. Preserve RTL/Persian behavior, A4 landscape print fidelity, and backward compatibility with
   saved drafts and imported JSON.
7. For `index.html` tasks, jump straight to the target functions named in
   `docs/CURRENT_TASK.md`; do not scan or read the whole file.
8. **Incremental rendering:** prefer `requestPagePatch(pageKey)` for live field edits; reserve
   `renderAll()` for full state replacements (load, import, reset, theme switch).
9. **Cloud reset safety:** any action that clears or replaces `appState` or `activeStudentId`
   must flush pending/in-flight cloud edits via `flushActiveStudentBeforeReset()` (or
   `flushCloudSync()` + `waitForInFlightCloudSync()`) before resetting.

## Verification (Required Before Finishing)
Run the syntax validator first:
- `npm run check` — validates `package.json`, `manifest.json`, `sw.js`, `scripts/serve.mjs`,
  `scripts/check.mjs`, and every inline script in `index.html`. It does **not** validate
  `index-mobile-standalone.html`; for that file, mirror/parity edits need a separate syntax
  check and an exact diff against `index.html`.

There are no typecheck, lint, or test commands in this repository. Do not claim to have run
them. Verify with the checks that actually exist:

- `package.json` sets `"type": "module"`, so `sw.js` must stay strict-mode/ESM-clean (no
  CommonJS syntax) for the `node --check sw.js` step inside `npm run check` to pass.
- `npm start`, then open `http://localhost:3000` and exercise the affected flow.
- Check the browser console for errors; confirm the live preview updates.
- Open print preview and confirm A4 landscape output, no clipped pages, no UI chrome.
- Reload and confirm the draft restores from `localStorage`.
- If cached assets changed, bump `CACHE_NAME` in `sw.js`.
- If shared behavior changed, verify `index-mobile-standalone.html` separately.

Fix any errors introduced by your changes before stopping.
