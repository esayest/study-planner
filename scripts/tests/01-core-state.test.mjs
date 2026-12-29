import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { listOrderedFiles } from '../build.mjs';
import { buildUpdatePlan } from '../bump-version.mjs';
import { ROOT_DIR, createAppTestContext } from './harness.mjs';

export const tests = [
  ['version bump keeps all versioned files, schemaVersion, and badge exact', (html) => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8').replace(/^\uFEFF/, ''));
    const { app, versionBadge } = createAppTestContext({ html });
    assert.equal(app.version, pkg.version);
    assert.equal(app.schemaVersion, 8);
    assert.equal(versionBadge.textContent, app.toPersianDigits(pkg.version));
    for (const version of [app.version, '9.8.7']) {
      const plan = buildUpdatePlan(version);
      const readme = plan.find((item) => item.relativePath === 'README.md').content;
      const serviceWorker = plan.find((item) => item.relativePath === 'sw.js').content;
      assert.equal(readme.match(/Study Planner — نسخه (\S+) \(Web & PWA Edition\)/)?.[1], app.toPersianDigits(version));
      assert.equal(serviceWorker.match(/\*\s*نسخه:\s*(\S+)/)?.[1], version);
      if (version === app.version) {
        assert.ok(plan.every((item) => !item.changed), 'All seven versioned files must already match the current release');
      }
    }
  }],

  ['initial & sample states are valid', (html) => {
    const { app } = createAppTestContext({ html });
    const init = app.getInitialState();
    assert.equal(init.meta.schemaVersion, 8);
    assert.equal(init.student.counselorPrivateNotes, '');
    assert.equal(init.report.showGrade10 && init.report.showGrade11 && init.report.showGrade12, true);

    const sample = app.getSampleState();
    assert.equal(sample.meta.schemaVersion, 8);
    assert.equal(sample.report.showGrade10 && sample.report.showGrade11 && sample.report.showGrade12, true);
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
    assert.equal(fromV6.report.showGrade10 && fromV6.report.showGrade11 && fromV6.report.showGrade12, true);

    const fromV7 = app.normalizeState({ meta: { schemaVersion: 7 }, student: { fullName: 'تست ۷' }, report: { showFarhangian: true } });
    assert.equal(fromV7.meta.schemaVersion, 8);
    assert.equal(fromV7.report.showGrade10 && fromV7.report.showGrade11 && fromV7.report.showGrade12, true);

    const explicitHidden = app.normalizeState({
      meta: { schemaVersion: 8 },
      student: { fullName: 'تست ۸' },
      report: { showGrade10: false, showGrade11: true, showGrade12: false },
    });
    assert.deepEqual(
      [explicitHidden.report.showGrade10, explicitHidden.report.showGrade11, explicitHidden.report.showGrade12],
      [false, true, false]
    );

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
    assert.ok(!previewHtml.includes('SECRET_COUNSELOR') && !previewHtml.includes('SECOND_PRIVATE_LINE'));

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
    const days = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat_2', 'sun_2', 'mon_2'].map((key) => ({ key }));
    const pages = app.partitionPlannerDays(days, normalized.planner, 11);
    assert.ok(pages.length >= 2 && pages.every((p) => p.length <= 7));
  }],

  ['parseTimeframeEndDate handles Persian names, digits, typos, reversed ranges & year rollover', (html) => {
    const { app } = createAppTestContext({ html });
    const opts = { academicYear: '۱۴۰۵ - ۱۴۰۶', referenceDate: new Date('2026-12-12T06:00:00Z') };

    assert.equal(app.jalaliToIsoDate(1405, 9, 21), '2026-12-12');
    assert.deepEqual({ ...app.gregorianToJalali(2026, 12, 12) }, { jy: 1405, jm: 9, jd: 21 });

    const cases = [
      ['15 آبان تا 20 آبان', '2026-11-11'],
      ['۱۵ آذر تا ۲۱ آذر', '2026-12-12'],
      ['۱۶ تا ۲۲ اذر', '2026-12-13'],
      ['8تا14 آذر', '2026-12-05'],
      ['۱۴۰۵/۰۹/۱۹ تا ۱۴۰۵/۰۹/۲۵', '2026-12-16'],
      ['۱۴۰۵/۹/۲۶-۱۴۰۵/۹/۲۲', '2026-12-17'],
      ['11/9 until 17/9', '2026-12-08'],
      ['۱۵ آذر تا ۲۰ ذر', '2026-12-11'],
      ['۲۸ اسفند تا ۵ فروردین', '2027-03-25'],
      ['15 آبان تا 21 آبان پنج‌شنبه', '2026-11-12'],
      ['1405/08/20 پنج‌شنبه', '2026-11-11'],
      ['10/08/1405 تا 16/08/1405', '2026-11-07'],
      ['25/09/05 تا 02/10/05', '2026-12-23'],
      ['۱۵ آذر ماه تا ۲۰', '2026-12-11', '2026-12-06'],
      ['۱۵ آبانماه تا ۲۲ آبانماه', '2026-11-13', '2026-11-06'],
      ['۲۸ آبان تا ۴ آذرماه', '2026-11-25', '2026-11-19'],
      ['۱۴۰۵/۰۹/۱۵ تا ۲۲', '2026-12-13', '2026-12-06'],
      ['۱۴۰۵/۰۸/۲۸ تا ۴ آذر', '2026-11-25', '2026-11-19'],
      ['۲۸ آبان تا ۰۴/۰۹/۱۴۰۵', '2026-11-25', '2026-11-19'],
      ['۱۴۰۴/۱۲/۲۸ تا ۵ فروردین', '2026-03-25', '2026-03-19'],
    ];
    for (const [input, endIso, startIso] of cases) {
      const res = app.parseTimeframeEndDate(input, opts);
      assert.equal(res?.isoDate, endIso, `endIso mismatch for "${input}"`);
      if (startIso) assert.equal(res?.startIsoDate, startIso, `startIso mismatch for "${input}"`);
    }
    for (const bad of ['۱۸ آذر تا', '۱۴۰۵/۰۸/۲۰ به', '']) {
      assert.equal(app.parseTimeframeEndDate(bad, opts), null, `expected null for "${bad}"`);
    }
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
    assert.ok(app.getCachedMeasuredHeights() && typeof app.getCachedMeasuredHeights() === 'object');
    const pages = app.partitionPlannerDays(
      [{ key: 'sat', label: 'شنبه' }, { key: 'sun', label: 'یکشنبه' }],
      app.getState().planner,
      app.getState().planner.rowCount
    );
    assert.ok(Array.isArray(pages) && pages.length === 1);
  }],

  ['Safari < 16.4 compatibility: zero regex lookbehinds in src/js and long highlighted sentence split works', (html) => {
    const srcJsDir = path.join(ROOT_DIR, 'src', 'js');
    for (const file of listOrderedFiles(srcJsDir, '.js')) {
      const content = fs.readFileSync(path.join(srcJsDir, file), 'utf8');
      assert.equal(/\(\?<[=!]/.test(content), false, `Found ES2018 lookbehind in src/js/${file} (breaks Safari < 16.4)`);
    }
    const { app } = createAppTestContext({ html });
    const longLine = `${'مرور دقیق [[hl]]فصل اول زیست[[/hl]] با تست زمان‌دار. '.repeat(9)}جمع‌بندی نهایی!`;
    const pages = app.partitionStudentNotes(longLine, 430, 580);
    assert.ok(Array.isArray(pages) && pages.length >= 1);
    const joined = pages.flat().join(' ');
    assert.ok(joined.includes('[[hl]]فصل اول زیست[[/hl]]') && joined.includes('جمع‌بندی نهایی!'));
  }],
];
