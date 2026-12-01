# CURRENT_TASK.md

> Single source of truth for the work currently authorized. Read this before touching code.
> If this file says **IDLE**, **STOP**: do not edit, create, or delete application files until an
> ACTIVE task with an explicit Allowed files list is defined.

---

# CURRENT_TASK.md

> Single source of truth for the work currently authorized. Read this before touching code.
> If this file says **IDLE**, **STOP**: do not edit, create, or delete application files until an
> ACTIVE task with an explicit Allowed files list is defined.

---

## Status: IDLE

**Last updated:** 2026-12-01

Task 027 completed. No active task. Do not edit application files until a new task with an
explicit Allowed files list is authorized.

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

## Completed

- **Task 018** — Updated `setPlannerStartDay()` in `index.html` and `index-mobile-standalone.html` (plus `docs/ARCHITECTURE.md` §10) so changing the planner starting day rotates only the day labels while keeping study parts (`planner.blocks`) in their existing row positions and leaving `planner.hiddenDays` unchanged.
- **Task 019** — Added the optional `جدول پیشروی کلاس‌ها` progress table (`report.showVideoClasses`, `report.videoClasses`, schema v2 migration) to the Tajrobi, Riyazi, and Ensani report editors and PDF previews in `index.html` and `index-mobile-standalone.html`, including add/edit/delete rows, field limits, `sanitizeHtml()`, Page 4 attachment when Farhangian is off, Page 5+ overflow splitting when it is on, `CACHE_NAME` bump, and `docs/ARCHITECTURE.md` updates.
- **Task 020** — Fixed the mobile on-screen keyboard covering the editor in `index.html` and the regenerated `index-mobile-standalone.html`: `updateAppViewportHeight()` now detects the keyboard via `visualViewport`, toggles `body.keyboard-open` to collapse the navy `#app-header` (preserving the top safe area), and re-scrolls the focused field inside `#editor-content-panel`; `CACHE_NAME` bumped and `docs/ARCHITECTURE.md` §4/§13 updated.
- **Task 021** — Released v1.1.36: updated `package.json`, `package-lock.json`, `README.md`, `AUTHOR.md`, `APP_VERSION`/`#app-version-badge` in `index.html`, regenerated `index-mobile-standalone.html`, and set `CACHE_NAME` to `study-planner-pwa-v1.1.36`; committed and pushed to `origin/main`.
- **Task 022** — Removed the amber `اسکرول افقی جدول` hint pill from `renderStreamReportSetupHtml()` in `index.html` (shared by the Tajrobi, Riyazi, and Ensani report setups), regenerated `index-mobile-standalone.html`, and bumped `CACHE_NAME` to `study-planner-pwa-v1.1.37`; the planner's `اسکرول افقی پارت‌ها` pill is unchanged.
- **Task 023** — Released v1.1.37: updated `package.json`, `package-lock.json`, `README.md`, `AUTHOR.md`, `APP_VERSION`/`#app-version-badge` in `index.html`, regenerated `index-mobile-standalone.html`, and kept `CACHE_NAME` at `study-planner-pwa-v1.1.37`; committed and pushed the release together with the Task 022 pill removal to `origin/main`.
- **Task 024** — Added the conditional `کلاس‌ها` tab to the page 4 report table selector in `index.html` and `index-mobile-standalone.html`: it appears only while `report.showVideoClasses` is on, hides the grade / `همه` tables when selected, and falls back to `grade10` when the toggle is turned off; `docs/ARCHITECTURE.md` updated and `CACHE_NAME` bumped to `study-planner-pwa-v1.1.38`.
- **Task 025** — Moved the conditional `کلاس‌ها` tab immediately before `همه` in `renderStreamReportSetupHtml()` in `index.html` and `index-mobile-standalone.html`; behavior is unchanged and `CACHE_NAME` was bumped to `study-planner-pwa-v1.1.39`.
- **Task 026** — Changed `getInitialState().report.showFarhangian` to `false` in `index.html` and `index-mobile-standalone.html` so new plans start with the Farhangian table off; drafts with an explicit `true` and the admin sample remain unchanged, `docs/ARCHITECTURE.md` updated, and `CACHE_NAME` bumped to `study-planner-pwa-v1.1.40`.
- **Task 027** — Released v1.1.41: updated `package.json`, `package-lock.json`, `README.md`, `AUTHOR.md`, `APP_VERSION`/`#app-version-badge` in both HTML files, and the `sw.js` header/`CACHE_NAME`; committed the release together with the Task 024–026 changes and pushed to `origin/main`.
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

- **Task 018** — Updated `setPlannerStartDay()` in `index.html` and `index-mobile-standalone.html` (plus `docs/ARCHITECTURE.md` §10) so changing the planner starting day rotates only the day labels while keeping study parts (`planner.blocks`) in their existing row positions and leaving `planner.hiddenDays` unchanged.
- **Task 019** — Added the optional `جدول پیشروی کلاس‌ها` progress table (`report.showVideoClasses`, `report.videoClasses`, schema v2 migration) to the Tajrobi, Riyazi, and Ensani report editors and PDF previews in `index.html` and `index-mobile-standalone.html`, including add/edit/delete rows, field limits, `sanitizeHtml()`, Page 4 attachment when Farhangian is off, Page 5+ overflow splitting when it is on, `CACHE_NAME` bump, and `docs/ARCHITECTURE.md` updates.