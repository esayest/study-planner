import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { compactHtmlTemplate, compactJs, listOrderedFiles } from '../build.mjs';
import { createStaticServer, resolveSafeFilePath } from '../serve.mjs';
import { ROOT_DIR, createAppTestContext, createFakeElement, noop } from './harness.mjs';

export const tests = [
  ['desktop tab CSS allows shrinking beside fullscreen button and serve.mjs blocks backslash open redirects', async () => {
    const mobileCss = listOrderedFiles(path.join(ROOT_DIR, 'src', 'styles'), '.css').filter(f => f.startsWith('03')).map(f => fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', f), 'utf8')).join('\n');
    assert.equal(
      /^\.editor-tab-btn\s*\{\s*flex-shrink:\s*0\s*!important;\s*\}/m.test(mobileCss),
      false,
      'Global .editor-tab-btn { flex-shrink: 0 !important; } must not clip #btn-editor-fullscreen on desktop'
    );
    assert.ok(mobileCss.includes('body:not(.pc-editor-fullscreen) #editor-nav-tabs .editor-tab-btn'));

    // serve.mjs rejects backslash and encoded-backslash paths
    assert.deepEqual(resolveSafeFilePath('/\\assets', path.join(ROOT_DIR, 'dist')), { errorStatus: 400, filePath: null });
    assert.deepEqual(resolveSafeFilePath('/%5Cassets', path.join(ROOT_DIR, 'dist')), { errorStatus: 400, filePath: null });

    // Live HTTP test for canonical directory redirects (no protocol-relative Location)
    const server = createStaticServer(path.join(ROOT_DIR, 'dist'));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const rawGet = (reqPath) => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: reqPath, method: 'GET' }, (res) => {
        res.resume();
        resolve({ status: res.statusCode, location: res.headers.location || null });
      });
      req.on('error', reject);
      req.end();
    });
    try {
      const backslashRes = await rawGet('/\\assets');
      assert.equal(backslashRes.status, 400);
      assert.equal(backslashRes.location, null);

      const doubleSlashRes = await rawGet('//assets');
      assert.equal(doubleSlashRes.status, 301);
      assert.equal(doubleSlashRes.location, '/assets/');

      const dirQueryRes = await rawGet('/assets?v=2');
      assert.equal(dirQueryRes.status, 301);
      assert.equal(dirQueryRes.location, '/assets/?v=2');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }],
  ['responsiveness optimizations: SVG sprite reuse, hidden-preview deferral, direct-patch cache invalidation, and name-key cache', (html) => {
    // 1. Template includes shared SVG symbol sprite and planner editor uses <use href="#sp-ico-...">
    assert.ok(html.includes('id="sp-ico-copy"') && html.includes('id="sp-ico-trash"'), 'HTML must include shared planner SVG symbol sprite');
    const ctx = createAppTestContext({ html, innerWidth: 1280, innerHeight: 800, exposeCloudSyncForTest: true });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;
    const sample = app.getSampleState();
    app.setState(sample);
    app.switchTab('planner');
    const plannerHtml = ctx.getEditorHtml();
    assert.ok(plannerHtml.includes('href="#sp-ico-copy"'), 'Planner cards must reference #sp-ico-copy symbol');
    assert.ok(plannerHtml.includes('href="#sp-ico-trash"'), 'Planner cards must reference #sp-ico-trash symbol');

    // 2. Hidden-preview deferral skips building A4 HTML when mobile preview panel is display:none and flushes when shown
    const mobCtx = createAppTestContext({ html, innerWidth: 390, innerHeight: 844, exposeCloudSyncForTest: true });
    const mobSync = mobCtx.sandbox.cloudSyncTest;
    const mobEditor = mobCtx.ensureElement('editor-panel-wrapper');
    const mobPreview = mobCtx.ensureElement('preview-panel-wrapper');
    mobCtx.app.setState(mobCtx.app.getInitialState());
    mobSync.setMobileView('editor');
    assert.equal(mobPreview.style.display, 'none');
    const prevHtmlBeforeHiddenEdit = mobCtx.getPreviewHtml();
    const updatedState = structuredClone(mobCtx.app.getState());
    updatedState.student.fullName = 'دانش‌آموز مخفی موبایل';
    mobCtx.app.setState(updatedState);
    assert.equal(mobSync.getPreviewIsDirty(), true, 'renderPreviewPages must defer & mark previewIsDirty when preview panel is hidden');
    assert.equal(mobCtx.getPreviewHtml(), prevHtmlBeforeHiddenEdit, 'Hidden preview DOM must not be rebuilt while hidden on mobile editor');
    assert.equal(mobEditor.style.display, 'flex');
    mobSync.setMobileView('preview');
    assert.equal(mobSync.getPreviewIsDirty(), false, 'Switching to mobile preview must flush deferred preview render');
    assert.ok(mobCtx.getPreviewHtml().includes('دانش‌آموز مخفی موبایل'), 'Flushed mobile preview must contain latest student name');
    mobCtx.app.cancelPendingSave();

    // 3. Direct planner preview cell cache hits on repeated typing and invalidates on patchPreviewPage
    const wrapper = ensureElement('pdf-pages-wrapper');
    let queryCount = 0;
    const makeMockPlannerDom = (versionTag) => {
      const topicText = createFakeElement();
      const topicInner = createFakeElement();
      const testBar = createFakeElement();
      const td = createFakeElement();
      td.isConnected = true;
      td._v = versionTag;
      td.hasAttribute = () => false;
      td.querySelector = (sel) => {
        if (sel === '.planner-topic-text') return topicText;
        if (sel === '.planner-topic-inner') return topicInner;
        if (sel === '.planner-test-bar') return testBar;
        return null;
      };
      const tr = createFakeElement();
      tr.querySelector = (sel) => (sel === 'td[data-row="0"]' ? td : null);
      return { tr, td, topicInner };
    };
    let currentMock = makeMockPlannerDom('v1');
    const origWrapperQs = wrapper.querySelector;
    wrapper.querySelector = (sel) => {
      if (sel === '.page-planner tbody tr[data-day="sat"]') {
        queryCount += 1;
        return currentMock.tr;
      }
      return origWrapperQs ? origWrapperQs.call(wrapper, sel) : null;
    };
    sandbox.requestAnimationFrame = noop;
    assert.equal(sync.patchPlannerPreviewCellDirect('sat', 0, 'topic', 'ریاضی ۱'), true);
    assert.equal(queryCount, 1);
    assert.equal(currentMock.topicInner.textContent, 'ریاضی ۱');
    assert.equal(sync.patchPlannerPreviewCellDirect('sat', 0, 'topic', 'ریاضی ۲'), true);
    assert.equal(queryCount, 1, 'Second direct cell patch should reuse cached preview cell nodes');
    assert.equal(currentMock.topicInner.textContent, 'ریاضی ۲');
    // Simulate stale node after rebuild (isConnected = false) -> must re-query and patch new node
    currentMock.td.isConnected = false;
    currentMock = makeMockPlannerDom('v2');
    assert.equal(sync.patchPlannerPreviewCellDirect('sat', 0, 'topic', 'فیزیک ۳'), true);
    assert.equal(queryCount, 2, 'Disconnected cached node must trigger fresh DOM lookup');
    assert.equal(currentMock.topicInner.textContent, 'فیزیک ۳');
    wrapper.querySelector = origWrapperQs;

    // 4. Report direct cell patch uses pre-seeded _knownRowH without reading offsetHeight synchronously
    let offsetHeightReads = 0;
    const mockReportTr = createFakeElement();
    mockReportTr._knownRowH = 28;
    Object.defineProperty(mockReportTr, 'offsetHeight', {
      get() { offsetHeightReads += 1; return 28; },
      configurable: true,
    });
    const mockReportTd = createFakeElement();
    mockReportTd.isConnected = true;
    mockReportTd.closest = (sel) => (sel === 'tr' ? mockReportTr : null);
    wrapper.querySelector = (sel) => (
      sel === '.page-report td[data-grade="grade10"][data-subject="zist10"][data-row="status"]'
        ? mockReportTd
        : null
    );
    assert.equal(sync.patchReportPreviewCellDirect('tajrobi', 'grade10', 'zist10', 'status', 'فصل ۱'), true);
    assert.equal(offsetHeightReads, 0, 'patchReportPreviewCellDirect must reuse _knownRowH without forcing synchronous layout');
    assert.equal(mockReportTr._prevDirectRowH, 28);
    wrapper.querySelector = origWrapperQs;

    // 5. findDuplicateStudentByName WeakMap cache stays accurate after in-place full_name mutation
    const cachedStu = { id: 'stu-cache-1', counselor_id: 'c-1', full_name: 'علي رضايي' };
    sync.setStudentsListCache([cachedStu]);
    assert.equal(sync.findDuplicateStudentByName('علی رضایی', { counselorId: 'c-1' })?.id, 'stu-cache-1');
    cachedStu.full_name = 'سارا کریمی';
    assert.equal(sync.findDuplicateStudentByName('علی رضایی', { counselorId: 'c-1' }), null, 'Renamed student must invalidate cached name key');
    assert.equal(sync.findDuplicateStudentByName('سارا كريمي', { counselorId: 'c-1' })?.id, 'stu-cache-1');

    // 6. Coalesced student notes direct patch flushes synchronously via flushScheduledPagePatches
    const stNotes = app.getSampleState();
    stNotes.student.extraNotes = 'نکته اولیه';
    app.setState(stNotes);
    app.getState().student.extraNotes = 'نکته تازه پس از فلاش';
    assert.equal(sync.scheduleStudentNotesDirectPatch(), true);
    assert.equal(ctx.getPreviewHtml().includes('نکته تازه پس از فلاش'), false, 'Coalesced notes patch should wait for rAF/flush rather than rebuilding synchronously on keystroke');
    sync.flushScheduledPagePatches();
    assert.ok(ctx.getPreviewHtml().includes('نکته تازه پس از فلاش'), 'flushScheduledPagePatches must flush coalesced extraNotes patch to preview');
    app.cancelPendingSave();
  }],
  ['performance optimizations: compactJs edge cases, direct preview patchers, empty-unit cache, and non-blocking SW optional assets', (html) => {
    // 1. compactJs preserves tricky JS grammar (regex vs division, property keywords, template expressions, operators)
    const trickySamples = [
      'function f(a, b) { if (a) /foo\\/bar/.test(b); return (a + b) / 2; }',
      'const x = obj.return / 2; const y = 1 .toString(); const z = a + +b - -c;',
      'const s = `hello ${a ? `nested ${b / 2}` : /re\\/x/.source} // not a comment`;',
      'function g() { const r = /[/*]+/g; /* block\ncomment */ return\n42; }',
    ];
    for (const sample of trickySamples) {
      const compacted = compactJs(sample);
      new vm.Script(compacted);
      assert.ok(!compacted.includes('block\ncomment'), 'Block comments must be stripped');
    }
    assert.equal(vm.runInNewContext(`(${compactJs('function g() { /* multi\nline */ return\n42; }')})()`), undefined, 'Newline after return (ASI) must be preserved');
    assert.ok(compactJs('const s = `a // b /* c */`;').includes('a // b /* c */'), 'Template literal text must remain verbatim');
    assert.ok(compactJs('const y = 1 .toString();').includes('1 .toString()'), 'Space before numeric property dot must be preserved');
    assert.ok(compactJs('const z = a + +b - -c;').includes('+ +') && compactJs('const z = a + +b - -c;').includes('- -'), 'Unary +/- separation must be preserved');
    const htmlTpl = '<!-- strip -->\n  <div>ok</div>\n  <pre>\n    keep\n  </pre>';
    const compactedTpl = compactHtmlTemplate(htmlTpl);
    assert.ok(!compactedTpl.includes('strip'));
    assert.ok(compactedTpl.includes('\n    keep\n'));

    // 2. Direct preview data attributes exist for Video Classes, General Books, and Student Notes grid
    const ctx = createAppTestContext({ html, innerWidth: 1280, innerHeight: 800 });
    const { app } = ctx;
    const state = app.getInitialState();
    state.student.fieldOfStudy = 'علوم تجربی';
    state.student.extraNotes = 'نکته اول\nنکته دوم';
    state.report.showVideoClasses = true;
    state.report.videoClasses = [{ id: 'vc_1', subject: 'زیست', source: 'آکادمی', progress: 'جلسه ۳' }];
    app.setState(state);
    const previewHtml = ctx.getPreviewHtml();
    assert.ok(previewHtml.includes('data-student-notes-grid="0"'), 'Page 3 must expose data-student-notes-grid="0" for direct patching');
    assert.ok(previewHtml.includes('data-video-class-id="vc_1"'), 'Video class preview row must carry data-video-class-id');
    assert.ok(previewHtml.includes('data-field="progress"'), 'Video class preview cells must carry data-field');

    // General report preview rows carry data-book-id & data-field
    const genState = app.getInitialState();
    genState.student.fieldOfStudy = 'عمومی';
    genState.report.books = [{ id: 'b_1', name: 'کتاب تست', topicsCovered: 'فصل ۱', notes: 'خوب' }];
    app.setState(genState);
    const genPreviewHtml = ctx.getPreviewHtml();
    assert.ok(genPreviewHtml.includes('data-book-id="b_1"'), 'General report preview row must carry data-book-id');
    assert.ok(genPreviewHtml.includes('data-field="topicsCovered"'), 'General report preview cells must carry data-field');

    // 3. Planner editor emits data-part-cols for direct CSS fullscreen sizing (replacing :has)
    app.switchTab('planner');
    assert.ok(ctx.getEditorHtml().includes(`data-part-cols="${genState.planner.rowCount}"`), 'Planner scroll wrapper must set data-part-cols');
    const mobileCss = listOrderedFiles(path.join(ROOT_DIR, 'src', 'styles'), '.css').filter(f => f.startsWith('03')).map(f => fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', f), 'utf8')).join('\n');
    assert.ok(!mobileCss.includes(':has('), '03-editor-mobile.css should use direct attributes/classes instead of :has()');

    // 4. Empty-unit warning cache returns consistent results across repeated lookups
    const w1 = app.getPlannerCellEmptyUnitWarning({ topic: 'فارسی دهم درس ۴', tests: '' });
    const w2 = app.getPlannerCellEmptyUnitWarning({ topic: 'فارسی دهم درس ۴', tests: '' });
    const wNone = app.getPlannerCellEmptyUnitWarning({ topic: 'فارسی دهم درس ۳', tests: '' });
    assert.ok(w1 && w1.hasWarning && w1.signature === 'farsi:10:4');
    assert.deepEqual(w2, w1);
    assert.equal(wNone, null);

    // 5. Service Worker keeps heavy non-critical assets in OPTIONAL_ASSETS rather than blocking CORE_ASSETS
    const swText = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
    const coreMatch = swText.match(/const CORE_ASSETS = \[([\s\S]*?)\];/);
    const optMatch = swText.match(/const OPTIONAL_ASSETS = \[([\s\S]*?)\];/);
    assert.ok(coreMatch && optMatch, 'sw.js must define CORE_ASSETS and OPTIONAL_ASSETS');
    assert.ok(!coreMatch[1].includes('cover-autumn-bg.jpg') && !coreMatch[1].includes('icon-512.png'), 'Heavy seasonal covers & 512px icons must not block SW install in CORE_ASSETS');
    assert.ok(optMatch[1].includes('cover-autumn-bg.jpg') && optMatch[1].includes('icon-512.png'), 'Heavy optional assets must still be pre-cached via OPTIONAL_ASSETS');
    app.cancelPendingSave();
  }],
  ['runtime speed optimizations: HTML template compaction, ZWNJ empty-unit fast path, cached table-row patchers, overflow verification gate, students prefetch & SW navigation preload', async (html) => {
    // 1. compactJs({ compactHtmlTemplates: true }) compacts HTML template literals while preserving inline spacing, textarea/pre, and default verbatim mode
    const tplSample = 'const h = `\n  <!-- comment -->\n  <div\n    id="x"\n    class="a"\n  >\n    <span>سلام</span>\n    <span>دنیا</span>\n  </div>\n`;';
    const compactedHtml = compactJs(tplSample, { compactHtmlTemplates: true });
    new vm.Script(compactedHtml);
    assert.ok(!compactedHtml.includes('comment'), 'HTML comments in template literals should be stripped');
    assert.ok(compactedHtml.includes('<div id="x" class="a">'), 'Multiline tag attributes should compact cleanly');
    assert.ok(compactedHtml.includes('<span>سلام</span> <span>دنیا</span>'), 'Inline sibling tag spacing must be preserved');
    const textareaSample = 'const t = `<textarea>\n  keep\n  indent\n</textarea>`;';
    assert.ok(compactJs(textareaSample, { compactHtmlTemplates: true }).includes('\n  keep\n  indent\n'), 'Template containing <textarea> must stay verbatim');
    assert.ok(compactJs(tplSample).includes('<!-- comment -->'), 'Default compactJs() without compactHtmlTemplates must keep template text verbatim');

    // 2. ZWNJ (\u200C) cells keep exact empty-unit detection parity
    const ctx = createAppTestContext({ html, innerWidth: 1280, innerHeight: 800, exposeCloudSyncForTest: true });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;
    assert.equal(app.detectEmptyPlannerUnits('تست‌زنی و جمع‌بندی فصل ۲ زیست‌شناسی', '۴۰ تست زمان‌دار').length, 0);
    assert.deepEqual(
      Array.from(app.detectEmptyPlannerUnits('جامعه‌شناسی دهم درس ۱۴', 'مرور نیم‌فاصله'), m => `${m.subjectKey}:${m.grade}:${m.unit}`),
      ['jameeh:10:14']
    );
    assert.deepEqual(
      Array.from(app.detectEmptyPlannerUnits('فارسی دهم جمع‌بندی درس ۴', ''), m => `${m.subjectKey}:${m.grade}:${m.unit}`),
      ['farsi:10:4']
    );

    // 3. Report direct patch uses textContent for plain single-line text, skips redundant className writes, and switches to innerHTML for highlights
    const wrapper = ensureElement('pdf-pages-wrapper');
    const origQs = wrapper.querySelector;
    const origQsa = wrapper.querySelectorAll;
    sandbox.requestAnimationFrame = noop;
    let classWrites = 0;
    let innerHtmlWrites = 0;
    let textContentWrites = 0;
    const mockReportTr = createFakeElement();
    mockReportTr._knownRowH = 26;
    const mockReportTd = createFakeElement();
    mockReportTd.isConnected = true;
    mockReportTd.closest = (sel) => (sel === 'tr' ? mockReportTr : null);
    let _cls = '';
    let _html = '';
    let _txt = '';
    Object.defineProperty(mockReportTd, 'className', { get: () => _cls, set: (v) => { classWrites++; _cls = v; }, configurable: true });
    Object.defineProperty(mockReportTd, 'innerHTML', { get: () => _html, set: (v) => { innerHtmlWrites++; _html = v; }, configurable: true });
    Object.defineProperty(mockReportTd, 'textContent', { get: () => _txt, set: (v) => { textContentWrites++; _txt = v; }, configurable: true });
    wrapper.querySelector = (sel) => (
      sel === '.page-report td[data-grade="grade10"][data-subject="zist10"][data-row="r1"]' ? mockReportTd : null
    );
    app.setState(app.getSampleState());
    assert.equal(sync.patchReportPreviewCellDirect('tajrobi', 'grade10', 'zist10', 'r1', 'فصل ۱'), true);
    assert.equal(classWrites, 1);
    assert.equal(textContentWrites, 1);
    assert.equal(innerHtmlWrites, 0);
    assert.equal(_txt, 'فصل ۱');
    // Second non-empty plain edit should NOT rewrite className or use innerHTML
    assert.equal(sync.patchReportPreviewCellDirect('tajrobi', 'grade10', 'zist10', 'r1', 'فصل ۲'), true);
    assert.equal(classWrites, 1, 'Repeated non-empty report edit must skip redundant className write');
    assert.equal(textContentWrites, 2);
    assert.equal(innerHtmlWrites, 0);
    // Highlighted value uses innerHTML; clearing flips className back to empty state
    assert.equal(sync.patchReportPreviewCellDirect('tajrobi', 'grade10', 'zist10', 'r1', '[[hl]]فصل ۳[[/hl]]'), true);
    assert.equal(innerHtmlWrites, 1);
    assert.ok(_html.includes('<mark class="marker-hl">'));
    assert.equal(sync.patchReportPreviewCellDirect('tajrobi', 'grade10', 'zist10', 'r1', ''), true);
    assert.equal(classWrites, 2, 'Transitioning non-empty -> empty must update td.className');
    assert.equal(_txt, '-');

    // 4. Video Class / General Book direct patcher caches DOM nodes and invalidates when disconnected
    let qsaCount = 0;
    const makeMockRow = (attr, id, field) => {
      const td = createFakeElement();
      td.isConnected = true;
      const tr = createFakeElement();
      tr.isConnected = true;
      tr._knownRowH = 25;
      tr.setAttribute(attr, id);
      tr.querySelector = (s) => (s === `td[data-field="${field}"]` ? td : null);
      return { tr, td };
    };
    let vcMock = makeMockRow('data-video-class-id', 'vc_fast', 'progress');
    wrapper.querySelectorAll = (sel) => {
      if (sel === '.page-report tr[data-video-class-id]') {
        qsaCount++;
        return [vcMock.tr];
      }
      return [];
    };
    assert.equal(sync.patchVideoClassPreviewCellDirect('vc_fast', 'progress', 'جلسه ۴'), true);
    assert.equal(qsaCount, 1);
    assert.equal(vcMock.td.textContent, 'جلسه ۴');
    assert.equal(sync.patchVideoClassPreviewCellDirect('vc_fast', 'progress', 'جلسه ۵'), true);
    assert.equal(qsaCount, 1, 'Cached video class cell must avoid repeated querySelectorAll');
    assert.equal(vcMock.td.textContent, 'جلسه ۵');
    vcMock.td.isConnected = false;
    vcMock = makeMockRow('data-video-class-id', 'vc_fast', 'progress');
    assert.equal(sync.patchVideoClassPreviewCellDirect('vc_fast', 'progress', 'جلسه ۶'), true);
    assert.equal(qsaCount, 2, 'Disconnected video class cell must re-query DOM');
    assert.equal(vcMock.td.textContent, 'جلسه ۶');
    wrapper.querySelector = origQs;
    wrapper.querySelectorAll = origQsa;

    // 5. fetchStudentsList reuses successful prefetched promise without duplicate DB query, and falls back on prefetch error
    let studentsSelectCalls = 0;
    const fakeStudentsRows = [{ id: 'stu-pf-1', counselor_id: 'u-pf', full_name: 'دانش‌آموز پیش‌بارگذاری', updated_at: '2026-12-15T10:00:00.000Z' }];
    sync.setMockClient({
      from: (table) => {
        assert.equal(table, 'students');
        return {
          select: () => ({
            order: async () => {
              studentsSelectCalls++;
              return { data: fakeStudentsRows, error: null };
            },
          }),
        };
      },
    });
    sync.setAuthSession({ access_token: 'tok-pf', user: { id: 'u-pf' } });
    const prefetchedOk = Promise.resolve({ data: fakeStudentsRows, error: null });
    const listFromPrefetch = await sync.fetchStudentsList(prefetchedOk);
    assert.equal(listFromPrefetch.length, 1);
    assert.equal(studentsSelectCalls, 0, 'Successful students prefetch must avoid a second network query');
    const listFromFallback = await sync.fetchStudentsList(Promise.resolve({ data: null, error: new Error('expired jwt') }));
    assert.equal(listFromFallback.length, 1);
    assert.equal(studentsSelectCalls, 1, 'Failed students prefetch must cleanly fall back to fresh query');

    // 6. Service Worker enables Navigation Preload and reuses cached CacheStorage handle
    const swText = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
    assert.ok(swText.includes('navigationPreload.enable'), 'sw.js should enable navigationPreload on activate');
    assert.ok(swText.includes('event.preloadResponse'), 'sw.js navigate handler should consume event.preloadResponse');
    app.cancelPendingSave();
  }],
];
