import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT_DIR, createAppTestContext, createFakeElement } from './harness.mjs';

export const tests = [
  ['batch PDF writer builds valid multi-page A4 landscape PDF 1.4 with accurate xref offsets', (html) => {
    const ctx = createAppTestContext({ html });
    const { app } = ctx;

    // Minimal valid-looking JPEG byte payloads (SOI ... EOI)
    const fakeJpeg1 = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]);
    const fakeJpeg2 = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x02, 0xAA, 0xBB, 0xFF, 0xD9]);

    assert.throws(() => app.buildA4LandscapePdfBytes([]), /صفحه‌ای/);

    const pdfBytes = app.buildA4LandscapePdfBytes([
      { bytes: fakeJpeg1, width: 2078, height: 1469 },
      { bytes: fakeJpeg2, width: 2078, height: 1469 },
    ]);
    assert.ok(ArrayBuffer.isView(pdfBytes) && pdfBytes.byteLength > 300);

    const latin1 = Buffer.from(pdfBytes).toString('latin1');
    assert.ok(latin1.startsWith('%PDF-1.4\n'), 'PDF must start with %PDF-1.4 header');
    assert.ok(latin1.includes('/Count 2'), 'Pages object must declare 2 pages');
    assert.ok(latin1.includes('/MediaBox [0 0 841.89 595.28]'), 'MediaBox must be landscape A4 in points');
    assert.ok(latin1.includes('/Width 2078 /Height 1469'), 'Image XObject dimensions must match canvas pixels');
    assert.ok(latin1.includes('/Filter /DCTDecode'), 'Image XObjects must use DCTDecode for JPEG streams');
    assert.ok(latin1.trimEnd().endsWith('%%EOF'), 'PDF must end with %%EOF');

    // Verify startxref points directly to "xref\n" and every xref object offset points to "<id> 0 obj"
    const startXrefMatch = latin1.match(/startxref\n(\d+)\n%%EOF/);
    assert.ok(startXrefMatch, 'startxref offset must be present');
    const xrefPos = Number(startXrefMatch[1]);
    assert.equal(latin1.slice(xrefPos, xrefPos + 5), 'xref\n', 'startxref must point accurately to xref table');

    const xrefSection = latin1.slice(xrefPos, latin1.indexOf('trailer\n', xrefPos));
    const entryLines = xrefSection.split('\n').slice(2).filter(Boolean);
    // 1 free entry (obj 0) + 2 root objects + 2*3 page objects = 9 entries
    assert.equal(entryLines.length, 9, 'xref must contain exactly 9 entries for a 2-page PDF');
    for (let objId = 1; objId <= 8; objId++) {
      const offset = Number(entryLines[objId].slice(0, 10));
      assert.equal(
        latin1.slice(offset, offset + `${objId} 0 obj`.length),
        `${objId} 0 obj`,
        `xref offset for object ${objId} must point exactly to "${objId} 0 obj"`
      );
    }
    app.cancelPendingSave();
  }],

  ['batch PDF filename generator matches single print naming and deduplicates collisions', (html) => {
    const ctx = createAppTestContext({ html });
    const { app } = ctx;

    const s1 = app.getInitialState();
    s1.student.fullName = 'علیرضا محمدی';
    s1.student.weeksPassed = '۵';

    const s2 = app.getInitialState();
    s2.student.fullName = 'علیرضا محمدی';
    s2.student.weeksPassed = '5';

    const s3 = app.getInitialState();
    s3.student.fullName = 'علیرضا محمدی';
    s3.student.weeksPassed = '5';

    const s4 = app.getInitialState();
    s4.student.fullName = 'سارا: کریمی/تست*';
    s4.student.weeksPassed = '';

    assert.equal(app.getSuggestedPdfTitleForState(s1), 'علیرضا محمدی 5');
    assert.equal(app.getSuggestedPdfTitleForState(s4), 'سارا کریمیتست');

    const names = Array.from(app.createUniquePdfFilenames([
      { state: s1, counselorLabel: 'مشاور الف' },
      { state: s2, counselorLabel: 'مشاور ب' },
      { state: s3, counselorLabel: 'مشاور ب' },
      { state: s4, counselorLabel: '' },
    ]));

    assert.deepEqual(names, [
      'علیرضا محمدی 5.pdf',
      'علیرضا محمدی 5 - مشاور ب.pdf',
      'علیرضا محمدی 5 (2).pdf',
      'سارا کریمیتست.pdf',
    ]);
    app.cancelPendingSave();
  }],

  ['students modal batch selection preserves selection across search, selects visible only, and resets on sign-out', (html) => {
    const ctx = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;

    const modal = ensureElement('students-manager-modal');
    modal.classList.remove('hidden');
    const listEl = ensureElement('students-modal-list');
    const searchEl = ensureElement('students-search-input');
    const normalRow = ensureElement('students-normal-actions-row');
    const toggleBtn = ensureElement('btn-toggle-students-batch-mode');
    const toolbar = ensureElement('students-batch-toolbar');
    const footer = ensureElement('students-batch-footer');
    const selectedLabel = ensureElement('students-batch-selected-label');
    const exportBtn = ensureElement('btn-students-batch-export');
    const selectAllBtn = ensureElement('btn-students-batch-select-all');
    toolbar.classList.add('hidden');
    footer.classList.add('hidden');

    sync.setStudentsListCache([
      { id: 'stu-1', counselor_id: 'c-1', full_name: 'علی رضایی', weeks_passed: '۳', field_of_study: 'علوم تجربی' },
      { id: 'stu-2', counselor_id: 'c-1', full_name: 'سارا محمدی', weeks_passed: '۴', field_of_study: 'ریاضی و فیزیک' },
      { id: 'stu-3', counselor_id: 'c-1', full_name: 'علی اکبری', weeks_passed: '۵', field_of_study: 'علوم انسانی' },
    ]);

    assert.equal(app.isStudentsBatchSelectMode(), false);
    app.setStudentsBatchSelectMode(true);
    assert.equal(app.isStudentsBatchSelectMode(), true);
    assert.equal(toggleBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(normalRow.classList.contains('hidden'), true, 'Batch mode must hide normal action row to stay uncluttered');
    assert.equal(toolbar.classList.contains('hidden'), false);
    assert.equal(footer.classList.contains('hidden'), false);
    assert.equal(exportBtn.disabled, true);
    assert.ok(listEl.innerHTML.includes('data-student-batch-row="stu-1"'), 'Batch mode must render selectable student rows');
    assert.equal(listEl.innerHTML.includes('data-student-action="delete"'), false, 'Batch mode must hide delete actions');

    // Filter to "علی" -> only stu-1 and stu-3 visible; select-all selects only visible items
    searchEl.value = 'علی';
    app.toggleSelectAllVisibleBatchStudents();
    assert.deepEqual(Array.from(app.getSelectedBatchStudentIds()).sort(), ['stu-1', 'stu-3']);
    assert.equal(exportBtn.disabled, false);
    assert.ok(selectedLabel.textContent.includes('۲'));
    assert.equal(selectAllBtn.textContent, 'لغو انتخاب همه');

    // Clear search -> stu-2 appears unchecked, stu-1 & stu-3 remain checked
    searchEl.value = '';
    app.toggleBatchStudentSelection('stu-2');
    assert.deepEqual(Array.from(app.getSelectedBatchStudentIds()).sort(), ['stu-1', 'stu-2', 'stu-3']);

    // Sign-out resets batch mode and clears all selections
    sync.resetWorkspaceOnSignOut();
    assert.equal(app.isStudentsBatchSelectMode(), false);
    assert.deepEqual(Array.from(app.getSelectedBatchStudentIds()), []);
    assert.equal(normalRow.classList.contains('hidden'), false);
    assert.equal(toolbar.classList.contains('hidden'), true);
    assert.equal(footer.classList.contains('hidden'), true);
    app.cancelPendingSave();
  }],

  ['collectAndValidateBatchPlans uses live active edits, batches server fetches, and strictly blocks incomplete plans', async (html) => {
    const ctx = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;

    const validActive = app.getSampleState();
    validActive.student.fullName = 'مریم زنده';
    validActive.student.weeksPassed = '۷';
    validActive.student.counselorName = 'مشاور تست';
    validActive.student.supervisorCounselor = 'دکتر شهروز فروتن کیا';
    validActive.student.fieldOfStudy = 'علوم تجربی';

    const validRemote = app.getSampleState();
    validRemote.student.fullName = 'رضا کلود';
    validRemote.student.weeksPassed = '۸';
    validRemote.student.counselorName = 'مشاور تست';
    validRemote.student.supervisorCounselor = 'دکتر شهروز فروتن کیا';
    validRemote.student.fieldOfStudy = 'ریاضی و فیزیک';

    const incompleteRemote = app.getInitialState();
    incompleteRemote.student.fullName = 'دانش‌آموز ناقص';
    incompleteRemote.student.counselorName = '';
    incompleteRemote.student.fieldOfStudy = '';

    const queriedIdsHistory = [];
    const mockRemoteRows = {
      'stu-active': { id: 'stu-active', full_name: 'مریم قدیمی', weeks_passed: '۶', plan_data: validRemote },
      'stu-remote': { id: 'stu-remote', full_name: 'رضا کلود', weeks_passed: '۸', plan_data: validRemote },
      'stu-invalid': { id: 'stu-invalid', full_name: 'دانش‌آموز ناقص', weeks_passed: '', plan_data: incompleteRemote },
    };

    sync.setAuthSession({ user: { id: 'u-counselor-1' }, access_token: 'tok-1' });
    sync.setUserProfile({ id: 'u-counselor-1', role: 'counselor', display_name: 'مشاور تست' });
    sync.setMockClient({
      from: (table) => {
        assert.equal(table, 'students');
        return {
          select: () => ({
            in: async (_col, ids) => {
              queriedIdsHistory.push(ids.slice());
              return {
                data: ids.map((id) => mockRemoteRows[id]).filter(Boolean),
                error: null,
              };
            },
          }),
        };
      },
    });
    sync.setStudentsListCache([
      { id: 'stu-active', counselor_id: 'u-counselor-1', full_name: 'مریم زنده', weeks_passed: '۷' },
      { id: 'stu-remote', counselor_id: 'u-counselor-1', full_name: 'رضا کلود', weeks_passed: '۸' },
      { id: 'stu-invalid', counselor_id: 'u-counselor-1', full_name: 'دانش‌آموز ناقص', weeks_passed: '' },
    ]);

    app.setState(validActive);
    sync.setActiveStudentTracking('stu-active', 'u-counselor-1', 'مریم زنده', '2026-01-01T00:00:00.000Z');

    // 1. Valid batch: stu-active uses live appState (not fetched), stu-remote fetched in one .in() query
    const okRes = await app.collectAndValidateBatchPlans(['stu-active', 'stu-remote']);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.plans.length, 2);
    assert.deepEqual(Array.from(queriedIdsHistory[0]), ['stu-remote'], 'Active student without unsaved rename must use live appState instead of re-fetching');
    assert.equal(okRes.plans[0].fileName, 'مریم زنده 7.pdf');
    assert.equal(okRes.plans[1].fileName, 'رضا کلود 8.pdf');

    // 2. Strict validation: including stu-invalid blocks entire batch and reports per-student errors
    const blockedRes = await app.collectAndValidateBatchPlans(['stu-active', 'stu-invalid']);
    assert.equal(blockedRes.ok, false);
    assert.equal(blockedRes.reason, 'invalid');
    assert.equal(blockedRes.invalidList.length, 1);
    assert.equal(blockedRes.invalidList[0].id, 'stu-invalid');
    assert.ok(blockedRes.invalidList[0].errors.length >= 2, 'Missing counselorName and fieldOfStudy must both be reported');

    // Rendering students modal in batch mode highlights the invalid row with a fix button
    const modal = ensureElement('students-manager-modal');
    modal.classList.remove('hidden');
    const listEl = ensureElement('students-modal-list');
    app.setStudentsBatchSelectMode(true, { clearSelection: false });
    assert.ok(listEl.innerHTML.includes('data-student-action="fix-invalid"'), 'Invalid batch row must expose quick fix button');
    app.cancelPendingSave();
  }],

  ['native Share sends files-only payload, handles AbortError silently, and desktop fallback downloads separately', async (html) => {
    const ctx = createAppTestContext({ html });
    const { app, sandbox } = ctx;

    const blobA = new sandbox.Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' });
    blobA.name = 'علی 1.pdf';
    const blobB = new sandbox.Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' });
    blobB.name = 'سارا 2.pdf';
    const items = [
      { file: blobA, fileName: 'علی 1.pdf', pageCount: 4, sizeBytes: 4 },
      { file: blobB, fileName: 'سارا 2.pdf', pageCount: 4, sizeBytes: 4 },
    ];

    // 1. Desktop (no navigator.share): canSharePdfFiles is false & separate-file downloads fire cleanly
    assert.equal(app.canSharePdfFiles([blobA, blobB]), false);

    const downloaded = [];
    const origCreateElement = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const el = createFakeElement();
      el.tagName = String(tag || 'div').toUpperCase();
      if (el.tagName === 'A') {
        el.click = () => downloaded.push({ href: el.href, download: el.download });
      }
      return el;
    };
    const origCreateObjectUrl = sandbox.URL.createObjectURL;
    const origRevokeObjectUrl = sandbox.URL.revokeObjectURL;
    sandbox.URL.createObjectURL = (b) => `blob:test/${b.name || 'file'}`;
    sandbox.URL.revokeObjectURL = () => {};
    try {
      const dlCount = await app.downloadGeneratedBatchPdfsSeparately(items);
      assert.equal(dlCount, 2);
      assert.deepEqual(downloaded.map((d) => d.download), ['علی 1.pdf', 'سارا 2.pdf']);
    } finally {
      sandbox.document.createElement = origCreateElement;
      sandbox.URL.createObjectURL = origCreateObjectUrl;
      sandbox.URL.revokeObjectURL = origRevokeObjectUrl;
    }

    // 2. Mobile Share-capable browser: sends ONLY { files } with zero text/title keys
    const sharePayloads = [];
    sandbox.navigator.canShare = (data) => Boolean(data && Array.isArray(data.files) && data.files.length > 0);
    sandbox.navigator.share = async (data) => {
      sharePayloads.push(data);
    };
    assert.equal(app.canSharePdfFiles([blobA, blobB]), true);
    const shareRes = await app.shareGeneratedBatchPdfs(items);
    assert.equal(shareRes.ok, true);
    assert.equal(sharePayloads.length, 1);
    assert.deepEqual(Array.from(Object.keys(sharePayloads[0])), ['files'], 'Web Share payload must pass ONLY files for cross-messenger compatibility');
    assert.equal(sharePayloads[0].files.length, 2);

    // 3. User cancelling OS Share Sheet (AbortError) returns aborted without throwing
    sandbox.navigator.share = async () => {
      const err = new Error('User cancelled');
      err.name = 'AbortError';
      throw err;
    };
    const abortRes = await app.shareGeneratedBatchPdfs(items);
    assert.equal(abortRes.ok, false);
    assert.equal(abortRes.reason, 'aborted');

    // 4. Template and print CSS include batch PDF controls and print-hide selectors
    assert.ok(html.includes('id="btn-toggle-students-batch-mode"'));
    assert.ok(html.includes('id="students-batch-footer"'));
    const printCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '04-print-auth.css'), 'utf8');
    assert.ok(printCss.includes('#batch-pdf-modal-overlay'), 'Print CSS must hide batch PDF modal');
    assert.ok(printCss.includes('#batch-pdf-render-stage'), 'Print CSS must hide off-screen render stage');
    app.cancelPendingSave();
  }],
];
