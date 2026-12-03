# AGENTS.md — Builder Guardrails

## Current baseline
- **Release:** `1.2.10` (`package.json`, `APP_VERSION` in both HTML files, `sw.js` header).
- **Schema:** `CURRENT_SCHEMA_VERSION = 5`.
- **Service-worker cache:** `study-planner-pwa-v1.2.10` in `sw.js`.
- **App shell:** `index.html` (~699,000 bytes / ~15,517 lines; eight `@font-face` rules load
   `assets/fonts/*.woff2` instead of base64 payloads); generated mobile build
   `index-mobile-standalone.html` (~2,160,000 bytes / ~15,624 lines).

## Project Reality (read before writing code)
- This is **plain vanilla JavaScript (ES6+)** in static HTML. There is **no TypeScript**, no
  framework, no bundler, and no runtime build step.
- **Never write TypeScript syntax** — no type annotations, `interface`, `type`, `as`, generics,
  or `enum` — anywhere, including inside `<script>` blocks in `index.html`. It will crash the
  app in the browser. If types help, use JSDoc comments only.
- `package.json` exposes `check`, `start`, `dev`, and `serve`. There is **no** `typecheck`,
  `lint`, or test command. Do not run them, invent them, or add them unless the task explicitly
  asks.
- `js/tailwindcss.js` and `js/supabase.min.js` are vendored. Do not edit them.
- `index.html` and `index-mobile-standalone.html` are both checked in. The standalone file is
  produced from `index.html` by `build-standalone.mjs` (inlines the two libraries, local
  icons, eight font faces, logos, and autumn cover background, removes the manifest link, and
  applies mobile WebView hardening). It is **not** regenerated automatically and is **not** part
  of `npm run check` or CI.
- Changes to `index.html` do not propagate to the standalone file until it is regenerated.
  Edit or regenerate it only when the task explicitly lists it and asks for parity.

## Hard Stop: CURRENT_TASK.md
- Read `docs/CURRENT_TASK.md` before any code change.
- If its status is **IDLE**, missing, or has no explicit **Allowed files**, **STOP**. Do not
  edit, create, or delete application files, and do not infer a task. Report that no task is
  authorized and wait.
- The **Allowed files** list is exhaustive. If a required file is not listed, stop and ask.
- Documentation-only updates that the user explicitly requests may edit `AGENTS.md`,
  `docs/ARCHITECTURE.md`, and `docs/CURRENT_TASK.md` without an ACTIVE code task. They must not
  touch `index.html`, `index-mobile-standalone.html`, `sw.js`, scripts, or assets.
- When the task is complete, stop. Do not start adjacent or "obvious" follow-up work.

## Non-Negotiable Constraints
- **Vendored files:** never edit `js/tailwindcss.js` or `js/supabase.min.js`.
- **Mobile build:** never edit or regenerate `index-mobile-standalone.html` unless
  `CURRENT_TASK.md` explicitly lists it and asks for parity. When it is in scope, edit
  `index.html` first, regenerate the standalone file, and confirm the diff contains only the
  intended change.
- **HTML escaping:** every dynamic user/state value inserted into HTML must pass through
  `sanitizeHtml()` (or be a known-safe numeric/constant). Never add raw `${...}` interpolation
  of names, notes, book titles, or other user-controlled text.
- **Print geometry:** never change A4 dimensions (`297mm × 210mm`), print margins, table layout,
  page-break rules, or `.no-print` behavior without explicit permission. Verify print preview.
- **Data compatibility:** do not change storage keys, saved-draft shapes, import/export shapes,
  or session keys without an explicit task and a matching `MIGRATIONS` entry / fallback.
- **No TypeScript and no invented tooling.** Plain JavaScript only; `package.json` has no
  `typecheck`, `lint`, or test scripts.
- **No secrets.** Only the Supabase publishable/anon key belongs in client code; a service-role
  key must never appear in the repository.

## Large File Protocol (critical)
- `index.html` is ~699 KB (`698,539` bytes, ~15,517 lines) and
  `index-mobile-standalone.html` is ~2.16 MB / ~2,109 KiB (`2,159,774` bytes, ~15,624 lines).
  **Never read either file in full.** Do not `cat`, stream, or load the whole file into context.
- Never call the read tool on these files without `offset` and `limit`. Read only **50–150
  lines** around the target, then expand the range only if necessary.
- The `<style id="custom-app-styles">` block in `index.html` is ~69 KB (its **8 `@font-face` rules
   load** `assets/fonts/*.woff2` instead of embedding base64 payloads). The inline bundle points
   `DARK_LOGO_SRC`, `LIGHT_LOGO_SRC`, and `AUTUMN_COVER_BG_SRC` at `assets/` (`build-standalone.mjs`
   re-inlines them along with the fonts for the standalone build). Never start reading from line 1
   of either HTML file; grep for selectors, comment banners, or function names first.
- Locate code first with grep/search: start with the target function names listed in
  `docs/CURRENT_TASK.md`, then `docs/ARCHITECTURE.md` §12, element IDs, or section comments.
  Search results give you the line numbers.
- Make changes with targeted edits. Never rewrite or regenerate an entire HTML file by hand.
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
10. **Single source for parity:** when a task covers both HTML files, make the source change in
    `index.html`, then run `node build-standalone.mjs` and diff the result against
    `index-mobile-standalone.html`. Do not hand-edit the generated file to "match" unless the
    task explicitly requires a manual edit.
11. **Cache busting:** bump `CACHE_NAME` in `sw.js` whenever a cached asset changes
    (`index.html`, app CSS/JS, icons, manifest, or the mobile build).
12. **Field limits:** use `FIELD_MAX_LENGTHS` and `truncateWithWarning()` for form inputs
    instead of ad-hoc slicing. Some report fields are intentionally `Infinity` (uncapped);
    do not "fix" them without a task.

## Verification (Required Before Finishing)
Run the syntax validator first:
- `npm run check` — validates `package.json` and `manifest.json`, runs `node --check` on
  `sw.js`, `scripts/serve.mjs`, and `scripts/check.mjs`, and compiles both inline scripts in
  `index.html` (including `custom-app-bundle`). It does **not** validate
  `index-mobile-standalone.html`.

For a standalone change, build to a temporary path and compare:
- `node build-standalone.mjs --output <temp path>` — aborts if the embedded app bundle has a
  syntax error.
- Diff the generated file against `index-mobile-standalone.html`; only the intended change
  should differ. Do not overwrite the checked-in file unless the task authorizes it.

There are no typecheck, lint, or test commands in this repository. Do not claim to have run
them. Verify with the checks that actually exist:

- `package.json` sets `"type": "module"`, so `sw.js` must stay strict-mode/ESM-clean (no
  CommonJS syntax) for the `node --check sw.js` step inside `npm run check` to pass.

**Browser checks (only when needed):** Do not launch `npm start` or a browser by default on
every task. Run browser verification only when:
- the task touches layout/CSS, A4 print geometry, responsive/mobile viewport or keyboard
  behavior, auth/login UI, or service-worker offline behavior, **or**
- `docs/CURRENT_TASK.md` or the user explicitly asks for a browser check.

When a browser check is needed (and credentials are available if gated behind login):
- `npm start`, then open `http://localhost:3000` and exercise the affected flow.
- Check the browser console for errors; confirm the live preview updates.
- If print/layout changed, open print preview and confirm A4 landscape output, no clipped pages,
  and no UI chrome.
- If persistence/migrations changed, reload and confirm the draft restores from `localStorage`.
- If cloud code changed, verify save/open/switch/rename/delete flows and the sync-status dot.
- If the service worker changed, bump `CACHE_NAME` and verify an offline reload.
- If shared mobile behavior changed, verify `index-mobile-standalone.html` separately.

Fix any errors introduced by your changes before stopping.

## Release Checklist
Use only when the task explicitly authorizes a release. Keep these in sync:
- `package.json` and the root version in `package-lock.json`.
- `APP_VERSION` and the static `#app-version-badge` text in **both** HTML files.
- `sw.js` header version comment and `CACHE_NAME`.
- `README.md` title/badge/version references and `AUTHOR.md` version.
- Regenerate `index-mobile-standalone.html` from `index.html`, then run `npm run check`.
