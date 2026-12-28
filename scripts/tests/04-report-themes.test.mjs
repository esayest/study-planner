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
    const editorHtml = String(editorPanel.innerHTML);
    assert.ok(editorHtml.includes('data-theme="winter"'), 'expected winter theme picker button in cover editor');
    assert.ok(editorHtml.includes('>زمستان<'), 'expected Persian label for winter theme');
    assert.ok(editorHtml.includes('>پاییز<'), 'expected Persian label for autumn theme');
    assert.ok(!editorHtml.includes('cover-doodles-toggle'), 'cover doodles toggle must be removed from cover editor');
    assert.ok(!editorHtml.includes('طرح پس‌زمینه'), 'cover doodles label must be removed from cover editor');
    assert.ok(editorHtml.includes('cover-quote-toggle'), 'cover quote toggle must remain in cover editor');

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
  ['cover doodles are always enabled and legacy showCoverDoodles flag is stripped', (html) => {
    const ctx = createAppTestContext({ html });
    assert.equal('showCoverDoodles' in ctx.app.getInitialState().meta, false, 'initial state must not include showCoverDoodles');
    assert.equal('showCoverDoodles' in ctx.app.getSampleState().meta, false, 'sample state must not include showCoverDoodles');

    for (const theme of ['navy', 'pink', 'autumn', 'winter']) {
      const legacy = structuredClone(ctx.app.getSampleState());
      legacy.meta.theme = theme;
      legacy.meta.showCoverDoodles = false;
      const normalized = ctx.app.normalizeState(legacy);
      assert.equal('showCoverDoodles' in normalized.meta, false, `normalizeState must strip legacy showCoverDoodles (${theme})`);

      ctx.app.setState(legacy);
      assert.equal('showCoverDoodles' in ctx.app.getState().meta, false, `setState must strip legacy showCoverDoodles (${theme})`);
      const previewHtml = ctx.getPreviewHtml();
      assert.ok(previewHtml.includes('cover-doodle-layer'), `cover doodles must always render for ${theme}`);
    }
  }],
  ['page 1 cover setup renders decluttered theme, academic year, and unified quote sections matching app design language', (html) => {
    const ctx = createAppTestContext({ html, innerWidth: 1280, innerHeight: 800 });
    const { app, sandbox, ensureElement } = ctx;
    const editorPanel = ensureElement('editor-content-panel');

    // Quote disabled: clean order (theme -> academic year -> quote toggle) with zero clutter text or modal-only rounded-2xl
    const st = structuredClone(app.getInitialState());
    st.meta.theme = 'navy';
    st.meta.showCoverQuote = false;
    app.setState(st);
    app.switchTab('cover');
    const htmlOff = String(editorPanel.innerHTML);
    const idxTheme = htmlOff.indexOf('class="cover-theme-grid');
    const idxYear = htmlOff.indexOf('id="cover-academic-year-input"');
    const idxQuote = htmlOff.indexOf('id="cover-quote-toggle"');
    assert.ok(idxTheme > 0 && idxYear > idxTheme && idxQuote > idxYear, 'Cover editor must order sections as Theme -> Academic Year -> Quote');
    assert.ok(htmlOff.includes('role="radiogroup"'), 'Theme picker must expose radiogroup semantics');
    assert.ok(htmlOff.includes('cover-theme-preview-navy') && htmlOff.includes('cover-theme-preview-pink') && htmlOff.includes('cover-theme-preview-autumn') && htmlOff.includes('cover-theme-preview-winter'), 'All 4 miniature cover previews must render');
    assert.equal((htmlOff.match(/class="cover-theme-preview-frame\b/g) || []).length, 4, 'All 4 themes (main and seasonal) must share the same inner preview frame geometry');
    assert.ok(htmlOff.includes('theme-picker-btn relative flex flex-col w-full min-w-0'), 'Theme picker buttons must enforce uniform width inside the grid');
    assert.ok(htmlOff.includes('data-theme="navy" data-active="true"'), 'Active theme must set data-active="true"');
    assert.ok(htmlOff.includes('<span id="cover-theme-section-title"'), 'Theme chooser title must use span (Dana font) to match other editor section headers');
    assert.ok(htmlOff.includes('id="cover-theme-section-title" class="cover-section-title text-[11px] font-bold text-slate-700 leading-snug"'), 'Theme chooser title must use compact 11px standard setup label styling');
    assert.ok(htmlOff.includes('class="cover-section-dot w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0"'), 'Theme chooser section dot must match compact 11px label scale');
    assert.ok(!htmlOff.includes('<h3 id="cover-theme-section-title"'), 'Theme chooser title must not use heading tag that forces Peyda font');
    assert.ok(htmlOff.includes('dossier-field-label'), 'Academic year label must match Page 3 field label design');
    assert.ok(!htmlOff.includes('rounded-2xl'), 'Page 1 editor sections must use editor-standard rounded-xl instead of modal rounded-2xl');
    assert.ok(!htmlOff.includes('cover-section-desc'), 'Page 1 must not include redundant helper subtitle copy');
    assert.ok(htmlOff.includes('data-enabled="false"'), 'Quote card must reflect disabled state');
    assert.ok(!htmlOff.includes('id="cover-quote-input"'), 'Quote composer must stay collapsed while toggle is off');

    // Quote enabled: composer and counter badge expand inside the same Page-3-style indigo card
    st.meta.showCoverQuote = true;
    st.meta.coverQuote = 'پیوستگی رمز موفقیت است';
    st.meta.coverQuoteAuthor = 'مشاور';
    app.setState(st);
    app.switchTab('cover');
    const htmlOn = String(editorPanel.innerHTML);
    assert.ok(htmlOn.includes('data-enabled="true"'), 'Quote card must reflect enabled state');
    assert.ok(htmlOn.includes('bg-indigo-50/35') && htmlOn.includes('cover-quote-composer') && htmlOn.includes('id="cover-quote-input"') && htmlOn.includes('id="cover-quote-author-input"') && htmlOn.includes('id="cover-quote-counter"'), 'Active quote card must match dossier note card surface with composer & header counter');

    // Interactive theme click + RTL arrow key switching updates ARIA/data-active state & indicator cleanly
    const mockBtns = ['navy', 'pink', 'autumn', 'winter'].map((t) => {
      const btn = createFakeElement(`theme-${t}`);
      const indicator = createFakeElement(`indicator-${t}`);
      if (t === 'navy') {
        const check = createFakeElement('check-navy');
        check.className = 'theme-picker-check';
        check.remove = () => { indicator._check = null; };
        indicator._check = check;
      } else {
        indicator._check = null;
      }
      indicator.querySelector = (sel) => (sel === '.theme-picker-check' ? indicator._check : null);
      indicator.appendChild = (child) => {
        child.remove = () => { indicator._check = null; };
        indicator._check = child;
        return child;
      };
      btn.setAttribute('data-theme', t);
      btn.setAttribute('data-active', t === 'navy' ? 'true' : 'false');
      btn.setAttribute('aria-checked', t === 'navy' ? 'true' : 'false');
      btn.setAttribute('tabindex', t === 'navy' ? '0' : '-1');
      btn.querySelector = (sel) => (sel === '.theme-picker-indicator' ? indicator : null);
      btn.focus = () => { btn._focused = true; };
      return { btn, indicator };
    });
    const origQsa = sandbox.document.querySelectorAll;
    sandbox.document.querySelectorAll = (sel) => (sel === '.theme-picker-btn' ? mockBtns.map(m => m.btn) : []);
    app.switchTab('cover');
    // Click autumn
    mockBtns[2].btn.dispatchEvent(new Event('click'));
    assert.equal(app.getState().meta.theme, 'autumn');
    assert.equal(mockBtns[2].btn.getAttribute('data-active'), 'true');
    assert.equal(mockBtns[2].btn.getAttribute('aria-checked'), 'true');
    assert.equal(mockBtns[2].btn.getAttribute('tabindex'), '0');
    assert.ok(mockBtns[2].indicator._check, 'Newly selected theme must show check mark inside indicator');
    assert.equal(mockBtns[0].btn.getAttribute('data-active'), 'false');
    assert.equal(mockBtns[0].btn.getAttribute('aria-checked'), 'false');
    assert.equal(mockBtns[0].indicator._check, null, 'Previously active theme must clear check mark');

    // RTL ArrowLeft from autumn -> winter
    const leftEv = new Event('keydown');
    leftEv.key = 'ArrowLeft';
    leftEv.preventDefault = () => {};
    mockBtns[2].btn.dispatchEvent(leftEv);
    assert.equal(app.getState().meta.theme, 'winter');
    assert.equal(mockBtns[3].btn.getAttribute('data-active'), 'true');
    assert.equal(mockBtns[3].btn._focused, true);
    sandbox.document.querySelectorAll = origQsa;

    // Responsive CSS rules expand theme grid to 4 columns on tablet/PC fullscreen while preserving 2x2 sidebar layout on PC split mode
    const desktopCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '03a-editor-desktop.css'), 'utf8');
    const darkCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '06-editor-dark-mode.css'), 'utf8');
    const mobileCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '03b-editor-mobile.css'), 'utf8');
    const previewRule = desktopCss.match(/\.cover-theme-preview\s*\{([^}]*)\}/);
    assert.ok(previewRule && /border:\s*0\s*;/.test(previewRule[1]) && /flex-shrink:\s*0\s*;/.test(previewRule[1]), '.cover-theme-preview must disable outer CSS border (avoiding bottom-bar/corner bleed) and prevent flex shrinking');
    assert.ok(desktopCss.includes('.cover-theme-preview::after') && desktopCss.includes('--cover-preview-ring'), '.cover-theme-preview must draw its crisp perimeter ring via ::after overlay');
    assert.ok(!desktopCss.includes('height: 2.5px'), '.cover-theme-preview bars must use integer pixel heights for crisp rasterization');
    assert.ok(darkCss.includes('--cover-preview-ring:'), 'Dark mode must theme the .cover-theme-preview inset ring via --cover-preview-ring');
    assert.ok(mobileCss.includes('body.pc-editor-fullscreen:not(.is-printing):not(.auth-locked) .cover-theme-grid'), 'PC fullscreen must expand cover theme grid to 4 columns');
    assert.ok(mobileCss.includes('.cover-editor-root'), 'Tablet and PC fullscreen must constrain .cover-editor-root width cleanly');
    app.cancelPendingSave();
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
    assert.equal(pcBtn.classList.contains('hover:border-amber-400/60'), true, 'Dark mode toggle button must keep amber hover border when sun icon is active');
    assert.equal(pcBtn.classList.contains('hover:border-slate-600'), false);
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
    assert.equal(pcBtn.classList.contains('hover:border-amber-400/60'), false);
    assert.equal(pcBtn.classList.contains('hover:border-slate-600'), true, 'Light mode toggle button must restore slate hover border');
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
    assert.equal(pcBtn.classList.contains('hover:border-amber-400/60'), false);
    assert.equal(pcBtn.classList.contains('hover:border-slate-600'), true, 'Light mode toggle button must restore slate hover border');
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
  ['light and dark mode CSS parity holds across login, scrollbars, editor controls, and in-app modals', () => {
    const fontsCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '01-fonts-typography.css'), 'utf8');
    const authCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '04-print-auth.css'), 'utf8');
    const highlightCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '05-highlight-marker.css'), 'utf8');
    const darkCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '06-editor-dark-mode.css'), 'utf8');
    const templateHtml = fs.readFileSync(path.join(ROOT_DIR, 'src', 'template.html'), 'utf8');

    // 1. Login overlay & modal list scrollbars match across light and dark modes
    assert.ok(authCss.includes('--auth-checkbox-accent: #f59e0b;'), 'Dark login checkbox must use amber accent matching light mode');
    assert.ok(!authCss.includes('--auth-checkbox-accent: auto;'), 'Dark login checkbox must not fall back to browser-default auto accent');
    assert.ok(authCss.includes('html:not([data-editor-theme="dark"]) #auth-login-overlay::-webkit-scrollbar-track'), 'Light system login overlay must style light scrollbars');
    assert.ok(authCss.includes('html[data-editor-theme="light"] #auth-login-overlay::-webkit-scrollbar-track'), 'Explicit light login overlay must style light scrollbars');
    assert.ok(authCss.includes('html.auth-locked-light:not(.is-printing)'), 'Light auth-locked background must carry :not(.is-printing) guard symmetrically with dark mode');
    assert.ok(
      authCss.includes('#students-modal-list::-webkit-scrollbar-track') &&
      authCss.includes('#admin-counselors-list::-webkit-scrollbar-track'),
      'Students and counselors lists must set a transparent scrollbar track in light mode'
    );

    // 2. Editor and modal scrollbars stay themed cleanly in both light and dark modes
    for (const sel of [
      '#editor-content-panel',
      '#editor-scroll-body',
      '#cover-quote-input',
      '#dossier-extra-notes-textarea',
      '#dossier-counselor-notes-textarea',
      '#report-editor-root .overflow-x-auto',
      '#batch-pdf-modal-overlay .overflow-y-auto',
      '#admin-create-counselor-panel',
      '#planner-ai-modal-card textarea',
    ]) {
      assert.ok(fontsCss.includes(sel), `01-fonts-typography.css must apply light scrollbar styling to ${sel}`);
      assert.ok(darkCss.includes(sel), `06-editor-dark-mode.css must apply dark scrollbar styling to ${sel}`);
    }
    assert.ok(darkCss.includes('#planner-ai-modal-card .custom-scrollbar'), 'Dark scrollbar styles must include #planner-ai-modal-card .custom-scrollbar');
    assert.ok(darkCss.includes('#students-modal-list::-webkit-scrollbar-thumb'), 'Dark scrollbar styles must theme #students-modal-list thumb');
    assert.ok(darkCss.includes('#admin-counselors-list::-webkit-scrollbar-thumb'), 'Dark scrollbar styles must theme #admin-counselors-list thumb');

    // 3. Zero dark-only layout shifts on tab bars
    assert.ok(
      !/#editor-nav-tabs\s+\.editor-tab-btn\s*\{[^}]*border\s*:/i.test(darkCss),
      'Dark mode must not add a border to #editor-nav-tabs .editor-tab-btn that shifts tab bar height relative to light mode'
    );
    const gradeTabsRule = darkCss.match(/#report-editor-root\s+\.report-grade-tabs\s*\{([^}]*)\}/);
    assert.ok(gradeTabsRule, '06-editor-dark-mode.css must style #report-editor-root .report-grade-tabs');
    assert.match(gradeTabsRule[1], /outline:\s*1px\s+solid/i, '.report-grade-tabs must use an inset outline instead of layout-shifting border in dark mode');
    assert.doesNotMatch(gradeTabsRule[1], /(?:^|;)\s*border\s*:/i, '.report-grade-tabs must not add a box-sizing border in dark mode');

    // 4. Page 2 planner: warning focus, cross-student emerald paste counter, holiday icon hover
    assert.ok(
      highlightCss.includes('.planner-editor-card.planner-card-empty-unit-warning .planner-input-topic.hl-editable:focus') &&
      highlightCss.includes('.planner-editor-card.planner-card-empty-unit-warning .planner-input-tests.hl-editable:focus'),
      '05-highlight-marker.css must preserve crimson focus border on empty-unit warning inputs in light mode'
    );
    assert.ok(
      darkCss.includes('.planner-card-empty-unit-warning .planner-input-topic.hl-editable:focus') &&
      darkCss.includes('.planner-card-empty-unit-warning .planner-input-tests.hl-editable:focus') &&
      darkCss.includes('.planner-card-empty-unit-warning .planner-input-tests.hl-editable:empty::before'),
      '06-editor-dark-mode.css must preserve crimson hover, focus, and placeholder on empty-unit warning inputs'
    );
    assert.ok(
      darkCss.includes('#planner-clipboard-bar.text-indigo-950 #clipboard-selected-counter') &&
      darkCss.includes('#planner-clipboard-bar.text-emerald-950 #clipboard-selected-counter'),
      'Clipboard selected counter must separate indigo copy mode from emerald cross-student paste mode'
    );
    assert.ok(
      !darkCss.includes('#planner-clipboard-bar #clipboard-selected-counter'),
      'Clipboard selected counter must not use an unscoped selector that overrides emerald paste mode'
    );
    assert.ok(
      darkCss.includes('.btn-toggle-hide-day.bg-slate-200 svg') &&
      darkCss.includes('.btn-toggle-hide-day:hover svg'),
      'Holiday toggle SVG must track active and hover text color in dark mode'
    );

    // 5. Page 1 & Page 3 setup inputs stay neutral slate in both light and dark modes
    const coverEditorJs = fs.readFileSync(path.join(ROOT_DIR, 'src', 'js', '08a-cover-editor.js'), 'utf8');
    const studentEditorJs = fs.readFileSync(path.join(ROOT_DIR, 'src', 'js', '10a-student-editor.js'), 'utf8');
    const coverYearLabel = coverEditorJs.match(/<label[^>]*for="cover-academic-year-input"[^>]*>/);
    const coverYearInput = coverEditorJs.match(/<input[\s\S]*?id="cover-academic-year-input"[\s\S]*?\/>/);
    assert.ok(
      coverYearLabel && coverYearLabel[0].includes('text-slate-700') && !coverYearLabel[0].includes('text-indigo-'),
      'Page 1 academic year label must use neutral slate styling in light mode'
    );
    assert.ok(
      coverYearInput &&
      coverYearInput[0].includes('border-slate-300 bg-white hover:border-slate-400') &&
      !coverYearInput[0].includes('bg-indigo-') &&
      !coverYearInput[0].includes('border-indigo-200'),
      'Page 1 academic year input must use neutral slate styling in light mode'
    );
    assert.ok(
      studentEditorJs.includes('dossier-field-label block font-bold text-slate-700 mb-1') &&
      studentEditorJs.includes('border-slate-300 bg-white hover:border-slate-400') &&
      !studentEditorJs.includes('bg-indigo-50/45'),
      'Page 3 student setup inputs and labels must use neutral slate styling in light mode'
    );
    const darkYearRule = darkCss.match(/#cover-academic-year-input\s*\{([^}]*)\}/);
    const darkStudentRule = darkCss.match(/#editor-content-panel\s+select\.student-field\s*\{([^}]*)\}/);
    const darkLabelRule = darkCss.match(/#editor-content-panel\s+label\.dossier-field-label\s*\{([^}]*)\}/);
    assert.ok(darkYearRule && darkStudentRule && darkLabelRule, 'Page 1 year and Page 3 dossier inputs/labels must have dark rules');
    assert.match(darkYearRule[1], /background-color:\s*var\(--dm-bg-surface\)/, 'Dark academic year input must use neutral --dm-bg-surface');
    assert.match(darkStudentRule[1], /background-color:\s*var\(--dm-bg-surface\)/, 'Dark student dossier inputs must use neutral --dm-bg-surface');
    assert.match(darkLabelRule[1], /color:\s*var\(--dm-text-secondary\)/, 'Dark dossier field labels must use neutral --dm-text-secondary');

    // 6. Page 3 dossier reminder & Page 4 report parity
    const reminderLinkRule = darkCss.match(/#dossier-timeframe-reminder-hint\s+\[data-action="enable-push-reminder"\]\s*\{([^}]*)\}/);
    const reminderHoverRule = darkCss.match(/#dossier-timeframe-reminder-hint\s+\[data-action="enable-push-reminder"\]:hover\s*\{([^}]*)\}/);
    assert.ok(reminderLinkRule && reminderHoverRule, 'Push reminder action link must have dark base and hover rules');
    assert.match(reminderLinkRule[1], /text-decoration-color:/i, 'Push reminder link must theme underline color in dark mode');
    assert.match(reminderHoverRule[1], /text-decoration-color:/i, 'Push reminder link hover must override light hover:decoration-indigo-700');

    assert.ok(darkCss.includes('.report-toggle-chip.bg-white[for^="report-grade"]:hover'), 'Report grade OFF chips must keep semantic sky hover tint in dark mode');
    assert.ok(darkCss.includes('.report-toggle-chip.bg-white[for="report-farhangian-toggle"]:hover'), 'Report Farhangian OFF chip must keep semantic emerald hover tint in dark mode');
    assert.ok(darkCss.includes('.report-toggle-chip.bg-white[for="report-video-classes-toggle"]:hover'), 'Report Video Classes OFF chip must keep semantic indigo hover tint in dark mode');
    assert.ok(
      darkCss.includes('div.bg-white.border-slate-200.hover\\:border-indigo-300:not(.hl-editable):not(.report-stream-table-card):hover'),
      'Report card indigo hover border must only apply to cards that also hover indigo in light mode'
    );

    // 7. Modals: disabled guards, list non-row exclusions, batch PDF outer border/close states, AI modal parity
    const batchSelectBtn = templateHtml.match(/id="btn-students-batch-select-all"[^>]*>/);
    const batchCancelBtn = templateHtml.match(/id="btn-students-batch-cancel"[^>]*>/);
    assert.ok(batchSelectBtn && batchSelectBtn[0].includes('disabled:opacity-50'), '#btn-students-batch-select-all must style disabled state in light mode');
    assert.ok(batchCancelBtn && batchCancelBtn[0].includes('disabled:opacity-50'), '#btn-students-batch-cancel must style disabled state in light mode');
    for (const sel of [
      '#btn-refresh-students:not(:disabled):hover',
      '#btn-refresh-counselors:not(:disabled):hover',
      '#btn-students-batch-select-all:not(:disabled):hover',
      '#btn-students-batch-cancel:not(:disabled):hover',
      '.planner-ai-secondary-btn:not(:disabled):hover',
      '.planner-ai-revert-btn:not(:disabled):hover',
    ]) {
      assert.ok(darkCss.includes(sel), `06-editor-dark-mode.css must guard disabled hover with ${sel}`);
    }
    assert.ok(
      darkCss.includes('#students-modal-list > div.bg-white:not(.border-dashed):not(.animate-pulse):hover') &&
      darkCss.includes('#admin-counselors-list > div.bg-white:not(.border-dashed):not(.animate-pulse):not(.border-rose-200):hover'),
      'Modal list row hover styles must not match empty states, skeletons, or rose error alerts'
    );
    assert.ok(
      darkCss.includes('#batch-pdf-modal-overlay .bg-white:not(.batch-pdf-modal-card)'),
      'Batch PDF inner .bg-white override must not clobber .batch-pdf-modal-card outer border'
    );
    assert.ok(
      darkCss.includes('#btn-batch-pdf-close-x.bg-rose-100\\/80') &&
      darkCss.includes('#btn-batch-pdf-close-x.bg-emerald-100\\/80'),
      'Batch PDF close button must preserve semantic rose/emerald header states in dark mode'
    );
    assert.ok(darkCss.includes('#planner-ai-modal-card .planner-ai-blueprint-details summary:hover'), 'AI modal blueprint summary hover must override light bg-slate-50/70');
    assert.ok(darkCss.includes('#planner-ai-modal-card .planner-ai-preview-day.planner-ai-preview-row-edited'), 'AI modal edited preview day must override light indigo border');
    assert.ok(darkCss.includes('#planner-ai-modal-card .text-slate-300'), 'AI modal subtle separators must darken .text-slate-300 in dark mode');
    assert.ok(darkCss.includes('#planner-ai-modal-card textarea::placeholder'), 'AI modal textareas must style dark placeholders');
  }],
];
