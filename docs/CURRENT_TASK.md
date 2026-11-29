# CURRENT_TASK.md

> Single source of truth for the work currently authorized. Read this before touching code.
> If this file says **IDLE**, **STOP**: do not edit, create, or delete application files until an
> ACTIVE task with an explicit Allowed files list is defined.

---

## Status: IDLE

**Active task:** None

No implementation task is currently authorized. Do not edit application files, install
packages, or refactor code until this section is replaced with an active task definition.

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
- `docs/<file>.md` — sections: `## <section>`; <why it must change>
- `path/to/other.ext` — <why it must change>

> For monolithic HTML files, always name exact target functions or section anchors. They are the
> agent's grep anchors and prevent it from reading the 1–2 MB file in full.

### Standalone parity
- `index-mobile-standalone.html`: <in scope — mirror the change exactly / out of scope — no edits>.

### Out of scope
- <Files/features that must not be touched.>

### Acceptance criteria
- [ ] <Observable behavior 1>
- [ ] <Observable behavior 2>
- [ ] Existing saved drafts / imported JSON still load
- [ ] Print preview remains correct (A4 landscape, no clipping)

### Verification
- [ ] `npm run check` exits with code 0
- [ ] `npm start` and manual smoke test of the affected flow
- [ ] Reload restores the draft from `localStorage`
- [ ] <Any additional checks required by the task>

### Notes
<Constraints, edge cases, links, credentials availability, etc.>
```

## Verification baseline

`package.json` exposes `check`, `start`, `dev`, and `serve`. `npm run check` validates
`package.json`, `manifest.json`, `sw.js`, `scripts/serve.mjs`, `scripts/check.mjs`, and both
inline scripts in `index.html` (including `custom-app-bundle`). It does **not** validate
`index-mobile-standalone.html`; verify that file separately when it changes. There is still no
`typecheck`, `lint`, or automated test suite; see `docs/ARCHITECTURE.md` §13 for the manual
verification checklist.

---

## Completed

- **Task 011** — Guarded `openStudentById()` and `createNewCloudStudent()` with `flushActiveStudentBeforeReset()` (preserving `< 400 ms` pending local drafts), blocked `openStudentById()` during `isCreatingCloudStudent`, and added `confirmDiscardUnsavedRenameIfNeeded()` before discarding unsaved renames in `index.html` and `index-mobile-standalone.html`.
- **Task 012** — Unified `#btn-save-current-as-student` and `#btn-save-student-cloud` through `saveCurrentPlanAsStudent()` with empty-name guard and duplicate-name `showConfirmModal()` confirmation in `index.html` and `index-mobile-standalone.html`.
- **Task 013** — Cancelled pending save timers on cross-tab `activeStudentKey`/`dirtyKey` changes and reset/resolved `activeStudentCounselorId` cleanly in `bindGlobalEvents()` across `index.html` and `index-mobile-standalone.html`.