# Project Guide for AI Assistants

## Important: Token-Saving Rules
- **NEVER read or edit generated files under `dist/`** (`dist/index.html`, `dist/index-mobile-standalone.html`) — `dist/` is gitignored and rebuilt by `scripts/build.mjs` and GitHub Actions.
- **NEVER read vendored bundles** (`js/supabase.min.js`) or binary files in `assets/fonts/`.
- **ALWAYS edit source files under `src/`**, then run `npm run build` (and `npm run check`). Run `npm run build:standalone` when testing or exporting `dist/index-mobile-standalone.html`.

## Commands
- `npm run build` — compiles `src/` + static assets → `dist/` (`dist/index.html`, `manifest.json`, `sw.js`, `assets/`, `js/`)
- `npm run build:standalone` — compiles `dist/` + `dist/index-mobile-standalone.html` (`scripts/build.mjs --standalone`)
- `npm run bump -- <X.Y.Z|patch|minor|major> [--dry-run] [--build]` — updates all 7 versioned files in one command (add `--build` to also run standalone build + check)
- `npm run check` (alias: `npm test`) — validates JSON, syntax-checks all `src/js/*.js` + scripts + `scripts/tests/*.mjs` + `sw.js`, verifies `src/` → `dist/index.html` sync, and runs headless VM runtime tests (`scripts/check.mjs`, exporting `createAppTestContext()`); pass optional filter terms (e.g. `npm run check -- cloud`) to run a subset of tests
- `npm run dev` — builds `dist/` and starts local server on port 3000 (`scripts/serve.mjs`)

## Test Suite Map (`scripts/tests/`)
- `scripts/tests/harness.mjs` — Shared VM sandbox (cached `vm.Script`, auto-cleaned timers, Web globals), DOM mocks (`createFakeElement`, `createAppTestContext`, `createUndoTestContext`, `wireAutoConfirm`, `createMockAiModal`)
- `scripts/tests/01-core-state.test.mjs` — Version bump, schema migration, validation, dossier isolation, Jalali dates, Safari compat
- `scripts/tests/02-planner-undo.test.mjs` — Mobile/desktop Undo, planner clipboard, bidi arrow navigation, cross-student copy/paste
- `scripts/tests/03-empty-units-rest.test.mjs` — Empty-unit detector & live UI sync, Rest parts & legacy Yalda migration
- `scripts/tests/04-report-themes.test.mjs` — Planner test badges, seasonal themes, report grade toggles, app-wide dark/light theme sync & print isolation
- `scripts/tests/05-cloud-sync-auth.test.mjs` — Optimistic-locked sync, keepalive, conflicts, logout fallback, SW push deep links, sign-out race guards
- `scripts/tests/06-perf-server.test.mjs` — `serve.mjs` path-traversal guard, build minifiers, isolated dark CSS & zero `:has()`, hidden-preview flush, duplicate-name cache, PDF CSS escaping & students prefetch fallback
- `scripts/tests/07-batch-pdf-share.test.mjs` — Multi-plan batch PDF export engine, Web Share, print CSS & iOS client-side PDF routing
- `scripts/tests/07-planner-ai.test.mjs` — Dedicated Humanities AI planner (`admin`/`diar` only), PII stripping, Page 4 CRUD, dynamic layout, refinement modal, NDJSON streaming, 1-click Undo
- `scripts/tests/08-offline-resilience.test.mjs` — SW navigate fallback/Lie-Fi timeouts, expired-JWT offline launch, offline multi-student stash/drain, local `offline_*` migration & JSON import

## Source File Map (`src/`)
- `src/template.html` — HTML shell, `<head>`, modals, and `/* @INJECT_STYLES */` / `/* @INJECT_DARK_STYLES */` / `/* @INJECT_COMFORT_STYLES */` / `/* @INJECT_APP_SCRIPT */` markers
- `tailwind.config.cjs` & `src/tailwind.css` — Build-time Tailwind CSS configuration and entry directives (compiled and minified into `/* @INJECT_STYLES */` by `scripts/build.mjs`)
- `src/styles/01-fonts-typography.css` — `@font-face` (Dana & Peyda) and typography weight adjustments
- `src/styles/02-a4-preview.css` — `.a4-page` (297mm×210mm) and 4-page print preview styling
- `src/styles/03a-editor-desktop.css` — Report/planner editor tables, CSS equal-height editor row stretching, cover quote/doodle & desktop UI styles
- `src/styles/03b-editor-mobile.css` — Responsive mobile/tablet media queries, PC fullscreen rules, keyboard-open layout, compact mobile Undo/copy/rest bars, and mobile header light/dark segmented toggle
- `src/styles/04-print-auth.css` — `@page` / `@media print` A4 rules and login overlay light/dark themes
- `src/styles/05-highlight-marker.css` — Theme-synced text highlight marker styling, `.hl-editable` fields, and floating marker toolbar
- `src/styles/06-editor-dark-mode.css` — Screen-only editor & in-app modals dark mode (flat styling matching light mode), injected into isolated `#editor-dark-mode-styles` and disabled when inactive
- `src/styles/07-editor-comfort-mode.css` — Screen-only eye-comfort / warm-paper mode (low-blue matte parchment surfaces & softened contrast), injected into isolated `#editor-comfort-mode-styles` and disabled when inactive
- `src/js/01-viewport-utils.js` — Mobile viewport/keyboard height, `APP_VERSION`, Persian digits, Jalali dates, `sanitizeHtml`, `showToast`, input limits
- `src/js/01b1-highlight-markup.js` — Text highlight markup (`[[hl]]...[[/hl]]`) parsing, stripping, slicing, and editor/preview HTML renderers
- `src/js/01b2-highlight-dom.js` — `contenteditable` DOM serialization, selection offset measurement/restoration, range highlight application
- `src/js/01b3-highlight-history.js` — Per-field Undo/Redo history stacks for highlightable fields and native text inputs
- `src/js/01b4-highlight-toolbar.js` — Floating marker toolbar UI/positioning, clean paste/drop/copy/cut, `Ctrl+Shift+H` & global highlight events
- `src/js/01c-jalali-dates.js` — Zero-dependency Jalali↔Gregorian converter (`jalaliToIsoDate`, `gregorianToJalali`), smart Persian timeframe end-date parser (`parseTimeframeEndDate`), and week/timeframe advancement (`incrementWeeksPassed`, `advanceJalaliTimeframe`)
- `src/js/02-subjects.js` — Subject lists (Humanities, Tajrobi, Riyazi, Tizhooshan, Maaref, Farhangian), stream configs, ordered days
- `src/js/02a-themes.js` — Day/theme palettes (`DAY_THEMES`, `AUTUMN_DAY_THEMES`, `WINTER_DAY_THEMES`, `getThemeConfig`), `createEmptyBlock`
- `src/js/02b-cover-doodles.js` — Field-specific SVG cover doodle patterns (`renderCoverDoodleLayerHtml`, `getCoverDoodleInfo`)
- `src/js/02c-empty-unit-warnings.js` — Empty/optional textbook unit detector (`EMPTY_BOOK_UNITS`, `detectEmptyPlannerUnits`, `getPlannerCellEmptyUnitWarning`) for Page 2 planner warnings
- `src/js/02e-rest-part.js` — Rest planner part presets, shared special-parts registry (`SPECIAL_PLANNER_PARTS`), segment merger (`getPlannerDaySegments`), inline SVG artwork, and A4 preview banner renderer (`renderPlannerRestPreviewBannerHtml`)
- `src/js/03a-state-migration.js` — Legacy schema migration (`CURRENT_SCHEMA_VERSION`, `MIGRATIONS`), `getInitialState`
- `src/js/03b-sample-state.js` — Sample Persian plan payload (`getSampleState`)
- `src/js/04-storage-tracking.js` — Active student tracking (`activeStudentId`, `activeStudentUpdatedAt`), `localStorage`, debounced save, dirty-flag persistence caching, conditional `flushPendingSave`, serialized keepalive sync, JWT expiry check, Lie-Fi server-unreachable circuit breaker, offline student snapshots & multi-student pending sync queue
- `src/js/04b-offline-vault.js` — IndexedDB L2 offline snapshot vault (`forootan_kia_offline_vault_v1`) for unlimited per-counselor offline student snapshots, L1/L2 async lookups, and offline readiness stats
- `src/js/05-validation-mutations.js` — `validateState`, planner row/day/nightRoutine mutations, books & video classes mutations
- `src/js/06a-layout-undo-modes.js` — UI mode state, app-wide dark/light theme sync (`isEditorDarkMode`, `toggleEditorDarkMode`, `syncAuthColorScheme`), copy/rest history back, mobile Undo routing, zoom auto-fit, horizontal scroll hints, PC fullscreen & mobile view
- `src/js/06b-state-normalize.js` — `normalizeProgressMatrix`, `normalizeState`, `sanitizeMeasuredHeightsCache`, corrupt backup recovery modal
- `src/js/06c-app-init-events.js` — `initApp`, `bindGlobalEvents` (`Ctrl+S`, `Ctrl+P`, `Ctrl+Z`, cross-tab sync, mobile back gesture)
- `src/js/07-zoom-tabs-render.js` — Zoom & pinch-to-zoom, tab switching, `renderAll`, `renderEditorPanel`
- `src/js/08a-cover-editor.js` — Page 1 Cover editor (`renderCoverEditorHtml`, quote controls, `bindCoverEditorEvents`)
- `src/js/08b-planner-clipboard.js` — Page 2 part keys, surgical card patching, copy/paste, part/day/column selection
- `src/js/08c-planner-selection-ui.js` — Planner card warning/selection visuals, input lock states, day/column/card header slot renderers
- `src/js/08d-planner-clear-undo.js` — Unified paste/clear/rest-remove/AI Undo (`undoPlannerAction`), desktop/mobile Undo & copy bars, `clearPlannerCells`, day/column clears, holiday toggle
- `src/js/08e-planner-rest-ui.js` — Rest mode UI, desktop/mobile rest controls, rest message editor, cell rest toggle/removal
- `src/js/08f-planner-ai.js` — Dedicated Humanities (`ادبیات و علوم انسانی`) AI next-week planner & Page 4 completion modal exclusively for `admin`/`diar` (PII-stripped payload, optional counselor notes toggle, dynamic layout, in-place refinement, report-only week/timeframe advancement, 1-click Undo, phone autofocus guard)
- `src/js/09a-planner-editor-render.js` — Page 2 Weekly Planner editor HTML rendering & field input handlers
- `src/js/09b-planner-editor-events.js` — Page 2 delegated click/input events, spreadsheet keyboard nav (`Tab`, bidi-aware arrows, `Ctrl+Enter`), planner settings controls
- `src/js/09c-confirm-modal.js` — Reusable confirmation modal (`showConfirmModal`, `renderModalBody`)
- `src/js/10a-student-editor.js` — Page 3 Student Dossier editor (`extraNotes`, `counselorPrivateNotes`, counters, `STUDENT_FIELD_EFFECTS`)
- `src/js/10b-report-editor.js` — Page 4 Progress Matrix, Farhangian toggle, Video Classes & General Books editor
- `src/js/11a-overflow-planner.js` — Planner content signatures, debounced `STORAGE_KEY_MEASURED_HEIGHTS` persistence, `verifiedOverflowSections`, `checkAndFixPlannerDomOverflow`
- `src/js/11b-overflow-student-report.js` — Student dossier & report page budgets, `checkAndFixStudentDomOverflow`, `checkAndFixReportDomOverflow`, `checkAndFixAllDomOverflow`
- `src/js/11c-preview-direct-patch.js` — Preview DOM caches, coalesced notes patch, `runPendingDirectOverflowChecks`, surgical direct cell patchers (`patchPlannerPreviewCellDirect`, `patchReportPreviewCellDirect`, `patchTableRowCellByIdDirect`)
- `src/js/11d-preview-render.js` — `patchPreviewPage`, throttled `requestPagePatch`, `renderPreviewPages`
- `src/js/12a-preview-cover.js` — A4 preview renderer for Page 1 Cover (navy, pink, autumn, winter, quote & doodles)
- `src/js/12b-preview-planner.js` — A4 preview renderer & row height estimation / pagination for Page 2 Weekly Planner
- `src/js/12c-preview-student.js` — A4 preview renderer & note splitting / pagination for Page 3 Student Dossier
- `src/js/13-preview-report.js` — A4 preview renderers for Report greedy pagination, Farhangian, and Video Classes
- `src/js/14a-export-import.js` — Logout/new/sample actions, JSON export/import & key sanitization
- `src/js/14b-print-pwa.js` — A4 Print engine (`handlePrintPdf` with iOS client-side PDF routing & WebKit print cleanup guards), `window.StudyPlannerApp` exports, PWA (`initPWA`)
- `src/js/14c-batch-pdf-engine.js` — Offscreen multi-plan A4 batch PDF generation engine
- `src/js/15-supabase-sync.js` — Supabase client, switchable auth storage, persisted-session offline auth fallback, conflict modal (`showSyncConflictModal` / `closeSyncConflictModal` with deferral), optimistic-locked `flushCloudSync` & offline pending queue drain
- `src/js/16-students-crud.js` — Profile load, students modal, `openStudentById`, `createNewCloudStudent`, `syncImportedJsonWithServer`, `deleteCloudStudent`
- `src/js/16b-push-notifications.js` — PWA Web Push (`VAPID_PUBLIC_KEY`), automatic opt-in pop-up (with 3-day snooze / suppress), silent re-subscription when granted, `push_subscriptions` sync, logout cleanup, notification click deep links
- `src/js/16c-students-batch-share.js` — Students modal multi-plan batch selection, single-plan iOS PDF export (`exportCurrentPlanAsPdf`) & batch PDF download/Web Share modal
- `src/js/17a-admin-counselors.js` — Admin counselors modal, `saveCurrentPlanAsStudent`, `bindCloudAndModalEvents`
- `src/js/17b-auth-bootstrap.js` — `startApplication`, `loadWorkspaceForCurrentUser`, `initAuthSystem`, bootstrap

## Data Shapes (`appState` & Supabase)
- **`appState.meta`**: `{ id, schemaVersion, updatedAt, academicYear, theme ('navy'|'pink'|'autumn'|'winter'), showCoverQuote, coverQuote, coverQuoteAuthor }`
- **`appState.student`**: `{ fullName, firstName, lastName, schoolName, exams, phone, supervisorCounselor, counselorName, fieldOfStudy, weeksPassed, timeframe, extraNotes, counselorPrivateNotes }`
- **`appState.planner`**: `{ rowCount (3–11), startDay ('sat'..), dayCount (2–14), hasNightRoutine, hiddenDays: string[], blocks: Array<{ [dayKey]: { topic, tests } }> }`
- **`appState.report`**: `{ showFarhangian, showVideoClasses, showGrade10, showGrade11, showGrade12, videoClasses: Array<{ id, subject, source, progress }>, books: Array<{ id, name, topicsCovered, notes }>, humanitiesProgress, maarefProgress, tajrobiProgress, riyaziProgress, tizhooshanProgress }`
  - Each `*Progress` matrix maps grade/section keys (`grade10`, `grade11`, `grade12`, `farhangian`, etc.) → `{ [subjectId]: { status, r1, r2, r3 } }`.
- **Supabase `students` table**: `id`, `counselor_id`, `full_name`, `field_of_study`, `weeks_passed`, `school_name`, `plan_end_date` (ISO `date` auto-parsed from `student.timeframe`), `plan_data` (full `appState` JSON), `updated_at` (used for sync conflict detection via `activeStudentUpdatedAt`).
- **Supabase `profiles` table**: `id`, `username`, `display_name`, `role` (`'admin' | 'counselor'`).
- **Supabase `push_subscriptions` & `push_notification_logs` tables**: Per-counselor Web Push device subscriptions (with RLS) and per-`(counselor, student, plan_end_date, slot)` deduplication logs (`morning` / `afternoon`).
- **Edge Functions**:
  - `POST /functions/v1/manage-counselors` (admin counselor CRUD).
  - `POST /functions/v1/generate-next-plan` (`supabase/functions/generate-next-plan/index.ts` + `humanities-expert.ts`) — dedicated Humanities-only (`ادبیات و علوم انسانی`) AI next-week planner & Page 4 completion exclusively for `admin` and `diar` (PII-free single-week input, no `students` table access, rejects non-Humanities plans and other users, with Humanities curriculum specs, `admin`/`diar` style overlays, anonymized exemplars, and quality validation/auto-repair).
  - `POST /functions/v1/send-plan-reminders` — Web Push reminder dispatcher on Supabase (invoked automatically by Supabase `pg_cron` + `pg_net` at 09:00 & 15:00 `Asia/Tehran` via `private.trigger_plan_reminders`, with optional manual trigger in `.github/workflows/plan-reminders.yml` and authenticated `{ action: 'test' }` self-test).

## Conventions & Version Bumps
- **Planner Undo**: Paste and cell/day/column clears share one pending action. `clearPlannerCells` records every changed cell and preserves per-field history; day and column clears run immediately without a confirmation modal. Undo restores both `topic` and `tests`, including highlight markup, for the entire cleared scope in one step through the desktop Undo bar or existing mobile Undo button. A clear exits copy mode while retaining the Undo action. A pending clear takes priority over mobile field history; restoring it consumes duplicate field checkpoints so earlier edits remain reachable. Further planner input, dismissing the bar, or resetting the planner clears the pending action. Clearing an already empty scope preserves the pending action. `undoPastedContent` / `getLastPastedUndoAction` remain paste-only compatibility exports; `undoPlannerAction` / `getLastPlannerUndoAction` cover both actions.
- RTL Persian UI (`dir="rtl"`, `lang="fa"`), concise English code comments (preserve `sw.js` `* نسخه:` header for `bump-version.mjs`), zero external CDN dependencies, offline-first PWA (`sw.js`, `manifest.json`).
- All `src/js/*.js` files are concatenated inside one IIFE in numeric order, while remaining individually syntax-checkable via `node --check`.
- **Version bumps**: NEVER manually read or edit the 7 versioned files — run `npm run bump -- <X.Y.Z|patch|minor|major> --build` instead (handles `package.json`, `package-lock.json`, `sw.js`, `src/template.html`, `src/js/01-viewport-utils.js`, `README.md`, and `AUTHOR.md`, then runs standalone build & check).
