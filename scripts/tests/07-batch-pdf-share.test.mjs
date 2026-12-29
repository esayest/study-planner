import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT_DIR, createAppTestContext, createFakeElement } from './harness.mjs';

export const tests = [
  ['batch PDF writer builds valid multi-page A4 landscape PDF 1.4 with accurate xref offsets', (html) => {
    const { app } = createAppTestContext({ html });
    const fakeJpeg1 = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]);
    const fakeJpeg2 = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x02, 0xAA, 0xBB, 0xFF, 0xD9]);

    assert.throws(() => app.buildA4LandscapePdfBytes([]), /صفحه‌ای/);
    const pdfBytes = app.buildA4LandscapePdfBytes([
      { bytes: fakeJpeg1, width: 2078, height: 1469 },
      { bytes: fakeJpeg2, width: 2078, height: 1469 },
    ]);
    const latin1 = Buffer.from(pdfBytes).toString('latin1');
    assert.ok(latin1.startsWith('%PDF-1.4\n') && latin1.includes('/Count 2') && latin1.includes('/MediaBox [0 0 841.89 595.28]'));
    assert.ok(latin1.includes('/Width 2078 /Height 1469') && latin1.includes('/Filter /DCTDecode') && latin1.trimEnd().endsWith('%%EOF'));

    const xrefPos = Number(latin1.match(/startxref\n(\d+)\n%%EOF/)?.[1]);
    assert.equal(latin1.slice(xrefPos, xrefPos + 5), 'xref\n');
    const entryLines = latin1.slice(xrefPos, latin1.indexOf('trailer\n', xrefPos)).split('\n').slice(2).filter(Boolean);
    assert.equal(entryLines.length, 9);
    for (let id = 1; id <= 8; id++) {
      const off = Number(entryLines[id].slice(0, 10));
      assert.equal(latin1.slice(off, off + `${id} 0 obj`.length), `${id} 0 obj`);
    }
  }],

  ['batch PDF filename generator matches single print naming and deduplicates collisions', (html) => {
    const { app } = createAppTestContext({ html });
    const make = (fullName, weeksPassed) => {
      const s = app.getInitialState();
      s.student.fullName = fullName;
      s.student.weeksPassed = weeksPassed;
      return s;
    };
    const [s1, s2, s3, s4] = [make('علیرضا محمدی', '۵'), make('علیرضا محمدی', '5'), make('علیرضا محمدی', '5'), make('سارا: کریمی/تست*', '')];
    assert.equal(app.getSuggestedPdfTitleForState(s1), 'علیرضا محمدی 5');
    assert.equal(app.getSuggestedPdfTitleForState(s4), 'سارا کریمیتست');
    assert.deepEqual(
      Array.from(app.createUniquePdfFilenames([
        { state: s1, counselorLabel: 'مشاور الف' },
        { state: s2, counselorLabel: 'مشاور ب' },
        { state: s3, counselorLabel: 'مشاور ب' },
        { state: s4, counselorLabel: '' },
      ])),
      ['علیرضا محمدی 5.pdf', 'علیرضا محمدی 5 - مشاور ب.pdf', 'علیرضا محمدی 5 (2).pdf', 'سارا کریمیتست.pdf']
    );
  }],

  ['students modal batch selection preserves selection across search, selects visible only, and resets on sign-out', (html) => {
    const { app, sandbox, ensureElement } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    ensureElement('students-manager-modal').classList.remove('hidden');
    const listEl = ensureElement('students-modal-list');
    const searchEl = ensureElement('students-search-input');
    const normalRow = ensureElement('students-normal-actions-row');
    const toolbar = ensureElement('students-batch-toolbar');
    const footer = ensureElement('students-batch-footer');
    const exportBtn = ensureElement('btn-students-batch-export');
    toolbar.classList.add('hidden');
    footer.classList.add('hidden');

    sync.setStudentsListCache([
      { id: 'stu-1', counselor_id: 'c1', full_name: 'علی رضایی', weeks_passed: '۳' },
      { id: 'stu-2', counselor_id: 'c1', full_name: 'سارا محمدی', weeks_passed: '۴' },
      { id: 'stu-3', counselor_id: 'c1', full_name: 'علی اکبری', weeks_passed: '۵' },
    ]);

    app.setStudentsBatchSelectMode(true);
    assert.equal(normalRow.classList.contains('hidden'), true);
    assert.equal(exportBtn.disabled, true);
    assert.ok(listEl.innerHTML.includes('data-student-batch-row="stu-1"') && !listEl.innerHTML.includes('data-student-action="delete"'));

    searchEl.value = 'علی';
    app.toggleSelectAllVisibleBatchStudents();
    assert.deepEqual(Array.from(app.getSelectedBatchStudentIds()).sort(), ['stu-1', 'stu-3']);
    assert.equal(exportBtn.disabled, false);

    searchEl.value = '';
    app.toggleBatchStudentSelection('stu-2');
    assert.deepEqual(Array.from(app.getSelectedBatchStudentIds()).sort(), ['stu-1', 'stu-2', 'stu-3']);

    sync.resetWorkspaceOnSignOut();
    assert.equal(app.isStudentsBatchSelectMode(), false);
    assert.deepEqual(Array.from(app.getSelectedBatchStudentIds()), []);
    assert.equal(normalRow.classList.contains('hidden'), false);
  }],

  ['collectAndValidateBatchPlans uses live active edits, batches server fetches, and strictly blocks incomplete plans', async (html) => {
    const { app, sandbox, ensureElement } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;

    const validActive = app.getSampleState();
    validActive.student.fullName = 'مریم زنده'; validActive.student.weeksPassed = '۷';
    const validRemote = app.getSampleState();
    validRemote.student.fullName = 'رضا کلود'; validRemote.student.weeksPassed = '۸';
    const incompleteRemote = app.getInitialState();
    incompleteRemote.student.fullName = 'دانش‌آموز ناقص';
    incompleteRemote.student.counselorName = '';
    incompleteRemote.student.fieldOfStudy = '';

    const queried = [];
    const rows = {
      'stu-active': { id: 'stu-active', full_name: 'مریم قدیمی', weeks_passed: '۶', plan_data: validRemote },
      'stu-remote': { id: 'stu-remote', full_name: 'رضا کلود', weeks_passed: '۸', plan_data: validRemote },
      'stu-invalid': { id: 'stu-invalid', full_name: 'دانش‌آموز ناقص', weeks_passed: '', plan_data: incompleteRemote },
    };
    sync.setAuthSession({ user: { id: 'u1' }, access_token: 'tok' });
    sync.setUserProfile({ id: 'u1', role: 'counselor', display_name: 'مشاور' });
    sync.setMockClient({ from: () => ({ select: () => ({ in: async (_c, ids) => { queried.push(ids.slice()); return { data: ids.map((id) => rows[id]).filter(Boolean), error: null }; } }) }) });
    sync.setStudentsListCache([
      { id: 'stu-active', counselor_id: 'u1', full_name: 'مریم زنده', weeks_passed: '۷' },
      { id: 'stu-remote', counselor_id: 'u1', full_name: 'رضا کلود', weeks_passed: '۸' },
      { id: 'stu-invalid', counselor_id: 'u1', full_name: 'دانش‌آموز ناقص', weeks_passed: '' },
    ]);
    app.setState(validActive);
    sync.setActiveStudentTracking('stu-active', 'u1', 'مریم زنده', '2026-01-01T00:00:00.000Z');

    const okRes = await app.collectAndValidateBatchPlans(['stu-active', 'stu-remote']);
    assert.equal(okRes.ok, true);
    assert.deepEqual(Array.from(queried[0]), ['stu-remote']);
    assert.deepEqual(Array.from(okRes.plans, (p) => p.fileName), ['مریم زنده 7.pdf', 'رضا کلود 8.pdf']);

    const blocked = await app.collectAndValidateBatchPlans(['stu-active', 'stu-invalid']);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'invalid');
    assert.equal(blocked.invalidList[0].id, 'stu-invalid');

    ensureElement('students-manager-modal').classList.remove('hidden');
    const listEl = ensureElement('students-modal-list');
    app.setStudentsBatchSelectMode(true, { clearSelection: false });
    assert.ok(listEl.innerHTML.includes('data-student-action="fix-invalid"'));
  }],

  ['native Share sends files-only payload, handles AbortError silently, and desktop fallback downloads separately', async (html) => {
    const { app, sandbox } = createAppTestContext({ html });
    const makeBlob = (name) => { const b = new sandbox.Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' }); b.name = name; return b; };
    const [blobA, blobB] = [makeBlob('علی 1.pdf'), makeBlob('سارا 2.pdf')];
    const items = [
      { file: blobA, fileName: 'علی 1.pdf', pageCount: 4, sizeBytes: 4 },
      { file: blobB, fileName: 'سارا 2.pdf', pageCount: 4, sizeBytes: 4 },
    ];

    assert.equal(app.canSharePdfFiles([blobA, blobB]), false);
    const downloaded = [];
    sandbox.document.createElement = (tag) => {
      const el = createFakeElement();
      el.tagName = String(tag || 'div').toUpperCase();
      if (el.tagName === 'A') el.click = () => downloaded.push(el.download);
      return el;
    };
    sandbox.URL.createObjectURL = (b) => `blob:test/${b.name}`;
    sandbox.URL.revokeObjectURL = () => {};
    assert.equal(await app.downloadGeneratedBatchPdfsSeparately(items), 2);
    assert.deepEqual(downloaded, ['علی 1.pdf', 'سارا 2.pdf']);

    const payloads = [];
    sandbox.navigator.canShare = (d) => Boolean(d?.files?.length);
    sandbox.navigator.share = async (d) => payloads.push(d);
    assert.equal(app.canSharePdfFiles([blobA, blobB]), true);
    assert.equal((await app.shareGeneratedBatchPdfs(items)).ok, true);
    assert.deepEqual(Array.from(Object.keys(payloads[0])), ['files']);

    sandbox.navigator.share = async () => { const e = new Error('cancelled'); e.name = 'AbortError'; throw e; };
    assert.equal((await app.shareGeneratedBatchPdfs(items)).reason, 'aborted');
  }],

  ['print CSS prevents WebKit flex pagination & mobile media leaks, and PDF capture CSS hardens iOS font rendering', async (html) => {
    const printCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '04-print-auth.css'), 'utf8');
    const mobileCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '03b-editor-mobile.css'), 'utf8');

    assert.match(printCss, /html\.is-printing,\s*body\.is-printing\s*\{[^}]*display:\s*block\s*!important;/s);
    assert.match(printCss, /@media print\s*\{\s*html,\s*body\s*\{[^}]*display:\s*block\s*!important;/s);
    assert.match(printCss, /@media print\s*\{[\s\S]*?#pdf-pages-wrapper\s*\{[^}]*transition:\s*none\s*!important;/s);
    assert.equal(/@media\s*\(max-width:/i.test(mobileCss), false, 'mobile max-width queries must be scoped to screen');
    assert.equal(/@media\s*\(max-width:/i.test(printCss), false, 'print/auth max-width queries must be scoped to screen');
    assert.ok(printCss.includes('#batch-pdf-modal-overlay') && printCss.includes('#batch-pdf-render-stage'));

    const { app, sandbox } = createAppTestContext({ html });
    const styleEl = createFakeElement('custom-app-styles');
    styleEl.textContent = "@font-face{font-family:'Dana';src:url('data:font/woff2;base64,AA==') format('woff2');font-display:swap;}";
    const origGetById = sandbox.document.getElementById;
    sandbox.document.getElementById = (id) => (id === 'custom-app-styles' ? styleEl : origGetById(id));
    const captureCss = await app.buildPdfCaptureInlineCss();
    assert.ok(captureCss.includes('font-display:block') && captureCss.includes('display: block !important;') && captureCss.includes('-webkit-text-size-adjust: 100% !important;'));
  }],

  ['handlePrintPdf uses native window.print on desktop without transform transitions and routes iOS to client-side A4 PDF exporter', async (html) => {
    // 1. Desktop: clears transition before transform and invokes native window.print()
    {
      const { app, sandbox, ensureElement } = createAppTestContext({ html });
      app.setState(app.getSampleState());
      const pagesWrapper = ensureElement('pdf-pages-wrapper');
      pagesWrapper.style.transform = 'scale(0.5)';
      pagesWrapper.style.transition = 'transform 0.15s ease-out';

      const winListeners = new Map();
      sandbox.addEventListener = (ev, fn) => { if (!winListeners.has(ev)) winListeners.set(ev, []); winListeners.get(ev).push(fn); };
      sandbox.removeEventListener = (ev, fn) => { const a = winListeners.get(ev); if (a) winListeners.set(ev, a.filter((f) => f !== fn)); };
      let printCalled = 0;
      let snap = null;
      sandbox.print = () => { printCalled++; snap = { transition: pagesWrapper.style.transition, transform: pagesWrapper.style.transform }; };

      assert.equal(app.isIosDevice(), false);
      assert.equal(app.shouldUseClientPdfExporterForPrint(), false);
      app.handlePrintPdf();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(printCalled, 1);
      assert.deepEqual(snap, { transition: 'none', transform: 'none' });
      assert.equal(sandbox.document.body.classList.contains('is-printing'), true);
      (winListeners.get('afterprint') || []).slice().forEach((fn) => fn());
      assert.equal(sandbox.document.body.classList.contains('is-printing'), false);
    }

    // 2. iOS (iPhone & iPadOS desktop-class UA): routes handlePrintPdf to client-side A4 PDF exporter
    {
      const { app, sandbox } = createAppTestContext({ html, innerWidth: 390 });
      sandbox.navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
      sandbox.navigator.canShare = (d) => Boolean(d?.files?.length);
      sandbox.navigator.share = async () => {};
      assert.equal(app.isIosDevice(), true);
      sandbox.navigator.userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
      sandbox.navigator.platform = 'MacIntel';
      sandbox.navigator.maxTouchPoints = 5;
      assert.equal(app.isIosDevice(), true);
      assert.equal(app.shouldUseClientPdfExporterForPrint(), true);

      const sample = app.getSampleState();
      sample.student.fullName = 'سارا آیفون';
      sample.student.weeksPassed = '۳';
      app.setState(sample);

      let nativePrintCalls = 0;
      sandbox.print = () => { nativePrintCalls++; };
      const createdById = new Map();
      const fakePage = createFakeElement('pdf-page-1');
      fakePage.offsetWidth = 1123; fakePage.offsetHeight = 794;
      fakePage.cloneNode = () => createFakeElement('cloned-page');
      const fakeJpegB64 = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]).toString('base64');

      let modalCardEl = null;
      const origGetById = sandbox.document.getElementById;
      sandbox.document.createElement = (tag) => {
        const el = createFakeElement();
        el.tagName = String(tag || 'div').toUpperCase();
        if (el.tagName === 'CANVAS') {
          el.getContext = () => ({ fillStyle: '', imageSmoothingEnabled: true, imageSmoothingQuality: 'high', fillRect: () => {}, drawImage: () => {} });
          el.toDataURL = () => `data:image/jpeg;base64,${fakeJpegB64}`;
        }
        let htmlVal = '';
        Object.defineProperty(el, 'innerHTML', {
          get: () => htmlVal,
          set: (v) => {
            htmlVal = String(v ?? '');
            if (el.id === 'batch-pdf-modal-overlay' && htmlVal.includes('batch-pdf-modal-card')) modalCardEl = createFakeElement('batch-pdf-modal-card');
          },
          configurable: true,
        });
        el.querySelector = (s) => (s === '#batch-pdf-modal-card' ? modalCardEl : null);
        el.querySelectorAll = (s) => (s === '.a4-page' ? [fakePage] : []);
        el.remove = () => { if (el.id) createdById.delete(el.id); };
        return el;
      };
      sandbox.document.createElementNS = (_ns, tag) => { const el = createFakeElement(); el.tagName = String(tag || 'div').toUpperCase(); return el; };
      sandbox.document.body.appendChild = (el) => { if (el?.id) createdById.set(el.id, el); return el; };
      sandbox.document.getElementById = (id) => (createdById.has(id) ? createdById.get(id) : origGetById(id));
      sandbox.document.querySelectorAll = (s) => (s === '#batch-pdf-modal-overlay' && createdById.has('batch-pdf-modal-overlay') ? [createdById.get('batch-pdf-modal-overlay')] : []);
      sandbox.XMLSerializer = class { serializeToString() { return '<body xmlns="http://www.w3.org/1999/xhtml"><div class="a4-page"></div></body>'; } };
      let capturedSvgSrc = '';
      sandbox.Image = class {
        set src(v) {
          if (v) capturedSvgSrc = String(v);
          setTimeout(() => { if (typeof this.onload === 'function') this.onload(); }, 0);
        }
      };

      const result = await app.handlePrintPdf();
      assert.equal(nativePrintCalls, 0);
      assert.ok(result?.file);
      assert.equal(result.fileName, 'سارا آیفون 3.pdf');
      assert.equal(result.pageCount, 1);
      assert.ok(capturedSvgSrc.includes('font-size%3A16px'), 'SVG capture shell must lock root font-size:16px');
      assert.ok(modalCardEl?.innerHTML.includes('id="btn-batch-pdf-native-share"') && modalCardEl?.innerHTML.includes('id="btn-batch-pdf-download-all"'));
    }
  }],
];
