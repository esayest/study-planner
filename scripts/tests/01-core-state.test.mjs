import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { listOrderedFiles } from '../build.mjs';
import { buildUpdatePlan } from '../bump-version.mjs';
import { ROOT_DIR, createAppTestContext } from './harness.mjs';

export const tests = [
  ['version bump keeps documentation and service-worker versions exact', (html) => {
    const { app } = createAppTestContext({ html });
    for (const version of [app.version, '9.8.7']) {
      const plan = buildUpdatePlan(version);
      const readme = plan.find(item => item.relativePath === 'README.md').content;
      const serviceWorker = plan.find(item => item.relativePath === 'sw.js').content;
      assert.equal(readme.match(/Study Planner — نسخه (\S+) \(Web & PWA Edition\)/)?.[1], app.toPersianDigits(version));
      assert.equal(serviceWorker.match(/\*\s*نسخه:\s*(\S+)/)?.[1], version);
      if (version === app.version) {
        assert.ok(plan.every(item => !item.changed), 'All seven versioned files must already match the current release');
      }
    }
  }],
  ['version & schemaVersion match package.json', (html) => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8').replace(/^\uFEFF/, ''));
    const { app, versionBadge } = createAppTestContext({ html });
    assert.equal(app.version, pkg.version);
    assert.equal(app.schemaVersion, 8);
    assert.equal(versionBadge.textContent, app.toPersianDigits(pkg.version));
  }],
  ['initial & sample states are valid', (html) => {
    const { app } = createAppTestContext({ html });
    const init = app.getInitialState();
    assert.equal(init.meta.schemaVersion, 8);
    assert.equal(init.student.counselorPrivateNotes, '');
    assert.equal(init.report.showGrade10, true);
    assert.equal(init.report.showGrade11, true);
    assert.equal(init.report.showGrade12, true);
    const sample = app.getSampleState();
    assert.equal(sample.meta.schemaVersion, 8);
    assert.equal(sample.report.showGrade10, true);
    assert.equal(sample.report.showGrade11, true);
    assert.equal(sample.report.showGrade12, true);
    assert.ok(sample.student.counselorPrivateNotes.length > 0);
    const val = app.validateState(sample);
    assert.equal(val.isValid, true);
    assert.equal(val.warnings.length, 0);
  }],
  ['schema migration v0/v6/v7 -> v8 & legacy counselorNotes compatibility', (html) => {
    const { app } = createAppTestContext({ html });
    const fromV6 = app.normalizeState({ meta: { schemaVersion: 6 }, student: { fullName: 'تست', extraNotes: 'نکته ۱' } });
    assert.equal(fromV6.meta.schemaVersion, 8);
    assert.equal(fromV6.student.extraNotes, 'نکته ۱');
    assert.equal(fromV6.student.counselorPrivateNotes, '');
    assert.equal(fromV6.report.showGrade10, true);
    assert.equal(fromV6.report.showGrade11, true);
    assert.equal(fromV6.report.showGrade12, true);

    const fromV7 = app.normalizeState({ meta: { schemaVersion: 7 }, student: { fullName: 'تست ۷' }, report: { showFarhangian: true } });
    assert.equal(fromV7.meta.schemaVersion, 8);
    assert.equal(fromV7.report.showGrade10, true);
    assert.equal(fromV7.report.showGrade11, true);
    assert.equal(fromV7.report.showGrade12, true);

    const explicitHidden = app.normalizeState({
      meta: { schemaVersion: 8 },
      student: { fullName: 'تست ۸' },
      report: { showGrade10: false, showGrade11: true, showGrade12: false },
    });
    assert.equal(explicitHidden.report.showGrade10, false);
    assert.equal(explicitHidden.report.showGrade11, true);
    assert.equal(explicitHidden.report.showGrade12, false);

    const legacyOnly = app.normalizeState({ student: { fullName: 'قدیمی', counselorNotes: 'نکته قدیمی' } });
    assert.equal(legacyOnly.student.extraNotes, 'نکته قدیمی');
    assert.equal(legacyOnly.student.counselorPrivateNotes, '');

    const dual = app.normalizeState({ student: { fullName: 'دوتایی', extraNotes: 'عمومی', counselorNotes: 'محرمانه' } });
    assert.equal(dual.student.extraNotes, 'عمومی');
    assert.equal(dual.student.counselorPrivateNotes, 'محرمانه');

    const alias = app.normalizeState({ student: { fullName: 'مستعار', privateNotes: 'یادداشت داخلی' } });
    assert.equal(alias.student.counselorPrivateNotes, 'یادداشت داخلی');
  }],
  ['highlight-aware length validation for extraNotes & counselorPrivateNotes', (html) => {
    const { app } = createAppTestContext({ html });
    const maxLen = app.fieldMaxLengths.student.counselorPrivateNotes;
    const exactHl = `[[hl]]${'ا'.repeat(maxLen)}[[/hl]]`;
    const state = app.normalizeState({
      student: {
        fullName: 'علی', counselorName: 'مشاور', supervisorCounselor: 'ناظر',
        fieldOfStudy: 'علوم تجربی', extraNotes: 'نکته', counselorPrivateNotes: exactHl,
      },
    });
    assert.equal(state.student.counselorPrivateNotes, exactHl);
    assert.equal(app.validateState(state).warnings.length, 0);

    const overState = structuredClone(state);
    overState.student.counselorPrivateNotes = `[[hl]]${'ا'.repeat(maxLen + 1)}[[/hl]]`;
    const warnRes = app.validateState(overState);
    assert.equal(warnRes.warnings.length, 1);
    assert.ok(warnRes.warnings[0].includes('یادداشت‌ها (برای مشاور)'));
  }],
  ['split dossier isolates counselorPrivateNotes from A4 preview', (html) => {
    const ctx = createAppTestContext({ html });
    const { app } = ctx;
    const state = app.normalizeState({
      student: {
        fullName: 'علیرضا محمدی', counselorName: 'محمد شکیبا', supervisorCounselor: 'دکتر فروتن کیا',
        fieldOfStudy: 'علوم تجربی', extraNotes: 'PUBLIC_NOTE_123',
        counselorPrivateNotes: '[[hl]]SECRET_COUNSELOR_999[[/hl]]\nSECOND_PRIVATE_LINE',
      },
    });
    app.setState(state);
    app.switchTab('student');

    const previewHtml = ctx.getPreviewHtml();
    assert.ok(previewHtml.includes('PUBLIC_NOTE_۱۲۳'));
    assert.ok(!previewHtml.includes('SECRET_COUNSELOR'));
    assert.ok(!previewHtml.includes('SECOND_PRIVATE_LINE'));

    const editorHtml = ctx.getEditorHtml();
    assert.ok(editorHtml.includes('id="dossier-counselor-notes-textarea"'));
    assert.ok(editorHtml.includes('<mark class="marker-hl">SECRET_COUNSELOR_999</mark>'));
    assert.equal(ctx.counselorCounter.textContent, '۲ یادداشت');

    state.student.counselorPrivateNotes = '  \n  ';
    app.setState(state);
    app.updateCounselorPrivateNotesCounter();
    assert.equal(ctx.counselorCounter.textContent, 'بدون یادداشت');
  }],
  ['sanitizeObjectKeys strips prototype pollution keys', (html) => {
    const { app } = createAppTestContext({ html });
    const payload = JSON.parse('{"__proto__":{"polluted":true},"nested":{"constructor":"bad","ok":1}}');
    app.sanitizeObjectKeys(payload);
    assert.equal(Object.prototype.hasOwnProperty.call(payload, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(payload.nested, 'constructor'), false);
    assert.equal(payload.nested.ok, 1);
  }],
  ['planner supports 10-11 parts & partitions >7 days across pages', (html) => {
    const { app } = createAppTestContext({ html });
    const state = app.getInitialState();
    state.planner.rowCount = 11;
    state.planner.dayCount = 10;
    const normalized = app.normalizeState(state);
    assert.equal(normalized.planner.blocks.length, 11);
    const days = Array.from({ length: 10 }, (_, i) => ({
      key: i < 7 ? ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'][i] : ['sat_2', 'sun_2', 'mon_2'][i - 7],
    }));
    const pages = app.partitionPlannerDays(days, normalized.planner, 11);
    assert.ok(pages.length >= 2 && pages.every((p) => p.length <= 7));
  }],
  ['parseTimeframeEndDate handles Persian names, digits, typos, reversed ranges & year rollover', (html) => {
    const { app } = createAppTestContext({ html });
    const ref = new Date('2026-12-12T06:00:00Z');
    const opts = { academicYear: '۱۴۰۵ - ۱۴۰۶', referenceDate: ref };

    assert.equal(app.jalaliToIsoDate(1405, 9, 21), '2026-12-12');
    assert.deepEqual({ ...app.gregorianToJalali(2026, 12, 12) }, { jy: 1405, jm: 9, jd: 21 });

    assert.equal(app.parseTimeframeEndDate('15 آبان تا 20 آبان', opts)?.isoDate, '2026-11-11');
    assert.equal(app.parseTimeframeEndDate('۱۵ آذر تا ۲۱ آذر', opts)?.isoDate, '2026-12-12');
    assert.equal(app.parseTimeframeEndDate('۱۶ تا ۲۲ اذر', opts)?.isoDate, '2026-12-13');
    assert.equal(app.parseTimeframeEndDate('8تا14 آذر', opts)?.isoDate, '2026-12-05');
    assert.equal(app.parseTimeframeEndDate('۱۴۰۵/۰۹/۱۹ تا ۱۴۰۵/۰۹/۲۵', opts)?.isoDate, '2026-12-16');
    assert.equal(app.parseTimeframeEndDate('۱۴۰۵/۹/۲۶-۱۴۰۵/۹/۲۲', opts)?.isoDate, '2026-12-17');
    assert.equal(app.parseTimeframeEndDate('11/9 until 17/9', opts)?.isoDate, '2026-12-08');
    assert.equal(app.parseTimeframeEndDate('۱۵ آذر تا ۲۰ ذر', opts)?.isoDate, '2026-12-11');
    assert.equal(app.parseTimeframeEndDate('۲۸ اسفند تا ۵ فروردین', opts)?.isoDate, '2027-03-25');
    assert.equal(app.parseTimeframeEndDate('15 آبان تا 21 آبان پنج‌شنبه', opts)?.isoDate, '2026-11-12');
    assert.equal(app.parseTimeframeEndDate('1405/08/20 پنج‌شنبه', opts)?.isoDate, '2026-11-11');
    assert.equal(app.parseTimeframeEndDate('10/08/1405 تا 16/08/1405', opts)?.isoDate, '2026-11-07');
    assert.equal(app.parseTimeframeEndDate('05/08/1405 تا 11/08/1405', opts)?.isoDate, '2026-11-02');
    assert.equal(app.parseTimeframeEndDate('25/09/05 تا 02/10/05', opts)?.isoDate, '2026-12-23');
    assert.equal(app.parseTimeframeEndDate('۱۸ آذر تا', opts), null);
    assert.equal(app.parseTimeframeEndDate('۱۴۰۵/۰۸/۲۰ به', opts), null);
    assert.equal(app.parseTimeframeEndDate('', opts), null);

    // Regression: «ماه» suffix, attached «*ماه», numeric + bare end day, and mixed numeric + named ranges
    const r1 = app.parseTimeframeEndDate('۱۵ آذر ماه تا ۲۰', opts);
    assert.equal(r1?.isoDate, '2026-12-11');
    assert.equal(r1?.startIsoDate, '2026-12-06');

    const r2 = app.parseTimeframeEndDate('۱۵ آبانماه تا ۲۲ آبانماه', opts);
    assert.equal(r2?.isoDate, '2026-11-13');
    assert.equal(r2?.startIsoDate, '2026-11-06');

    const r3 = app.parseTimeframeEndDate('۲۸ آبان تا ۴ آذرماه', opts);
    assert.equal(r3?.isoDate, '2026-11-25');
    assert.equal(r3?.startIsoDate, '2026-11-19');

    const r4 = app.parseTimeframeEndDate('۱۴۰۵/۰۹/۱۵ تا ۲۲', opts);
    assert.equal(r4?.isoDate, '2026-12-13');
    assert.equal(r4?.startIsoDate, '2026-12-06');

    const r5 = app.parseTimeframeEndDate('۱۴۰۵/۰۹/۱۵ تا ۲۲ آذر', opts);
    assert.equal(r5?.isoDate, '2026-12-13');
    assert.equal(r5?.startIsoDate, '2026-12-06');

    const r6 = app.parseTimeframeEndDate('۱۴۰۵/۰۸/۲۸ تا ۴ آذر', opts);
    assert.equal(r6?.isoDate, '2026-11-25');
    assert.equal(r6?.startIsoDate, '2026-11-19');

    const r7 = app.parseTimeframeEndDate('۲۸ آبان تا ۰۴/۰۹/۱۴۰۵', opts);
    assert.equal(r7?.isoDate, '2026-11-25');
    assert.equal(r7?.startIsoDate, '2026-11-19');

    const r8 = app.parseTimeframeEndDate('۱۴۰۴/۱۲/۲۸ تا ۵ فروردین', opts);
    assert.equal(r8?.isoDate, '2026-03-25');
    assert.equal(r8?.startIsoDate, '2026-03-19');
  }],
  ['corrupted measured heights JSON does not crash startup or stringify pagination math', (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;

    assert.deepEqual({ ...sync.sanitizeMeasuredHeightsCache(123) }, {});
    assert.deepEqual({ ...sync.sanitizeMeasuredHeightsCache({ '6': 'bad' }) }, {});
    assert.deepEqual({ ...sync.sanitizeMeasuredHeightsCache({ '6': { sat: { sig: 'x', height: '100' } } }) }, {});
    assert.deepEqual(
      JSON.parse(JSON.stringify(sync.sanitizeMeasuredHeightsCache({ '6': { sat: { sig: 'ok', height: 95 } } }))),
      { '6': { sat: { sig: 'ok', height: 95 } } }
    );

    sandbox.localStorage.setItem('forootan_kia_measured_heights_v3', '123');
    sync.initApp({ deferInitialRender: false });
    assert.equal(typeof app.getCachedMeasuredHeights(), 'object');
    assert.ok(app.getCachedMeasuredHeights() !== null);
    const pages = app.partitionPlannerDays(
      [{ key: 'sat', label: 'شنبه' }, { key: 'sun', label: 'یکشنبه' }],
      app.getState().planner,
      app.getState().planner.rowCount
    );
    assert.ok(Array.isArray(pages) && pages.length === 1);
    app.cancelPendingSave();
  }],
  ['Safari < 16.4 compatibility: zero regex lookbehinds in src/js and long highlighted sentence split works', (html) => {
    const srcJsDir = path.join(ROOT_DIR, 'src', 'js');
    for (const file of listOrderedFiles(srcJsDir, '.js')) {
      const content = fs.readFileSync(path.join(srcJsDir, file), 'utf8');
      assert.equal(
        /\(\?<[=!]/.test(content),
        false,
        `Found ES2018 lookbehind in src/js/${file} (breaks Safari < 16.4)`
      );
    }
    const { app } = createAppTestContext({ html });
    const longLine = `${'مرور دقیق [[hl]]فصل اول زیست[[/hl]] با تست زمان‌دار. '.repeat(9)}جمع‌بندی نهایی!`;
    const pages = app.partitionStudentNotes(longLine, 430, 580);
    assert.ok(Array.isArray(pages) && pages.length >= 1);
    const joined = pages.flat().join(' ');
    assert.ok(joined.includes('[[hl]]فصل اول زیست[[/hl]]'));
    assert.ok(joined.includes('جمع‌بندی نهایی!'));
    app.cancelPendingSave();
  }],
];
