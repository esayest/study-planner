import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { ROOT_DIR, createAppTestContext, createFakeElement, getAttr } from './harness.mjs';

export const tests = [
  ['planner preview test badges keep day background colors without bg-white conflict', (html) => {
    const ctx = createAppTestContext({ html });
    const sample = ctx.app.getSampleState();
    for (const theme of ['navy', 'pink', 'autumn', 'winter']) {
      const st = structuredClone(sample);
      st.meta.theme = theme;
      ctx.app.setState(st);
      const previewHtml = ctx.getPreviewHtml();
      const badges = [...previewHtml.matchAll(/class="planner-test-badge ([^"]+)"/g)].map(m => m[1]);
      assert.ok(badges.length > 0, `expected planner test badges for theme ${theme}`);
      for (const cls of badges) {
        assert.ok(!/\bbg-white\b/.test(cls), `planner-test-badge must not include bg-white (${theme}): ${cls}`);
      }
    }
  }],
  ['winter theme renders seasonal cover folio, doodles, quote, and interior palettes', (html) => {
    const ctx = createAppTestContext({ html });
    const st = structuredClone(ctx.app.getSampleState());
    st.meta.theme = 'winter';
    st.meta.showCoverDoodles = true;
    st.meta.showCoverQuote = true;
    st.meta.coverQuote = 'تلاش پیوسته، زمستان را به بهار می‌رساند.';
    st.meta.coverQuoteAuthor = 'مشاور';
    ctx.app.setState(st);

    assert.equal(ctx.app.getState().meta.theme, 'winter');
    const previewHtml = ctx.getPreviewHtml();
    assert.ok(previewHtml.includes('page-cover theme-winter'), 'expected winter cover page class');
    assert.ok(previewHtml.includes('assets/cover-winter-bg.jpg'), 'expected winter cover artwork src');
    assert.ok(previewHtml.includes('cover-winter-folio'), 'expected winter editorial folio card');
    assert.ok(previewHtml.includes('cover-doodle-layer-winter'), 'expected winter doodle layer inside folio');
    assert.ok(previewHtml.includes('cover-quote-winter'), 'expected winter quote box');
    assert.ok(previewHtml.includes('page-planner') && previewHtml.includes('theme-winter'), 'expected winter planner page');
    assert.ok(previewHtml.includes('page-student theme-winter'), 'expected winter student dossier page');
    assert.ok(previewHtml.includes('page-report theme-winter'), 'expected winter report page');
    assert.ok(previewHtml.includes('bg-[#2b4c6f]'), 'expected winter icy river slate-blue table header');

    const editorPanel = ctx.ensureElement('editor-content-panel');
    ctx.app.renderAll();
    assert.ok(String(editorPanel.innerHTML).includes('data-theme="winter"'), 'expected winter theme picker button in cover editor');
    assert.ok(String(editorPanel.innerHTML).includes('>زمستان<'), 'expected Persian label for winter theme');
    assert.ok(String(editorPanel.innerHTML).includes('>پاییز<'), 'expected Persian label for autumn theme');

    // Switching away from winter to pink/navy must remove stale theme-winter class on #pdf-pages-wrapper
    const wrapper = ctx.ensureElement('pdf-pages-wrapper');
    for (const nextTheme of ['pink', 'navy', 'autumn', 'winter']) {
      const nextSt = structuredClone(ctx.app.getState());
      nextSt.meta.theme = nextTheme;
      ctx.app.setState(nextSt);
      for (const candidate of ['navy', 'pink', 'autumn', 'winter']) {
        assert.equal(
          wrapper.classList.contains(`theme-${candidate}`),
          candidate === nextTheme,
          `expected #pdf-pages-wrapper theme-${candidate} to be ${candidate === nextTheme} after switching to ${nextTheme}`
        );
      }
    }
  }],
  ['study report grade toggles default on, update selector bar & preview, preserve data, and exclude Tizhooshan', (html) => {
    const ctx = createAppTestContext({ html });
    const { app, sandbox, ensureElement } = ctx;
    const editorPanel = ensureElement('editor-content-panel');
    let latestEditorHtml = '';
    let currentToggleList = [];
    const toggleByGrade = new Map();
    Object.defineProperty(editorPanel, 'innerHTML', {
      get: () => latestEditorHtml,
      set: (val) => {
        latestEditorHtml = String(val ?? '');
        currentToggleList = [];
        toggleByGrade.clear();
        for (const match of latestEditorHtml.matchAll(/<input\b([^>]*class="[^"]*report-grade-toggle[^"]*"[^>]*)>/g)) {
          const attrs = match[1];
          const id = getAttr(attrs, 'id') || '';
          const gradeKey = getAttr(attrs, 'data-grade') || '';
          const el = createFakeElement(id);
          el.setAttribute('data-grade', gradeKey);
          el.checked = /\bchecked\b/.test(attrs);
          currentToggleList.push(el);
          toggleByGrade.set(gradeKey, el);
        }
      },
      enumerable: true,
      configurable: true,
    });
    sandbox.document.querySelectorAll = (sel) => (sel === '.report-grade-toggle' ? currentToggleList : []);

    const getSelectorTabKeys = (editorHtml) => {
      const barMatch = editorHtml.match(/<div class="report-grade-tabs[\s\S]*?<\/div>/);
      if (!barMatch) return [];
      return [...barMatch[0].matchAll(/data-grade="([^"]+)"/g)].map(m => m[1]);
    };

    // 1. All 4 high-school streams render the 3 grade toggles before Farhangian & video-classes toggles, enabled by default in sky color
    for (const field of ['علوم تجربی', 'ریاضی و فیزیک', 'ادبیات و علوم انسانی', 'علوم و معارف اسلامی']) {
      const st = app.getInitialState();
      st.student.fieldOfStudy = field;
      app.setState(st);
      app.switchTab('report');
      const editorHtml = ctx.getEditorHtml();
      const idxG10 = editorHtml.indexOf('id="report-grade10-toggle"');
      const idxG11 = editorHtml.indexOf('id="report-grade11-toggle"');
      const idxG12 = editorHtml.indexOf('id="report-grade12-toggle"');
      const idxFar = editorHtml.indexOf('id="report-farhangian-toggle"');
      const idxVid = editorHtml.indexOf('id="report-video-classes-toggle"');
      assert.ok(idxG10 > 0 && idxG11 > idxG10 && idxG12 > idxG11 && idxFar > idxG12 && idxVid > idxFar, `Expected 3 grade toggles before Farhangian & video-classes toggles for ${field}`);
      assert.equal(toggleByGrade.get('grade10')?.checked, true);
      assert.equal(toggleByGrade.get('grade11')?.checked, true);
      assert.equal(toggleByGrade.get('grade12')?.checked, true);
      for (const gradeId of ['report-grade10-toggle', 'report-grade11-toggle', 'report-grade12-toggle']) {
        const labelRe = new RegExp(`<label for="${gradeId}"[^>]*border-sky-300/90 bg-sky-50/70 text-sky-950`);
        assert.match(editorHtml, labelRe, `Expected sky color scheme on ${gradeId} for ${field}`);
      }
      assert.ok(editorHtml.includes('bg-sky-400 w-2 h-2 rounded-full'), `Expected sky header dot on grade table for ${field}`);
      assert.ok(!editorHtml.includes('bg-amber-400 w-2 h-2 rounded-full'), `Unexpected amber header dot on grade table for ${field}`);
      assert.ok(!editorHtml.includes('bg-purple-400 w-2 h-2 rounded-full'), `Unexpected purple header dot on grade table for ${field}`);
      assert.deepEqual(getSelectorTabKeys(editorHtml), ['grade10', 'grade11', 'grade12', 'all']);
      const previewHtml = ctx.getPreviewHtml();
      assert.ok(previewHtml.includes('data-grade="grade10"'));
      assert.ok(previewHtml.includes('data-grade="grade11"'));
      assert.ok(previewHtml.includes('data-grade="grade12"'));
    }

    // 2. Interactive toggle disabling updates selector bar, active tab fallback, and preview while keeping data intact
    const state = app.getInitialState();
    state.student.fieldOfStudy = 'علوم تجربی';
    state.report.tajrobiProgress.grade10.zist10.status = 'فصل ۳ تمام';
    app.setState(state);
    app.switchTab('report');

    // Disable active grade10 -> selector drops grade10, falls back to grade11, preview omits grade10
    const g10Toggle = toggleByGrade.get('grade10');
    g10Toggle.checked = false;
    g10Toggle.dispatchEvent(new Event('change'));
    assert.equal(app.isReportGradeEnabled('grade10'), false);
    assert.deepEqual([...app.getEnabledStreamGradeKeys()], ['grade11', 'grade12']);
    assert.equal(toggleByGrade.get('grade10')?.checked, false);
    assert.equal(toggleByGrade.get('grade11')?.checked, true);
    assert.equal(toggleByGrade.get('grade12')?.checked, true);
    let editorHtml = ctx.getEditorHtml();
    assert.deepEqual(getSelectorTabKeys(editorHtml), ['grade11', 'grade12', 'all']);
    assert.match(editorHtml, /data-grade="grade11"[^>]*aria-pressed="true"/);
    let previewHtml = ctx.getPreviewHtml();
    assert.ok(!previewHtml.includes('data-grade="grade10"'));
    assert.ok(previewHtml.includes('data-grade="grade11"'));
    assert.ok(previewHtml.includes('data-grade="grade12"'));
    assert.equal(app.getState().report.tajrobiProgress.grade10.zist10.status, 'فصل ۳ تمام');

    // Disable grade11 too -> only grade12 remains (no redundant "all" tab)
    const g11Toggle = toggleByGrade.get('grade11');
    g11Toggle.checked = false;
    g11Toggle.dispatchEvent(new Event('change'));
    editorHtml = ctx.getEditorHtml();
    assert.deepEqual(getSelectorTabKeys(editorHtml), ['grade12']);
    assert.match(editorHtml, /data-grade="grade12"[^>]*aria-pressed="true"/);
    previewHtml = ctx.getPreviewHtml();
    assert.ok(!previewHtml.includes('data-grade="grade10"'));
    assert.ok(!previewHtml.includes('data-grade="grade11"'));
    assert.ok(previewHtml.includes('data-grade="grade12"'));

    // Disable grade12 too -> empty state in editor, no .page-report in preview, toggles still present
    const g12Toggle = toggleByGrade.get('grade12');
    g12Toggle.checked = false;
    g12Toggle.dispatchEvent(new Event('change'));
    editorHtml = ctx.getEditorHtml();
    assert.deepEqual(getSelectorTabKeys(editorHtml), []);
    assert.ok(editorHtml.includes('id="report-grade10-toggle"'));
    assert.ok(editorHtml.includes('هیچ پایه یا جدولی برای نمایش در کارنامه فعال نیست'));
    previewHtml = ctx.getPreviewHtml();
    assert.ok(!previewHtml.includes('class="a4-page page-report'));

    // With all 3 grades disabled, enabling Farhangian renders standalone Farhangian tab & page
    const farOnly = structuredClone(app.getState());
    farOnly.report.showFarhangian = true;
    app.setState(farOnly);
    app.switchTab('report');
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['farhangian']);
    assert.ok(ctx.getPreviewHtml().includes('data-grade="farhangian"'));
    assert.ok(!ctx.getPreviewHtml().includes('data-grade="grade10"'));

    // With all 3 grades & Farhangian disabled, enabling Video Classes renders standalone classes tab & page-4
    const videoOnly = structuredClone(app.getState());
    videoOnly.report.showFarhangian = false;
    videoOnly.report.showVideoClasses = true;
    videoOnly.report.videoClasses = [{ id: 'v1', subject: 'زیست', source: 'کلاس آنلاین', progress: 'جلسه ۵' }];
    app.setState(videoOnly);
    app.switchTab('report');
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['classes']);
    assert.ok(ctx.getPreviewHtml().includes('id="pdf-page-4"'));
    assert.ok(ctx.getPreviewHtml().includes('پیشروی کلاس‌ها و منابع'));

    // Re-enabling grade10 restores tab & previously entered grade10 data in preview
    const g10Reenable = toggleByGrade.get('grade10');
    g10Reenable.checked = true;
    g10Reenable.dispatchEvent(new Event('change'));
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['grade10', 'classes', 'all']);
    assert.ok(ctx.getPreviewHtml().includes('فصل ۳ تمام'));

    // 3. patchPreviewPage('report') cleanly removes existing .page-report when all sections turn off and restores when re-enabled
    const wrapper = ensureElement('pdf-pages-wrapper');
    const mockReportPage = createFakeElement('pdf-page-4');
    let reportPageRemoved = false;
    mockReportPage.remove = () => { reportPageRemoved = true; };
    const origQuerySelector = wrapper.querySelector;
    const origQuerySelectorAll = wrapper.querySelectorAll;
    const origCreateEl = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const el = origCreateEl(tag);
      let raw = '';
      Object.defineProperty(el, 'innerHTML', {
        get: () => raw,
        set: (v) => {
          raw = String(v ?? '');
          el.children = raw.includes('class="a4-page') ? [createFakeElement()] : [];
        },
        configurable: true,
      });
      el.children = [];
      return el;
    };
    wrapper.querySelector = (sel) => (sel === '.a4-page' ? createFakeElement('pdf-page-1') : null);
    wrapper.querySelectorAll = (sel) => {
      if (sel === '.page-report') return reportPageRemoved ? [] : [mockReportPage];
      if (sel === '.a4-page') return reportPageRemoved ? [1, 2, 3] : [1, 2, 3, 4];
      return [];
    };
    const allOff = app.getInitialState();
    allOff.student.fieldOfStudy = 'علوم تجربی';
    allOff.report.showGrade10 = false;
    allOff.report.showGrade11 = false;
    allOff.report.showGrade12 = false;
    allOff.report.showFarhangian = false;
    allOff.report.showVideoClasses = false;
    app.setState(allOff);
    reportPageRemoved = false;
    app.patchPreviewPage('report');
    assert.equal(reportPageRemoved, true, 'patchPreviewPage(report) must remove existing .page-report when 0 report sections are enabled');
    // Re-enable grade12 while 0 .page-report elements exist -> triggers renderPreviewPages() and restores report HTML
    app.getState().report.showGrade12 = true;
    app.patchPreviewPage('report');
    assert.ok(ctx.getPreviewHtml().includes('data-grade="grade12"'), 'patchPreviewPage(report) must restore report page when a grade is re-enabled');
    wrapper.querySelector = origQuerySelector;
    wrapper.querySelectorAll = origQuerySelectorAll;
    sandbox.document.createElement = origCreateEl;

    // 4. Tizhooshan does not show grade toggles and ignores showGrade10/11/12 flags
    const tiz = app.getInitialState();
    tiz.student.fieldOfStudy = 'تیزهوشان';
    tiz.report.showGrade10 = false;
    tiz.report.showGrade11 = false;
    tiz.report.showGrade12 = false;
    app.setState(tiz);
    app.switchTab('report');
    const tizEditor = ctx.getEditorHtml();
    assert.ok(!tizEditor.includes('report-grade10-toggle'));
    assert.ok(!tizEditor.includes('report-grade11-toggle'));
    assert.ok(!tizEditor.includes('report-grade12-toggle'));
    assert.ok(!tizEditor.includes('report-farhangian-toggle'));
    assert.ok(tizEditor.includes('report-video-classes-toggle'));
    assert.deepEqual(getSelectorTabKeys(tizEditor), ['tahsili', 'tahlili', 'all']);
    const tizPreview = ctx.getPreviewHtml();
    assert.ok(tizPreview.includes('data-grade="tahsili"'));
    assert.ok(tizPreview.includes('data-grade="tahlili"'));
    app.cancelPendingSave();
  }],
  ['app-wide theme follows device/browser light or dark mode, overrides both login and main app from menu, persists, syncs across tabs, and stays isolated from A4 print & appState', (html) => {
    // 1. Template placement & light-first outer chrome + pre-paint theme bootstrap script
    const headerMatch = html.match(/<header id="app-header"[\s\S]*?<\/header>/);
    const navTabsMatch = html.match(/<div id="editor-nav-tabs"[\s\S]*?<\/div>\s*<div id="editor-scroll-body"/);
    const mobilePanelMatch = html.match(/<div id="mobile-header-menu-panel"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<\/div>\s*<\/header>/);
    const bootstrapMatch = html.match(/<script id="theme-bootstrap">([\s\S]*?)<\/script>/);
    assert.ok(headerMatch && navTabsMatch && mobilePanelMatch && bootstrapMatch, 'Expected header, editor nav tabs, mobile menu panel, and #theme-bootstrap script in compiled HTML');
    const pcDarkIdx = headerMatch[0].indexOf('id="btn-editor-dark-mode"');
    const pcLogoutIdx = headerMatch[0].indexOf('id="btn-logout"');
    assert.ok(pcDarkIdx > 0 && pcLogoutIdx > pcDarkIdx, 'PC dark mode button must appear beside (right before) #btn-logout');
    assert.ok(!navTabsMatch[0].includes('btn-editor-dark-mode'), 'Editor nav tabs must not include a duplicate fullscreen dark mode button');
    const mobileDarkIdx = mobilePanelMatch[0].indexOf('id="mobile-menu-editor-dark-mode"');
    const mobileLightOptIdx = mobilePanelMatch[0].indexOf('id="mobile-menu-theme-light"');
    const mobileDarkOptIdx = mobilePanelMatch[0].indexOf('id="mobile-menu-theme-dark"');
    const mobileExportIdx = mobilePanelMatch[0].indexOf('data-mobile-menu-action="btn-export-json"');
    assert.ok(
      mobileDarkIdx > 0 && mobileLightOptIdx > mobileDarkIdx && mobileDarkOptIdx > mobileLightOptIdx && mobileExportIdx > mobileDarkOptIdx,
      'Mobile two-piece light/dark toggle must sit at top of #mobile-header-menu-panel'
    );

    // 2. CSS safety: screen-only, print-guarded, no :has(), no .a4-page, login override properly guarded
    const darkCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '06-editor-dark-mode.css'), 'utf8');
    const authCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '04-print-auth.css'), 'utf8');
    assert.ok(!darkCss.includes(':has('), '06-editor-dark-mode.css must not use :has()');
    assert.ok(darkCss.includes('@media screen'), '06-editor-dark-mode.css must scope dark overrides to @media screen');
    assert.ok(darkCss.includes(':not(.is-printing)'), '06-editor-dark-mode.css must guard against .is-printing');
    assert.ok(!darkCss.includes('.a4-page'), '06-editor-dark-mode.css must never alter .a4-page print preview styles');
    assert.ok(!darkCss.includes('#auth-login-overlay'), '06-editor-dark-mode.css must not override #auth-login-overlay');
    assert.ok(!darkCss.includes('inset 0 1px 0'), '06-editor-dark-mode.css must not add glossy top-bevel inset highlights absent in light mode');
    assert.ok(!/box-shadow:\s*0\s+[2346]px\s+1[0246]px\s+-[23468]px/i.test(darkCss), '06-editor-dark-mode.css must not add dark-only colored glow shadows to buttons or cards');
    const nightCardRule = darkCss.match(/\.planner-editor-card\.border-indigo-300\s*\{([^}]*)\}/);
    const nightCardHoverRule = darkCss.match(/\.planner-editor-card\.border-indigo-300:hover\s*\{([^}]*)\}/);
    assert.ok(nightCardRule && nightCardHoverRule, '06-editor-dark-mode.css must style night routine cards and their hover state');
    assert.match(nightCardRule[1], /background-color:\s*#[0-9a-f]{6}\s*;/i, 'Night routine cards must use an opaque solid background-color so day row tints stay uniform across rows');
    assert.match(nightCardHoverRule[1], /background-color:\s*#[0-9a-f]{6}\s*;/i, 'Night routine card hover state must use an opaque solid background-color so day row tints stay uniform across rows');
    assert.ok(authCss.includes('html:not([data-editor-theme="dark"]) #auth-login-overlay'), '04-print-auth.css must guard prefers-color-scheme: light against explicit dark choice');
    assert.ok(authCss.includes('html[data-editor-theme="light"] #auth-login-overlay'), '04-print-auth.css must apply light login styling whenever explicit theme is light');

    // 3. Pre-paint #theme-bootstrap handles all combinations of system theme & saved user override
    const runBootstrap = ({ saved, systemDark }) => {
      const rootEl = createFakeElement('html');
      const metaEl = createFakeElement('meta');
      const bootSandbox = {
        localStorage: { getItem: (k) => (k === 'forootan_kia_editor_dark_mode' ? saved : null) },
        matchMedia: (q) => ({ matches: q.includes('dark') ? systemDark : !systemDark }),
        document: {
          documentElement: rootEl,
          querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? metaEl : null),
        },
      };
      bootSandbox.window = bootSandbox;
      vm.runInNewContext(bootstrapMatch[1], bootSandbox);
      return {
        isDark: rootEl.classList.contains('editor-dark'),
        isLockedLight: rootEl.classList.contains('auth-locked-light'),
        attr: rootEl.getAttribute('data-editor-theme'),
        themeColor: metaEl.getAttribute('content'),
      };
    };
    assert.deepEqual(runBootstrap({ saved: null, systemDark: true }), { isDark: true, isLockedLight: false, attr: 'dark', themeColor: '#0f172a' });
    assert.deepEqual(runBootstrap({ saved: null, systemDark: false }), { isDark: false, isLockedLight: true, attr: 'light', themeColor: '#f1f5f9' });
    assert.deepEqual(runBootstrap({ saved: 'dark', systemDark: false }), { isDark: true, isLockedLight: false, attr: 'dark', themeColor: '#0f172a' });
    assert.deepEqual(runBootstrap({ saved: 'light', systemDark: true }), { isDark: false, isLockedLight: true, attr: 'light', themeColor: '#f1f5f9' });

    // 4. Device/browser DARK mode defaults BOTH login page and main app to dark without writing localStorage
    const darkSysCtx = createAppTestContext({ html, prefersDark: true, initialAuthLocked: true, exposeUndoForTest: true });
    const darkLoginOverlay = darkSysCtx.ensureElement('auth-login-overlay');
    darkSysCtx.sandbox.undoTest.bindGlobalEvents();
    darkSysCtx.sandbox.undoTest.syncAuthColorScheme();
    assert.equal(darkSysCtx.app.isEditorDarkMode(), true);
    assert.equal(darkSysCtx.sandbox.document.body.classList.contains('editor-dark'), true);
    assert.equal(darkSysCtx.sandbox.document.documentElement.getAttribute('data-editor-theme'), 'dark');
    assert.equal(darkLoginOverlay.classList.contains('auth-light'), false, 'Login page must be dark when device is in dark mode');
    assert.equal(darkSysCtx.sandbox.document.documentElement.classList.contains('auth-locked-light'), false);
    assert.equal(darkSysCtx.metaThemeColor.getAttribute('content'), '#0f172a');
    assert.equal(darkSysCtx.storage.has('forootan_kia_editor_dark_mode'), false, 'Auto system detection must not lock localStorage');

    // Live OS theme change switches BOTH login and main app when user has not overridden from menu
    darkSysCtx.setSystemPrefersDark(false);
    assert.equal(darkSysCtx.app.isEditorDarkMode(), false);
    assert.equal(darkSysCtx.sandbox.document.body.classList.contains('editor-dark'), false);
    assert.equal(darkLoginOverlay.classList.contains('auth-light'), true, 'Live OS switch to light must make login light');
    assert.equal(darkSysCtx.sandbox.document.documentElement.classList.contains('auth-locked-light'), true);
    assert.equal(darkSysCtx.metaThemeColor.getAttribute('content'), '#f1f5f9');

    darkSysCtx.setSystemPrefersDark(true);
    assert.equal(darkSysCtx.app.isEditorDarkMode(), true);
    assert.equal(darkLoginOverlay.classList.contains('auth-light'), false, 'Live OS switch back to dark must make login dark');
    assert.equal(darkSysCtx.metaThemeColor.getAttribute('content'), '#0f172a');

    // Unlocking keeps OG #0f172a header theme-color; toggling to light overrides system dark on BOTH main app & login
    darkSysCtx.sandbox.document.body.classList.remove('auth-locked');
    darkSysCtx.sandbox.undoTest.syncAuthColorScheme();
    assert.equal(darkSysCtx.metaThemeColor.getAttribute('content'), '#0f172a');
    darkSysCtx.app.toggleEditorDarkMode();
    assert.equal(darkSysCtx.app.isEditorDarkMode(), false);
    assert.equal(darkSysCtx.storage.get('forootan_kia_editor_dark_mode'), 'light');
    assert.equal(darkLoginOverlay.classList.contains('auth-light'), true, 'Choosing light in menu must also make login light even on dark OS');
    assert.equal(darkSysCtx.metaThemeColor.getAttribute('content'), '#0f172a');
    // Subsequent OS theme changes must respect user's manual menu choice
    darkSysCtx.setSystemPrefersDark(false);
    darkSysCtx.setSystemPrefersDark(true);
    assert.equal(darkSysCtx.app.isEditorDarkMode(), false, 'Saved user light choice must not be overwritten by OS theme changes');
    assert.equal(darkLoginOverlay.classList.contains('auth-light'), true);
    darkSysCtx.app.cancelPendingSave();

    // Persisted menu choices survive reload against opposite OS themes
    const savedDarkOnLightOs = createAppTestContext({ html, prefersDark: false, initialAuthLocked: true, initialStorage: { forootan_kia_editor_dark_mode: 'dark' }, exposeUndoForTest: true });
    const savedDarkOverlay = savedDarkOnLightOs.ensureElement('auth-login-overlay');
    savedDarkOnLightOs.sandbox.undoTest.syncAuthColorScheme();
    assert.equal(savedDarkOnLightOs.app.isEditorDarkMode(), true);
    assert.equal(savedDarkOverlay.classList.contains('auth-light'), false, 'Saved dark setting must keep login dark even on light OS');
    savedDarkOnLightOs.app.cancelPendingSave();

    const savedLightOnDarkOs = createAppTestContext({ html, prefersDark: true, initialAuthLocked: true, initialStorage: { forootan_kia_editor_dark_mode: 'light' }, exposeUndoForTest: true });
    const savedLightOverlay = savedLightOnDarkOs.ensureElement('auth-login-overlay');
    savedLightOnDarkOs.sandbox.undoTest.syncAuthColorScheme();
    assert.equal(savedLightOnDarkOs.app.isEditorDarkMode(), false);
    assert.equal(savedLightOverlay.classList.contains('auth-light'), true, 'Saved light setting must keep login light even on dark OS');
    savedLightOnDarkOs.app.cancelPendingSave();

    // 5. Interactive PC & mobile controls, A4 isolation, and cross-tab storage sync (light OS context)
    const ctx = createAppTestContext({ html, innerWidth: 1280, innerHeight: 800, prefersDark: false, exposeUndoForTest: true });
    const { app, sandbox, storage, ensureElement } = ctx;
    const windowListeners = new Map();
    sandbox.addEventListener = (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    };

    const loginOverlay = ensureElement('auth-login-overlay');
    const pcBtn = ensureElement('btn-editor-dark-mode');
    pcBtn.click = () => pcBtn.dispatchEvent(new Event('click'));
    const pcMoon = ensureElement('icon-editor-theme-moon');
    const pcSun = ensureElement('icon-editor-theme-sun');
    pcSun.classList.add('hidden');

    const mobilePanel = ensureElement('mobile-header-menu-panel');
    const mobileMenuBtn = ensureElement('btn-mobile-header-menu');
    const mobileThemeGroup = ensureElement('mobile-menu-editor-dark-mode');
    const mobileLightBtn = ensureElement('mobile-menu-theme-light');
    mobileLightBtn.setAttribute('data-mobile-theme-mode', 'light');
    mobileLightBtn.closest = (sel) => (sel === '[data-mobile-theme-mode]' ? mobileLightBtn : null);
    const mobileDarkBtn = ensureElement('mobile-menu-theme-dark');
    mobileDarkBtn.setAttribute('data-mobile-theme-mode', 'dark');
    mobileDarkBtn.closest = (sel) => (sel === '[data-mobile-theme-mode]' ? mobileDarkBtn : null);

    sandbox.undoTest.bindGlobalEvents();
    app.setState(app.getSampleState());
    const stateBefore = JSON.stringify(app.getState());
    const previewBefore = ctx.getPreviewHtml();

    // Default bright on light OS
    assert.equal(app.isEditorDarkMode(), false);
    assert.equal(sandbox.document.body.classList.contains('editor-dark'), false);
    assert.equal(sandbox.document.documentElement.getAttribute('data-editor-theme'), 'light');
    assert.equal(mobileThemeGroup.classList.contains('is-dark'), false);
    assert.equal(mobileLightBtn.getAttribute('aria-checked'), 'true');
    assert.equal(mobileLightBtn.classList.contains('is-selected'), true);
    assert.equal(mobileDarkBtn.getAttribute('aria-checked'), 'false');
    assert.equal(mobileDarkBtn.classList.contains('is-selected'), false);
    assert.equal(storage.has('forootan_kia_editor_dark_mode'), false);

    // PC toggle -> dark (updates both main app, login overlay, and mobile segmented toggle)
    pcBtn.click();
    assert.equal(app.isEditorDarkMode(), true);
    assert.equal(sandbox.document.body.classList.contains('editor-dark'), true);
    assert.equal(sandbox.document.documentElement.classList.contains('editor-dark'), true);
    assert.equal(sandbox.document.documentElement.getAttribute('data-editor-theme'), 'dark');
    assert.equal(loginOverlay.classList.contains('auth-light'), false);
    assert.equal(pcBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(pcMoon.classList.contains('hidden'), true);
    assert.equal(pcSun.classList.contains('hidden'), false);
    assert.equal(mobileThemeGroup.classList.contains('is-dark'), true);
    assert.equal(mobileLightBtn.getAttribute('aria-checked'), 'false');
    assert.equal(mobileLightBtn.classList.contains('is-selected'), false);
    assert.equal(mobileDarkBtn.getAttribute('aria-checked'), 'true');
    assert.equal(mobileDarkBtn.classList.contains('is-selected'), true);
    assert.equal(storage.get('forootan_kia_editor_dark_mode'), 'dark');

    // Does not leak into appState or alter A4 preview HTML
    assert.equal(JSON.stringify(app.getState()), stateBefore);
    assert.equal(ctx.getPreviewHtml(), previewBefore);

    // Mobile two-piece toggle: tapping already-selected Dark keeps dark selected & leaves menu open
    mobilePanel.classList.remove('hidden');
    mobileMenuBtn.setAttribute('aria-expanded', 'true');
    const mobDarkAgainEv = new Event('click');
    Object.defineProperty(mobDarkAgainEv, 'target', { value: mobileDarkBtn, configurable: true });
    mobilePanel.dispatchEvent(mobDarkAgainEv);
    assert.equal(mobilePanel.classList.contains('hidden'), false, 'Choosing a theme segment in mobile menu keeps menu open so selection is visible');
    assert.equal(app.isEditorDarkMode(), true, 'Tapping Dark while already Dark must stay Dark');
    assert.equal(mobileThemeGroup.classList.contains('is-dark'), true);
    assert.equal(mobileDarkBtn.classList.contains('is-selected'), true);
    assert.equal(mobileLightBtn.classList.contains('is-selected'), false);

    // Tapping Light selects Light and switches theme immediately
    const mobLightEv = new Event('click');
    Object.defineProperty(mobLightEv, 'target', { value: mobileLightBtn, configurable: true });
    mobilePanel.dispatchEvent(mobLightEv);
    assert.equal(mobilePanel.classList.contains('hidden'), false);
    assert.equal(app.isEditorDarkMode(), false);
    assert.equal(sandbox.document.body.classList.contains('editor-dark'), false);
    assert.equal(loginOverlay.classList.contains('auth-light'), true);
    assert.equal(mobileThemeGroup.classList.contains('is-dark'), false);
    assert.equal(mobileLightBtn.getAttribute('aria-checked'), 'true');
    assert.equal(mobileLightBtn.classList.contains('is-selected'), true);
    assert.equal(mobileDarkBtn.getAttribute('aria-checked'), 'false');
    assert.equal(mobileDarkBtn.classList.contains('is-selected'), false);
    assert.equal(storage.get('forootan_kia_editor_dark_mode'), 'light');

    // Tapping Dark selects Dark again
    const mobDarkEv = new Event('click');
    Object.defineProperty(mobDarkEv, 'target', { value: mobileDarkBtn, configurable: true });
    mobilePanel.dispatchEvent(mobDarkEv);
    assert.equal(app.isEditorDarkMode(), true);
    assert.equal(sandbox.document.body.classList.contains('editor-dark'), true);
    assert.equal(loginOverlay.classList.contains('auth-light'), false);
    assert.equal(mobileThemeGroup.classList.contains('is-dark'), true);
    assert.equal(mobileDarkBtn.getAttribute('aria-checked'), 'true');
    assert.equal(mobileDarkBtn.classList.contains('is-selected'), true);
    assert.equal(mobileLightBtn.getAttribute('aria-checked'), 'false');
    assert.equal(mobileLightBtn.classList.contains('is-selected'), false);
    assert.equal(storage.get('forootan_kia_editor_dark_mode'), 'dark');

    // Tapping Light again switches back to Light, and non-theme menu items still close the menu
    mobilePanel.dispatchEvent(mobLightEv);
    assert.equal(app.isEditorDarkMode(), false);
    const mobileExportBtn = ensureElement('mobile-menu-export-json-test');
    mobileExportBtn.setAttribute('data-mobile-menu-action', 'btn-nonexistent-test-action');
    mobileExportBtn.closest = (sel) => (sel === '[data-mobile-menu-action]' ? mobileExportBtn : null);
    const mobActionEv = new Event('click');
    Object.defineProperty(mobActionEv, 'target', { value: mobileExportBtn, configurable: true });
    mobilePanel.dispatchEvent(mobActionEv);
    assert.equal(mobilePanel.classList.contains('hidden'), true, 'Tapping regular mobile menu items must still close the menu');

    // Cross-tab storage event sync works even while auth-locked (updates login overlay, theme-color, and segmented toggle)
    sandbox.document.body.classList.add('auth-locked');
    for (const fn of windowListeners.get('storage') || []) {
      fn({ key: 'forootan_kia_editor_dark_mode', newValue: 'dark' });
    }
    assert.equal(app.isEditorDarkMode(), true);
    assert.equal(sandbox.document.body.classList.contains('editor-dark'), true);
    assert.equal(loginOverlay.classList.contains('auth-light'), false);
    assert.equal(mobileDarkBtn.classList.contains('is-selected'), true);
    assert.equal(mobileLightBtn.classList.contains('is-selected'), false);
    assert.equal(ctx.metaThemeColor.getAttribute('content'), '#0f172a');

    for (const fn of windowListeners.get('storage') || []) {
      fn({ key: 'forootan_kia_editor_dark_mode', newValue: 'light' });
    }
    assert.equal(app.isEditorDarkMode(), false);
    assert.equal(sandbox.document.body.classList.contains('editor-dark'), false);
    assert.equal(loginOverlay.classList.contains('auth-light'), true);
    assert.equal(mobileLightBtn.classList.contains('is-selected'), true);
    assert.equal(mobileDarkBtn.classList.contains('is-selected'), false);
    assert.equal(ctx.metaThemeColor.getAttribute('content'), '#f1f5f9');

    // Removing saved override or clearing storage falls back to current device/browser preference
    ctx.setSystemPrefersDark(true);
    for (const fn of windowListeners.get('storage') || []) {
      fn({ key: 'forootan_kia_editor_dark_mode', newValue: null });
    }
    assert.equal(app.isEditorDarkMode(), true, 'Removing saved preference must fall back to current OS dark mode');
    storage.set('forootan_kia_editor_dark_mode', 'unexpected');
    ctx.setSystemPrefersDark(false);
    for (const fn of windowListeners.get('storage') || []) {
      fn({ key: null, newValue: null });
    }
    assert.equal(app.isEditorDarkMode(), false, 'Unknown storage value must fall back to current OS light mode');
    app.cancelPendingSave();
  }],
];
