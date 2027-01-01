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
      const badges = [...ctx.getPreviewHtml().matchAll(/class="planner-test-badge ([^"]+)"/g)].map((m) => m[1]);
      assert.ok(badges.length > 0, `expected planner test badges for ${theme}`);
      for (const cls of badges) {
        assert.ok(!/\bbg-white\b/.test(cls), `planner-test-badge must not include bg-white (${theme}): ${cls}`);
      }
    }
  }],

  ['seasonal themes render cover/interior palettes, always render doodles, and switch wrapper classes exclusively', (html) => {
    const ctx = createAppTestContext({ html });
    const st = structuredClone(ctx.app.getSampleState());
    st.meta.theme = 'winter';
    st.meta.showCoverQuote = true;
    st.meta.coverQuote = 'تلاش پیوسته، زمستان را به بهار می‌رساند.';
    ctx.app.setState(st);

    const previewHtml = ctx.getPreviewHtml();
    for (const token of ['page-cover theme-winter', 'assets/cover-winter-bg.jpg', 'cover-winter-folio', 'cover-doodle-layer-winter', 'cover-quote-winter', 'page-student theme-winter', 'page-report theme-winter']) {
      assert.ok(previewHtml.includes(token), `missing winter preview token: ${token}`);
    }

    const wrapper = ctx.ensureElement('pdf-pages-wrapper');
    for (const nextTheme of ['pink', 'navy', 'autumn', 'winter']) {
      const nextSt = structuredClone(ctx.app.getState());
      nextSt.meta.theme = nextTheme;
      ctx.app.setState(nextSt);
      assert.ok(ctx.getPreviewHtml().includes('cover-doodle-layer'), `doodles must render for ${nextTheme}`);
      for (const candidate of ['navy', 'pink', 'autumn', 'winter']) {
        assert.equal(wrapper.classList.contains(`theme-${candidate}`), candidate === nextTheme);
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
          const gradeKey = getAttr(attrs, 'data-grade') || '';
          const el = createFakeElement(getAttr(attrs, 'id') || '');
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
    const getSelectorTabKeys = (h) => {
      const m = h.match(/<div class="report-grade-tabs[\s\S]*?<\/div>/);
      return m ? [...m[0].matchAll(/data-grade="([^"]+)"/g)].map((x) => x[1]) : [];
    };

    // 1. All 4 high-school streams default all 3 grades ON
    for (const field of ['علوم تجربی', 'ریاضی و فیزیک', 'ادبیات و علوم انسانی', 'علوم و معارف اسلامی']) {
      const st = app.getInitialState();
      st.student.fieldOfStudy = field;
      app.setState(st);
      app.switchTab('report');
      assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['grade10', 'grade11', 'grade12', 'all']);
      assert.ok(ctx.getPreviewHtml().includes('data-grade="grade10"') && ctx.getPreviewHtml().includes('data-grade="grade12"'));
    }

    // 2. Disabling grades updates tabs, falls back active tab, preserves underlying data, and handles empty state
    const state = app.getInitialState();
    state.student.fieldOfStudy = 'علوم تجربی';
    state.report.tajrobiProgress.grade10.zist10.status = 'فصل ۳ تمام';
    app.setState(state);
    app.switchTab('report');

    toggleByGrade.get('grade10').checked = false;
    toggleByGrade.get('grade10').dispatchEvent(new Event('change'));
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['grade11', 'grade12', 'all']);
    assert.ok(!ctx.getPreviewHtml().includes('data-grade="grade10"'));
    assert.equal(app.getState().report.tajrobiProgress.grade10.zist10.status, 'فصل ۳ تمام');

    toggleByGrade.get('grade11').checked = false;
    toggleByGrade.get('grade11').dispatchEvent(new Event('change'));
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['grade12']);

    toggleByGrade.get('grade12').checked = false;
    toggleByGrade.get('grade12').dispatchEvent(new Event('change'));
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), []);
    assert.ok(!ctx.getPreviewHtml().includes('class="a4-page page-report'));

    // Standalone Farhangian & Video Classes + re-enabling grade10 restores data
    const farOnly = structuredClone(app.getState());
    farOnly.report.showFarhangian = true;
    app.setState(farOnly);
    app.switchTab('report');
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['farhangian']);

    const videoOnly = structuredClone(app.getState());
    videoOnly.report.showFarhangian = false;
    videoOnly.report.showVideoClasses = true;
    videoOnly.report.videoClasses = [{ id: 'v1', subject: 'زیست', source: 'آکادمی', progress: 'جلسه ۵' }];
    app.setState(videoOnly);
    app.switchTab('report');
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['classes']);

    toggleByGrade.get('grade10').checked = true;
    toggleByGrade.get('grade10').dispatchEvent(new Event('change'));
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['grade10', 'classes', 'all']);
    assert.ok(ctx.getPreviewHtml().includes('فصل ۳ تمام'));

    // 3. patchPreviewPage('report') removes & restores .page-report cleanly
    const wrapper = ensureElement('pdf-pages-wrapper');
    const mockReportPage = createFakeElement('pdf-page-4');
    let removed = false;
    mockReportPage.remove = () => { removed = true; };
    const origCreateEl = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const el = origCreateEl(tag);
      let raw = '';
      Object.defineProperty(el, 'innerHTML', {
        get: () => raw,
        set: (v) => { raw = String(v ?? ''); el.children = raw.includes('class="a4-page') ? [createFakeElement()] : []; },
        configurable: true,
      });
      el.children = [];
      return el;
    };
    wrapper.querySelector = (sel) => (sel === '.a4-page' ? createFakeElement('pdf-page-1') : null);
    wrapper.querySelectorAll = (sel) => (sel === '.page-report' ? (removed ? [] : [mockReportPage]) : []);

    const allOff = app.getInitialState();
    allOff.student.fieldOfStudy = 'علوم تجربی';
    allOff.report.showGrade10 = allOff.report.showGrade11 = allOff.report.showGrade12 = false;
    app.setState(allOff);
    app.patchPreviewPage('report');
    assert.equal(removed, true);
    app.getState().report.showGrade12 = true;
    app.patchPreviewPage('report');
    assert.ok(ctx.getPreviewHtml().includes('data-grade="grade12"'));

    // 4. Tizhooshan omits grade/Farhangian toggles and ignores showGrade10/11/12
    const tiz = app.getInitialState();
    tiz.student.fieldOfStudy = 'تیزهوشان';
    tiz.report.showGrade10 = tiz.report.showGrade11 = tiz.report.showGrade12 = false;
    app.setState(tiz);
    app.switchTab('report');
    assert.ok(!ctx.getEditorHtml().includes('report-grade10-toggle') && !ctx.getEditorHtml().includes('report-farhangian-toggle'));
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['tahsili', 'tahlili', 'all']);
    assert.ok(ctx.getPreviewHtml().includes('data-grade="tahsili"') && ctx.getPreviewHtml().includes('data-grade="tahlili"'));
  }],

  ['app-wide theme follows OS mode, supports light/comfort/dark across login & main app, syncs across tabs, and stays isolated from A4 print & appState', (html) => {
    const bootstrapMatch = html.match(/<script id="theme-bootstrap">([\s\S]*?)<\/script>/);
    assert.ok(bootstrapMatch, 'Expected #theme-bootstrap in compiled HTML');

    // 1. Structural CSS safety invariants (screen-only, print-guarded, isolated from .a4-page & login overlay)
    const darkCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '06-editor-dark-mode.css'), 'utf8');
    const comfortCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '07-editor-comfort-mode.css'), 'utf8');
    const authCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '04-print-auth.css'), 'utf8');
    for (const [label, css] of [['dark', darkCss], ['comfort', comfortCss]]) {
      assert.ok(css.includes('@media screen') && css.includes(':not(.is-printing)'), `${label} CSS must stay screen-only and print-guarded`);
      assert.ok(!css.includes('.a4-page') && !css.includes('#auth-login-overlay') && !css.includes(':has('), `${label} CSS must stay isolated from .a4-page, #auth-login-overlay, and :has()`);
    }
    assert.ok(authCss.includes('html:not([data-editor-theme="dark"]):not([data-editor-theme="comfort"]) #auth-login-overlay'));
    assert.ok(authCss.includes('html[data-editor-theme="light"] #auth-login-overlay'));
    assert.ok(authCss.includes('html[data-editor-theme="comfort"] #auth-login-overlay'));

    // 2. Pre-paint #theme-bootstrap resolves all combinations of saved override & OS theme + disables inactive theme stylesheets
    const runBootstrap = ({ saved, systemDark }) => {
      const rootEl = createFakeElement('html');
      const metaEl = createFakeElement('meta');
      const darkStyleEl = { disabled: false, media: 'screen' };
      const comfortStyleEl = { disabled: false, media: 'screen' };
      const bootSandbox = {
        localStorage: { getItem: (k) => (k === 'forootan_kia_editor_dark_mode' ? saved : null) },
        matchMedia: (q) => ({ matches: q.includes('dark') ? systemDark : !systemDark }),
        document: {
          documentElement: rootEl,
          getElementById: (id) => (
            id === 'editor-dark-mode-styles' ? darkStyleEl : (id === 'editor-comfort-mode-styles' ? comfortStyleEl : null)
          ),
          querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? metaEl : null),
        },
      };
      bootSandbox.window = bootSandbox;
      vm.runInNewContext(bootstrapMatch[1], bootSandbox);
      return {
        isDark: rootEl.classList.contains('editor-dark'),
        isComfort: rootEl.classList.contains('editor-comfort'),
        attr: rootEl.getAttribute('data-editor-theme'),
        themeColor: metaEl.getAttribute('content'),
        darkSheetDisabled: darkStyleEl.disabled,
        comfortSheetDisabled: comfortStyleEl.disabled,
      };
    };
    assert.deepEqual(runBootstrap({ saved: null, systemDark: true }), { isDark: true, isComfort: false, attr: 'dark', themeColor: '#0f172a', darkSheetDisabled: false, comfortSheetDisabled: true });
    assert.deepEqual(runBootstrap({ saved: null, systemDark: false }), { isDark: false, isComfort: false, attr: 'light', themeColor: '#f1f5f9', darkSheetDisabled: true, comfortSheetDisabled: true });
    assert.deepEqual(runBootstrap({ saved: 'dark', systemDark: false }), { isDark: true, isComfort: false, attr: 'dark', themeColor: '#0f172a', darkSheetDisabled: false, comfortSheetDisabled: true });
    assert.deepEqual(runBootstrap({ saved: 'light', systemDark: true }), { isDark: false, isComfort: false, attr: 'light', themeColor: '#f1f5f9', darkSheetDisabled: true, comfortSheetDisabled: true });
    assert.deepEqual(runBootstrap({ saved: 'comfort', systemDark: true }), { isDark: false, isComfort: true, attr: 'comfort', themeColor: '#d8ceba', darkSheetDisabled: true, comfortSheetDisabled: false });
    assert.deepEqual(runBootstrap({ saved: 'comfort', systemDark: false }), { isDark: false, isComfort: true, attr: 'comfort', themeColor: '#d8ceba', darkSheetDisabled: true, comfortSheetDisabled: false });

    // 3. Auto OS detection, live matchMedia switch, and manual comfort/light override locking out OS changes
    const darkSysCtx = createAppTestContext({ html, prefersDark: true, initialAuthLocked: true, exposeUndoForTest: true });
    const darkOverlay = darkSysCtx.ensureElement('auth-login-overlay');
    darkSysCtx.sandbox.undoTest.bindGlobalEvents();
    darkSysCtx.sandbox.undoTest.syncAuthColorScheme();
    assert.equal(darkSysCtx.app.getEditorTheme(), 'dark');
    assert.equal(darkSysCtx.app.isEditorDarkMode(), true);
    assert.equal(darkSysCtx.app.isEditorComfortMode(), false);
    assert.equal(darkOverlay.classList.contains('auth-light'), false);
    assert.equal(darkOverlay.classList.contains('auth-comfort'), false);
    assert.equal(darkSysCtx.storage.has('forootan_kia_editor_dark_mode'), false);

    darkSysCtx.setSystemPrefersDark(false);
    assert.equal(darkSysCtx.app.getEditorTheme(), 'light');
    assert.equal(darkOverlay.classList.contains('auth-light'), true);

    darkSysCtx.setSystemPrefersDark(true);
    assert.equal(darkSysCtx.app.isEditorDarkMode(), true);
    darkSysCtx.app.setEditorTheme('comfort');
    assert.equal(darkSysCtx.storage.get('forootan_kia_editor_dark_mode'), 'comfort');
    assert.equal(darkSysCtx.app.isEditorComfortMode(), true);
    assert.equal(darkOverlay.classList.contains('auth-comfort'), true);
    assert.equal(darkOverlay.classList.contains('auth-light'), false);
    darkSysCtx.setSystemPrefersDark(false);
    darkSysCtx.setSystemPrefersDark(true);
    assert.equal(darkSysCtx.app.getEditorTheme(), 'comfort', 'Saved comfort choice must not be overwritten by OS changes');
    assert.equal(darkOverlay.classList.contains('auth-comfort'), true);

    darkSysCtx.app.toggleEditorDarkMode(); // comfort -> dark
    assert.equal(darkSysCtx.app.getEditorTheme(), 'dark');
    darkSysCtx.app.toggleEditorDarkMode(); // dark -> light
    assert.equal(darkSysCtx.storage.get('forootan_kia_editor_dark_mode'), 'light');
    assert.equal(darkSysCtx.app.isEditorDarkMode(), false);
    assert.equal(darkOverlay.classList.contains('auth-light'), true);

    // 4. Interactive PC + mobile 3-way segmented controls, A4/appState isolation, and cross-tab storage sync
    const ctx = createAppTestContext({ html, prefersDark: false, exposeUndoForTest: true });
    const { app, sandbox, storage, ensureElement } = ctx;
    const windowListeners = new Map();
    sandbox.addEventListener = (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    };

    const loginOverlay = ensureElement('auth-login-overlay');
    const darkStyleNode = ensureElement('editor-dark-mode-styles');
    const comfortStyleNode = ensureElement('editor-comfort-mode-styles');
    const desktopSwitcher = ensureElement('desktop-editor-theme-switcher');
    const desktopLightBtn = ensureElement('desktop-theme-light');
    const desktopComfortBtn = ensureElement('desktop-theme-comfort');
    const desktopDarkBtn = ensureElement('desktop-theme-dark');
    for (const [btn, mode] of [[desktopLightBtn, 'light'], [desktopComfortBtn, 'comfort'], [desktopDarkBtn, 'dark']]) {
      btn.setAttribute('data-editor-theme-mode', mode);
      btn.closest = (sel) => (sel === '[data-editor-theme-mode]' ? btn : null);
    }

    const mobilePanel = ensureElement('mobile-header-menu-panel');
    const mobileLightBtn = ensureElement('mobile-menu-theme-light');
    const mobileComfortBtn = ensureElement('mobile-menu-theme-comfort');
    const mobileDarkBtn = ensureElement('mobile-menu-theme-dark');
    for (const [btn, mode] of [[mobileLightBtn, 'light'], [mobileComfortBtn, 'comfort'], [mobileDarkBtn, 'dark']]) {
      btn.setAttribute('data-mobile-theme-mode', mode);
      btn.closest = (sel) => (sel === '[data-mobile-theme-mode]' ? btn : null);
    }

    sandbox.undoTest.bindGlobalEvents();
    app.setState(app.getSampleState());
    const stateBefore = JSON.stringify(app.getState());
    const previewBefore = ctx.getPreviewHtml();

    // Desktop click -> comfort
    const comfortClick = new Event('click');
    Object.defineProperty(comfortClick, 'target', { value: desktopComfortBtn });
    desktopSwitcher.dispatchEvent(comfortClick);
    assert.equal(app.getEditorTheme(), 'comfort');
    assert.equal(app.isEditorComfortMode(), true);
    assert.equal(app.isEditorDarkMode(), false);
    assert.equal(darkStyleNode.disabled, true);
    assert.equal(comfortStyleNode.disabled, false);
    assert.equal(loginOverlay.classList.contains('auth-comfort'), true);
    assert.equal(loginOverlay.classList.contains('auth-light'), false);
    assert.equal(desktopComfortBtn.classList.contains('is-selected'), true);
    assert.equal(mobileComfortBtn.classList.contains('is-selected'), true);
    assert.equal(ctx.metaThemeColor.getAttribute('content'), '#2d261e');
    assert.equal(JSON.stringify(app.getState()), stateBefore);
    assert.equal(ctx.getPreviewHtml(), previewBefore);

    // Desktop click -> dark
    const darkClick = new Event('click');
    Object.defineProperty(darkClick, 'target', { value: desktopDarkBtn });
    desktopSwitcher.dispatchEvent(darkClick);
    assert.equal(app.getEditorTheme(), 'dark');
    assert.equal(darkStyleNode.disabled, false);
    assert.equal(comfortStyleNode.disabled, true);
    assert.equal(loginOverlay.classList.contains('auth-light'), false);
    assert.equal(loginOverlay.classList.contains('auth-comfort'), false);
    assert.equal(mobileDarkBtn.classList.contains('is-selected'), true);
    assert.equal(JSON.stringify(app.getState()), stateBefore);
    assert.equal(ctx.getPreviewHtml(), previewBefore);

    // Mobile segmented toggle updates theme without closing menu
    mobilePanel.classList.remove('hidden');
    const mobileComfortEv = new Event('click');
    Object.defineProperty(mobileComfortEv, 'target', { value: mobileComfortBtn });
    mobilePanel.dispatchEvent(mobileComfortEv);
    assert.equal(app.getEditorTheme(), 'comfort');
    assert.equal(comfortStyleNode.disabled, false);
    assert.equal(darkStyleNode.disabled, true);
    assert.equal(mobilePanel.classList.contains('hidden'), false);
    assert.equal(storage.get('forootan_kia_editor_dark_mode'), 'comfort');

    const lightEv = new Event('click');
    Object.defineProperty(lightEv, 'target', { value: mobileLightBtn });
    mobilePanel.dispatchEvent(lightEv);
    assert.equal(app.getEditorTheme(), 'light');
    assert.equal(darkStyleNode.disabled, true);
    assert.equal(comfortStyleNode.disabled, true);
    assert.equal(mobilePanel.classList.contains('hidden'), false);
    assert.equal(storage.get('forootan_kia_editor_dark_mode'), 'light');

    // Cross-tab storage sync for comfort, dark, and fallback to OS when cleared
    sandbox.document.body.classList.add('auth-locked');
    for (const fn of windowListeners.get('storage') || []) fn({ key: 'forootan_kia_editor_dark_mode', newValue: 'comfort' });
    assert.equal(app.getEditorTheme(), 'comfort');
    assert.equal(comfortStyleNode.disabled, false);
    assert.equal(darkStyleNode.disabled, true);
    assert.equal(ctx.metaThemeColor.getAttribute('content'), '#d8ceba');

    for (const fn of windowListeners.get('storage') || []) fn({ key: 'forootan_kia_editor_dark_mode', newValue: 'dark' });
    assert.equal(app.isEditorDarkMode(), true);
    assert.equal(ctx.metaThemeColor.getAttribute('content'), '#0f172a');

    ctx.setSystemPrefersDark(false);
    for (const fn of windowListeners.get('storage') || []) fn({ key: 'forootan_kia_editor_dark_mode', newValue: null });
    assert.equal(app.getEditorTheme(), 'light');
    assert.equal(ctx.metaThemeColor.getAttribute('content'), '#f1f5f9');
  }],
];
