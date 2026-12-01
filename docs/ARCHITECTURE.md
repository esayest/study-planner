# ARCHITECTURE.md — Study Planner

Architecture reference for agents working in this repository. Read this together with
`docs/CURRENT_TASK.md` before changing code.

---

## 1. What this project is

A Persian (RTL) study-planner web application for **Dr. Forootan Kia Academy**. Counselors
fill in student information and study schedules, then print or save a **4-page A4 landscape
(297mm × 210mm) booklet** as vector PDF via the browser print dialog.

Core properties:

- **Vanilla JavaScript (ES6+)** — no React/Vue/Angular, no bundler, no build step.
- **Static hosting** — the app is plain HTML/CSS/JS served as-is (GitHub Pages in production).
- **Offline-first PWA** — installable, service-worker cached, self-hosted fonts and libraries.
- **Persian/RTL** — all UI copy is Persian; layout, typography, and digit conversion are RTL-aware.
- **Cloud sync** — Supabase Auth + Postgres, with `localStorage` as the local cache/draft layer.

There is no backend code in this repository. The only server-side pieces are Supabase
(hosted) and a tiny zero-dependency Node static file server for local development.

---

## 2. Runtime topology

```text
┌──────────────────────────── Browser ────────────────────────────┐
│  index.html                                                     │
│   ├─ CSS (fonts, A4 page geometry, print rules, responsive UI)   │
│   ├─ Markup (auth overlay, header, editor panel, preview panel)  │
│   └─ Inline app bundle (all application logic)                   │
│        ├─ js/tailwindcss.js   (self-hosted Tailwind runtime)     │
│        └─ js/supabase.min.js  (Supabase JS client, UMD)          │
│                                                                  │
│  localStorage: draft, active student, dirty flag, profile cache  │
│  Service worker (sw.js): app-shell + asset cache                 │
└───────────────┬──────────────────────────────┬───────────────────┘
                │                              │
                ▼                              ▼
     Supabase Auth (email/password)     Supabase Postgres
     username → <user>@forootan.local   profiles, students
                │
                ▼
     Supabase Edge Function: manage-counselors (admin only)
```

Local development: `scripts/serve.mjs` serves the repository over HTTP on `127.0.0.1:3000`.
Production: `.github/workflows/deploy-pages.yml` publishes the repository root to GitHub Pages
on pushes to `main`.

---

## 3. Repository map

| Path | Role |
| :--- | :--- |
| `index.html` | **Main application.** ~1.1 MB single file: CSS (including ~900 KB of base64 `@font-face` blocks), markup, and the entire inline app bundle. |
| `index-mobile-standalone.html` | **Separate mobile build.** ~1.8 MB self-contained file with libraries embedded. It does **not** share code with `index.html`; changes must be mirrored deliberately. |
| `sw.js` | Service worker: pre-cache, navigation network-first, static assets cache-first + revalidate. |
| `manifest.json` | PWA manifest (name, icons, RTL, standalone display). |
| `js/tailwindcss.js` | Self-hosted Tailwind runtime used by `index.html`. Do not edit. |
| `js/supabase.min.js` | Self-hosted Supabase JS client used by `index.html`. Do not edit. |
| `scripts/serve.mjs` | Zero-dependency static server (`npm start` / `npm run dev`). |
| `scripts/check.mjs` | Zero-dependency syntax validator (`npm run check`) for JSON, JS/MJS, and inline scripts in `index.html`. |
| `assets/fonts/` | Dana, Peyda, Estedad WOFF2 source files. Currently **not** loaded at runtime: `index.html` embeds Dana/Peyda as base64 and `sw.js` does not pre-cache this folder. |
| `assets/icons/` | PWA icons and favicons. |
| `assets/*.png` | Academy logos (light/dark, transparent variants). |
| `.github/workflows/deploy-pages.yml` | GitHub Pages deployment. |
| `README.md` | User-facing Persian documentation and feature list. |
| `AUTHOR.md` | Authorship and rights document. |
| `AGENTS.md` | Agent guardrails (workflow rules and required verification). |
| `docs/ARCHITECTURE.md` | This document. |
| `docs/CURRENT_TASK.md` | The single active task and its allowed file list. |

---

## 4. `index.html` anatomy

The file is intentionally monolithic. In order:

1. **`<head>` bootstrap** — meta tags, manifest link, `js/tailwindcss.js`, `js/supabase.min.js`,
   and a small inline script that configures the Tailwind runtime via `tailwind.config`
   (`window.tailwind.config`): Dana/Peyda font families and the `academy` palette. The
   viewport-height variable (`updateAppViewportHeight()`), the mobile on-screen keyboard
   detection (`syncMobileKeyboardState()` / `ensureFocusedFieldVisible()`), and the DevTools
   keyboard-shortcut guard live at the top of `<script id="custom-app-bundle">`, not in `<head>`.
   While an editable field is focused and the visual viewport shrinks (keyboard open) on a
   mobile layout, `body.keyboard-open` hides `#app-header` and the focused field is scrolled
   into `#editor-content-panel`.
2. **CSS block** (`<style id="custom-app-styles">`) — 12 base64 `@font-face` blocks (Dana
   400–900 and Peyda 400–900, ~900 KB of the ~1.1 MB file), typography scale, A4 page geometry,
   planner table layout, editor/preview chrome, auth screen, responsive breakpoints, and
   `@media print`. `index.html` does not load from `assets/fonts/`.
3. **Markup**
   - `#auth-login-overlay` — full-screen login gate.
   - `#app-header` — branding, version badge, cloud status, new plan, JSON import/export,
     PWA install, print button, mobile editor/preview toggle.
   - `#main-app-container`
     - `#editor-panel-wrapper` — four editor tabs (`cover`, `planner`, `student`, `report`),
       active-student/sync bar, and `#editor-content-panel` (rendered dynamically).
     - `#preview-panel-wrapper` — zoom/navigation toolbar and `#pdf-pages-wrapper`
       (the live A4 preview).
   - `#students-manager-modal`, `#admin-counselors-modal`, `#toast-container`.
4. **`<script id="custom-app-bundle">`** — all application logic, wrapped in an IIFE with
   `'use strict'`. It starts with `updateAppViewportHeight()` and the DevTools `keydown` guard,
   embeds `EMBEDDED_DARK_LOGO` as a base64 PNG, and exposes a debug/test surface on
   `window.StudyPlannerApp`. Roughly in order: helpers and constants → Persian digit/date
   utilities → schema and migrations → sample data → storage → editor renderers →
   clipboard/undo/fullscreen → preview renderers → pagination and overflow correction → print
   pipeline → PWA → Supabase/auth → init.

When navigating, search for function names (section 12) rather than relying on line numbers.

---

## 5. Application state

The single source of truth is the module-scoped `appState` object. Shape:

```js
{
  meta: {
    id: "plan_<timestamp>",
    schemaVersion: 2,
    updatedAt: "ISO-8601",
    academicYear: "۱۴۰۵ - ۱۴۰۶",
    theme: "navy" | "pink"
  },
  student: {
    fullName, firstName, lastName, schoolName, exams, phone,
    supervisorCounselor, counselorName, fieldOfStudy,
    weeksPassed, timeframe, extraNotes
  },
  planner: {
    rowCount,          // number of study parts / columns (3–9)
    startDay,          // "sat" … "fri"
    dayCount,          // 2–14 days
    hasNightRoutine,   // last part becomes the night routine
    hiddenDays: [],    // holiday/hidden day keys
    blocks: [          // one per study part
      { sat: { topic, tests }, sun: {…}, …, sat_2: {…} }
    ]
  },
  report: {
    showFarhangian: true | false,
    showVideoClasses: true | false,
    videoClasses: [ { id, subject, source, progress } ],
    humanitiesProgress: { grade10, grade11, grade12, farhangian },
    tajrobiProgress:    { grade10, grade11, grade12, farhangian },
    riyaziProgress:     { grade10, grade11, grade12, farhangian },
    books: [ { id, name, topicsCovered, notes } ]
  }
}
```

Key rules:

- **Schema versioning:** `CURRENT_SCHEMA_VERSION` is `2` and the `MIGRATIONS` map contains a
  `1 → 2` migration that adds `report.showVideoClasses: false` and `report.videoClasses: []`.
  `migrateState()` upgrades older payloads; `normalizeState()` validates/normalizes and fills
  defaults. Any state shape change requires a new schema version + migration, and must keep old
  JSON imports working.
- **Field of study drives page 4:** `student.fieldOfStudy` selects the report model
  (`tajrobiProgress`, `riyaziProgress`, or `humanitiesProgress`). Subject catalogs are constants
  (`TAJROBI_SUBJECTS`, `RIYAZI_SUBJECTS`, `HUMANITIES_SUBJECTS`) and progress rows use the shared
  shape `{ status, r1, r2, r3 }`.
- **Optional Video Classes table:** `report.showVideoClasses` (default `false`) controls the
  `پیشروی کلاس‌ها و منابع` table for Tajrobi, Riyazi, and Ensani reports. Rows use
  `{ id, subject, source, progress }`, are capped at `MAX_VIDEO_CLASSES` (30), and are
  normalized/truncated with `FIELD_MAX_LENGTHS.report.videoClass*`. Toggling the editor control
  on seeds one blank row when the array is empty; toggling off preserves existing rows. With
  Farhangian off the table attaches to the bottom of the final base report page; with Farhangian
  on it starts on a new page. Overflow is split by `partitionVideoClassRows()` and
  `checkAndFixReportDomOverflow()`. When enabled, the page 4 editor selector also shows a
  `کلاس‌ها` tab; selecting it hides the grade tables and shows only this editor table.
- **Farhangian toggle default:** `report.showFarhangian` defaults to `false` for new plans and
  payloads that omit it; saved drafts with an explicit `true` keep the Farhangian table on, and
  the admin sample state sets it explicitly.
- **Planner day keys:** `sat`…`fri`, and `sat_2`…`fri_2` for days 8–14. `getOrderedDays()`
  computes the visible sequence from `startDay` + `dayCount`.
- **Theme:** `meta.theme` selects the navy or pink palette through `getThemeConfig()`.
- **Defaults:** `getInitialState()` for a blank plan; `getSampleState()` for the admin-only
  sample data button.

---

## 6. Rendering pipeline

The UI is rendered by string-template functions that write into fixed containers; there is no
virtual DOM and no reactive framework. For live field edits prefer `requestPagePatch(pageKey)`;
reserve `renderAll()` for full state replacements (load, import, reset, theme switch).

### Editor (left panel)

| Tab | Renderer |
| :--- | :--- |
| `cover` (page 1) | `renderCoverEditorHtml()` |
| `planner` (page 2) | `renderPlannerEditorHtml()` + part/day header helpers |
| `student` (page 3) | `renderStudentEditorHtml()` |
| `report` (page 4) | `renderReportEditorHtml()` → field-specific report editors |

`switchTab()` toggles the tab buttons and calls `renderEditorPanel()`.
`renderAll()` refreshes both the editor and the preview.

### Preview (right panel)

`renderPreviewPages()` builds all A4 pages into `#pdf-pages-wrapper`:

1. `renderCoverPreviewPage()` — page 1.
2. `renderPlannerPreviewPage()` — page 2; splits days into multiple pages when needed via
   `renderSinglePlannerPageHtml()`.
3. `renderStudentPreviewPage()` — page 3; notes are split at word boundaries
   (`splitTextAtWordBoundaries`) and continued onto extra pages.
4. Report preview — dispatches by field:
   - `renderTajrobiReportPreview()`
   - `renderRiyaziReportPreview()`
   - `renderHumanitiesReportPreview()`
   - `renderGeneralReportPreview()` for other fields.
   Large subject matrices are split with greedy partitioning and continuation pages.

### Incremental preview updates

Live edits call `requestPagePatch('cover' | 'planner' | 'student' | 'report')` instead of
re-rendering every page. Requests are collected in a `Set` and flushed once per frame via
`requestAnimationFrame` (16 ms `setTimeout` fallback); `patchPreviewPage(pageKey)` re-renders
only the matching `.page-*` block and re-runs that page's overflow correction. When the preview
is not visible (mobile editor view or PC editor fullscreen), the patch is deferred with
`previewIsDirty` and applied when the preview is shown again. An empty or not-yet-rendered
container falls back to `renderPreviewPages()`.

Overflow handling: `checkAndFixAllDomOverflow()` detects content that exceeds an A4 page,
triggers re-pagination, and is also run after fonts load and on resize. Row heights are measured
and cached (`STORAGE_KEY_MEASURED_HEIGHTS`) to keep the editor and preview tables aligned.

### Print / PDF

`handlePrintPdf()` is synchronous (it does not await cloud sync):

1. Calls `flushPendingSave()`, validates with `validateState()` (aborting on errors, warning on
   warnings), and temporarily sets `document.title` to `<studentName> <latinWeek>` so the PDF
   filename is suggested from the student and week.
2. Adds `body.is-printing`, forces the desktop preview layout, calls `renderPreviewPages()`,
   waits 350 ms, then runs `checkAndFixAllDomOverflow()`.
3. Calls `window.print()`; the `@media print` rules hide all chrome (`.no-print`) and output
   exactly `297mm × 210mm` pages with zero margins.
4. Cleans up on `afterprint` (plus pointer/keydown interaction detection and a safety fallback),
   restoring zoom, mobile view, and `document.title`.

Text remains selectable/searchable in the PDF because printing is pure CSS, not canvas.

---

## 7. Persistence and cloud sync

### Local storage

Keys are scoped by the authenticated Supabase user id where relevant:

| Key | Purpose |
| :--- | :--- |
| `forootan_kia_current_plan_<uid>` | Full `appState` draft (JSON). |
| `forootan_kia_active_student_<uid>` | Currently open `students.id`. |
| `forootan_kia_active_student_name_<uid>` | Original `full_name` of the opened student; detects a renamed active student. |
| `forootan_kia_dirty_cloud_<uid>` | `"1"` when local edits await cloud sync. |
| `forootan_kia_profile_<uid>` | Cached `profiles` row. |
| `forootan_kia_measured_heights_v3` | Table row-height measurement cache. |
| `forootan_kia_corrupt_backup_<timestamp>` | Emergency raw backup of unparsable JSON. |
| `forootan_auth_persist_mode` | `"local"` or `"session"` auth persistence. |
| `forootan_kia_mobile_view` | `sessionStorage`: last mobile view (`editor` / `preview`). |

Cross-tab sync: a `window` `storage` listener keeps `activeStudentId`, `activeStudentOriginalName`,
`activeStudentCounselorId`, `pendingCloudSync`, and the draft aligned across open tabs.

Write path:

- `debouncedSaveToLocalStorage()` — 400 ms debounce for local writes, 1200 ms debounce for
  cloud writes.
- `saveCurrentToLocalStorage()` — handles quota errors by pruning caches/backups and warns once.
- `loadCurrentFromLocalStorage()` — on parse failure, backs up the raw string and returns `null`.
- `flushPendingSave()` / `flushCloudSync()` — flush before switching students, printing, or
  importing JSON.
- `flushActiveStudentBeforeReset()` — used by `handleNewPlan()` / `handleLoadSample()`: clears
  debounce timers, flushes pending/in-flight cloud edits, and aborts the reset with a toast when
  saving fails or the browser is offline. A pending rename (`nameChanged`) never blocks the reset.
- **Renaming an active cloud student:** `activeStudentOriginalName` (persisted in
  `forootan_kia_active_student_name_<uid>`) stores the server `full_name` of the opened student.
  When `hasActiveStudentNameChanged()` is true, `flushCloudSync()` skips the `students` update and
  returns `{ ok: false, skipped: true, nameChanged: true }`, so the original row is never
  overwritten. `#btn-save-student-cloud` switches to `ذخیره جدید` and calls
  `createNewCloudStudent({ fromCurrentState: true })` to insert a new student (with a
  `showConfirmModal()` warning when the new name already belongs to another student of the user).

### Supabase

- Client: `initSupabaseClient()` using `SUPABASE_URL` + publishable key defined in `index.html`.
  The key is a public anon/publishable key; access control must be enforced by RLS.
- Auth: username is converted to `<username>@forootan.local`; passwords shorter than 6 chars are
  deterministically derived for legacy accounts. Session storage can be local or per-tab.
- Tables used:
  - `profiles` — `id`, `username`, `display_name`, `role` (`admin` | `counselor`).
  - `students` — `id`, `counselor_id`, `full_name`, `field_of_study`, `weeks_passed`,
    `school_name`, `plan_data` (JSONB, full `appState`), `updated_at`.
- Edge Functions:
  - `manage-counselors` — admin actions such as `list`, create, reset password, delete. Only
    admins see the counselors modal and the sample-data button.
  - `legacy-login` — legacy password fallback used by `initAuthSystem()` when the derived
    Supabase password fails; handles `429` rate limiting with a Persian retry message.
- Duplicate student names are rejected per counselor using `normalizeStudentNameKey()` paired
  with `findDuplicateStudentByName()` (an explicit `counselorId: null` searches all counselors
  for admins).
- Input limits: `FIELD_MAX_LENGTHS` is the single source of truth for field length caps;
  `truncateWithWarning()` applies them and reports truncations to the user.
- Sync status dot in `#active-student-bar` (`updateActiveStudentBarUI()`): slate gray = unsaved /
  no active cloud student / renamed active student, blinking amber (`sync-dot-saving`) = saving or
  pending sync, emerald green = synced.

Cloud functions to know: `fetchStudentsList()`, `openStudentById()`, `createNewCloudStudent()`,
`deleteCloudStudent()`, `syncImportedJsonWithServer()`, `loadWorkspaceForCurrentUser()`,
`flushCloudSync()`, `waitForInFlightCloudSync()`, `flushActiveStudentBeforeReset()`.

---

## 8. PWA and offline behavior

- `sw.js` pre-caches the app shell, libraries, icons, and manifest (`CORE_ASSETS`).
  `assets/fonts/` is not cached because fonts are currently base64-inlined in `index.html`;
  `index-mobile-standalone.html` is in `OPTIONAL_ASSETS` and its caching failure must not break
  installation.
- `manifest.json` and the CSS support `window-controls-overlay` for the desktop title bar.
- Navigation requests: network-first with cache fallback.
- Other same-origin GETs: cache-first, then background revalidation (stale-while-revalidate).
- `initPWA()` registers the worker on HTTPS/localhost and wires the install prompt.
- **Cache busting:** update `CACHE_NAME` in `sw.js` whenever cached assets change.

---

## 9. Local development and deployment

```bash
npm run check      # node scripts/check.mjs
npm start          # node scripts/serve.mjs --port 3000
npm run dev        # same
npm run serve      # default port 3000
```

- `npm run check` validates `package.json` and `manifest.json` with `JSON.parse`, runs
  `node --check` on `sw.js`, `scripts/serve.mjs`, and `scripts/check.mjs`, and compiles every
  inline script in `index.html` with `node:vm` (including `custom-app-bundle`). It exits `0` on
  success and `1` on failure.
- `package.json` sets `"type": "module"`, so `sw.js` must stay strict-mode/ESM-clean (no
  CommonJS syntax) for the `node --check sw.js` step inside `npm run check` to pass.
- Server binds `127.0.0.1` by default (`HOST` env var to override), supports `--port`/`PORT`,
  serves only GET/HEAD, blocks dotfiles and path traversal, and sends `Cache-Control: no-cache`.
- There are **no dependencies** and no `node_modules` requirement.
- Deployment: push to `main`; the workflow uploads the repository root to GitHub Pages.
  Only changes under the workflow's `paths` filter trigger a deploy (`index.html`,
  `manifest.json`, `sw.js`, `assets/**`, `js/**`, the workflow itself). Note that `docs/`,
  `scripts/`, and `index-mobile-standalone.html` are **not** in that filter.

---

## 10. Mobile standalone variant

`index-mobile-standalone.html` is an independent, fully bundled build (Tailwind and Supabase are
embedded, not loaded from `js/`). It has its own copy of the app logic and its own `APP_VERSION`.
It is not generated from `index.html` by any build step in this repository. Treat changes to
shared behavior as two separate edits, and verify both files if the task requires parity.

Its inline `<script id="custom-app-bundle">` mirrors `index.html` closely, including Supabase
sync, row-position-preserving `setPlannerStartDay()` (changing `startDay` rotates only the day
labels, keeps every `planner.blocks` study part in its existing row position across all 14 day
slots, and leaves `planner.hiddenDays` untouched), `flushActiveStudentBeforeReset()`, and the
optional video classes report table (`showVideoClasses`, `videoClasses`, editor toggle, and the
Page 4/Page 5 preview renderers).
**`npm run check` validates `index.html` only — not
`index-mobile-standalone.html`** — so standalone edits need a separate syntax check and an exact
diff against `index.html`.

---

## 11. Invariants and conventions

1. **No framework, no build step, no new dependencies** unless the task explicitly allows it.
2. **No external CDNs.** Fonts and libraries are self-hosted for offline use.
3. **Preserve print fidelity.** Any layout change must keep A4 landscape geometry, zero print
   margins, fixed table layout, and vector text. Test with the browser print preview.
4. **Preserve RTL and Persian typography.** Use existing digit/date helpers
   (`toPersianDigits`, `toLatinDigits`, `formatJalaliDate`) rather than ad-hoc conversion.
5. **Preserve backward compatibility.** Old saved drafts and imported JSON must continue to load;
   extend `MIGRATIONS` instead of breaking shapes.
6. **Escape user content.** Dynamic HTML uses `sanitizeHtml()`; keep that discipline.
7. **Keep version strings in sync** when releasing: `package.json` `version`,
   `package-lock.json` `version`, `APP_VERSION` in both HTML files, the static
   `#app-version-badge` text, `CACHE_NAME` in `sw.js`, and the README version badge.
8. **Do not edit vendored files** (`js/tailwindcss.js`, `js/supabase.min.js`).
9. **Do not add secrets.** Only the Supabase publishable key belongs in client code; service-role
   keys must never appear in the repository.
10. **Match existing patterns.** Functions are small, names are descriptive, UI strings are
    Persian, and rendering stays template-string based.
11. **Respect field limits.** Use `FIELD_MAX_LENGTHS` and `truncateWithWarning()` for form
    inputs instead of ad-hoc slicing.
12. **Keep the "Anti-Chunky" typography rule.** CSS forces `.font-black` and `.font-extrabold`
    to `700 !important`.

---

## 12. Function map (quick navigation)

`index.html` (~1.1 MB) and `index-mobile-standalone.html` (~1.8 MB) are too large to read in
full. Use this map to grep for a function name, then read a small line range around the match.
See `AGENTS.md` → **Large File Protocol**.

| Area | Key functions |
| :--- | :--- |
| Init / API | `initApp()`, `bindGlobalEvents()`, `startApplication()`, `renderAll()`, `window.StudyPlannerApp` |
| State | `getInitialState()`, `normalizeState()`, `migrateState()`, `getSampleState()`, `validateState()` |
| Editor | `switchTab()`, `renderEditorPanel()`, `renderCoverEditorHtml()`, `renderPlannerEditorHtml()`, `renderStudentEditorHtml()`, `renderReportEditorHtml()`, `setPlannerRowCount()`, `setPlannerDayCount()`, `setPlannerStartDay()`, `setPlannerNightRoutine()`, `toggleDayVisibility()` |
| Preview | `renderPreviewPages()`, `requestPagePatch()`, `patchPreviewPage()`, `renderCoverPreviewPage()`, `renderPlannerPreviewPage()`, `renderSinglePlannerPageHtml()`, `renderStudentPreviewPage()`, `renderTajrobiReportPreview()`, `renderRiyaziReportPreview()`, `renderHumanitiesReportPreview()` |
| Video classes report | `renderReportVideoClassesToggleHtml()`, `renderVideoClassesEditorHtml()`, `createEmptyVideoClass()`, `addVideoClassToReport()`, `removeVideoClassFromReport()`, `renderVideoClassesTableHtml()`, `renderVideoClassesPreviewPageHtml()`, `buildStreamReportPagesWithVideoClasses()`, `partitionVideoClassRows()`, `estimateVideoClassesTableHeight()` |
| Pagination | `splitTextAtWordBoundaries()`, `checkAndFixAllDomOverflow()`, `checkAndFixReportDomOverflow()`, `partitionVideoClassRows()`, greedy partition helpers |
| Print | `handlePrintPdf()` |
| Storage | `saveCurrentToLocalStorage()`, `loadCurrentFromLocalStorage()`, `debouncedSaveToLocalStorage()`, `flushPendingSave()`, `flushCloudSync()`, `waitForInFlightCloudSync()`, `flushActiveStudentBeforeReset()` |
| Import/export & reset | `handleImportJson()`, `handleExportJson()`, `handleNewPlan()`, `handleLoadSample()` |
| Auth/cloud | `initSupabaseClient()`, `initAuthSystem()`, `loadWorkspaceForCurrentUser()`, `fetchStudentsList()`, `openStudentById()`, `createNewCloudStudent()`, `deleteCloudStudent()`, `callManageCounselors()`, `normalizeStudentNameKey()`, `findDuplicateStudentByName()`, `updateActiveStudentBarUI()` |
| PWA | `initPWA()` |
| UI helpers | `showToast()`, `showConfirmModal()`, `sanitizeHtml()`, `toPersianDigits()`, `setZoom()` |

`renderStreamReportSetupHtml()` builds the page 4 grade selector for all three streams and adds
the optional `کلاس‌ها` tab when video classes are enabled.

---

## 13. Verification: current reality

`package.json` defines `check`, `start`, `dev`, and `serve`. `npm run check` is a
zero-dependency syntax validator; there is still **no** `typecheck`, `lint`, or test suite, and
no TypeScript, ESLint, or test-runner configuration. Do not invent or install tooling unless
the active task explicitly authorizes it.

`AGENTS.md` intentionally does **not** require `npm run typecheck`, `npm run lint`, or test
commands, because they do not exist. Never add TypeScript syntax (annotations, `interface`,
`type`, `as`, generics) to these vanilla JavaScript files; the browser will fail to parse the
inline bundle and the entire app will stop working.

Minimum verification for any change:

1. `npm run check` and confirm exit code `0`.
2. `npm start` and open `http://localhost:3000`.
3. Log in (or verify the auth gate still renders if credentials are unavailable).
4. Exercise the affected editor tab(s) and confirm the live preview updates.
5. On a phone-sized viewport, focus an editor field and open the keyboard; the navy header must
   collapse and the focused field must stay fully visible above the keyboard. Close the keyboard
   and confirm the header returns.
6. Check print preview at A4 landscape; confirm no clipped/overflowing pages and hidden chrome.
7. Reload and confirm the draft restores from `localStorage`.
8. If cloud code changed, verify save/open/switch flows and the sync-status dot.
9. If the service worker changed, bump `CACHE_NAME` and verify offline reload.
10. Run `node --check scripts/serve.mjs` and `node --check sw.js` for standalone syntax checks.

If a task introduces a typecheck/lint/test command, update this section and `AGENTS.md`.
