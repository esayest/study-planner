# CURRENT_TASK.md

> Single source of truth for the work currently authorized. Read this before touching code.
> If this file says **IDLE**, **STOP**: do not edit, create, or delete application files until
> an ACTIVE task with an explicit Allowed files list is defined. Documentation-only updates
> explicitly requested by the user may edit this file, `AGENTS.md`, and `docs/ARCHITECTURE.md`
> without an active code task.

---

## Status: IDLE

**Last updated:** 2026-12-02
**Current release:** `1.2.1` (schema v5, `CACHE_NAME` `study-planner-pwa-v1.2.1`)

Task 053 completed. No active task. Do not edit application files until a new task with an explicit Allowed files list is authorized.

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
- For parity work, list both HTML files and say which one is the source of truth. Current
  baseline: edit `index.html` first, then regenerate `index-mobile-standalone.html` with
  `node build-standalone.mjs` and diff it.
- Do not add dependencies unless the task explicitly says so.
- Do not change public interfaces, data shapes, storage keys, print geometry, or release
  versions unless the task requires it.
- If the task conflicts with `docs/ARCHITECTURE.md`, stop and ask before proceeding.

---

## Active task template

```markdown
## Status: ACTIVE (template only)

**Task:** <short title>
**Last updated:** <YYYY-MM-DD>

### Goal
<What should be true when this is done? One or two sentences.>

### Context
<Relevant background, bug report, screenshots, expected behavior.>

### Allowed files
- `index.html` — functions: `<functionName()>`, `<helperName()>`; <why they must change>
- `index-mobile-standalone.html` — regenerate only, or name the exact functions; <parity/no edits>
- `docs/<file>.md` — sections: `## <section>`; <why it must change>
- `path/to/other.ext` — <why it must change>

> For monolithic HTML files, always name exact target functions or section anchors. They are the
> agent's grep anchors and prevent it from reading the 1–2 MB file in full.

### Standalone parity
- `index-mobile-standalone.html`: <in scope — regenerate from `index.html` and diff / out of scope — no edits>.

### Out of scope
- <Files/features that must not be touched.>

### Acceptance criteria
- [ ] <Observable behavior 1>
- [ ] <Observable behavior 2>
- [ ] Existing saved drafts / imported JSON still load
- [ ] Print preview remains correct (A4 landscape, no clipping)

### Verification
- [ ] `npm run check` exits with code 0
- [ ] Standalone diff/hash parity (when `index-mobile-standalone.html` is in scope)
- [ ] Browser check via `npm start` (only when needed — e.g., layout/CSS/print/viewport/auth/SW changes or when explicitly requested)

### Notes
<Constraints, edge cases, links, credentials availability, etc.>
```

---

## Verification baseline

`package.json` exposes `check`, `start`, `dev`, and `serve`. `npm run check` validates
`package.json`, `manifest.json`, `sw.js`, `scripts/serve.mjs`, `scripts/check.mjs`, and both
inline scripts in `index.html` (including `custom-app-bundle`). It does **not** validate
`index-mobile-standalone.html`.

For the standalone build, run `node build-standalone.mjs --output <temp path>` (it aborts on an
embedded-bundle syntax error) and diff the result against the checked-in file. There is still no
`typecheck`, `lint`, or automated test suite; see `docs/ARCHITECTURE.md` §13 for the manual
verification checklist.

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
- **Task 028** — Documentation sync (no application code changed): rewrote `AGENTS.md`, `docs/ARCHITECTURE.md`, and `docs/CURRENT_TASK.md` to match the v1.1.41 codebase — real script/verification commands, current file sizes and font/script counts, the generated `index-mobile-standalone.html` workflow via `build-standalone.mjs`, generated-file parity checks, current release/cache/schema values, report video-classes/Farhangian behavior, state/storage key inventory, function map, and consolidated task history (duplicate sections removed).
- **Task 029** — Removed the amber `اسکرول افقی پارت‌ها` hint pill from `renderPlannerEditorHtml()` in `index.html` and regenerated `index-mobile-standalone.html` via `node build-standalone.mjs` (diff limited to the 6 removed lines); the now-unused `plannerHintHidden` local was dropped, the `روتین شبانه` chip and `updateHorizontalScrollHints()` are unchanged, and `CACHE_NAME` was bumped to `study-planner-pwa-v1.1.42`. `npm run check` passes; the page 2 manual smoke test was blocked by the Supabase login gate.
- **Task 030** — Changed the «تعداد پارت» and «روز شروع» setup dots in `renderPlannerEditorHtml()` (`index.html`) from `bg-indigo-600` / `bg-emerald-600` to `bg-blue-600`, matching «تعداد روز»; regenerated `index-mobile-standalone.html` via `node build-standalone.mjs` (temp build diff limited to the two class changes) and bumped `CACHE_NAME` to `study-planner-pwa-v1.1.43`. `npm run check` passes; manual page 2 inspection remains blocked by the Supabase login gate.
- **Task 031** — Made the `نام درس` example in `renderVideoClassesEditorHtml()` stream-aware: Ensani shows `مثال: علوم و فنون`, Riyazi shows `مثال: هندسه`, and Tajrobi keeps `مثال: زیست‌شناسی`; regenerated `index-mobile-standalone.html` via `node build-standalone.mjs` (temp build diff limited to the placeholder lines) and bumped `CACHE_NAME` to `study-planner-pwa-v1.1.44`. `npm run check` passes; manual report-setup inspection remains blocked by the Supabase login gate.
- **Task 032** — Removed the `X ردیف` counter from the PDF-preview video-classes title strip in `renderVideoClassesTableHtml()` (`index.html`) and changed the strip title from `text-[11px]` to standard `text-sm` (14px bold); the editor-side counter and preview page header are unchanged. Regenerated `index-mobile-standalone.html` via `node build-standalone.mjs` (temp build diff limited to one insertion and one deletion) and bumped `CACHE_NAME` to `study-planner-pwa-v1.1.45`. `npm run check` passes; manual preview inspection remains blocked by the Supabase login gate.
- **Task 034** — Fixed the mobile on-screen keyboard navy background overlap/space issue on both the login page and in-app inputs in `index.html` and regenerated `index-mobile-standalone.html`: added `interactive-widget=resizes-content` to the viewport meta, locked `html` screen overflow and reset stray root scroll, tracked `--app-offset-top` alongside `--app-height` in `updateAppViewportHeight()`, removed `backdrop-blur-2xl`/`backdrop-blur-md`/`backdrop-blur-sm` compositing on mobile full-screen/fixed chrome (`#auth-login-overlay`, `#app-header`, modals), tightened `body.auth-locked.keyboard-open` spacing (hiding `#auth-logo-badge` while typing), added `mobile-view-editor` white body fallback in mobile editor mode, extended `ensureFocusedFieldVisible()` to `#auth-login-overlay` and modal panels, and refined `syncMobileKeyboardState()`. `CACHE_NAME` bumped to `study-planner-pwa-v1.1.47`; `AGENTS.md` and `docs/ARCHITECTURE.md` updated. `npm run check`, standalone hash parity, and mobile viewport login/keyboard smoke checks (`390x844 <-> 390x430`) pass; authenticated in-app mobile keyboard checks remain blocked by the Supabase login gate.
- **Task 035** — Added the single-table `تیزهوشان` report progress matrix (`TIZHOOSHAN_SUBJECTS`, `report.tizhooshanProgress`, schema v3 migration `2 -> 3`, `.tizhooshan-editor-table` / `.tizhooshan-progress-input`, `renderTizhooshanReportEditorHtml()`, `renderTizhooshanReportPreview()`, `isTizhooshanField()`) in `index.html` and regenerated `index-mobile-standalone.html`: includes the 12 subjects (`ریاضی، علوم، مطالعات، فارسی، عربی، زبان، پیامها، قرآن، هوش کلامی، هوش منطقی، هوش تصویری، هوش ریاضی`), disables the Farhangian table/toggle for Tizhooshan (`isFarhangianEnabled()`, `renderStreamReportSetupHtml()` `allowFarhangian: false`), enables the `جدول پیشروی کلاس‌ها` option with the `کلاس‌ها` tab and `مثال: ریاضی نهم` subject placeholder in `renderVideoClassesEditorHtml()`, and bumps `CACHE_NAME` to `study-planner-pwa-v1.1.48`; `AGENTS.md` and `docs/ARCHITECTURE.md` updated. `npm run check`, standalone hash parity, and `http://127.0.0.1:3000/` startup load check pass; authenticated in-app report editor/preview/print checks remain blocked by the Supabase login gate.
- **Task 036** — Split `TIZHOOSHAN_SUBJECTS` into `tahsili` («استعداد تحصیلی»: `ریاضی، علوم، مطالعات، فارسی، عربی، زبان، پیامها، قرآن`) and `tahlili` («استعداد تحلیلی»: `هوش کلامی، هوش منطقی، هوش تصویری، هوش ریاضی`) in `index.html` (schema v4 with `3 -> 4` migration from `tizhooshanProgress.main`), updated `renderTizhooshanReportEditorHtml()` (`استعداد تحصیلی`, `استعداد تحلیلی`, optional `کلاس‌ها`, `همه`), `renderTizhooshanGradeSection()`, and `renderTizhooshanTable1Html()` to render two separate tables in editor and preview, added `.btn-tizhooshan-grade-tab` (`flex: 1 0 auto`) and `w-full` / `flex-1` in `renderStreamReportSetupHtml()` so page 4 selector tabs fill all available width, regenerated `index-mobile-standalone.html`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.49`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check` and standalone hash parity pass; browser check skipped per user request.
- **Task 037** — Decluttered the mobile layout (`< 1024px`) in `index.html` while keeping desktop (`>= 1024px`) unchanged: moved `#mobile-view-toggle-bar` out of `#app-header` into a floating bottom switcher pill inside `#main-app-container` (hidden on `body.keyboard-open`, `body.auth-locked`, and print, with `#preview-toolbar` offset cleanly above it below `1024px`), grouped secondary header buttons inside `#header-secondary-actions` (`hidden lg:flex`) and added `#mobile-header-menu-wrapper` / `#mobile-header-menu-panel` (`⋯` overflow menu with `setMobileHeaderMenuOpen()`, synced with `initPWA()` and `updateHeaderAccountUI()`), wrapped `#active-student-bar` and `#editor-content-panel` in `#editor-scroll-body` (`lg:contents` on desktop; unified vertical scroller on mobile so `#active-student-bar` scrolls with the form and updated `ensureFocusedFieldVisible()` / `renderEditorPanel()`), and added compact `< 640px` tab labels (`۱. جلد`, `۲. برنامه`, `۳. مشخصات`, `۴. گزارش`) in `#editor-nav-tabs`. Regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.50` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check`, standalone SHA-256 parity, and unauthenticated `http://127.0.0.1:3000/` load/DOM-hiding checks (`index.html` at `390×844` & `1280×800`, `index-mobile-standalone.html` at `390×844`) pass with zero console/network errors; authenticated in-app mobile/desktop visual checks remain gated behind Supabase login.
- **Task 038** — Promoted the mobile `برنامه جدید` action out of `#mobile-header-menu-panel` by adding `#btn-mobile-new-plan` (`lg:hidden`, hidden at `>= 1024px` in CSS) directly before `#btn-print-pdf` (to its right in RTL) in `index.html` and wiring it to `handleNewPlan()` in `bindGlobalEvents()` while leaving desktop `#app-header` order unchanged. Regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.51` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check` and standalone SHA-256 parity pass; browser check skipped per user request.
- **Task 039** — Combined the mobile preview zoom pill and view switcher into one floating pill inside `#preview-toolbar` (`index.html`): added `#btn-preview-back-editor` (`ویرایش`, `lg:hidden`) and `#preview-toolbar-editor-divider` (`lg:hidden`) inside `#preview-toolbar` (hidden at `>= 1024px` so desktop `#preview-toolbar` is unchanged), toggled `body.mobile-view-preview` in `setMobileView()` (cleared on desktop resize and `applyLockedUI()`) to hide `#mobile-view-toggle-bar` while preview is active, anchored `#preview-toolbar` to `bottom: max(0.875rem, env(safe-area-inset-bottom, 0.875rem))` below `1024px`, reduced `#pdf-preview-scroll` / `#pdf-preview-container` mobile bottom clearance from `8.5rem` to `6rem`, and wired `#btn-preview-back-editor` to `setMobileView('editor')`. Regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.52` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check` and standalone SHA-256 parity pass; browser check skipped per earlier instruction.
- **Task 040** — Updated `#mobile-view-toggle-bar` in `index.html` from `bg-slate-950/95` to `bg-slate-950/85 backdrop-blur-xl` to match `#preview-toolbar`, regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.53` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check` and standalone SHA-256 parity pass.
- **Task 041** — Made `#btn-print-pdf` on phone widths (`< 640px`) an icon-only yellow `w-8 h-8` square matching `#btn-mobile-new-plan` (`w-8 h-8`) and `#btn-mobile-header-menu` (`w-8 h-8`) while preserving `sm:`+ / desktop `#btn-print-pdf`, and replaced the thin stroked dots in `#btn-mobile-header-menu` with bolder filled circles (`r="2"`) in `index.html`. Regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.54` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check` and standalone SHA-256 parity pass.
- **Task 042** — Reverted `#btn-print-pdf` in `index.html` back to the labeled `چاپ / PDF` button (`h-8 sm:h-auto px-2.5 sm:px-4`) on phone widths while keeping the bolder `#btn-mobile-header-menu` dots and `#btn-mobile-new-plan`, regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.55` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check` and standalone SHA-256 parity pass.
- **Task 043** — Added a tiny developer copyright footer (`© ۲۰۲۶ محمد شکیبا`) at the bottom of `#mobile-header-menu-panel` in `index.html`, regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.56` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check` and standalone SHA-256 parity pass.
- **Task 044** — Raised `#toast-container` under `@media (max-width: 1023px)` when `body:not(.auth-locked):not(.keyboard-open)` (`bottom: calc(4.25rem + env(safe-area-inset-bottom, 0.875rem)) !important;`) in `index.html` so toast notifications clear `#mobile-view-toggle-bar` and `#preview-toolbar`, while preserving login, keyboard-open, and desktop (`>= 1024px`) toast placement. Regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.57` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check` and standalone SHA-256 parity pass.
- **Task 046** — Renamed the page 2 planner night-routine checkbox label in `renderPlannerEditorHtml()` (`index.html`) from «روتین شبانه» to «تبدیل پارت آخر به روتین شبانه» (the full phrase already existed as the chip `title`); regenerated `index-mobile-standalone.html` via `node build-standalone.mjs` (temp build diff limited to the one label line) and bumped `CACHE_NAME` to `study-planner-pwa-v1.1.59` in `sw.js`. `npm run check` passes; browser check skipped because only label text changed.
- **Task 045** — Added the `علوم و معارف اسلامی` page 4 report matrix (`MAAREF_SUBJECTS` with 14 subjects per grade using `جغرافیا` and Persian numerals `۱۰/۱۱/۱۲`, `report.maarefProgress`, schema v5 with `4 -> 5` migration, `.btn-maaref-grade-tab` / `.maaref-editor-table` / `.maaref-progress-input`, `isMaarefField()`, `renderMaarefReportEditorHtml()`, `renderMaarefReportPreview()`, `partitionMaarefReport()`, `estimateMaarefGradeHeight()`) in `index.html` with Farhangian table/toggle and `جدول پیشروی کلاس‌ها` (`مثال: علوم و فنون` placeholder) support, regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.58` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check`, standalone SHA-256 parity, and Node VM state/migration/rendering checks pass; browser preview check skipped per user cancellation.
- **Task 047** — Added the third selectable `autumn` theme (`پاییزی (هنری)`) in `index.html` with `assets/cover-autumn-bg.jpg` as the full-bleed page 1 cover background, moved all page 1 cover metadata into one compact classical paper-style folio box (`.cover-autumn-folio` / `.cover-autumn-folio-inner`) on the right side of the painting (`renderCoverPreviewPage()`), added `normalizeThemeName()`, `AUTUMN_DAY_THEMES` + theme-aware `getDayTheme(d, themeName)`, and an autumn multi-tone palette across `getThemeConfig()`, `renderSinglePlannerPageHtml()`, `renderStudentPreviewPage()`, `renderStrategicNotesGrid()`, and all page 4 report/video-class renderers (mountain slate-blue, crimson maple/terracotta, forest sage/olive, dusty sunset rose, copper chestnut, autumn plum, misty teal, and restrained golden ochre). Updated `build-standalone.mjs` to inline `LIGHT_LOGO_SRC` and `AUTUMN_COVER_BG_SRC`, regenerated `index-mobile-standalone.html` (verified SHA-256 parity and embedded bundle/URIs), added the new assets and bumped `CACHE_NAME` to `study-planner-pwa-v1.1.60` in `sw.js`, and updated `docs/ARCHITECTURE.md`. `npm run check`, standalone SHA-256 parity, Node VM theme/XSS/rendering checks, Edge headless A4 landscape PDF/screenshot render inspection, `index-mobile-standalone.html` `390×844` load check, and unauthenticated `http://127.0.0.1:3000/` startup check (0 console/network errors) pass; interactive authenticated in-app theme switching remains gated behind Supabase login.
- **Task 048** — Renamed the `autumn` theme label in `renderCoverEditorHtml()` / `bindCoverEditorEvents()` (`index.html`) from «پاییزی (هنری)» to «پاییزی» (toast: «تم پاییزی فعال شد.») and updated its picker swatches and active ring to warm chestnut-terracotta-amber + sunlit golden-yellow (`#f0b429`) matching the autumn theme; regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.1.61` in `sw.js`, and updated `docs/ARCHITECTURE.md`. `npm run check`, standalone SHA-256 parity (`5674E4...`), Node VM checks, and Edge headless cover-picker screenshot check pass.
- **Task 049** — Released `1.1.62`: updated `package.json`, `package-lock.json`, `APP_VERSION` and `#app-version-badge` (`۱.۱.۶۲`) in `index.html`, `sw.js` header and `CACHE_NAME` (`study-planner-pwa-v1.1.62`), `README.md`, `AUTHOR.md`, `AGENTS.md`, and `docs/ARCHITECTURE.md`, and regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`. `npm run check` and standalone SHA-256 parity (`126FDB...`) pass.
- **Task 050** — Fixed all 4 audit findings: updated `applyStandaloneHardening()` in `build-standalone.mjs` to match `index.html`'s `createSwitchableAuthStorage()` (restoring `memoryFallback` in `index-mobile-standalone.html` and aborting on missed hardening patterns), removed the unnecessary sync `subMessage` text in `handleLogout()`, added `report.videoClasses` length validation in `validateState()`, extracted `resetWorkspaceOnSignOut()` for `handleLogout()` and `SIGNED_OUT` to reset tab/zoom/patch/grade-tab UI globals, deduplicated `.page-cover.theme-autumn::after` in `@media print`, regenerated `index-mobile-standalone.html`, and bumped `CACHE_NAME` in `sw.js` to `study-planner-pwa-v1.1.63`. `npm run check`, standalone SHA-256 parity (`05D115...`), and Node VM checks pass.
- **Task 051** — Released `1.2.0`: updated `package.json`, `package-lock.json`, `APP_VERSION` (`'1.2.0'`) and `#app-version-badge` (`۱.۲.۰`) in `index.html`, `sw.js` header (`1.2.0`) and `CACHE_NAME` (`study-planner-pwa-v1.2.0`), `README.md`, `AUTHOR.md`, `AGENTS.md`, and `docs/ARCHITECTURE.md`, and regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`. `npm run check` and standalone SHA-256 parity (`565292...`) pass.
- **Task 052** — Redesigned the `autumn` theme cover page information box (`.cover-autumn-folio`, `getThemeConfig()`, `renderCoverPreviewPage()` in `index.html`) into a restrained, print-style archival sheet: replaced the radial/scanline textures, double inner rounded frame (`.cover-autumn-folio-inner`), `✦`/`◆` ornaments, gradient divider (`.cover-autumn-divider-line`), rounded-full week/year pill, `border-r-4` student callout box, 2×2 pastel sub-cards, and duplicate bottom academy footer with a crisp `#fcf9f2` folio card (`border-radius: 3px`, `1px` border), plain hairline rules, typographic week/year line, clean student header block, and an aligned 4-row `<dl>` specification ledger (`رشته تحصیلی`, `مشاور`, `بازه زمانی`, `نام مدرسه`) rendered via `autumnMetaRows` with `sanitizeHtml()`. Regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`, bumped `CACHE_NAME` to `study-planner-pwa-v1.2.1` in `sw.js`, and updated `AGENTS.md` / `docs/ARCHITECTURE.md`. `npm run check`, standalone SHA-256 parity (`D33D93...`), Node VM theme/XSS checks, Edge headless A4 cover screenshot & single-page print-PDF render checks, and unauthenticated `http://127.0.0.1:3000/` & `index-mobile-standalone.html` load checks pass; interactive authenticated in-app theme switching remains gated behind Supabase login.
- **Task 053** — Released `1.2.1`: updated `package.json`, `package-lock.json`, `APP_VERSION` (`'1.2.1'`) and `#app-version-badge` (`۱.۲.۱`) in `index.html`, `sw.js` header (`1.2.1`, keeping `CACHE_NAME` at `study-planner-pwa-v1.2.1`), `README.md`, `AUTHOR.md`, `AGENTS.md`, and `docs/ARCHITECTURE.md`, and regenerated `index-mobile-standalone.html` via `node build-standalone.mjs`. `npm run check` and standalone SHA-256 parity (`3D396C...`) pass; committed and pushed together with Task 052 to `origin/main`.

