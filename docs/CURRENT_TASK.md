# CURRENT_TASK.md

> Single source of truth for the work currently authorized. Read this before touching code.
> If this file says **IDLE**, **STOP**: do not edit, create, or delete application files until an
> ACTIVE task with an explicit Allowed files list is defined.

---

## Status: ACTIVE

**Task:** 001 — Add zero-dependency `npm run check` syntax validator

### Goal
Add a zero-dependency Node script (`scripts/check.mjs`) wired to `npm run check` that validates JSON files, standalone JS/MJS files, and all inline JavaScript blocks inside `index.html` so syntax errors are caught immediately from the command line.

### Context
This repository uses vanilla JS inside a monolithic `index.html` (~1.1 MB) with no linter or build step. We need a fast, cross-platform (Windows/macOS/Linux), zero-dependency check script that catches broken JS/JSON syntax without reading `index.html` into an AI context window or modifying application files.

### Allowed files
- `scripts/check.mjs` — Create the new syntax-checking script (ES module, Node built-ins only).
- `package.json` — Add `"check": "node scripts/check.mjs"` to `"scripts"` only.
- `AGENTS.md` — Add `npm run check` as the first step in the `Verification` section.
- `docs/ARCHITECTURE.md` — Add `scripts/check.mjs` to §3 (Repository map) and document `npm run check` in §9 and §13.

### Out of scope
- Do NOT modify `index.html`, `index-mobile-standalone.html`, `sw.js`, `manifest.json`, `scripts/serve.mjs`, or any file in `js/` or `assets/`.
- Do NOT read `index.html` or `index-mobile-standalone.html` in full. You do not need to open `index.html` to write this script; just run `npm run check` against it.
- Do NOT add npm packages or change `version` / existing scripts (`start`, `dev`, `serve`) in `package.json`.
- Do NOT edit `docs/CURRENT_TASK.md` (leave status as `ACTIVE` until architect review).

### Technical requirements for `scripts/check.mjs`
1. Use only Node built-in modules (`node:fs`, `node:path`, `node:vm`, `node:child_process`, `node:url`). No external dependencies.
2. Resolve the repository root relative to `import.meta.url` so the script works regardless of current working directory.
3. Perform these three groups of checks:
   - **JSON syntax (`JSON.parse`):** Validate `package.json` and `manifest.json`.
   - **JS/MJS syntax (`node --check`):** Run `spawnSync(process.execPath, ['--check', filePath], { encoding: 'utf8' })` on `sw.js`, `scripts/serve.mjs`, and `scripts/check.mjs`.
   - **Inline `<script>` syntax in `index.html`:**
     - Read `index.html` as UTF-8.
     - Find all `<script ...>...</script>` tags using a case-insensitive regex.
     - Skip scripts that have a `src=` attribute.
     - Skip scripts that have a `type=` attribute whose value is neither empty, `text/javascript`, nor `application/javascript`.
     - Verify that an inline script with `id="custom-app-bundle"` was found and is non-empty (fail the check if missing).
     - Parse each inline script using `new vm.Script(code, { filename: 'index.html', lineOffset })`, where `lineOffset` is the 0-based line number in `index.html` where that script's body begins (calculated by counting `\n` characters before the body).
     - Catch any error and print the file name, approximate line number, and error message cleanly.
4. Print a concise PASS / FAIL summary line for each checked item (including how many inline scripts were checked in `index.html`).
5. Exit with code `0` if every check passes, or code `1` if any check fails.

### Acceptance criteria
- [ ] `scripts/check.mjs` exists, uses only Node built-ins, and follows `.mjs` conventions matching `scripts/serve.mjs`.
- [ ] `package.json` has `"check": "node scripts/check.mjs"` and no other unintended changes.
- [ ] Running `npm run check` succeeds with exit code `0` and reports PASS for `package.json`, `manifest.json`, `sw.js`, `scripts/serve.mjs`, `scripts/check.mjs`, and `index.html` (including `custom-app-bundle`).
- [ ] `AGENTS.md` and `docs/ARCHITECTURE.md` accurately document `npm run check`.
- [ ] No application code (`index.html`, `sw.js`, etc.) was modified.

### Verification
- [ ] Run `npm run check` and confirm exit code `0` and readable output.
- [ ] Run `git status` and confirm only allowed files were created/modified.

---

## How to use this file

1. Replace the **Active task** section with exactly one task.
2. List every file the agent may create or modify. Anything not listed is out of scope.
3. State explicit acceptance criteria and the verification steps expected.
4. Keep the task small enough to finish and verify in one pass.
5. When the task is complete, move a one-line summary to **Completed** and set the status back
   to **IDLE**.

Rules:

- One active task at a time.
- Allowed files must be concrete paths (no broad globs such as `**/*`).
- For `index.html` or `index-mobile-standalone.html`, name the **exact target functions**
  under Allowed files as grep anchors, for example:
  `` `index.html` — functions: `renderPlannerEditorHtml()`, `renderDayActionsSlotHtml()` ``.
  Agents must not read either file in full.
- Do not add dependencies unless the task explicitly says so.
- Do not change public interfaces, data shapes, or print geometry unless the task requires it.
- If the task conflicts with `docs/ARCHITECTURE.md`, stop and ask before proceeding.

---

## Active task template

```markdown
## Status: ACTIVE

**Task:** <short title>
**Last updated:** <YYYY-MM-DD>

### Goal
<What should be true when this is done? One or two sentences.>

### Context
<Relevant background, bug report, screenshots, expected behavior.>

### Allowed files
- `index.html` — functions: `<functionName()>`, `<helperName()>`; <why they must change>
- `path/to/other.ext` — <why it must change>

> For `index.html` / `index-mobile-standalone.html`, always list exact function names. They are
> the agent's grep anchors and prevent it from reading the 1–2 MB file in full.

### Out of scope
- <Files/features that must not be touched.>

### Acceptance criteria
- [ ] <Observable behavior 1>
- [ ] <Observable behavior 2>
- [ ] Existing saved drafts / imported JSON still load
- [ ] Print preview remains correct (A4 landscape, no clipping)

### Verification
- [ ] `npm start` and manual smoke test of the affected flow
- [ ] Reload restores the draft from `localStorage`
- [ ] <Any additional checks required by the task>

### Notes
<Constraints, edge cases, links, credentials availability, etc.>
```

---

## Verification baseline

This repository currently has **no** `typecheck`, `lint`, or test scripts. `package.json`
exposes only `start`, `dev`, and `serve`. All code must remain plain JavaScript — never add
TypeScript syntax to `.js` files or inline `<script>` blocks. See `docs/ARCHITECTURE.md` §13
for the manual verification checklist.

If a task adds automated checks, document the exact commands here and in `AGENTS.md`.

---

## Completed

- **2026-11-29** — Bootstrapped `AGENTS.md`, `docs/ARCHITECTURE.md`, and `docs/CURRENT_TASK.md`.
