# Project Guide for AI Assistants

## Important: Token-Saving Rules
- **NEVER read or edit generated files under `dist/`** (`dist/index.html`, `dist/index-mobile-standalone.html`) — `dist/` is gitignored and rebuilt by `scripts/build.mjs` and GitHub Actions.
- **NEVER read vendored bundles** (`js/tailwindcss.js`, `js/supabase.min.js`) or binary files in `assets/fonts/`.
- **ALWAYS edit source files under `src/`**, then run `npm run build` (and `npm run check`). Run `npm run build:standalone` when testing or exporting `dist/index-mobile-standalone.html`.

## Commands
- `npm run build` — compiles `src/` + static assets → `dist/` (`dist/index.html`, `manifest.json`, `sw.js`, `assets/`, `js/`)
- `npm run build:standalone` — compiles `dist/` + `dist/index-mobile-standalone.html`
- `npm run check` — validates JSON, syntax-checks all `src/js/*.js` + scripts + `sw.js`, and verifies `src/` compiles cleanly (and matches `dist/index.html` if present)
- `npm run dev` — builds `dist/` and starts local server on port 3000 (`scripts/serve.mjs`)

## Source File Map (`src/`)
- `src/template.html` — HTML shell, `<head>`, Tailwind config, modals, and `/* @INJECT_STYLES */` / `/* @INJECT_APP_SCRIPT */` markers
- `src/styles/01-fonts-typography.css` — `@font-face` (Dana & Peyda) and typography weight adjustments
- `src/styles/02-a4-preview.css` — `.a4-page` (297mm×210mm) and 4-page print preview styling
- `src/styles/03-editor-mobile.css` — Report editor tables, CSS equal-height editor row stretching, responsive mobile/tablet UI, clipboard controls
- `src/styles/04-print-auth.css` — `@page` / `@media print` A4 rules and login overlay light/dark themes
- `src/styles/05-highlight-marker.css` — Theme-synced text highlight marker styling, `.hl-editable` fields, and floating marker toolbar
- `src/js/01-viewport-utils.js` — Mobile viewport/keyboard height, `APP_VERSION`, Persian digits, Jalali dates, `sanitizeHtml`, `showToast`, input limits
- `src/js/01b-text-highlight.js` — Text highlight markup (`[[hl]]...[[/hl]]`), `contenteditable` serialization/selection offsets, floating marker toolbar, `Ctrl+Shift+H` & highlight undo
- `src/js/02-subjects-themes.js` — Subject lists (Humanities, Tajrobi, Riyazi, Tizhooshan, Maaref, Farhangian), ordered days, color themes
- `src/js/02b-cover-doodles.js` — Field-specific SVG cover doodle patterns (`renderCoverDoodleLayerHtml`, `getCoverDoodleInfo`)
- `src/js/03-state-migration-sample.js` — Legacy schema migration, `getInitialState`, `getSampleState`
- `src/js/04-storage-tracking.js` — Active student tracking (`activeStudentId`, `activeStudentUpdatedAt`), `localStorage`, debounced save, dirty-flag persistence caching, conditional `flushPendingSave`, keepalive sync
- `src/js/05-validation-mutations.js` — `validateState`, planner row/day/nightRoutine mutations, books & video classes mutations
- `src/js/06-app-init-events.js` — `normalizeState`, PC fullscreen & mobile view, `initApp`, `bindGlobalEvents` (`Ctrl+S`, `Ctrl+P`, `Ctrl+Z`, cross-tab sync)
- `src/js/07-zoom-tabs-render.js` — Zoom & pinch-to-zoom, tab switching, `renderAll`, `renderEditorPanel`
- `src/js/08-cover-clipboard.js` — Page 1 Cover editor + Page 2 clipboard, multi-select, undo, holiday toggle, clear actions
- `src/js/09-planner-editor.js` — Page 2 Weekly Planner editor, spreadsheet keyboard nav (`Tab`, RTL arrows, `Ctrl+Enter`), `showConfirmModal`
- `src/js/10-student-report-editor.js` — Page 3 Student Dossier editor + Page 4 Progress Matrix & Video Classes editor
- `src/js/11-preview-overflow.js` — DOM overflow measurement & budget auto-adjustment, debounced `STORAGE_KEY_MEASURED_HEIGHTS` persistence, surgical direct cell preview patching (`patchPlannerPreviewCellDirect` / `patchReportPreviewCellDirect`) with next-rAF overflow checks, throttled `requestPagePatch`, `patchPreviewPage` / `renderPreviewPages`
- `src/js/12-preview-cover-planner-student.js` — A4 preview renderers for Cover, Weekly Planner pagination, and Student Dossier notes splitting
- `src/js/13-preview-report.js` — A4 preview renderers for Report greedy pagination, Farhangian, and Video Classes
- `src/js/14-export-print-pwa.js` — Logout/new/sample actions, JSON export/import, A4 Print engine (`handlePrintPdf`), PWA (`initPWA`)
- `src/js/15-supabase-sync.js` — Supabase client, switchable auth storage, conflict modal (`showSyncConflictModal`), `flushCloudSync`
- `src/js/16-students-crud.js` — Profile load, students modal, `openStudentById`, `createNewCloudStudent`, `syncImportedJsonWithServer`, `deleteCloudStudent`
- `src/js/17-admin-auth-init.js` — Admin counselors modal, `saveCurrentPlanAsStudent`, `bindCloudAndModalEvents`, `loadWorkspaceForCurrentUser`, `initAuthSystem`, bootstrap

## Data Shapes (`appState` & Supabase)
- **`appState.meta`**: `{ id, schemaVersion, updatedAt, academicYear, theme ('navy'|'pink'|'autumn'), showCoverDoodles, showCoverQuote, coverQuote, coverQuoteAuthor }`
- **`appState.student`**: `{ fullName, firstName, lastName, schoolName, exams, phone, supervisorCounselor, counselorName, fieldOfStudy, weeksPassed, timeframe, extraNotes }`
- **`appState.planner`**: `{ rowCount (3–11), startDay ('sat'..), dayCount (2–14), hasNightRoutine, hiddenDays: string[], blocks: Array<{ [dayKey]: { topic, tests } }> }`
- **`appState.report`**: `{ showFarhangian, showVideoClasses, videoClasses: Array<{ id, subject, source, progress }>, books: Array<{ id, name, topicsCovered, notes }>, humanitiesProgress, maarefProgress, tajrobiProgress, riyaziProgress, tizhooshanProgress }`
  - Each `*Progress` matrix maps grade/section keys (`grade10`, `grade11`, `grade12`, `farhangian`, etc.) → `{ [subjectId]: { status, r1, r2, r3 } }`.
- **Supabase `students` table**: `id`, `counselor_id`, `full_name`, `field_of_study`, `weeks_passed`, `school_name`, `plan_data` (full `appState` JSON), `updated_at` (used for sync conflict detection via `activeStudentUpdatedAt`).
- **Supabase `profiles` table**: `id`, `username`, `display_name`, `role` (`'admin' | 'counselor'`).
- **Edge Function**: `POST /functions/v1/manage-counselors` (admin counselor CRUD).

## Conventions & Version Bumps
- RTL Persian (`dir="rtl"`, `lang="fa"`), zero external CDN dependencies, offline-first PWA (`sw.js`, `manifest.json`).
- All `src/js/*.js` files are concatenated inside one IIFE in numeric order, while remaining individually syntax-checkable via `node --check`.
- When bumping versions, update: `package.json`, `package-lock.json`, `sw.js`, `src/template.html` (`#app-version-badge`), `src/js/01-viewport-utils.js` (`APP_VERSION`), `README.md`, and `AUTHOR.md`, then run `npm run build:standalone && npm run check`.
