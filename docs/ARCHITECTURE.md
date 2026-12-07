# ARCHITECTURE.md — Study Planner

Architecture reference for agents working in this repository. Read this together with
`docs/CURRENT_TASK.md` before changing code.

**Current release:** `2.0.0` · **Schema:** `5` · **Service-worker cache:**
`study-planner-pwa-v2.0.0`.

---

## 1. What this project is

A Persian (RTL) study-planner web application for **Dr. Forootan Kia Academy**. Counselors fill
in student information and study schedules, then print or save a **4-page A4 landscape
(297mm × 210mm) booklet** as vector PDF via the browser print dialog. Content that exceeds a
base page is continued onto automatically generated continuation pages.

Core properties:

- **Vanilla JavaScript (ES6+)** — no React/Vue/Angular, no bundler, no build step in the
  browser.
- **Static hosting** — plain HTML/CSS/JS served as-is (GitHub Pages in production).
- **Offline-first PWA** — installable, service-worker cached, self-hosted fonts and libraries.
- **Persian/RTL** — all UI copy is Persian; layout, typography, and digit conversion are
  RTL-aware.
- **Cloud sync** — Supabase Auth + Postgres, with `localStorage` as the local cache/draft layer.

There is no backend code in this repository. The only server-side pieces are Supabase (hosted)
and a tiny zero-dependency Node static file server for local development. A Node helper
(`build-standalone.mjs`) generates the mobile single-file build, but the web app itself has no
build step.

---

## 2. Runtime topology

```text
┌──────────────────────────── Browser ────────────────────────────┐
│  index.html                                                     │
│   ├─ CSS (8 @font-face rules, A4 geometry, print rules, responsive) │
│   ├─ Markup (auth overlay, header, editor panel, preview panel)  │
│   └─ Inline app bundle (all application logic)                   │
│        ├─ js/tailwindcss.js   (self-hosted Tailwind runtime)     │
│        └─ js/supabase.min.js  (Supabase JS client, UMD)          │
│                                                                  │
│  localStorage: draft, active student, dirty flag, profile cache  │
│  sessionStorage: auth persistence mode, last mobile view         │
│  Service worker (sw.js): app-shell + asset cache                 │
└───────────────┬──────────────────────────────┬───────────────────┘
                │                              │
                ▼                              ▼
     Supabase Auth (email/password)     Supabase Postgres
     username → <user>@forootan.local   profiles, students, student_progress
                │
                ▼
     Supabase Edge Functions: manage-counselors (admin), manage-student-accounts (counselor/admin), legacy-login
```

Local development: `scripts/serve.mjs` serves the repository over HTTP on `127.0.0.1:3000`.
Production: `.github/workflows/deploy-pages.yml` publishes the repository root to GitHub Pages
on pushes to `main`.

Optional build-time helper: `node build-standalone.mjs` reads `index.html` and writes
`index-mobile-standalone.html` with the libraries, icons, and mobile WebView hardening embedded.
It is not run by npm scripts or CI.

---

## 3. Repository map

| Path | Role |
| :--- | :--- |
| `index.html` | **Main application.** ~813,700 bytes / ~17,845 lines: CSS (8 `@font-face` rules loading
   `assets/fonts/*.woff2` instead of base64 payloads), markup, and the entire inline app bundle. |
| `index-mobile-standalone.html` | **Generated mobile build.** ~2,274,900 bytes / ~17,952 lines, self-contained with
   Tailwind/Supabase/icons/fonts/logos/cover embedded from `assets/`. Produced from `index.html` by
   `build-standalone.mjs`; checked in and not regenerated automatically. |
| `build-standalone.mjs` | Zero-dependency Node generator for the mobile build (inline libraries/icons,
   re-inline `assets/fonts/*.woff2`, the light/dark logos, and `cover-autumn-bg.jpg` into base64,
   remove manifest link, mobile hardening, bundle syntax check). |
| `sw.js` | Service worker: pre-cache (`CORE_ASSETS` includes the 8 fonts, light/dark logos, and
   autumn cover painting; `OPTIONAL_ASSETS` is empty), navigation network-first, static assets
   cache-first + revalidate. |
| `manifest.json` | PWA manifest (name, icons, RTL, standalone display, theme color). |
| `js/tailwindcss.js` | Self-hosted Tailwind runtime used by `index.html`. Do not edit. |
| `js/supabase.min.js` | Self-hosted Supabase JS client used by `index.html`. Do not edit. |
| `scripts/serve.mjs` | Zero-dependency static server (`npm start` / `npm run dev` / `npm run serve`). |
| `scripts/check.mjs` | Zero-dependency syntax validator (`npm run check`) for JSON, JS/MJS, and inline scripts in `index.html`. |
| `assets/fonts/` | Dana, Peyda, Estedad WOFF2 source files. Loaded at runtime by `index.html`'s `@font-face`
   rules (Dana/Peyda regular→bold weights); `sw.js` pre-caches the 8 used faces plus
   `academy-logo-dark-transparent.png`, `academy-logo-transparent.png`, and `cover-autumn-bg.jpg`. Estedad and italic Dana faces remain unused/uncached. |
| `assets/icons/` | PWA icons and favicons. |
| `assets/*.png`, `assets/*.jpg` | Academy logos (light/dark, transparent variants), app icon, and `cover-autumn-bg.jpg` cover background painting. |
| `.github/workflows/deploy-pages.yml` | GitHub Pages deployment. |
| `package.json` / `package-lock.json` | Name, version, ESM mode, and the four local scripts; no dependencies. |
| `README.md` | User-facing Persian documentation and feature list. |
| `AUTHOR.md` | Authorship and rights document. |
| `AGENTS.md` | Agent guardrails (workflow rules and required verification). |
| `docs/ARCHITECTURE.md` | This document. |
| `docs/CURRENT_TASK.md` | The single active task and its allowed file list, plus completed-task history. |
| `LICENSE` | MIT license. |

---

## 4. `index.html` anatomy

The file is intentionally monolithic. In order:

1. **`<head>` bootstrap** — meta tags (including `interactive-widget=resizes-content`), manifest
   link, `js/tailwindcss.js`, `js/supabase.min.js`, and a small inline script that configures the
   Tailwind runtime via `tailwind.config` (`window.tailwind.config`): Dana/Peyda font families and
   the `academy` palette. The viewport-height/offset variables (`--app-height`, `--app-offset-top`
   via `updateAppViewportHeight()`), the mobile on-screen keyboard detection
   (`syncMobileKeyboardState()` / `ensureFocusedFieldVisible()`), and the DevTools
   keyboard-shortcut guard live at the top of `<script id="custom-app-bundle">`, not in `<head>`.
   While an editable field is focused and the visual viewport shrinks by more than 120 px on a
   mobile layout, `body.keyboard-open` hides `#app-header` and the floating `#mobile-view-toggle-bar`,
   compacts `#auth-login-overlay` / modals (with mobile `backdrop-filter` disabled on
   full-screen/fixed overlays), and scrolls the focused field into view inside `#editor-scroll-body`
   (or `#editor-content-panel`), `#auth-login-overlay`, or modal lists.
   Mobile layout is `innerWidth < 1024` (`isMobileLayout()`); `maxMobileViewportHeight` resets on
   orientation or large width changes, and stray root scroll is reset on mobile.
2. **CSS block** (`<style id="custom-app-styles">`) — **8** `@font-face` rules that load Dana
   400/500/600/700 and Peyda 400/500/600/700 from `assets/fonts/*.woff2` (~69 KB style block;
   the fonts are files, not payloads), typography scale, A4 page geometry, planner table layout,
   editor/preview chrome, auth screen (`#auth-login-overlay` dark/light theming via `--auth-*` CSS
   custom properties shared by `@media (prefers-color-scheme: light)` and `.auth-light`),
   responsive breakpoints, and `@media print`.
   The A4 page is `297mm × 210mm`; `@page` is `A4 landscape` with `margin: 0`.
3. **Markup**
   - `#auth-login-overlay` — full-screen login gate.
   - `#app-header` — branding, version badge, mobile New Plan button (`#btn-mobile-new-plan`,
     `lg:hidden`, placed to the right of print in RTL), print button, desktop
     `#header-secondary-actions` (admin counselors, new plan, admin sample data, JSON
     import/export, PWA install), and (below `lg`) the `#mobile-header-menu-wrapper` overflow menu
     (`⋯`).
   - `#main-app-container`
     - `#student-portal-view` — role-branched (`body.role-student`) mobile-first Student Portal
       showing the active weekly summary, `برنامه روزانه` day selector + study-part cards,
       `نکات و منابع` read-only notes/books/video-classes/stream matrices, and switchable
       `برگه رسمی / PDF` access (`#btn-student-back-portal` inside `#preview-toolbar`).
     - `#editor-panel-wrapper` — four editor tabs (`#editor-nav-tabs` with compact mobile labels
       below `sm`), editor fullscreen control, and `#editor-scroll-body` (`display: contents` on
       `>= 1024px`, single vertical scroll container on `< 1024px`) wrapping `#active-student-bar`
       and `#editor-content-panel` (rendered dynamically).
     - `#preview-panel-wrapper` — zoom toolbar (`#preview-toolbar`: zoom in/out, percentage,
       auto-fit, plus mobile `#btn-preview-back-editor` below `lg` to combine navigation and zoom
       into one bottom pill) and `#pdf-pages-wrapper` (the live A4 preview).
     - `#mobile-view-toggle-bar` (`lg:hidden`) — floating bottom switcher pill (`ویرایش` /
       `پیش‌نمایش PDF`) shown in mobile editor mode (`body.mobile-view-editor`) and hidden in
       mobile preview mode (`body.mobile-view-preview`).
   - `#students-manager-modal` — cloud-facing student list, search, filter, create/save/delete, and per-student account status/trigger.
   - `#admin-counselors-modal` — admin-only counselor management.
   - `#student-account-modal` — counselor/admin modal to create, copy, reset, or revoke a student's login credentials via `manage-student-accounts`.
   - `#counselor-progress-modal` — counselor/admin modal showing the active student's weekly/daily completion, test counts, study minutes, and notes from `student_progress`, plus a weekly progress reset action.
   - `#toast-container`.
4. **`<script id="custom-app-bundle">`** — all application logic, wrapped in an IIFE with
   `'use strict'`. It starts with the viewport helpers and the DevTools `keydown` guard,
   references `DARK_LOGO_SRC` / `LIGHT_LOGO_SRC` / `AUTUMN_COVER_BG_SRC` (inlined as base64 in
   `index-mobile-standalone.html`), and exposes a debug/test surface on
   `window.StudyPlannerApp` (`getState`, `setState`, `renderAll`, `validateState`,
   `normalizeState`, `migrateState`, `fieldMaxLengths`, `patchPreviewPage`, `switchTab`,
   `flushPendingSave`, storage/overflow helpers, and the schema version). Roughly in order:
   helpers and constants → layout/viewport → Persian digit/date utilities → schema and
   migrations → sample data → storage → editor renderers → clipboard/undo/fullscreen →
   preview renderers → pagination and overflow correction → print pipeline → PWA →
   Supabase/auth → init.

When navigating, search for function names (section 12) rather than relying on line numbers.

---

## 5. Application state

The single source of truth is the module-scoped `appState` object. Shape:

```js
{
  meta: {
    id: "plan_<timestamp>",
    schemaVersion: 5,
    updatedAt: "ISO-8601",
    academicYear: getDefaultAcademicYear(), // e.g. "۱۴۰۵ - ۱۴۰۶"
    theme: "navy" | "pink" | "autumn"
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
    maarefProgress:     { grade10, grade11, grade12, farhangian },
    tajrobiProgress:    { grade10, grade11, grade12, farhangian },
    riyaziProgress:     { grade10, grade11, grade12, farhangian },
    tizhooshanProgress: { tahsili, tahlili },
    books: [ { id, name, topicsCovered, notes } ]
  }
}
```

Key rules:

- **Schema versioning:** `CURRENT_SCHEMA_VERSION` is `5`. `MIGRATIONS` contains a `0 → 1`
  normalization step (legacy student names, hidden days, Persian/legacy subject keys), a
  `1 → 2` step that adds `report.showVideoClasses: false` and `report.videoClasses: []`, a
  `2 → 3` step that adds `report.tizhooshanProgress`, a `3 → 4` step that splits legacy
  `tizhooshanProgress.main` into `tahsili` and `tahlili`, and a `4 → 5` step that adds
  `report.maarefProgress`.
  `migrateState()` clones legacy (`version < CURRENT_SCHEMA_VERSION`) payloads once via
  `clonePlainData()` (`structuredClone` with JSON fallback) before running `MIGRATIONS` hops;
  `normalizeState()` validates/normalizes and fills defaults. Any state shape change requires a
  new schema version + migration, and must keep old JSON imports working.
- **Field of study drives page 4:** `student.fieldOfStudy` selects the report model
  (`tajrobiProgress`, `riyaziProgress`, `humanitiesProgress`, `maarefProgress`, or
  `tizhooshanProgress`). Subject catalogs are constants (`TAJROBI_SUBJECTS`, `RIYAZI_SUBJECTS`,
  `HUMANITIES_SUBJECTS`, `MAAREF_SUBJECTS`, `TIZHOOSHAN_SUBJECTS`) and progress rows use the
  shared shape `{ status, r1, r2, r3 }` (`PROGRESS_ROW_FIELDS`). Maaref (`علوم و معارف اسلامی`)
  renders 14 subjects per grade (`grade10`, `grade11`, `grade12`), supports the Farhangian
  table/toggle (`farhangian`) and optional video-classes table (with placeholder `مثال: علوم و فنون`).
  Tizhooshan (`تیزهوشان`) renders two tables — «استعداد تحصیلی» (8 subjects, `tahsili`) and
  «استعداد تحلیلی» (4 هوش subjects, `tahlili`) — with no Farhangian table or toggle
  (`isFarhangianEnabled()` always returns `false` for Tizhooshan) while supporting the optional
  video-classes table (with placeholder `مثال: ریاضی نهم`). Other fields fall back to
  `renderGeneralReportEditorHtml()` / `renderGeneralReportPreview()`.
- **Optional Video Classes table:** `report.showVideoClasses` (default `false`) controls the
  `پیشروی کلاس‌ها و منابع` table for Tajrobi, Riyazi, Ensani, Maaref, and Tizhooshan reports. Rows use
  `{ id, subject, source, progress }`, are capped at `MAX_VIDEO_CLASSES` (30), and are
  normalized/truncated with `FIELD_MAX_LENGTHS.report.videoClass*` (120 / 180 / 600). Toggling
  the editor control on seeds one blank row when the array is empty; toggling off preserves
  existing rows and resets a selected `classes` tab to `grade10`. When enabled, the page 4
  editor selector shows a `کلاس‌ها` tab immediately before `همه`; selecting it hides the grade
  tables and shows only this editor table. In preview, the table tries to attach to the bottom
  of the final base report page when Farhangian is off and space permits; otherwise it starts
  on a new page. Overflow is split by `partitionVideoClassRows()` and
  `checkAndFixReportDomOverflow()`, and rendered by `renderVideoClassesPreviewPageHtml()`.
- **Farhangian toggle default:** `report.showFarhangian` defaults to `false` for new plans;
  normalization honors an explicit `showFarhangian` (or legacy `hasFarhangian`) and otherwise
  uses that default. Saved drafts with `true` keep the Farhangian table on, and the admin sample
  state sets it explicitly. `isFarhangianEnabled()` treats only an explicit `false` as off.
- **Planner day keys:** `sat`…`fri`, and `sat_2`…`fri_2` for days 8–14
  (`ALL_PLANNER_DAY_KEYS`). `getOrderedDays()` computes the visible sequence from `startDay` +
  `dayCount`. `setPlannerStartDay()` rotates only the day labels: it keeps each study part's
  cell in its existing row position across the 14 day slots, leaves `planner.hiddenDays`
  untouched, and clears measured-height caches/budgets.
- **Theme:** `meta.theme` selects the `navy`, `pink`, or `autumn` palette through
  `normalizeThemeName()` and `getThemeConfig()`, with `getDayTheme(d, themeName)` applying
  `AUTUMN_DAY_THEMES` on page 2 when `autumn` is active.
- **Defaults:** `getInitialState()` for a blank plan; `getSampleState()` for the admin-only
  sample data button.
- **Field limits:** `FIELD_MAX_LENGTHS` is the single source of truth for caps;
  `truncateWithWarning()` reports truncations. Some report fields are deliberately `Infinity`
  (book name/topics/notes and progress cells); do not assume every field has a cap.
- **JSON import hardening:** `handleImportJson()` enforces a 2 MB file / 2,000,000-character
  limit, strips `__proto__` / `constructor` / `prototype` keys during `JSON.parse`, unwraps
  array/legacy payloads with `extractImportPayload()`, and normalizes through
  `normalizeState()`.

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
| `report` (page 4) | `renderReportEditorHtml()` → `renderStreamReportEditorHtml(streamKey)` (via `REPORT_STREAM_CONFIGS`: `tajrobi`, `riyazi`, `humanities`, `maaref`, `tizhooshan`) or `renderGeneralReportEditorHtml()` |

`switchTab()` toggles the tab buttons and calls `renderEditorPanel()`. `renderAll()` refreshes
both the editor and the preview. The report tab is built around a compact `report-setup-bar`:
grade/view tabs (`دهم`, `یازدهم`, `دوازدهم`, optional `فرهنگیان`, optional `کلاس‌ها`, `همه` for
the four high-school streams; `استعداد تحصیلی`, `استعداد تحلیلی`, optional `کلاس‌ها`, `همه`
for Tizhooshan) plus the Farhangian (omitted for Tizhooshan) and video-classes toggles.
`renderStreamReportSetupHtml()` is shared by the stream editors and decides whether the
`فرهنگیان`, `کلاس‌ها`, and `همه` tabs are present.

### Preview (right panel)

`renderPreviewPages()` builds all A4 pages into `#pdf-pages-wrapper`:

1. `renderCoverPreviewPage()` — page 1.
2. `renderPlannerPreviewPage()` — page 2; splits days into multiple pages when needed via
   `partitionPlannerDays()` / `renderSinglePlannerPageHtml()`.
3. `renderStudentPreviewPage()` — page 3; notes are split at word boundaries
   (`splitTextAtWordBoundaries`) and continued onto extra pages.
4. Report preview — `renderReportPreviewPage()` dispatches via `getActiveStreamKey(state)`:
   - `renderStreamReportPreview(streamKey, state)` for all five `REPORT_STREAM_CONFIGS` streams
     (`tizhooshan`, `maaref`, `humanities`, `tajrobi`, `riyazi`), rendering tables via
     `renderStreamTable1Html()` / `renderStreamGradeSection()` and optional Farhangian tables via
     `renderStreamFarhangianTableHtml()`.
   - `renderGeneralReportPreview()` for other fields.
   Large subject matrices are split with greedy partitioning and continuation pages;
   `buildStreamReportPagesWithVideoClasses()` adds the optional video-classes table/pages.

### Incremental preview updates

Live edits call `requestPagePatch('cover' | 'planner' | 'student' | 'report')` instead of
re-rendering every page (for tab 3 student fields, `bindStudentEditorEvents()` consults
`STUDENT_FIELD_EFFECTS` so each field resets budgets and requests patches only for the preview
sections where it appears). Requests are collected in a `Set` and flushed once per frame via
`requestAnimationFrame` (16 ms `setTimeout` fallback); `patchPreviewPage(pageKey)` re-renders
only the matching `.page-*` block (`.page-cover`, `.page-planner`, `.page-student`,
`.page-report`) and re-runs the relevant overflow correction (planner, student, or report; the
cover has none). When the preview is not visible
(mobile editor view or PC editor fullscreen), the patch is deferred with `previewIsDirty` and
applied when the preview is shown again. An empty or not-yet-rendered container falls back to
`renderPreviewPages()`.

Overflow handling: `checkAndFixAllDomOverflow()` detects content that exceeds an A4 page,
triggers re-pagination, and is also run after fonts load and on resize. Row heights are measured
and cached (`STORAGE_KEY_MEASURED_HEIGHTS`) to keep the editor and preview tables aligned; the
cache is cleared when state structures that affect row heights change.

### Print / PDF

`handlePrintPdf()` is synchronous (it does not await cloud sync) and shares its print-mode state transitions (`getSuggestedPdfTitle()`, `enterPrintLayoutState()`, and `restorePrintLayoutState()`) with the native `beforeprint` / `afterprint` listeners:

1. Calls `flushPendingSave()`, validates with `validateState()` (aborting on errors, warning on
   warnings), and uses `enterPrintLayoutState()` (via `getSuggestedPdfTitle()`) to temporarily set `document.title` to `<studentName> <latinWeek>` so the PDF filename is suggested from the student and week.
2. Adds `body.is-printing` and `html.is-printing` (overriding the PC editor-fullscreen layout
   and showing the preview), calls `renderPreviewPages()`, waits 350 ms, then runs
   `checkAndFixAllDomOverflow()` (planner, student, and report overflow passes all share the `797` px subpixel A4 height tolerance).
3. Calls `window.print()`; the `@media print` rules hide all chrome (`.no-print`) and output
   exactly `297mm × 210mm` pages with zero margins.
4. Cleans up via `restorePrintLayoutState()` on `afterprint` (plus pointer/keydown interaction detection and a 60 s safety
   fallback), restoring zoom, mobile view, and `document.title`. Native `beforeprint` also ignores locked sessions (`body.auth-locked`), flushes pending local edits via `flushPendingSave()`, enters print state, re-renders if dirty, and restores on `afterprint`.

Text remains selectable/searchable in the PDF because printing is pure CSS, not canvas.

---

## 7. Persistence and cloud sync

### Local storage

Keys marked `<uid>` are scoped by the authenticated Supabase user id (`getScopedStorageKey()`
appends `_<uid>` when logged in; unscoped fallbacks are used when there is no session). Global
keys such as the height cache and corrupt-JSON backup are never scoped.

| Key | Purpose |
| :--- | :--- |
| `forootan_kia_current_plan_<uid>` | Full `appState` draft (JSON). |
| `forootan_kia_active_student_<uid>` | Currently open `students.id`. |
| `forootan_kia_active_student_name_<uid>` | Original `full_name` of the opened student; detects a renamed active student. |
| `forootan_kia_active_student_counselor_<uid>` | Counselor id associated with the opened student (filter/ownership context). |
| `forootan_kia_dirty_cloud_<uid>` | `"1"` when local edits await cloud sync. |
| `forootan_kia_profile_<uid>` | Cached `profiles` row. |
| `forootan_kia_student_progress_<uid>_<sid>_<wk>` | Cached student progress entries (`studentProgressMap`) per active student and normalized week. |
| `forootan_kia_dirty_progress_<uid>` | `"1"` when student progress edits await cloud upsert to `student_progress`. |
| `forootan_kia_measured_heights_v3` | Table row-height measurement cache. |
| `forootan_kia_corrupt_backup_<timestamp>` | Emergency raw backup of unparsable JSON. |

Session storage keys: `forootan_kia_mobile_view` (last mobile view: `editor` / `preview`) and
`forootan_auth_persist_mode` (`"local"` or `"session"`; written to `sessionStorage` and read from
either store).

Cross-tab sync: a `window` `storage` listener keeps `activeStudentId`, `activeStudentOriginalName`,
`activeStudentCounselorId`, `pendingCloudSync`, and the draft aligned across open tabs.

Write path:

- `debouncedSaveToLocalStorage()` — 400 ms debounce for local writes, 1200 ms debounce for
  cloud writes.
- `saveCurrentToLocalStorage()` — handles quota errors by pruning caches/backups and warns once.
- `loadCurrentFromLocalStorage()` — on parse failure, backs up the raw string and returns `null`.
- `flushPendingSave()` / `flushCloudSync()` / `flushCloudSyncKeepalive()` — flush before
  switching students, printing, importing JSON, or leaving the page.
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
- **Guarded cloud actions:** create/save/open/delete flows block double-clicks and offline
  calls, and `openStudentById()` / JSON import flush or confirm before discarding unsaved local
  edits. `saveCurrentPlanAsStudent()` reuses the active row unless the active student was
  renamed.

### Supabase

- Client: `initSupabaseClient()` using `SUPABASE_URL` + publishable key defined in `index.html`.
  The key is a public anon/publishable key; access control must be enforced by RLS.
- Auth: username is converted to `<username>@forootan.local`; passwords shorter than 6 chars are
  deterministically derived for legacy accounts (`deriveSupabasePassword()` /
  `sha256HexFallback()`). Session storage can be local or per-tab
  (`createSwitchableAuthStorage()` / `AUTH_PERSIST_MODE_KEY`).
- Tables used:
  - `profiles` — `id`, `username`, `display_name`, `role` (`admin` | `counselor` | `student`).
  - `students` — `id`, `counselor_id`, `student_user_id`, `full_name`, `field_of_study`, `weeks_passed`,
    `school_name`, `plan_data` (JSONB, full `appState`), `updated_at`. Linked students can `SELECT`
    only their own row; `INSERT`/`UPDATE`/`DELETE` stay restricted to counselors/admins.
  - `student_progress` — `id`, `student_id`, `student_user_id`, `week_key` (normalized `weeksPassed`),
    `day_key`, `part_index`, `status` (`pending` | `done` | `partial` | `skipped`), `actual_tests`,
    `study_minutes`, `student_note`, `updated_at` (`UNIQUE (student_id, week_key, day_key, part_index)`).
    Students read/upsert only their own linked cells; counselors/admins read and delete for their students.
- Edge Functions:
  - `manage-counselors` — admin actions (`list` filtered to `admin`/`counselor`, create, reset
    password, delete). Only admins see the counselors modal and the sample-data button.
  - `manage-student-accounts` — counselor/admin actions (`get_status`, `create_account`,
    `reset_password`, `revoke_account`) scoped to the owning counselor (or any student for admins).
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
- Student management UI: `openStudentsModal()` / `renderStudentsModalList()` /
  `populateStudentsCounselorFilter()`; admin counselor UI:
  `openAdminCounselorsModal()` / `renderAdminCounselorsList()` / `refreshAdminCounselorsList()`.

Cloud functions to know: `fetchStudentsList()`, `openStudentById()`, `createNewCloudStudent()`,
`deleteCloudStudent()`, `saveCurrentPlanAsStudent()`, `syncImportedJsonWithServer()`,
`loadWorkspaceForCurrentUser()`, `flushCloudSync()`, `waitForInFlightCloudSync()`,
`flushActiveStudentBeforeReset()`.

---

## 8. PWA and offline behavior

- `sw.js` pre-caches the app shell, libraries, icons, manifest, the eight Dana/Peyda font faces,
   the light/dark academy logos, and the autumn cover painting (`CORE_ASSETS`: `./`, `./index.html`,
   `./manifest.json`, the two `js/` libraries, the PWA/favicon icons, `./assets/fonts/*.woff2`,
   `./assets/academy-logo-dark-transparent.png`, `./assets/academy-logo-transparent.png`, and
   `./assets/cover-autumn-bg.jpg`).
   `OPTIONAL_ASSETS` is currently empty so web PWA installs do not pre-cache the ~2.1 MB standalone
   `index-mobile-standalone.html` file; when explicitly requested, it is served/cached at runtime
   via the fetch handler.
- `manifest.json` declares an RTL Persian standalone PWA (`display: standalone`,
  `display_override: standalone/minimal-ui`) with maskable icons and theme/background colors.
- Navigation requests: network-first with cache fallback; the root and `index.html` both refresh
  the cached shell. Static same-origin GETs: cache-first, then background revalidation
  (stale-while-revalidate). Cross-origin and non-GET requests are not intercepted.
- Install/activate: `skipWaiting()` on install, old caches deleted and `clients.claim()` on
  activate.
- `initPWA()` registers the worker on HTTPS/localhost and wires the install prompt.
- **Cache busting:** update `CACHE_NAME` in `sw.js` whenever cached assets change. Cache names
  can advance between npm releases (e.g. v1.1.38–v1.1.40 during the v1.1.41 work); align
  `CACHE_NAME` with the package version at release time.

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
  inline script in `index.html` with `node:vm` (currently 2 scripts, including
  `custom-app-bundle`, which must exist and be non-empty). It exits `0` on success and `1` on
  failure.
- `package.json` sets `"type": "module"`, so `sw.js` must stay strict-mode/ESM-clean (no
  CommonJS syntax) for the `node --check sw.js` step inside `npm run check` to pass.
- Server binds `127.0.0.1` by default (`HOST` env var to override), supports `--port` /
  `-p`/`-l` / `PORT`, serves only GET/HEAD, blocks dotfiles and path traversal, and sends
  `Cache-Control: no-cache`.
- There are **no dependencies** and no `node_modules` requirement.
- Optional mobile build helper: `node build-standalone.mjs [--input index.html]
  [--output index-mobile-standalone.html]`.
- Deployment: push to `main`; the workflow uploads the repository root to GitHub Pages.
  Only changes under the workflow's `paths` filter trigger a deploy (`index.html`,
  `manifest.json`, `sw.js`, `assets/**`, `js/**`, the workflow itself). Note that `docs/`,
  `scripts/`, `build-standalone.mjs`, and `index-mobile-standalone.html` are **not** in that
  filter.

---

## 10. Mobile standalone variant

`index-mobile-standalone.html` is a fully bundled build generated from `index.html` by
`build-standalone.mjs`. It is checked in and has its own copy of the app logic and its own
`APP_VERSION`; there is no automatic build step in npm scripts or CI.

What the generator does:

1. Inlines every local `<script src="…">` (Tailwind and Supabase) into the HTML.
2. Removes the external `manifest.json` link and inlines local icon `<link>` tags as base64
   data URIs.
3. Re-inlines `assets/fonts/*.woff2`, `assets/academy-logo-dark-transparent.png`,
   `assets/academy-logo-transparent.png`, and `assets/cover-autumn-bg.jpg` as base64 data URIs
   (the `@font-face` `src:` values plus `DARK_LOGO_SRC`, `LIGHT_LOGO_SRC`, and
   `AUTUMN_COVER_BG_SRC`) so the standalone file stays fully self-contained under `file://` /
   `content://`. Aborts if any of these assets is missing.
4. Applies mobile WebView hardening:
   - `createSwitchableAuthStorage()` gains an in-memory `Map` fallback for restricted
     `file://` / `content://` environments where `localStorage` access throws.
   - The startup `sessionStorage` read for the last mobile view is verified/wrapped in `try/catch` (already guarded directly in `index.html`).
5. Verifies the embedded `<script id="custom-app-bundle">` parses (`new Function`) before
   writing the output. It aborts on a missing or invalid bundle.

At v2.0.0 the checked-in standalone file is byte-identical to the generator output (verified by
building to a temporary path and hashing). When a task covers parity:

- Edit `index.html` first, then run `node build-standalone.mjs` to regenerate the standalone
  file, and confirm the diff is limited to the intended change.
- `npm run check` validates `index.html` only, **not** the standalone file, so use the generator
  (which syntax-checks the bundle) plus a diff/hash comparison.

The standalone build mirrors `index.html` closely, including Supabase sync, row-position-
preserving `setPlannerStartDay()`, `flushActiveStudentBeforeReset()`, and the optional video
classes report table (`showVideoClasses`, `videoClasses`, editor toggle, and the Page 4/Page 5
preview renderers).

---

## 11. Invariants and conventions

1. **No framework, no runtime build step, no new dependencies** unless the task explicitly
   allows it. The optional `build-standalone.mjs` generator only produces the mobile single-file
   build; the web app still ships as static HTML/CSS/JS.
2. **No external CDNs.** Fonts and libraries are self-hosted for offline use.
3. **Preserve print fidelity.** Any layout change must keep A4 landscape geometry, zero print
   margins, fixed table layout, and vector text. Test with the browser print preview.
4. **Preserve RTL and Persian typography.** Use existing digit/date helpers
   (`toPersianDigits`, `toLatinDigits`, `formatJalaliDate`) rather than ad-hoc conversion.
5. **Preserve backward compatibility.** Old saved drafts and imported JSON must continue to load;
   extend `MIGRATIONS` instead of breaking shapes.
6. **Escape user content.** Dynamic HTML uses `sanitizeHtml()`; keep that discipline.
7. **Keep version strings in sync** when releasing: `package.json` `version`,
   `package-lock.json` root `version`, `APP_VERSION` in both HTML files, the static
   `#app-version-badge` text in both files, `sw.js` header version + `CACHE_NAME`, the README
   title/badge, and the AUTHOR version.
8. **Do not edit vendored files** (`js/tailwindcss.js`, `js/supabase.min.js`).
9. **Do not add secrets.** Only the Supabase publishable key belongs in client code; service-role
   keys must never appear in the repository.
10. **Match existing patterns.** Functions are small, names are descriptive, UI strings are
    Persian, and rendering stays template-string based.
11. **Respect field limits.** Use `FIELD_MAX_LENGTHS` and `truncateWithWarning()` for form
    inputs instead of ad-hoc slicing.
12. **Keep the "Anti-Chunky" typography rule.** CSS forces `.font-black` and `.font-extrabold`
    to `700 !important`.
13. **Do not hand-edit generated output.** When the standalone file is in scope, regenerate it
    from `index.html`; manual edits drift from the generator.

---

## 12. Function map (quick navigation)

`index.html` (~682 KiB / ~699 KB) and `index-mobile-standalone.html` (~2.06 MiB / ~2.16 MB) are too large to read in
full. Use this map to grep for a function name, then read a small line range around the match.
See `AGENTS.md` → **Large File Protocol**.

| Area | Key functions |
| :--- | :--- |
| Init / API | `initApp()`, `bindGlobalEvents()`, `startApplication()`, `renderAll()`, `window.StudyPlannerApp` |
| Layout / viewport | `isMobileLayout()`, `isPcLayout()`, `updateAppViewportHeight()`, `syncMobileKeyboardState()`, `ensureFocusedFieldVisible()`, `scheduleEnsureFocusedFieldVisible()`, `setMobileHeaderMenuOpen()`, `setMobileView()`, `setPcEditorFullscreen()` |
| State | `clonePlainData()`, `getInitialState()`, `createInitialProgressMatrix()`, `normalizeState()`, `migrateState()`, `getSampleState()`, `validateState()`, `extractImportPayload()` |
| Editor | `switchTab()`, `renderEditorPanel()`, `renderCoverEditorHtml()`, `renderPlannerEditorHtml()`, `renderStudentEditorHtml()`, `STUDENT_FIELD_EFFECTS`, `bindStudentEditorEvents()`, `renderReportEditorHtml()`, `setPlannerRowCount()`, `setPlannerDayCount()`, `setPlannerStartDay()`, `setPlannerNightRoutine()`, `toggleDayVisibility()` |
| Report editors | `REPORT_STREAM_CONFIGS`, `getActiveStreamKey()`, `getActiveStreamConfig()`, `renderStreamReportEditorHtml()`, `renderStreamGradeEditorTable()`, `syncStreamRowHeight()`, `syncAllStreamRowHeights()`, `bindStreamReportEditorEvents()`, `renderGeneralReportEditorHtml()`, `renderStreamReportSetupHtml()`, `renderReportFarhangianToggleHtml()`, `renderReportVideoClassesToggleHtml()`, `isFarhangianEnabled()`, `isVideoClassesEnabled()` |
| Planner tools | `startCopySinglePart()`, `copySelectedParts()`, `pasteSelectedPartsAt()`, `undoPastedContent()`, `togglePartSelection()`, `toggleDaySelection()`, `togglePartColumnSelection()`, `renderPlannerClipboardBarHtml()`, `resetPlannerCopying()` |
| Student Portal | `isStudentRole()`, `normalizeWeekCycleKey()`, `getActiveWeekKey()`, `getTodayWeekdayKey()`, `getStudentDefaultDayKey()`, `setStudentPortalViewMode()`, `setStudentPortalTab()`, `renderStudentPortal()`, `renderStudentDailyCardsHtml()`, `renderStudentResourcesHtml()`, `refreshStudentPlanFromCloud()`, `bindStudentPortalEvents()`, `loadStudentProgressFromLocal()`, `saveStudentProgressToLocal()`, `computeStudentProgressStats()`, `setStudentPartStatus()`, `updateStudentPartDetails()`, `fetchStudentProgress()`, `flushStudentProgressSync()`, `flushStudentProgressKeepalive()` |
| Preview | `renderPreviewPages()`, `requestPagePatch()`, `patchPreviewPage()`, `renderCoverPreviewPage()`, `renderPlannerPreviewPage()`, `renderSinglePlannerPageHtml()`, `renderStudentPreviewPage()`, `renderReportPreviewPage()`, `renderStreamReportPreview()`, `renderStreamTable1Html()`, `renderStreamGradeSection()`, `renderStreamFarhangianTableHtml()`, `renderGeneralReportPreview()` |
| Video classes report | `renderVideoClassesEditorHtml()`, `createEmptyVideoClass()`, `addVideoClassToReport()`, `removeVideoClassFromReport()`, `renderVideoClassesTableHtml()`, `renderVideoClassesPreviewPageHtml()`, `buildStreamReportPagesWithVideoClasses()`, `partitionVideoClassRows()`, `estimateVideoClassesTableHeight()` |
| Pagination | `splitTextAtWordBoundaries()`, `checkAndFixAllDomOverflow()`, `checkAndFixPlannerDomOverflow()`, `checkAndFixStudentDomOverflow()`, `checkAndFixReportDomOverflow()`, `partitionPlannerDays()`, `partitionStudentNotes()`, `partitionStreamReport()`, `partitionReportByStream()`, `estimateStreamReportGradeHeight()`, `getActiveStreamReportPages()` |
| Print | `handlePrintPdf()`, `enterPrintLayoutState()`, `restorePrintLayoutState()`, `getSuggestedPdfTitle()` |
| Storage | `saveCurrentToLocalStorage()`, `loadCurrentFromLocalStorage()`, `debouncedSaveToLocalStorage()`, `flushPendingSave()`, `flushCloudSync()`, `flushCloudSyncKeepalive()`, `waitForInFlightCloudSync()`, `flushActiveStudentBeforeReset()` |
| Import/export & reset | `handleImportJson()`, `handleExportJson()`, `handleNewPlan()`, `handleLoadSample()` |
| Auth/cloud | `initSupabaseClient()`, `initAuthSystem()`, `loadWorkspaceForCurrentUser()`, `resetWorkspaceOnSignOut()`, `fetchStudentsList()`, `openStudentById()`, `createNewCloudStudent()`, `deleteCloudStudent()`, `setStudentsModalActionsDisabled()`, `saveCurrentPlanAsStudent()`, `syncImportedJsonWithServer()`, `flushCloudSync()`, `flushCloudSyncKeepalive()`, `callManageCounselors()`, `normalizeStudentNameKey()`, `findDuplicateStudentByName()`, `updateActiveStudentBarUI()` |
| Students/admin UI | `openStudentsModal()`, `renderStudentsModalList()`, `populateStudentsCounselorFilter()`, `openAdminCounselorsModal()`, `renderAdminCounselorsList()`, `refreshAdminCounselorsList()`, `callManageStudentAccounts()`, `generateRandomStudentPassword()`, `openStudentAccountModal()`, `closeStudentAccountModal()`, `renderStudentAccountModalContent()`, `fetchActiveStudentProgressForCounselor()`, `openCounselorProgressModal()`, `closeCounselorProgressModal()`, `buildCounselorProgressHtml()`, `renderCounselorProgressModalBody()`, `resetCounselorStudentWeekProgress()` |
| Zoom / view | `setZoom()`, `updateZoom()`, `zoomAtPoint()`, `zoomCenter()`, `getAutoFitZoom()`, `setupPinchZoom()` |
| PWA | `initPWA()` |
| UI helpers | `showToast()`, `showConfirmModal()`, `sanitizeHtml()`, `toPersianDigits()`, `truncateWithWarning()` |

`renderStreamReportSetupHtml()` builds the page 4 grade/view selector for all five configured
streams (`tajrobi`, `riyazi`, `humanities`, `maaref`, and `tizhooshan`), omitting the `فرهنگیان` tab
when `allowFarhangian` is `false` (`tizhooshan`) and adding the optional `کلاس‌ها` tab (immediately
before `همه`) when video classes are enabled.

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

Required for every code change:

1. `npm run check` and confirm exit code `0` (2 inline scripts + `custom-app-bundle` present).
2. If `index-mobile-standalone.html` is in scope, rebuild to a temp path with
   `node build-standalone.mjs --output <temp>` and diff/hash-compare against the checked-in file.

Browser checks (**only when needed** — when changing layout/CSS, print geometry, mobile
viewport/keyboard behavior, auth/login UI, or service-worker caching, or when the task/user
explicitly asks for a browser check):

3. `npm start` and open `http://localhost:3000`.
4. Log in (or verify the auth gate still renders if credentials are unavailable).
5. Exercise the affected editor tab(s) and confirm the live preview updates.
6. On a phone-sized viewport (when mobile/keyboard layout changed), focus an editor field and
   open the keyboard; the navy header must collapse and the focused field must stay fully visible
   above the keyboard. Close the keyboard and confirm the header returns.
7. If print/layout changed, check print preview at A4 landscape; confirm no clipped/overflowing
   pages and hidden chrome.
8. If persistence/migrations changed, reload and confirm the draft restores from `localStorage`.
9. If cloud code changed, verify save/open/switch/rename/delete flows and the sync-status dot.
10. If the service worker changed, bump `CACHE_NAME` and verify offline reload.

---

## 14. Recent release history

- **v2.0.0** (2026-12-07) — major release adding the Student Portal & Progress Tracking (Tasks 065–068: Supabase `'student'` role, `students.student_user_id`, conflict-free `student_progress` table + RLS, `manage-student-accounts` & filtered `manage-counselors`, role-branched mobile-first Student Portal with offline sync & A4 PDF view, counselor student-account and progress modals, and Tasks 060–064 sync/overflow/startup fixes) with unified `2.0.0` version/cache sync.
- **v1.2.10** (2026-12-03) — release including Tasks 054–058 (sync/resize/overflow/print bugfixes, stream report matrix & auth CSS consolidation, standalone script-escape fix, SW pre-cache & student field patch optimization) and unified `1.2.10` version/cache sync.
- **v1.2.1** (2026-12-02) — release including Task 052 autumn cover folio redesign and unified `1.2.1` version/cache sync.
- **v1.2.0** (2026-12-02) — release including Task 050 audit fixes and unified `1.2.0` version/cache sync.
- **v1.1.62** (2026-12-02) — release of Tasks 029–049: mobile keyboard & UI declutter,
  Tizhooshan & Maaref report matrices, selectable `autumn` theme with landscape cover artwork and
  right-side paper folio card, and unified `1.1.62` version/cache sync.
- **v1.1.41** (2026-12-01) — release of Tasks 024–027: conditional `کلاس‌ها` tab on page 4
  (placed immediately before `همه`), `report.showFarhangian` defaulting to `false`, version
  bump across both HTML files/README/AUTHOR/sw.js.
- **v1.1.37** (2026-11-30) — release of Tasks 022–023: removed the amber horizontal-scroll hint
  pill from the stream report setup (the planner hint pill remains).
- **v1.1.36** (2026-11-30) — release of Tasks 018–021: row-position-preserving
  `setPlannerStartDay()`, optional video classes progress table, mobile keyboard handling, and
  the version bump.

Between releases, `CACHE_NAME` advanced per task during the v1.1.41 work
(`study-planner-pwa-v1.1.38`, `…v1.1.39`, `…v1.1.40`) while the package version stayed at
1.1.37; the release commit set both to 1.1.41.
