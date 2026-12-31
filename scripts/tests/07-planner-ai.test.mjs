import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as nodeModule from 'node:module';
import assert from 'node:assert/strict';
import {
  ROOT_DIR,
  createAppTestContext,
  createMockAiModal,
  createUndoTestContext,
  flushMicrotasks,
} from './harness.mjs';

const WEEK_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function makeWeekBlocks(cellFn) {
  return Array.from({ length: 6 }, (_, r) => {
    const row = {};
    for (const dk of WEEK_KEYS) row[dk] = cellFn ? cellFn(dk, r) : { topic: `مبحث ${dk} پ${r + 1}`, tests: '۱۵ تست' };
    return row;
  });
}

function setupAdminAiContext(html, extraOpts = {}) {
  const ctx = createAppTestContext({ html, exposeUndoForTest: true, exposeCloudSyncForTest: true, ...extraOpts });
  ctx.sandbox.undoTest.setUserProfile({ id: 'u1', username: 'admin1', role: 'admin' });
  ctx.sandbox.cloudSyncTest.setAuthSession({ user: { id: 'u1' } });
  ctx.sandbox.cloudSyncTest.setMockClient({
    auth: { async getSession() { return { data: { session: { access_token: 'admin-jwt' } }, error: null }; } },
  });
  return ctx;
}

export const tests = [
  ['Jalali week and timeframe advancement handles month, year, numeric, and empty cases', (html) => {
    const { app } = createAppTestContext({ html });
    assert.equal(app.incrementWeeksPassed('1'), '2');
    assert.equal(app.incrementWeeksPassed('۱۲'), '۱۳');
    assert.equal(app.incrementWeeksPassed('هفته ۴'), 'هفته ۵');
    assert.equal(app.incrementWeeksPassed(''), '');
    assert.equal(app.incrementWeeksPassed('بدون عدد'), 'بدون عدد');

    assert.equal(app.advanceJalaliTimeframe('۱۷ آبان تا ۲۳ آبان', 7, { academicYear: '۱۴۰۵ - ۱۴۰۶' })?.timeframe, '۲۴ آبان تا ۳۰ آبان');
    assert.equal(app.advanceJalaliTimeframe('۲۱ آبان تا ۲۷ آبان', 7, { academicYear: '۱۴۰۵ - ۱۴۰۶' })?.timeframe, '۲۸ آبان تا ۴ آذر');
    assert.equal(app.advanceJalaliTimeframe('۲۳ اسفند ۱۴۰۴ تا ۲۹ اسفند ۱۴۰۴', 7, { academicYear: '۱۴۰۴ - ۱۴۰۵' })?.timeframe, '۱ فروردین ۱۴۰۵ تا ۷ فروردین ۱۴۰۵');
    assert.equal(app.advanceJalaliTimeframe('1405/08/17 تا 1405/08/23', 7, { academicYear: '۱۴۰۵ - ۱۴۰۶' })?.timeframe, '1405/08/24 تا 1405/08/30');
    assert.equal(app.advanceJalaliTimeframe('', 7), null);
    assert.equal(app.advanceJalaliTimeframe('بدون تاریخ', 7), null);
  }],

  ['AI payload strips PII, preserves/scrubs long counselor notes, and respects includeCounselorNotes, reportOnly & advanceMetadata', (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sample = app.getSampleState();
    sample.planner.hiddenDays = ['fri'];
    sample.planner.blocks[0].sat = { topic: 'مخفی شود', tests: 'تست', rest: true };
    sample.planner.blocks[1].sun = { topic: '[[hl]]فلسفه[[/hl]] دوازدهم', tests: '[[hl]]۲۰ تست[[/hl]]' };
    const headRule = 'قانون دائمی ابتدا: پنج‌شنبه‌ها کلاس مدرسه دارد، حداکثر ۳ پارت.';
    const filler = `\n${'یادداشت هفتگی تستی برای بررسی ظرفیت بالاتر از ۸۰۰ کاراکتر. '.repeat(85)}`;
    const tailRule = '\nنکته آخر: [[hl]]فنون آرایه‌ها تقویت شود[[/hl]] — 09123456789 یا ۰۹۱۶۰۱۷۴۸۱۲ — کارت 6037-9918-1234-5678 شبا IR120560080180000123456789 ایمیل parent@example.com لینک https://t.me/group';
    sample.student.counselorPrivateNotes = `${headRule}${filler}${tailRule}`;
    sample.report.books.push({ id: 'b_blank', name: '', topicsCovered: '', notes: '' });
    sample.report.videoClasses = [{ id: 'vc_blank', subject: '', source: '', progress: '' }];
    app.setState(sample);
    sandbox.cloudSyncTest.setStudentsListCache([{ id: 'other-1', full_name: 'دانش‌آموز محرمانه', school_name: 'مدرسه محرمانه' }]);

    const payload = app.buildAiNextPlanPayload(sample, {
      instruction: 'فنون جلسه ۲ تکرار شود',
      includeReportContext: true,
      preserveRestParts: true,
      advanceMetadata: true,
    });
    const serialized = JSON.stringify(payload);
    for (const forbidden of [
      'علیرضا', 'محمدی', '09160174812', 'شیخ انصاری', 'دزفول', 'محمد شکیبا', 'فروتن',
      'دانش‌آموز محرمانه', '09123456789', '۰۹۱۶۰۱۷۴۸۱۲', '6037-9918-1234-5678',
      'IR120560080180000123456789', 'parent@example.com', 'https://t.me/group', '[[hl]]',
    ]) {
      assert.equal(serialized.includes(forbidden), false, `Sensitive token leaked: ${forbidden}`);
    }

    const plain = JSON.parse(serialized);
    assert.ok(plain.profile.counselorPrivateNotes.length > 800 && plain.profile.counselorPrivateNotes.length <= 4000);
    assert.ok(plain.profile.counselorPrivateNotes.includes(headRule) && plain.profile.counselorPrivateNotes.includes('فنون آرایه‌ها تقویت شود'));
    assert.deepEqual(plain.profile.counselorHighlightedNotes, ['فنون آرایه‌ها تقویت شود']);
    assert.deepEqual(plain.planner.blocks[0].sat, { topic: '', tests: '', rest: true });
    assert.deepEqual(plain.planner.blocks[0].fri, { topic: '', tests: '', hidden: true });
    assert.deepEqual(plain.planner.blocks[1].sun, { topic: 'فلسفه دوازدهم', tests: '۲۰ تست' });
    assert.equal(plain.constraints.nextWeeksPassed, '2');
    assert.equal(plain.constraints.nextTimeframe, '۲۴ آبان تا ۳۰ آبان');
    assert.ok(plain.report.progress.some((p) => p.gradeKey === 'grade10' && p.subjectId === 'fonoun'));
    assert.ok(plain.report.books.some((b) => b.id === 'b_blank') && plain.report.videoClasses.some((v) => v.id === 'vc_blank'));

    // Opt-outs: includeReportContext, includeCounselorNotes, advanceMetadata, reportOnly
    assert.equal(app.buildAiNextPlanPayload(sample, { includeReportContext: false }).report, undefined);
    const noNotes = app.buildAiNextPlanPayload(sample, { includeCounselorNotes: false });
    assert.equal(noNotes.profile.counselorPrivateNotes, '');
    assert.equal(noNotes.profile.counselorHighlightedNotes, undefined);

    const noAdv = app.buildAiNextPlanPayload(sample, { advanceMetadata: false });
    assert.equal(noAdv.constraints.nextWeeksPassed, '');
    assert.equal(noAdv.constraints.nextTimeframe, '');

    const reportOnly = app.buildAiNextPlanPayload(sample, { reportOnly: true, includeReportContext: false, advanceMetadata: true });
    assert.equal(reportOnly.constraints.reportOnly, true);
    assert.equal(reportOnly.constraints.nextWeeksPassed, '2');
    assert.ok(reportOnly.report?.progress?.length > 0);
  }],

  ['AI feature is gated exclusively to admin & diar on Humanities plans across UI, client requests, and Edge Function contract', async (html) => {
    const { app, sandbox } = setupAdminAiContext(html);
    let fetchCalls = 0;
    let studentQueries = 0;
    sandbox.fetch = async (url, init) => {
      fetchCalls++;
      return { ok: true, status: 200, async json() { return { blocks: app.getSampleState().planner.blocks, summary: ['OK'], model: 'gemini-helium', url, auth: init.headers.Authorization }; } };
    };
    sandbox.cloudSyncTest.setMockClient({
      auth: { async getSession() { return { data: { session: { access_token: 'tok-ai' } }, error: null }; } },
      from(table) { if (table === 'students') studentQueries++; throw new Error(`Unexpected query: ${table}`); },
    });
    const sample = app.getSampleState();
    app.setState(sample);

    // Regular counselor blocked even on Humanities plan
    sandbox.undoTest.setUserProfile({ id: 'u1', username: 'counselor1', role: 'counselor' });
    assert.equal(app.isPlannerAiEnabled(), false);
    assert.match(sandbox.undoTest.renderPlannerEditorHtml(), /id="btn-planner-ai-next-week"[^>]*class="hidden\b/);
    await assert.rejects(() => app.requestAiNextPlan(app.buildAiNextPlanPayload(sample)), /مشاوران مجاز رشته انسانی/);
    assert.equal(fetchCalls, 0);

    // Admin and diar allowed on Humanities plan without touching students table
    for (const profile of [
      { id: 'u-diar', username: ' Diar ', role: 'counselor' },
      { id: 'u-admin', username: 'admin1', role: 'admin' },
    ]) {
      sandbox.undoTest.setUserProfile(profile);
      assert.equal(app.isPlannerAiEnabled(), true);
      assert.match(sandbox.undoTest.renderPlannerEditorHtml(), /id="btn-planner-ai-next-week"[^>]*class="inline-flex\b/);
      const res = await app.requestAiNextPlan(app.buildAiNextPlanPayload(sample));
      assert.match(res.url, /\/functions\/v1\/generate-next-plan$/);
      assert.equal(res.auth, 'Bearer tok-ai');
    }
    assert.equal(fetchCalls, 2);
    assert.equal(studentQueries, 0);

    // Even admin & diar are blocked on any non-Humanities field of study (no general/other-stream planning)
    for (const nonHumField of ['علوم تجربی', 'ریاضی و فیزیک', 'تیزهوشان', 'علوم و معارف اسلامی', 'منحصرا زبان', '']) {
      const nonHum = app.getInitialState();
      nonHum.student.fieldOfStudy = nonHumField;
      app.setState(nonHum);
      assert.equal(app.isPlannerAiEnabled(), false, `Must disable AI for field "${nonHumField}"`);
      assert.match(sandbox.undoTest.renderPlannerEditorHtml(), /id="btn-planner-ai-next-week"[^>]*class="hidden\b/);
      assert.equal(app.openPlannerAiModal(), false);
      assert.throws(() => app.buildAiNextPlanPayload(nonHum), /ادبیات و علوم انسانی/);
      await assert.rejects(() => app.requestAiNextPlan({ profile: { fieldOfStudy: nonHumField }, planner: {} }), /ادبیات و علوم انسانی/);
    }
    assert.equal(fetchCalls, 2);

    // Placeholders are strictly Humanities-only
    const ph = app.getAiModalPlaceholders();
    assert.ok(ph.instructionNormal.includes('فنون') && ph.refineNormal.includes('فلسفه'));

    // Edge Function security & Humanities-only invariants
    const src = fs.readFileSync(path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'index.ts'), 'utf8');
    assert.equal(/\.from\(\s*['"]students['"]\s*\)/.test(src), false, 'Edge Function must never query students table');
    assert.equal(/gemini-2\.5-flash/.test(src), false, 'Edge Function must not reference disallowed Gemini 2.5 models');
    assert.match(src, /const counselorKey = resolveHumanitiesCounselorKey\(callerProfile\)/);
    assert.match(src, /if \(!counselorKey\)/);
    assert.match(src, /if \(!isHumanitiesInput\(input\)\)/);
    assert.equal(/tajrobi|tizhooshan|maaref|STATIC_PLAN_SYSTEM_PROMPT|NON_CORE_GENERAL_FAMILIES_BY_STREAM/.test(src), false, 'Edge Function must not retain general/non-Humanities planning code');
  }],

  ['AI draft normalization, layout changes, rest unlock, reportOnly, full Page 4 CRUD, and 1-click Undo work reliably', (html) => {
    const { app, undo, button, sandbox } = createUndoTestContext(html);
    const state = app.getSampleState();
    state.planner.hiddenDays = ['fri'];
    state.planner.blocks[0].sat = { topic: 'قبل از استراحت', tests: '', rest: true };
    state.planner.blocks[0].fri = { topic: 'جمعه مخفی', tests: 'محفوظ' };
    state.report.showGrade11 = false;
    state.report.showFarhangian = false;
    state.report.showVideoClasses = false;
    state.report.humanitiesProgress.grade10.fonoun = { status: 'جلسه ۲ عطری', r1: 'ج۱', r2: 'اشتباه', r3: '' };
    state.report.books = [
      { id: 'b1', name: 'کتاب قدیم', topicsCovered: 'فصل ۱', notes: 'یادداشت' },
      { id: 'b2', name: 'کتاب حذفی', topicsCovered: 'فصل ۲', notes: '' },
    ];
    state.report.videoClasses = [
      { id: 'vc1', subject: 'فنون', source: 'استاد قدیم', progress: 'جلسه ۱' },
      { id: 'vc2', subject: 'عربی', source: 'استاد حذف', progress: 'جلسه ۲' },
    ];
    app.setState(state);
    undo.setActiveTab('planner');
    const origSunTopic = state.planner.blocks[0].sun.topic;

    // 1. Standard draft: clamps lengths, preserves rest/hidden, flags empty unit, validates Page 4 CRUD, and reverts via 1-click Undo
    const rawBlocks = makeWeekBlocks((dk, r) => (
      r === 0 && dk === 'sun' ? { topic: 'جامعه دهم درس ۱۴', tests: '۲۰ تست' }
        : r === 1 && dk === 'mon' ? { topic: 'آ'.repeat(600), tests: 'ب'.repeat(300) }
          : { topic: `جدید ${dk}-${r}`, tests: '۲۰ تست' }
    ));
    const draft = app.normalizeAiPlanDraft({
      planBlueprint: [{ subject: 'فنون', lastWeekEnd: 'ج۲', nextWeekGoal: 'ج۳', targetParts: 4 }],
      blocks: rawBlocks,
      summary: ['هفته جدید آماده شد'],
      reportUpdates: {
        settings: { showGrade11: true, showGrade12: false, showFarhangian: true },
        progress: [
          { gradeKey: 'grade10', subjectId: 'fonoun', status: 'جلسه ۳ عطری', r1: '', clearFields: ['r2'] },
          { gradeKey: 'grade10', subjectId: 'nonexistent', status: 'رد شود' },
        ],
        books: [
          { action: 'update', id: 'b1', name: 'کتاب جدید', clearFields: ['notes'] },
          { action: 'delete', id: 'b2' },
          { action: 'add', name: 'منبع جدید', topicsCovered: 'فصل ۱', notes: '' },
          { action: 'update', id: 'fake', name: 'رد شود' },
        ],
        videoClasses: [
          { action: 'update', id: 'vc1', subject: 'فنون ۱۰', source: 'عطری', clearFields: ['progress'] },
          { action: 'delete', id: 'vc2' },
          { action: 'add', subject: 'فلسفه', source: 'جعفری', progress: 'ج۱' },
        ],
      },
      model: 'gemini-helium',
    }, state, { preserveRestParts: true, advanceMetadata: true, includeReportContext: true });

    assert.equal(draft.blocks[0].sat.rest, true);
    assert.equal(draft.blocks[0].fri.topic, 'جمعه مخفی');
    assert.equal(draft.blocks[1].mon.topic.length, 500);
    assert.equal(draft.blocks[1].mon.tests.length, 200);
    assert.equal(draft.warnings.length, 1);
    assert.equal(draft.reportUpdates.settings.showVideoClasses, true, 'Adding a video class auto-enables showVideoClasses');
    assert.equal(draft.reportUpdates.progress.length, 1);
    assert.equal('r1' in draft.reportUpdates.progress[0].fields, false, 'Empty string without clearFields must not clear r1');
    assert.equal(draft.reportUpdates.progress[0].fields.r2, '');

    assert.equal(app.applyAiNextPlanDraft(draft, { advanceMetadata: true, applyReportUpdates: true, silent: true }), true);
    assert.equal(app.getState().student.weeksPassed, '2');
    assert.equal(app.getState().student.timeframe, '۲۴ آبان تا ۳۰ آبان');
    assert.equal(app.getState().report.showGrade11, true);
    assert.equal(app.getState().report.showVideoClasses, true);
    assert.equal(app.getState().report.humanitiesProgress.grade10.fonoun.r1, 'ج۱');
    assert.equal(app.getState().report.humanitiesProgress.grade10.fonoun.r2, '');
    assert.equal(app.getState().report.books.some((b) => b.name === 'منبع جدید'), true);
    assert.equal(app.getState().report.books.some((b) => b.id === 'b2'), false);
    assert.equal(app.getState().report.videoClasses.some((v) => v.subject === 'فلسفه'), true);
    assert.equal(app.getLastPastedUndoAction(), null);
    assert.equal(app.getLastPlannerUndoAction().type, 'ai-generate');
    assert.equal(button.disabled, false);

    sandbox.document.activeElement = null;
    assert.equal(undo.handleMobileUndo(), true);
    assert.equal(app.getState().planner.blocks[0].sun.topic, origSunTopic);
    assert.equal(app.getState().student.weeksPassed, '1');
    assert.equal(app.getState().report.showGrade11, false);
    assert.equal(app.getState().report.humanitiesProgress.grade10.fonoun.r2, 'اشتباه');
    assert.deepEqual(app.getState().report.books.map((b) => b.id), ['b1', 'b2']);
    assert.deepEqual(app.getState().report.videoClasses.map((v) => v.id), ['vc1', 'vc2']);

    // 2. Dynamic layout change + week-2 hiddenDays normalization + stray rest:true guard + preserveRestParts=false unlock
    const nextKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'mon_2', 'tue_2', 'wed_2'];
    const layoutBlocks = Array.from({ length: 8 }, (_, r) => {
      const row = {};
      nextKeys.forEach((k) => {
        row[k] = (r === 0 && k === 'sat')
          ? { topic: 'فلسفه دوازدهم', tests: '۱۵ تست', rest: true } // stray rest alongside real content must not wipe content
          : { topic: `درس ${k} پ${r + 1}`, tests: '۲۰ تست' };
      });
      return row;
    });
    const layoutDraft = app.normalizeAiPlanDraft({
      plannerSettings: { dayCount: 10, rowCount: 8, startDay: 'mon', hasNightRoutine: false, hiddenDays: ['mon2', 'tue-2'] },
      blocks: layoutBlocks,
      summary: ['۱۰ روزه'],
    }, app.getState(), { preserveRestParts: false, advanceMetadata: true });
    assert.equal(layoutDraft.layoutChanged, true);
    assert.equal(layoutDraft.blocks[0].sat.rest, undefined);
    assert.equal(layoutDraft.blocks[0].sat.topic, 'فلسفه دوازدهم');
    assert.deepEqual(Array.from(layoutDraft.hiddenDays), ['mon_2', 'tue_2']);
    assert.equal(layoutDraft.nextTimeframe, '۲۴ آبان تا ۳ آذر');

    // preserveRestParts=false without plannerSettings clears hiddenDays and unlocks rest slots
    const unlockedDraft = app.normalizeAiPlanDraft(
      { blocks: makeWeekBlocks((dk, r) => ({ topic: `فعال ${dk} ${r}`, tests: '۱۰ تست' })), summary: ['آزاد شد'] },
      app.getState(),
      { preserveRestParts: false, advanceMetadata: false },
    );
    assert.deepEqual(Array.from(unlockedDraft.hiddenDays), []);
    assert.equal(unlockedDraft.blocks[0].sat.rest, undefined);
    app.applyAiNextPlanDraft(unlockedDraft, { advanceMetadata: false, applyReportUpdates: false, silent: true });
    assert.deepEqual(Array.from(app.getState().planner.hiddenDays), []);
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'فعال sat 0');
    assert.equal(undo.handleMobileUndo(), true);
    assert.deepEqual(Array.from(app.getState().planner.hiddenDays), ['fri']);
    assert.equal(app.getState().planner.blocks[0].sat.rest, true);

    // 3. reportOnly mode (with & without advanceMetadata) + sole-book delete guard on Humanities
    const beforeBlocks = JSON.stringify(app.getState().planner.blocks);
    const rawReportOnly = { reportOnly: true, summary: ['صفحه ۴'], reportUpdates: { progress: [{ gradeKey: 'grade10', subjectId: 'jameeh', status: 'درس ۲' }] } };
    const rAdv = app.normalizeAiPlanDraft(rawReportOnly, app.getState(), { reportOnly: true });
    app.applyAiNextPlanDraft(rAdv, { silent: true });
    assert.equal(JSON.stringify(app.getState().planner.blocks), beforeBlocks);
    assert.equal(app.getState().student.weeksPassed, '2');
    assert.equal(app.getState().report.humanitiesProgress.grade10.jameeh.status, 'درس ۲');
    undo.setActiveTab('report');
    assert.equal(undo.handleMobileUndo(), true);
    assert.equal(app.getState().student.weeksPassed, '1');
    assert.equal(app.getState().report.humanitiesProgress.grade10.jameeh.status, '');

    const rNoAdv = app.normalizeAiPlanDraft(rawReportOnly, app.getState(), { reportOnly: true, advanceMetadata: false });
    app.applyAiNextPlanDraft(rNoAdv, { advanceMetadata: false, silent: true });
    assert.equal(app.getState().student.weeksPassed, '1');
    assert.equal(undo.handleMobileUndo(), true);

    const soleBookHum = app.getInitialState();
    soleBookHum.student.fieldOfStudy = 'ادبیات و علوم انسانی';
    soleBookHum.report.books = [{ id: 'only', name: 'تک کتاب فنون', topicsCovered: '', notes: '' }];
    const soleBookDraft = app.normalizeAiPlanDraft({
      reportOnly: true,
      summary: ['حفظ تک کتاب'],
      reportUpdates: { settings: { showGrade10: false, showFarhangian: true, showVideoClasses: true }, books: [{ action: 'delete', id: 'only' }] },
    }, soleBookHum, { reportOnly: true });
    assert.equal(soleBookDraft.reportUpdates.settings.showGrade10, false);
    assert.equal(soleBookDraft.reportUpdates.settings.showFarhangian, true);
    assert.equal(soleBookDraft.reportUpdates.settings.showVideoClasses, true);
    assert.equal(soleBookDraft.reportUpdates.books.length, 0, 'Cannot delete sole remaining book');
  }],

  ['AI in-place refinement, diffs, counselor notes modal toggle, revert, and Undo work end-to-end', async (html) => {
    // 1. Refinement payload, explicit rest removal & diff computation
    {
      const { app } = createAppTestContext({ html });
      const sample = app.getSampleState();
      sample.planner.blocks[0].sat = { topic: 'استراحت', tests: '', rest: true };
      app.setState(sample);

      const v1 = app.normalizeAiPlanDraft({
        blocks: makeWeekBlocks((dk, r) => (r === 0 && dk === 'sat' ? { topic: '', tests: '', rest: true } : { topic: `درس ${dk} ${r}`, tests: '۱۵ تست' })),
        summary: ['v1'],
        reportUpdates: { progress: [{ gradeKey: 'grade10', subjectId: 'fonoun', status: 'ج۲' }], books: [{ id: 'b1', topicsCovered: 'ف۱' }] },
      }, sample, { preserveRestParts: true, advanceMetadata: true, includeReportContext: true });

      assert.throws(() => app.buildAiRefinePlanPayload(sample, v1, '   '), /تغییر مورد نظر/);
      const refPayload = app.buildAiRefinePlanPayload(sample, v1, 'فلسفه دوشنبه رو بیار سه‌شنبه — تماس 09123456789');
      assert.equal(JSON.stringify(refPayload).includes('09123456789'), false);
      assert.equal(JSON.stringify(refPayload).includes('علیرضا'), false);
      assert.equal(refPayload.refinement.draft.days.length, 7);

      const v2 = app.normalizeAiPlanDraft({
        blocks: makeWeekBlocks((dk, r) => {
          if (r === 0 && dk === 'sat') return { topic: 'فلسفه دوازدهم', tests: '۲۰ تست' };
          if (r === 0 && dk === 'mon') return { topic: 'منطق دهم', tests: '۱۵ تست' };
          return { topic: `درس ${dk} ${r}`, tests: '۱۵ تست' };
        }),
        summary: ['v2'],
        reportUpdates: { progress: [{ gradeKey: 'grade10', subjectId: 'fonoun', status: 'ج۳' }], books: [] },
      }, sample, { preserveRestParts: true, advanceMetadata: true, includeReportContext: true, isRefinement: true });

      assert.equal(v2.blocks[0].sat.rest, undefined, 'Refinement allows explicitly removing rest cell');
      const diff = app.computeAiDraftRefinementDiff(v1, v2);
      assert.deepEqual(Array.from(diff.changedCellKeys).sort(), ['mon:0', 'sat:0']);
      assert.deepEqual(Array.from(diff.changedReportProgressKeys), ['grade10:fonoun']);
      assert.equal(diff.removedReportCount, 1);
    }

    // 2. Interactive modal flow: optional counselor notes toggle -> generate -> refine -> revert -> apply -> Undo
    {
      const { app, sandbox } = setupAdminAiContext(html, { innerWidth: 390, innerHeight: 844 });
      const undo = sandbox.undoTest;
      const state = app.getSampleState();
      state.student.counselorPrivateNotes = 'یادداشت: [[hl]]آرایه‌های فنون تقویت شود[[/hl]]';
      app.setState(state);
      undo.setActiveTab('planner');
      const origMon = state.planner.blocks[0].mon.topic;

      const sent = [];
      sandbox.fetch = async (_url, init) => {
        const body = JSON.parse(init.body);
        sent.push(body);
        const blocks = makeWeekBlocks((dk, r) => (
          r === 0 && dk === 'mon' ? { topic: body.refinement ? 'منطق دهم' : 'فلسفه دوازدهم', tests: '۲۰ تست' }
            : r === 0 && dk === 'tue' ? { topic: body.refinement ? 'فلسفه دوازدهم' : 'منطق دهم', tests: '۱۵ تست' }
              : { topic: `مبحث ${dk} ${r}`, tests: '۱۰ تست' }
        ));
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          async json() {
            return {
              blocks,
              summary: ['OK'],
              model: 'gemini-helium',
              humanitiesExpertApplied: true,
              humanitiesStyle: 'admin',
              humanitiesAutoRepaired: true,
              qualityWarnings: [{ severity: 'warning', code: 'tarikh_joghrafa_double_new', dayKey: 'sun', dayLabel: 'یکشنبه', message: 'تاریخ و جغرافیا هم‌زمان' }],
            };
          },
        };
      };

      const modal = createMockAiModal(sandbox, {
        cardIds: ['planner-ai-opt-counselor-notes', 'planner-ai-opt-report-only', 'planner-ai-opt-rest', 'planner-ai-row-rest', 'btn-planner-ai-generate', 'btn-planner-ai-refine', 'btn-planner-ai-refine-cancel', 'planner-ai-refine-instruction', 'btn-planner-ai-revert-draft'],
        overlayIds: ['btn-planner-ai-back', 'btn-planner-ai-apply'],
      });
      const c = modal.controls;

      assert.equal(app.openPlannerAiModal(), true);
      assert.ok(modal.getHtml().includes('نکات و تغییرات برنامه') && !modal.getHtml().includes('نکات و تغییرات هفته بعد'));
      assert.equal(modal.getHtml().includes('ویژه انسانی'), false);
      assert.equal(modal.getHtml().includes('planner-ai-beta-tag'), false);
      assert.equal(modal.getHtml().includes('planner-ai-counselor-notes-icon'), false);
      assert.ok(modal.getHtml().includes('planner-ai-modal-body'));
      // Toggling report-only keeps rest option visually checked while disabled, then restores prior state when off
      c['planner-ai-opt-report-only'].checked = true;
      c['planner-ai-opt-report-only'].dispatchEvent({ type: 'change', target: c['planner-ai-opt-report-only'] });
      assert.equal(c['planner-ai-opt-rest'].disabled, true);
      assert.equal(c['planner-ai-opt-rest'].checked, true);
      assert.equal(c['planner-ai-row-rest'].classList.contains('opacity-50'), true);
      assert.equal(c['planner-ai-row-rest'].classList.contains('pointer-events-none'), true);
      c['planner-ai-opt-report-only'].checked = false;
      c['planner-ai-opt-report-only'].dispatchEvent({ type: 'change', target: c['planner-ai-opt-report-only'] });
      assert.equal(c['planner-ai-opt-rest'].disabled, false);
      assert.equal(c['planner-ai-opt-rest'].checked, false);
      // Uncheck counselor notes -> both generate and refine omit counselor notes
      c['planner-ai-opt-counselor-notes'].checked = false;
      c['planner-ai-opt-counselor-notes'].dispatchEvent({ type: 'change', target: c['planner-ai-opt-counselor-notes'] });
      c['btn-planner-ai-generate'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-generate'] });
      await flushMicrotasks();
      assert.equal(sent.length, 1);
      assert.equal(sent[0].profile.counselorPrivateNotes, '');
      assert.equal(modal.getHtml().includes('btn-planner-ai-revert-draft'), false);
      assert.equal(modal.getHtml().includes('ویژه انسانی'), false);
      assert.equal(modal.getHtml().includes('تخصصی انسانی'), false);
      assert.equal(modal.getHtml().includes('نکات کنترل کیفیت انسانی'), false);
      assert.equal(modal.getHtml().includes('تاریخ و جغرافیا هم‌زمان'), false);

      // Empty refine blocked client-side
      c['btn-planner-ai-refine'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-refine'] });
      await flushMicrotasks();
      assert.equal(sent.length, 1);

      // Submit surgical refinement -> v2 + revert button
      c['planner-ai-refine-instruction'].value = 'فلسفه دوشنبه رو بیار سه‌شنبه';
      c['planner-ai-refine-instruction'].dispatchEvent({ type: 'input', target: c['planner-ai-refine-instruction'] });
      c['btn-planner-ai-refine'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-refine'] });
      await flushMicrotasks();
      assert.equal(sent.length, 2);
      assert.equal(sent[1].profile.counselorPrivateNotes, '');
      assert.ok(modal.getHtml().includes('نسخه ۲') && modal.getHtml().includes('btn-planner-ai-revert-draft'));

      // Revert to v1, then go back -> checkbox stays unchecked; re-check sends notes -> refine -> apply -> Undo
      c['btn-planner-ai-revert-draft'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-revert-draft'] });
      assert.equal(modal.getHtml().includes('نسخه ۲'), false);

      c['btn-planner-ai-back'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-back'] });
      assert.match(modal.getHtml(), /data-included="false"/);
      c['planner-ai-opt-counselor-notes'].checked = true;
      c['planner-ai-opt-counselor-notes'].dispatchEvent({ type: 'change', target: c['planner-ai-opt-counselor-notes'] });
      c['btn-planner-ai-generate'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-generate'] });
      await flushMicrotasks();
      assert.match(sent[2].profile.counselorPrivateNotes, /آرایه‌های فنون تقویت شود/);

      c['planner-ai-refine-instruction'].value = 'جابجایی';
      c['planner-ai-refine-instruction'].dispatchEvent({ type: 'input', target: c['planner-ai-refine-instruction'] });
      c['btn-planner-ai-refine'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-refine'] });
      await flushMicrotasks();

      c['btn-planner-ai-apply'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-apply'] });
      assert.equal(app.getState().planner.blocks[0].mon.topic, 'منطق دهم');
      assert.equal(app.getState().planner.blocks[0].tue.topic, 'فلسفه دوازدهم');

      sandbox.document.activeElement = null;
      assert.equal(undo.handleMobileUndo(), true);
      assert.equal(app.getState().planner.blocks[0].mon.topic, origMon);

      // 3. Stale-promise race guard: cancelling Refine A and starting Refine B before A rejects must not clobber B
      let rejectRefineA = null;
      let resolveRefineB = null;
      let raceCall = 0;
      sandbox.fetch = (_url, init) => {
        const body = JSON.parse(init.body);
        raceCall++;
        if (raceCall === 1) {
          return Promise.resolve({ ok: true, status: 200, headers: { get: () => 'application/json' }, async json() { return { blocks: makeWeekBlocks((dk, r) => ({ topic: `v1 ${dk} ${r}`, tests: '۱۰ تست' })), summary: ['v1'], model: 'gemini-helium' }; } });
        }
        if (raceCall === 2) {
          return new Promise((_res, rej) => { rejectRefineA = rej; });
        }
        return new Promise((res) => {
          resolveRefineB = () => res({
            ok: true, status: 200, headers: { get: () => 'application/json' },
            async json() { return { blocks: makeWeekBlocks((dk, r) => ({ topic: r === 0 && dk === 'mon' ? 'فلسفه نهایی' : `v1 ${dk} ${r}`, tests: '۲۰ تست' })), summary: ['v2 نهایی'], model: 'gemini-helium' }; },
          });
        });
      };
      assert.equal(app.openPlannerAiModal(), true);
      c['btn-planner-ai-generate'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-generate'] });
      await flushMicrotasks();
      c['planner-ai-refine-instruction'].value = 'اصلاح اول';
      c['planner-ai-refine-instruction'].dispatchEvent({ type: 'input', target: c['planner-ai-refine-instruction'] });
      c['btn-planner-ai-refine'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-refine'] });
      await flushMicrotasks();
      // Cancel Refine A, then immediately start Refine B before Refine A's promise settles
      c['btn-planner-ai-refine-cancel'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-refine-cancel'] });
      c['planner-ai-refine-instruction'].value = 'اصلاح دوم';
      c['planner-ai-refine-instruction'].dispatchEvent({ type: 'input', target: c['planner-ai-refine-instruction'] });
      c['btn-planner-ai-refine'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-refine'] });
      await flushMicrotasks();
      assert.ok(modal.getHtml().includes('btn-planner-ai-refine-cancel'), 'Refine B must be actively loading');
      // Now settle stale Refine A with an error — Refine B's loading UI must NOT be clobbered
      rejectRefineA(Object.assign(new Error('stale abort'), { name: 'AbortError' }));
      await flushMicrotasks();
      assert.ok(modal.getHtml().includes('btn-planner-ai-refine-cancel'), 'Stale Refine A rejection must not stop Refine B');
      resolveRefineB();
      await flushMicrotasks();
      assert.ok(modal.getHtml().includes('نسخه ۲') && modal.getHtml().includes('فلسفه نهایی'));
      app.closePlannerAiModal();
    }
  }],

  ['AI client handles NDJSON streaming heartbeats, continuation handoff, 401 refresh, timeouts, and network errors', async (html) => {
    const { app, sandbox } = setupAdminAiContext(html);
    const sample = app.getSampleState();
    app.setState(sample);
    const payload = app.buildAiNextPlanPayload(sample);

    const enc = new TextEncoder();
    const ndjsonRes = (chunks) => {
      let i = 0;
      return {
        ok: true, status: 200,
        headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/x-ndjson; charset=utf-8' : null) },
        body: { getReader: () => ({ async read() { return i >= chunks.length ? { done: true } : { done: false, value: enc.encode(chunks[i++]) }; }, async cancel() {} }) },
      };
    };

    // 1. Expired JWT refreshes pre-flight + NDJSON chunked events + result
    let refreshCalls = 0;
    sandbox.cloudSyncTest.setMockClient({
      auth: {
        async getSession() { return { data: { session: { access_token: 'exp', expires_at: Math.floor(Date.now() / 1000) - 30 } }, error: null }; },
        async refreshSession() { return { data: { session: { access_token: `fresh-${++refreshCalls}`, expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }; },
      },
    });
    const events = [];
    let authHeader = '';
    sandbox.fetch = async (_u, init) => {
      authHeader = init.headers.Authorization;
      return ndjsonRes([
        '{"type":"status","stage":"starting","model":"gemini-helium"}\n{"type":"heartbeat",',
        '"elapsedMs":4500}\n{"type":"status","stage":"fallback","model":"gemini-4-hydrogen"}\n',
        `${JSON.stringify({ type: 'result', status: 200, data: { blocks: sample.planner.blocks, summary: ['OK'], model: 'gemini-4-hydrogen' } })}\n`,
      ]);
    };
    const streamRes = await app.requestAiNextPlan(payload, { onProgress: (e) => events.push(e) });
    assert.equal(refreshCalls, 1);
    assert.equal(authHeader, 'Bearer fresh-1');
    assert.equal(streamRes.model, 'gemini-4-hydrogen');
    assert.equal(events.length, 3);

    // 2. HTTP 401 triggers 1 auto-refresh & retry
    let attempts = 0;
    sandbox.cloudSyncTest.setMockClient({
      auth: {
        async getSession() { return { data: { session: { access_token: 'stale', expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }; },
        async refreshSession() { return { data: { session: { access_token: 'retried-tok', expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }; },
      },
    });
    sandbox.fetch = async (_u, init) => (++attempts === 1
      ? { ok: false, status: 401, headers: { get: () => 'application/json' }, async json() { return { error: 'expired' }; } }
      : (assert.equal(init.headers.Authorization, 'Bearer retried-tok'), { ok: true, status: 200, headers: { get: () => 'application/json' }, async json() { return { blocks: sample.planner.blocks, model: 'gemini-helium' }; } }));
    assert.equal((await app.requestAiNextPlan(payload)).model, 'gemini-helium');
    assert.equal(attempts, 2);

    // 3. NDJSON continuation resumes fallback model without mutating caller payload
    const bodies = [];
    sandbox.fetch = async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return bodies.length === 1
        ? ndjsonRes(['{"type":"continue","nextModelIndex":1,"stage":"fallback","model":"gemini-4-hydrogen"}\n'])
        : ndjsonRes([`${JSON.stringify({ type: 'result', status: 200, data: { blocks: sample.planner.blocks, model: 'gemini-4-hydrogen' } })}\n`]);
    };
    assert.equal((await app.requestAiNextPlan(payload)).model, 'gemini-4-hydrogen');
    assert.equal(bodies[1].constraints.startModelIndex, 1);
    assert.equal('startModelIndex' in payload.constraints, false);

    // 4. Error event, premature close, stall timeout, fetch hang timeout, network error
    sandbox.fetch = async () => ndjsonRes(['{"type":"error","status":503,"error":"سرویس شلوغ است"}\n']);
    await assert.rejects(() => app.requestAiNextPlan(payload), /سرویس شلوغ است/);

    sandbox.fetch = async () => ndjsonRes(['{"type":"status","stage":"starting"}\n']);
    await assert.rejects(() => app.requestAiNextPlan(payload), /پیش از دریافت پاسخ کامل قطع شد/);

    sandbox.fetch = async () => ({
      ok: true, status: 200, headers: { get: () => 'application/x-ndjson' },
      body: { getReader: () => { let rej; return { read: () => new Promise((_r, j) => { rej = j; }), cancel: async () => rej?.(Object.assign(new Error('aborted'), { name: 'AbortError' })) }; } },
    });
    await assert.rejects(() => app.requestAiNextPlan(payload, { stallTimeoutMs: 40, totalTimeoutMs: 400 }), /متوقف یا قطع شد/);

    sandbox.fetch = (_u, init) => new Promise((_r, j) => init.signal.addEventListener('abort', () => j(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    await assert.rejects(() => app.requestAiNextPlan(payload, { totalTimeoutMs: 40 }), /به پایان رسید/);

    sandbox.fetch = async () => { throw new TypeError('Failed to fetch'); };
    await assert.rejects(() => app.requestAiNextPlan(payload), /خطا در برقراری ارتباط/);
  }],

  ['Edge Function analyzeCurrentWeek emits late-week spaced-review and Page 2-4 gap signals accurately', (html) => {
    const edgePath = path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'index.ts');
    const humanitiesPath = path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'humanities-expert.ts');
    const edgeSrc = fs.readFileSync(edgePath, 'utf8');
    const humanitiesSrc = fs.readFileSync(humanitiesPath, 'utf8');
    assert.match(edgeSrc, /lateWeekNewTopics/);
    assert.match(edgeSrc, /neglectedSubjects/);
    assert.match(edgeSrc, /unreviewedSubjects/);
    assert.equal(/\.from\(\s*['"]students['"]\s*\)/.test(humanitiesSrc), false, 'humanities-expert.ts must never query students table');

    if (typeof nodeModule.stripTypeScriptTypes !== 'function') return;

    const strippedHumanities = nodeModule.stripTypeScriptTypes(humanitiesSrc, { mode: 'strip' })
      .replace(/^export\s+/gm, '');
    const runnableTs = edgeSrc
      .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
      .replace(/Deno\.serve\([\s\S]*$/, '\n;globalThis.__edgeExports = { sanitizeIncomingPayload, analyzeCurrentWeek, buildSystemPrompt, buildRefineSystemPrompt, buildRefinePatchSystemPrompt, buildReportOnlySystemPrompt, buildReportOnlyRefineSystemPrompt, buildRefinePatchSchema, buildUserPromptPayload, refinementNeedsLayoutChange, refinementReferencesPreviousWeek, refinementReferencesReport, applyRefinePatchToDraft, resolveAiSettingsAndBlocks, applyCellPatchesToResolvedBlocks, resolveAdaptiveReasoningEffort, resolveHumanitiesCounselorKey, detectEffectiveHumanitiesCounselorStyle, extractHumanitiesTypingStyle, isHumanitiesInput, analyzeHumanitiesCurrentWeek, selectHumanitiesExemplar, HUMANITIES_EXEMPLARS, validateHumanitiesPlanDraft, buildHumanitiesRepairInstruction };');
    const jsCode = `${strippedHumanities}\n${nodeModule.stripTypeScriptTypes(runnableTs, { mode: 'strip' })}`;
    const edgeSandbox = {
      console,
      Date,
      Math,
      Map,
      Set,
      Array,
      Object,
      RegExp,
      Number,
      String,
      Boolean,
      JSON,
      Error,
      TypeError,
      parseInt,
      parseFloat,
      isFinite: Number.isFinite,
      Deno: { env: { get: () => '' } },
    };
    edgeSandbox.globalThis = edgeSandbox;
    vm.runInNewContext(jsCode, edgeSandbox, { filename: 'generate-next-plan/index.ts' });
    const {
      sanitizeIncomingPayload,
      analyzeCurrentWeek,
      buildSystemPrompt,
      buildRefineSystemPrompt,
      buildRefinePatchSystemPrompt,
      buildReportOnlySystemPrompt,
      buildReportOnlyRefineSystemPrompt,
      buildRefinePatchSchema,
      buildUserPromptPayload,
      refinementNeedsLayoutChange,
      refinementReferencesPreviousWeek,
      refinementReferencesReport,
      applyRefinePatchToDraft,
      resolveAiSettingsAndBlocks,
      applyCellPatchesToResolvedBlocks,
      resolveAdaptiveReasoningEffort,
      resolveHumanitiesCounselorKey,
      detectEffectiveHumanitiesCounselorStyle,
      extractHumanitiesTypingStyle,
      isHumanitiesInput,
      analyzeHumanitiesCurrentWeek,
      selectHumanitiesExemplar,
      HUMANITIES_EXEMPLARS,
      validateHumanitiesPlanDraft,
      buildHumanitiesRepairInstruction,
    } = edgeSandbox.__edgeExports;

    // 1. Sample humanities week (sun..sat, night routine): late-week new topics dedupe paired Arabic class, skip reviews & night routine
    const { app } = createAppTestContext({ html });
    const sample = app.getSampleState();
    const samplePayload = app.buildAiNextPlanPayload(sample, { includeReportContext: true });
    const sampleInput = sanitizeIncomingPayload(samplePayload);
    const sampleAnalysis = analyzeCurrentWeek(sampleInput.planner, {
      preserveRestParts: true,
      report: sampleInput.report,
      includePlanningSignals: true,
    });
    assert.ok(Array.isArray(sampleAnalysis.lateWeekNewTopics));
    // Friday has ریاضی (کرمی جلسه ۲), منطق درس ۲, جغرافیا دهم درس ۲; reviews on فنون/روانشناسی excluded.
    // Saturday has عربی (paired -> 1 entry), جامعه دوازدهم, تاریخ دوازدهم, اقتصاد درس ۳; night routine excluded.
    assert.equal(sampleAnalysis.lateWeekNewTopics.length, 7);
    assert.equal(sampleAnalysis.lateWeekNewTopics.filter((x) => x.dayKey === 'sat' && x.subject === 'عربی').length, 1);
    assert.equal(sampleAnalysis.lateWeekNewTopics.some((x) => /مرور|قرابت|لغات/.test(x.entry)), false);
    assert.equal(sampleAnalysis.unreviewedSubjects, undefined, 'Blank Page 4 must not emit unreviewedSubjects');

    // Mode isolation: reportOnly / refinement disables planning signals
    const reportOnlyAnalysis = analyzeCurrentWeek(sampleInput.planner, {
      preserveRestParts: true,
      report: undefined,
      includePlanningSignals: false,
    });
    assert.equal(reportOnlyAnalysis.lateWeekNewTopics, undefined);
    assert.equal(reportOnlyAnalysis.neglectedSubjects, undefined);
    assert.equal(reportOnlyAnalysis.unreviewedSubjects, undefined);

    // 2. Humanities custom week: same-week review filtering, unit-tag precision, disabled grades, video classes, and Page 4 gaps
    const humGap = app.getInitialState();
    humGap.student.fieldOfStudy = 'ادبیات و علوم انسانی';
    humGap.planner.startDay = 'sat';
    humGap.planner.dayCount = 7;
    humGap.planner.rowCount = 4;
    humGap.planner.hasNightRoutine = false;
    humGap.planner.hiddenDays = [];
    humGap.planner.blocks = Array.from({ length: 4 }, () => {
      const row = {};
      for (const dk of ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']) row[dk] = { topic: '', tests: '' };
      return row;
    });
    // Sat..Wed early week
    humGap.planner.blocks[0].sat = { topic: 'جامعه دهم درس ۱', tests: '۲۰ تست آموزشی' };
    humGap.planner.blocks[0].sun = { topic: 'تاریخ دهم مرور درس ۱', tests: '۲۵ تست مروری' };
    humGap.planner.blocks[0].mon = { topic: 'عربی دوازدهم', tests: 'فلاح جلسه ۴' };
    // Thu (day 6): فنون دوازدهم session 2 (reviewed Fri), جامعه دهم درس ۲ (Fri only reviews درس ۱ -> stays unreviewed!), فلسفه دوازدهم درس ۱ (not reviewed Fri)
    humGap.planner.blocks[0].thu = { topic: 'فنون دوازدهم', tests: 'کلاس جلسه ۲' };
    humGap.planner.blocks[1].thu = { topic: 'جامعه دهم درس ۲', tests: '۱۵ تست آموزشی' };
    humGap.planner.blocks[2].thu = { topic: 'فلسفه دوازدهم درس ۱', tests: '۲۰ تست آموزشی' };
    // Fri (day 7): reviews فنون دوازدهم ج۲, reviews جامعه دهم درس ۱ (different lesson!), plus review wording "جلسه ۳ | مرور و تست مروری" and "مرور کتاب درسی"
    humGap.planner.blocks[0].fri = { topic: 'فنون دوازدهم', tests: 'مرور ج۲ + ۱۵ تست مروری' };
    humGap.planner.blocks[1].fri = { topic: 'جامعه دهم درس ۱', tests: 'مرور کتاب درسی + ۲۰ تست مروری' };
    humGap.planner.blocks[2].fri = { topic: 'ریاضی دوازدهم جلسه ۳', tests: 'مرور و ۲۰ تست مروری' };
    humGap.planner.blocks[3].fri = { topic: 'جغرافیا دهم درس ۲', tests: '۱۵ تست آموزشی' };

    humGap.report.showGrade10 = true;
    humGap.report.showGrade11 = false; // disabled grade -> must never appear
    humGap.report.showGrade12 = true;
    humGap.report.showFarhangian = false;
    humGap.report.showVideoClasses = true;
    humGap.report.humanitiesProgress.grade10.jameeh = { status: 'درس ۱', r1: 'درس ۱', r2: '', r3: '' };
    humGap.report.humanitiesProgress.grade10.mantegh = { status: 'درس ۱ تا ص ۳۰', r1: '', r2: '', r3: '' }; // 0 parts & no r1 -> both neglected & unreviewed
    humGap.report.humanitiesProgress.grade10.tarikh = { status: 'درس ۱', r1: '', r2: '', r3: '' }; // reviewed on sun -> NOT unreviewed!
    humGap.report.humanitiesProgress.grade10.dini = { status: 'شروع نشده', r1: '', r2: '', r3: '' }; // placeholder -> ignored!
    humGap.report.humanitiesProgress.grade11.falsafeh = { status: 'درس ۱', r1: '', r2: '', r3: '' }; // disabled grade -> ignored!
    humGap.report.humanitiesProgress.grade12.arabi = { status: 'درس ۱', r1: '', r2: '', r3: '' }; // studied on mon, never reviewed -> unreviewed, NOT neglected
    humGap.report.videoClasses = [
      { id: 'vc1', subject: 'عربی دوازدهم', source: 'فلاح', progress: 'جلسه ۳' }, // matched on mon
      { id: 'vc2', subject: 'منطق', source: 'جواهری', progress: 'جلسه ۴' }, // 0 parts -> neglected video_class
    ];

    const humGapInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(humGap, { includeReportContext: true }));
    const humGapAnalysis = analyzeCurrentWeek(humGapInput.planner, {
      preserveRestParts: true,
      report: humGapInput.report,
      includePlanningSignals: true,
    });

    // Late-week new topics: فنون دوازدهم ج۲ excluded (reviewed Fri), جامعه دهم درس ۲ KEPT (Fri reviewed درس ۱ only), فلسفه دوازدهم درس ۱ KEPT, جغرافیا دهم درس ۲ KEPT; review cells on Fri excluded!
    const lateSubjects = (humGapAnalysis.lateWeekNewTopics || []).map((x) => `${x.dayKey}:${x.subject}`);
    assert.equal(lateSubjects.some((s) => s.includes('فنون دوازدهم')), false, 'Same-week reviewed session must be excluded');
    assert.equal(lateSubjects.some((s) => s.startsWith('fri:ریاضی دوازدهم')), false, 'Review cell with جلسه before مرور must be excluded');
    assert.equal(lateSubjects.some((s) => s.startsWith('fri:جامعه دهم')), false, 'مرور کتاب درسی must be excluded');
    assert.ok(lateSubjects.some((s) => s.startsWith('thu:جامعه دهم')), 'Different lesson review must not hide Thu درس ۲');
    assert.ok(lateSubjects.some((s) => s.startsWith('thu:فلسفه دوازدهم')));
    assert.ok(lateSubjects.some((s) => s.startsWith('fri:جغرافیا دهم')));

    // Neglected subjects: منطق (video_class + in_progress), zero disabled grade11 items, zero عمومی spam (سلامت/فارسی/دینی/زبان)
    const neglected = humGapAnalysis.neglectedSubjects || [];
    assert.ok(neglected.some((n) => n.reason === 'video_class' && n.subject === 'منطق'));
    assert.ok(neglected.some((n) => n.reason === 'in_progress' && n.subjectId === 'mantegh'));
    assert.equal(neglected.some((n) => n.gradeKey === 'grade11'), false, 'Disabled grade11 must not appear in neglectedSubjects');
    assert.equal(neglected.some((n) => n.subjectId === 'dini' || n.subjectId === 'salamat' || n.subjectId === 'farsi' || n.subjectId === 'zaban'), false, 'Unstarted general/placeholder subjects must not spam neglectedSubjects');

    // Unreviewed subjects: mantegh and grade12:arabi flagged; tarikh (reviewed on Sun), jameeh (has r1), grade11:falsafeh (disabled), dini (placeholder) excluded
    const unrevIds = (humGapAnalysis.unreviewedSubjects || []).map((u) => `${u.gradeKey}:${u.subjectId}`);
    assert.ok(unrevIds.includes('grade10:mantegh'));
    assert.ok(unrevIds.includes('grade12:arabi'));
    assert.equal(unrevIds.includes('grade10:tarikh'), false, 'Subject reviewed this week must not be flagged as unreviewed');
    assert.equal(unrevIds.includes('grade10:jameeh'), false);
    assert.equal(unrevIds.includes('grade11:falsafeh'), false);
    assert.equal(unrevIds.includes('grade10:dini'), false);

    // System prompt & user payload cleanly wire these signals
    const sysPrompt = buildSystemPrompt('admin');
    assert.ok(sysPrompt.includes('lateWeekNewTopics') && sysPrompt.includes('neglectedSubjects') && sysPrompt.includes('unreviewedSubjects'));
    const userPayload = buildUserPromptPayload(humGapInput, humGapAnalysis, { humanitiesCounselorKey: 'admin' });
    assert.ok(userPayload.currentWeekAnalysis.lateWeekNewTopics.length > 0);
    assert.ok(userPayload.currentWeekAnalysis.neglectedSubjects.length > 0);
    assert.ok(userPayload.currentWeekAnalysis.unreviewedSubjects.length > 0);
    assert.ok(userPayload.currentWeekAnalysis.humanitiesInsights);
    assert.ok(userPayload.referenceStyleExample);

    // 3. Hidden Friday shifts late-week window to Wed/Thu; hidden videoClasses ignored
    humGap.planner.hiddenDays = ['fri'];
    humGap.report.showVideoClasses = false;
    humGap.planner.blocks[0].wed = { topic: 'تاریخ دهم درس ۲', tests: '۱۵ تست آموزشی' };
    const hiddenFriInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(humGap, { includeReportContext: true }));
    const hiddenFriAnalysis = analyzeCurrentWeek(hiddenFriInput.planner, {
      preserveRestParts: true,
      report: hiddenFriInput.report,
      includePlanningSignals: true,
    });
    assert.ok((hiddenFriAnalysis.lateWeekNewTopics || []).some((x) => x.dayKey === 'wed' && x.subject.includes('تاریخ دهم')));
    assert.ok((hiddenFriAnalysis.lateWeekNewTopics || []).some((x) => x.dayKey === 'thu' && x.subject.includes('فنون دوازدهم')), 'Hidden Fri review no longer cancels Thu session');
    assert.equal((hiddenFriAnalysis.neglectedSubjects || []).some((n) => n.reason === 'video_class'), false, 'Hidden videoClasses table must not emit video_class signals');

    // 4. Completely empty Humanities week does not emit bogus neglectedSubjects, while still flagging unreviewed Page 4 progress
    const emptyWeek = app.getInitialState();
    emptyWeek.student.fieldOfStudy = 'ادبیات و علوم انسانی';
    emptyWeek.report.humanitiesProgress.grade10.mantegh = { status: 'درس ۱', r1: '', r2: '', r3: '' };
    const emptyInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(emptyWeek, { includeReportContext: true }));
    const emptyAnalysis = analyzeCurrentWeek(emptyInput.planner, {
      preserveRestParts: true,
      report: emptyInput.report,
      includePlanningSignals: true,
    });
    assert.equal(emptyAnalysis.lateWeekNewTopics, undefined);
    assert.equal(emptyAnalysis.neglectedSubjects, undefined);
    assert.ok((emptyAnalysis.unreviewedSubjects || []).some((u) => u.subjectId === 'mantegh'));

    // 5. Token compaction: compact day-by-day planner, zero chronologicalTrail duplication, pruned reportContext
    assert.equal(sampleAnalysis.subjects.every((s) => 'lastTopic' in s && !('chronologicalTrail' in s)), true);
    assert.equal('nightRoutineTrail' in sampleAnalysis, false);
    const fonounSummary = sampleAnalysis.subjects.find((s) => s.subject.includes('فنون'));
    assert.ok(fonounSummary && Array.isArray(fonounSummary.pairedDays) && fonounSummary.pairedDays.length >= 2);

    const humGapUserPrompt = buildUserPromptPayload(humGapInput, humGapAnalysis, { humanitiesCounselorKey: 'admin' });
    assert.equal('blocks' in humGapUserPrompt.currentWeekPlanner, false, 'Must use compact days[], not row-major blocks');
    assert.ok(Array.isArray(humGapUserPrompt.currentWeekPlanner.days));
    assert.equal(humGapUserPrompt.reportContext.progress.some((p) => p.gradeKey === 'grade11'), false, 'Disabled grade11 pruned from reportContext');
    assert.equal('grade11' in (humGapUserPrompt.reportContext.emptySubjectsByGrade || {}), false, 'Disabled grade11 pruned from emptySubjectsByGrade');
    assert.ok(Array.isArray(humGapUserPrompt.reportContext.emptySubjectsByGrade.grade10));
    assert.equal(humGapUserPrompt.reportContext.progress.every((p) => !('gradeTitle' in p)), true);

    // Explicitly mentioning a hidden grade in instruction includes it in reportContext
    const mentionG11Input = sanitizeIncomingPayload(app.buildAiNextPlanPayload(humGap, {
      includeReportContext: true,
      instruction: 'جدول پایه یازدهم را فعال کن و فلسفه ۱۱ را ثبت کن',
    }));
    const mentionG11Payload = buildUserPromptPayload(mentionG11Input, humGapAnalysis, { humanitiesCounselorKey: 'admin' });
    assert.ok(mentionG11Payload.reportContext.progress.some((p) => p.gradeKey === 'grade11'));
    assert.ok(Array.isArray(mentionG11Payload.reportContext.emptySubjectsByGrade.grade11));

    // 6. Patch-based refinement routing, lean payload omission, and deterministic patch merging
    assert.equal(refinementNeedsLayoutChange('فلسفه دوشنبه رو بیار سه‌شنبه و تست‌های اقتصاد رو بکن ۳۰ تا'), false);
    assert.equal(refinementNeedsLayoutChange('جمعه تعطیل باشه و پارت آخر چهارشنبه استراحت باشه'), false);
    assert.equal(refinementNeedsLayoutChange('برنامه رو ۱۰ روزه با ۸ پارت از دوشنبه بچین'), true);
    assert.equal(refinementNeedsLayoutChange('روتین شبانه را غیرفعال کن'), true);
    assert.equal(refinementReferencesPreviousWeek('فلسفه دوشنبه رو بیار سه‌شنبه'), false);
    assert.equal(refinementReferencesPreviousWeek('فنون هفته قبل جا افتاد اضافه کن'), true);
    assert.equal(refinementReferencesReport('تست‌های اقتصاد رو بکن ۳۰ تا'), false);
    assert.equal(refinementReferencesReport('در صفحه ۴ منطق رو بکن درس ۲'), true);

    const draftV1 = app.normalizeAiPlanDraft({
      planBlueprint: [
        { subject: 'جامعه دهم', lastWeekEnd: 'درس ۱', nextWeekGoal: 'درس ۲', targetParts: 3 },
        { subject: 'تاریخ دهم', lastWeekEnd: 'درس ۱', nextWeekGoal: 'درس ۲', targetParts: 2 },
      ],
      blocks: makeWeekBlocks((dk, r) => (r === 0 && dk === 'sat' ? { topic: '', tests: '', rest: true } : { topic: `درس ${dk} ${r}`, tests: '۱۵ تست' })),
      summary: ['v1'],
      reportUpdates: {
        progress: [{ gradeKey: 'grade10', subjectId: 'fonoun', status: 'جلسه ۲' }],
      },
    }, sample, { preserveRestParts: true, advanceMetadata: true, includeReportContext: true });

    const simpleRefineInput = sanitizeIncomingPayload(app.buildAiRefinePlanPayload(sample, draftV1, 'تست‌های دوشنبه پارت ۱ رو بکن ۳۰ تا'));
    const simpleRefineUser = buildUserPromptPayload(simpleRefineInput, sampleAnalysis, { isPatchRefinement: true });
    assert.equal(simpleRefineUser.mode, 'refine_plan_patch');
    assert.equal('previousWeekPlanner' in simpleRefineUser, false, 'Patch refinement omits previousWeekPlanner by default');
    assert.equal('previousWeekAnalysis' in simpleRefineUser, false);
    assert.equal('reportContext' in simpleRefineUser, false, 'Cell-only patch refinement omits reportContext');
    assert.equal('reportUpdates' in buildRefinePatchSchema(false).properties, false);
    assert.equal('reportUpdates' in buildRefinePatchSchema(true).properties, true);

    const patched = applyRefinePatchToDraft({
      summary: ['دوشنبه پارت ۱ و استراحت شنبه اصلاح شد'],
      hiddenDays: ['fri'],
      cellPatches: [
        { dayKey: 'mon', partIndex: 0, topic: 'درس mon 0', tests: '۳۰ تست مروری' },
        { dayKey: 'sat', partIndex: 0, topic: 'فلسفه دوازدهم درس ۱', tests: '۱۵ تست آموزشی' },
        { dayKey: 'tue', partIndex: 2, topic: '', tests: '', rest: true },
      ],
      blueprintPatches: [
        { action: 'upsert', subject: 'جامعه دهم', nextWeekGoal: 'درس ۲ + مرور', targetParts: 4 },
        { action: 'remove', subject: 'تاریخ دهم' },
      ],
      // Even if a provider emits stray reportUpdates during cell-only refinement, draft.reportUpdates stays protected
      reportUpdates: { progress: [], books: [], videoClasses: [] },
    }, simpleRefineInput, { allowReportUpdates: false });

    assert.equal(patched.blocks[0].mon.tests, '۳۰ تست مروری');
    assert.equal(patched.blocks[0].sat.rest, undefined);
    assert.equal(patched.blocks[0].sat.topic, 'فلسفه دوازدهم درس ۱');
    assert.equal(patched.blocks[2].tue.rest, true);
    assert.equal(patched.blocks[1].mon.topic, 'درس mon 1', 'Untouched cell preserved verbatim');
    assert.deepEqual(patched.plannerSettings.hiddenDays, ['fri']);
    assert.equal(patched.blocks[0].fri.topic, '', 'Newly hidden day cleared');
    assert.equal(patched.planBlueprint.length, 1);
    assert.equal(patched.planBlueprint[0].targetParts, 4);
    assert.equal(patched.reportUpdates.progress.length, 1, 'Existing draft reportUpdates preserved untouched');

    // Refinement mentioning Page 4 includes reportContext and accepts updated reportUpdates
    const reportRefineInput = sanitizeIncomingPayload(app.buildAiRefinePlanPayload(sample, draftV1, 'در صفحه ۴ فنون دهم رو بکن جلسه ۳'));
    const reportRefineUser = buildUserPromptPayload(reportRefineInput, sampleAnalysis, { isPatchRefinement: true });
    assert.ok(reportRefineUser.reportContext);
    const patchedWithReport = applyRefinePatchToDraft({
      summary: ['صفحه ۴ اصلاح شد'],
      cellPatches: [],
      reportUpdates: { progress: [{ gradeKey: 'grade10', subjectId: 'fonoun', status: 'جلسه ۳' }], books: [], videoClasses: [] },
    }, reportRefineInput, { allowReportUpdates: true });
    assert.equal(patchedWithReport.reportUpdates.progress[0].status, 'جلسه ۳');

    // 7. Adaptive reasoning_effort per mode & complexity
    const routinePlan = app.getSampleState();
    routinePlan.student.counselorPrivateNotes = '';
    const routineInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(routinePlan, { preserveRestParts: true }));
    const routineAnalysis = analyzeCurrentWeek(routineInput.planner, { preserveRestParts: true, report: routineInput.report, includePlanningSignals: true });
    assert.equal(resolveAdaptiveReasoningEffort(routineInput, routineAnalysis), 'medium');

    const complex14Input = sanitizeIncomingPayload(app.buildAiNextPlanPayload(routinePlan, { instruction: 'برنامه ۱۴ روزه دو هفته‌ای کامل بچین', preserveRestParts: true }));
    assert.equal(resolveAdaptiveReasoningEffort(complex14Input, routineAnalysis), 'high');
    assert.equal(resolveAdaptiveReasoningEffort(emptyInput, emptyAnalysis), 'high', 'Blank week start uses high effort');
    assert.equal(resolveAdaptiveReasoningEffort(simpleRefineInput, sampleAnalysis, { isPatchRefinement: true }), 'low');
    assert.equal(resolveAdaptiveReasoningEffort(reportRefineInput, sampleAnalysis, { isPatchRefinement: true }), 'medium');
    const reportOnlyInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(routinePlan, { reportOnly: true }));
    assert.equal(resolveAdaptiveReasoningEffort(reportOnlyInput, routineAnalysis), 'low');

    // 8. 100% static KV-cached Humanities system prompts per counselor (admin vs diar, zero general fallback)
    assert.equal(buildSystemPrompt('admin'), buildSystemPrompt('admin'));
    assert.equal(buildSystemPrompt('diar'), buildSystemPrompt('diar'));
    assert.notEqual(buildSystemPrompt('admin'), buildSystemPrompt('diar'), 'Admin and diar must get distinct Humanities style overlays');
    assert.ok(buildSystemPrompt('admin').includes('۱ ← ۴ ← ۷ ← ۱۰') && buildSystemPrompt('admin').includes('Admin'));
    assert.ok(buildSystemPrompt('diar').includes('عروض سماعی') && buildSystemPrompt('diar').includes('Diar'));
    assert.equal(buildRefineSystemPrompt('admin'), buildRefineSystemPrompt('admin'));
    assert.notEqual(buildRefineSystemPrompt('admin'), buildRefineSystemPrompt('diar'));
    assert.equal(buildRefinePatchSystemPrompt('admin'), buildRefinePatchSystemPrompt('admin'));
    assert.notEqual(buildRefinePatchSystemPrompt('admin'), buildRefinePatchSystemPrompt('diar'));
    assert.equal(buildReportOnlySystemPrompt(), buildReportOnlySystemPrompt());
    assert.ok(buildReportOnlySystemPrompt().includes('ادبیات و علوم انسانی'));
    assert.equal(buildReportOnlyRefineSystemPrompt(), buildReportOnlyRefineSystemPrompt());

    // 9. Regression guards: hidden-grade subject mentions, multi-turn draft grade retention, layout regex precision,
    // night-routine draft tag, lean reportOnly analysis, 3-item unit lists, "پایه‌ای" guard, Persian partIndex & hiddenDays alias
    const subjMentionInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(humGap, {
      includeReportContext: true,
      instruction: 'فلسفه ۱۱ را هم در صفحه ۴ ثبت کن',
    }));
    const subjMentionPayload = buildUserPromptPayload(subjMentionInput, humGapAnalysis, { humanitiesCounselorKey: 'admin' });
    assert.ok(subjMentionPayload.reportContext.progress.some((p) => p.gradeKey === 'grade11'), 'Bare "فلسفه ۱۱" must un-prune grade11');

    // Multi-turn report refinement retains grade11 activated in draft even if Turn 2 omits "یازدهم"
    const draftWithG11 = app.normalizeAiPlanDraft({
      reportOnly: true,
      summary: ['یازدهم فعال شد'],
      reportUpdates: {
        settings: { showGrade11: true },
        progress: [{ gradeKey: 'grade11', subjectId: 'falsafeh', status: 'درس ۱ و ۲' }],
      },
    }, humGap, { reportOnly: true });
    const turn2ReportRefine = sanitizeIncomingPayload(app.buildAiRefinePlanPayload(humGap, draftWithG11, 'وضعیتش رو بکن درس ۲ کامل', { reportOnly: true }));
    const turn2User = buildUserPromptPayload(turn2ReportRefine, humGapAnalysis);
    assert.ok(turn2User.reportContext.progress.some((p) => p.gradeKey === 'grade11'), 'Draft-activated grade11 must stay in reportContext on Turn 2');
    assert.equal('nextWeekCapacity' in turn2User.completedWeekAnalysis, false, 'reportOnly analysis omits nextWeekCapacity');
    assert.equal('dailyLoad' in turn2User.completedWeekAnalysis, false);

    // Layout-change routing precision
    assert.equal(refinementNeedsLayoutChange('از دوشنبه تا جمعه بچین'), true);
    assert.equal(refinementNeedsLayoutChange('برنامه رو بکن ۸ پارت'), true);
    assert.equal(refinementNeedsLayoutChange('مرور یک هفته قبل رو اضافه کن'), false);
    assert.equal(refinementNeedsLayoutChange('۲ پارت فلسفه اضافه کن'), false);

    // Night routine tagged explicitly in compact draft days & Persian digit partIndex accepted in patch merger
    const nightDay = simpleRefineUser.currentDraft.days.find((d) => d.dayKey === 'mon');
    assert.equal(nightDay.parts.some((p) => p.i === 5 && p.night === true), true);
    const persianIdxPatch = applyRefinePatchToDraft({
      summary: ['تست عدد فارسی'],
      cellPatches: [{ dayKey: 'mon', partIndex: '۱', topic: 'ریاضی جدید', tests: '۲۵ تست' }],
    }, simpleRefineInput, { allowReportUpdates: false });
    assert.equal(persianIdxPatch.blocks[1].mon.topic, 'ریاضی جدید');

    // 3-item Persian review list ("مرور درس ۱، ۲ و ۳") covers Thu's "درس ۳", and "پایه‌ای" does not falsely trigger grade 10/11
    const listTest = app.getInitialState();
    listTest.student.fieldOfStudy = 'ادبیات و علوم انسانی';
    listTest.planner.startDay = 'sat';
    listTest.planner.dayCount = 7;
    listTest.planner.rowCount = 3;
    listTest.planner.hasNightRoutine = false;
    listTest.planner.blocks = Array.from({ length: 3 }, () => Object.fromEntries(['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'].map((k) => [k, { topic: '', tests: '' }])));
    listTest.planner.blocks[0].thu = { topic: 'فلسفه دوازدهم درس ۳', tests: '۲۰ تست آموزشی' };
    listTest.planner.blocks[0].fri = { topic: 'فلسفه دوازدهم مرور درس ۱، ۲ و ۳', tests: '۳۰ تست مروری' };
    listTest.planner.blocks[1].fri = { topic: 'تاریخ دوازدهم تست پایه‌ای', tests: '۱۵ تست آموزشی' };
    listTest.report.humanitiesProgress.grade10.tarikh = { status: 'درس ۱', r1: '', r2: '', r3: '' };
    const listInput = sanitizeIncomingPayload({
      ...app.buildAiNextPlanPayload(listTest, { includeReportContext: true }),
      planner: { ...app.buildAiNextPlanPayload(listTest).planner, hiddenDays: ['mon2'] },
    });
    const listAnalysis = analyzeCurrentWeek(listInput.planner, { preserveRestParts: true, report: listInput.report, includePlanningSignals: true });
    assert.equal((listAnalysis.lateWeekNewTopics || []).some((x) => x.dayKey === 'thu'), false, '3-item review list must cover درس ۳');
    assert.ok((listAnalysis.neglectedSubjects || []).some((n) => n.subjectId === 'tarikh' && n.gradeKey === 'grade10'), '"تست پایه‌ای" must not falsely satisfy grade 10');

    // 10. Humanities (انسانی) counselor scoping & non-Humanities input rejection
    assert.equal(resolveHumanitiesCounselorKey({ role: 'admin', username: 'admin' }), 'admin');
    assert.equal(resolveHumanitiesCounselorKey({ role: 'counselor', username: 'Diar' }), 'diar');
    assert.equal(resolveHumanitiesCounselorKey({ role: 'counselor', username: 'other' }), null);
    assert.equal(isHumanitiesInput(sampleInput), true);
    assert.equal(isHumanitiesInput({ profile: { fieldOfStudy: 'علوم تجربی' }, report: { streamKey: 'tajrobi' } }), false);
    assert.equal(isHumanitiesInput({ profile: { fieldOfStudy: 'علوم تجربی' }, report: { streamKey: 'humanities' } }), false);
    assert.equal(isHumanitiesInput({ profile: { fieldOfStudy: 'علوم و معارف اسلامی' } }), false);
    assert.equal(isHumanitiesInput({ profile: { fieldOfStudy: '' } }), false);

    // Humanities current-week analysis: boundary alerts, fonoun 1/4/7/10 cadence, unfinished half-splits & academic phase
    const humState = app.getInitialState();
    humState.student.fieldOfStudy = 'ادبیات و علوم انسانی';
    humState.student.timeframe = '۹ دی تا ۱۵ دی';
    humState.meta.academicYear = '۱۴۰۵ - ۱۴۰۶';
    humState.planner.startDay = 'sat';
    humState.planner.dayCount = 7;
    humState.planner.rowCount = 7;
    humState.planner.hasNightRoutine = true;
    humState.planner.blocks = Array.from({ length: 7 }, () => Object.fromEntries(['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'].map((k) => [k, { topic: '', tests: '' }])));
    humState.planner.blocks[0].sat = { topic: 'فنون عطری', tests: 'جلسه ۲۰ [نصف]' };
    humState.planner.blocks[1].sat = { topic: 'فنون عطری', tests: 'جلسه ۲۰ [تکمیل]' };
    humState.planner.blocks[2].sat = { topic: 'جامعه ۱۰', tests: 'مطالعه درس ۱۳ + ۳۰ تست آموزشی' };
    humState.planner.blocks[3].sat = { topic: 'فنون ۱۲', tests: 'مطالعه درس ۴ + ۳۰ تست آموزشی' };
    humState.planner.blocks[4].sun = { topic: 'جغرافیا ۱۲', tests: 'مطالعه درس ۶ - نصف' };
    humState.planner.blocks[4].mon = { topic: 'جغرافیا ۱۲', tests: 'مطالعه درس ۶ - تکمیل + ۲۵ تست آموزشی' };
    humState.planner.blocks[3].fri = { topic: 'روانشناسی درس ۵', tests: 'مطالعه درس تا نیمه' };

    const humInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(humState, { includeReportContext: true }));
    const humBaseAnalysis = analyzeCurrentWeek(humInput.planner, { preserveRestParts: true, report: humInput.report, includePlanningSignals: true });
    const humInsights = analyzeHumanitiesCurrentWeek(humInput.planner, {
      counselorKey: 'diar',
      timeframe: humInput.profile.timeframe,
      academicYear: humInput.profile.academicYear,
      report: humInput.report,
    });
    assert.ok(humInsights.academicPhase && humInsights.academicPhase.includes('دی'));
    assert.equal(humInsights.usesFonounVideoClass, true);
    assert.equal(humInsights.usesFonounStyleHistoryCadence, true);
    assert.ok((humInsights.bookBoundaryAlerts || []).some((a) => a.family === 'jameeh' && a.guidance.includes('۱۵')));
    assert.ok((humInsights.bookBoundaryAlerts || []).some((a) => a.family === 'joghrafa' && a.grade === 12 && a.guidance.includes('۶')));
    assert.ok((humInsights.bookBoundaryAlerts || []).some((a) => a.family === 'fonoun' && a.guidance.includes('۷')));
    assert.equal((humInsights.incompleteSplitLessons || []).length, 1);
    assert.equal(humInsights.incompleteSplitLessons[0].family, 'ravanshenasi');

    // User payload injects humanitiesInsights + referenceStyleExample for diar Humanities only
    const humUserPayload = buildUserPromptPayload(humInput, humBaseAnalysis, {
      humanitiesCounselorKey: 'diar',
      humanitiesInsights: humInsights,
    });
    assert.ok(humUserPayload.currentWeekAnalysis.humanitiesInsights);
    assert.ok(humUserPayload.referenceStyleExample && Array.isArray(humUserPayload.referenceStyleExample.sampleDays));
    assert.equal(selectHumanitiesExemplar({ counselorKey: 'admin', rowCount: 4, hasNightRoutine: false }).id, 'admin_compact_4_6p');
    assert.equal(selectHumanitiesExemplar({ counselorKey: 'admin', rowCount: 6, hasNightRoutine: false, schoolExamMode: true }).id, 'admin_school_exam');
    assert.equal(selectHumanitiesExemplar({ counselorKey: 'diar', rowCount: 8, hasNightRoutine: true }).id, 'diar_dense_8p_exam');

    // Post-generation Humanities validator catches invalid units, fonoun non-1/4/7/10, multi video classes, mantegh+falsafeh, unsplit jogh12, and ignored open split
    const badBlocks = Array.from({ length: 7 }, () => Object.fromEntries(['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'].map((k) => [k, { topic: '', tests: '' }])));
    badBlocks[0].sat = { topic: 'فنون عطری', tests: 'جلسه ۲۱ [نصف]' };
    badBlocks[1].sat = { topic: 'فنون عطری', tests: 'جلسه ۲۱ [تکمیل]' };
    badBlocks[2].sat = { topic: 'عربی فلاح', tests: 'جلسه ۱۳ [نصف]' };
    badBlocks[3].sat = { topic: 'عربی فلاح', tests: 'جلسه ۱۳ [تکمیل]' };
    badBlocks[4].sat = { topic: 'جغرافیا ۱۲ درس ۷', tests: '۲۰ تست آموزشی' };
    badBlocks[0].sun = { topic: 'فنون ۱۲ درس ۵', tests: '۲۰ تست آموزشی' };
    badBlocks[1].sun = { topic: 'منطق درس ۴', tests: '۲۰ تست آموزشی' };
    badBlocks[2].sun = { topic: 'فلسفه ۱۲ درس ۳', tests: '۲۰ تست آموزشی' };
    badBlocks[3].sun = { topic: 'جغرافیا ۱۲ درس ۴', tests: '۲۵ تست آموزشی' };
    badBlocks[4].sun = { topic: 'روانشناسی درس ۶', tests: '۲۰ تست آموزشی' };
    badBlocks[0].mon = { topic: 'ریاضی کرمی', tests: 'مرور جزوه جلسه ۲۴ + ۱۵ تست آموزشی' };
    badBlocks[1].mon = { topic: 'فنون ۱۱ تاریخ ادبیات', tests: 'مطالعه درس ۴ + ۲۰ تست آموزشی' };
    badBlocks[2].mon = { topic: 'فلسفه ۱۲ درس ۴', tests: '۲۰ تست آموزشی' };

    const badResolved = {
      plannerSettings: { dayCount: 7, rowCount: 7, startDay: 'sat', hasNightRoutine: true, hiddenDays: [] },
      blocks: badBlocks,
      planBlueprint: [],
    };
    const badWarnings = validateHumanitiesPlanDraft(badResolved, {
      orderedDays: humInput.planner.orderedDays,
      insights: humInsights,
    });
    const warnCodes = new Set(badWarnings.map((w) => w.code));
    assert.ok(warnCodes.has('multi_video_class_same_day'), 'Must catch 2 paired video classes on same day');
    assert.ok(warnCodes.has('invalid_textbook_unit'), 'Must catch جغرافیا ۱۲ درس ۷');
    assert.ok(warnCodes.has('fonoun_non_history_lesson'), 'Must catch فنون ۱۲ درس ۵ when video-paired');
    assert.ok(warnCodes.has('mantegh_falsafeh_same_day'), 'Must catch منطق + فلسفه same day');
    assert.ok(warnCodes.has('heavy_lesson_unsplit'), 'Must catch unsplit جغرافیا ۱۲ درس ۴');
    assert.ok(warnCodes.has('unfinished_split_ignored'), 'Must catch jumping to روانشناسی درس ۶ without completing درس ۵');
    // Mon has مرور جزوه + فنون تاریخ ادبیات + فلسفه -> only 1 true new analytical subject -> must NOT trigger overload on mon!
    assert.equal(badWarnings.some((w) => w.code === 'heavy_analytical_overload' && w.dayKey === 'mon'), false);

    // Surgical micro-repair helper fixes violations cleanly via cellPatches
    const repairInstr = buildHumanitiesRepairInstruction(badWarnings, 'diar');
    assert.ok(repairInstr.includes('cellPatches'));
    const repaired = applyCellPatchesToResolvedBlocks(badResolved, {
      cellPatches: [
        { dayKey: 'sat', partIndex: 2, topic: 'جامعه ۱۰', tests: 'مطالعه درس ۱۵ + ۳۰ تست آموزشی' },
        { dayKey: 'sat', partIndex: 3, topic: 'تاریخ ۱۰', tests: 'مطالعه درس ۱۲ + ۳۰ تست آموزشی' },
        { dayKey: 'sat', partIndex: 4, topic: 'جغرافیا ۱۲ درس ۴', tests: 'مطالعه درس ۴ - نصف + ۲۰ تست آموزشی' },
        { dayKey: 'sun', partIndex: 0, topic: 'فنون ۱۲ درس ۷', tests: 'مطالعه درس ۷ + ۲۵ تست آموزشی' },
        { dayKey: 'sun', partIndex: 1, topic: 'اقتصاد درس ۵', tests: 'مطالعه درس ۵ + ۲۵ تست آموزشی' },
        { dayKey: 'sun', partIndex: 3, topic: 'جغرافیا ۱۲ درس ۴', tests: 'مطالعه درس ۴ - تکمیل + ۲۰ تست آموزشی' },
        { dayKey: 'sun', partIndex: 4, topic: 'روانشناسی درس ۵', tests: 'مطالعه درس ۵ - تکمیل + ۲۵ تست آموزشی' },
      ],
    }, humInput);
    assert.equal(repaired.appliedCount, 7);
    const afterWarnings = validateHumanitiesPlanDraft(
      { plannerSettings: badResolved.plannerSettings, blocks: repaired.blocks, planBlueprint: [] },
      { orderedDays: humInput.planner.orderedDays, insights: humInsights },
    );
    assert.equal(afterWarnings.filter((w) => w.severity === 'error').length, 0, 'Repaired Humanities draft must have 0 hard errors');

    // Client normalizeAiPlanDraft preserves Humanities metadata & qualityWarnings
    const clientDraft = app.normalizeAiPlanDraft({
      blocks: sample.planner.blocks,
      summary: ['تغییرات انسانی'],
      model: 'gemini-helium',
      humanitiesExpertApplied: true,
      humanitiesStyle: 'diar',
      humanitiesAutoRepaired: true,
      qualityWarnings: [{ severity: 'warning', code: 'tarikh_joghrafa_double_new', dayKey: 'sun', dayLabel: 'یکشنبه', message: 'تاریخ و جغرافیا هم‌زمان' }],
    }, sample, { preserveRestParts: true, advanceMetadata: true, includeReportContext: true });
    assert.equal(clientDraft.humanitiesExpertApplied, true);
    assert.equal(clientDraft.humanitiesStyle, 'diar');
    assert.equal(clientDraft.humanitiesAutoRepaired, true);
    assert.equal(clientDraft.qualityWarnings.length, 1);

    // 11. Style fidelity & zero stray pipe ('|') regressions
    // 11a. No ' | ' delimiter leaks in system prompts, exemplars, or encoded currentWeekPlanner
    for (const key of ['admin', 'diar']) {
      assert.equal(buildSystemPrompt(key).includes(' | '), false, `System prompt (${key}) must not contain ' | ' delimiter`);
      assert.equal(buildRefineSystemPrompt(key).includes(' | '), false);
      assert.equal(buildRefinePatchSystemPrompt(key).includes(' | '), false);
    }
    for (const ex of HUMANITIES_EXEMPLARS) {
      assert.equal(JSON.stringify(ex.days).includes('|'), false, `Exemplar ${ex.id} must not contain '|'`);
      for (const day of ex.days) {
        assert.ok(day.parts.every((p) => typeof p === 'object' && typeof p.topic === 'string' && typeof p.tests === 'string' && Number.isInteger(p.i)));
      }
    }

    // 11b. currentWeekPlanner uses structured { i, topic, tests } objects (never 'topic | tests' strings)
    const sampleUserPayload = buildUserPromptPayload(sampleInput, sampleAnalysis, { humanitiesCounselorKey: 'admin' });
    assert.equal(JSON.stringify(sampleUserPayload.currentWeekPlanner).includes('|'), false);
    const sampleSun = sampleUserPayload.currentWeekPlanner.days.find((d) => d.dayKey === 'sun');
    assert.equal(sampleSun.parts[0].i, 0);
    assert.equal(sampleSun.parts[0].topic, 'علوم و فنون');
    assert.equal(sampleSun.parts[0].tests, 'جلسه ۱ عطری');
    assert.equal(sampleSun.parts[sampleSun.parts.length - 1].night, true);
    // Established week (>= 12 filled study parts) omits referenceStyleExample so currentWeekPlanner has full style authority
    assert.equal('referenceStyleExample' in sampleUserPayload, false, 'Established week must omit fallback exemplar');
    // Sparse/empty week (< 12 filled study parts) includes structured referenceStyleExample
    const emptyUserPayload = buildUserPromptPayload(emptyInput, emptyAnalysis, { humanitiesCounselorKey: 'admin' });
    assert.ok(emptyUserPayload.referenceStyleExample && Array.isArray(emptyUserPayload.referenceStyleExample.sampleDays));
    assert.equal(typeof emptyUserPayload.referenceStyleExample.sampleDays[0].parts[0], 'object');

    // 11c. Typing style profile & automatic cross-counselor style detection (admin opening diar plan & vice versa)
    const sampleTyping = extractHumanitiesTypingStyle(sampleInput.planner);
    assert.equal(sampleTyping.gradeNotation, 'words');
    assert.equal(sampleTyping.lessonUnitField, 'topic');
    assert.equal(sampleTyping.testWording, 'compact');
    assert.equal(sampleTyping.videoPairWording, 'edameh_jalseh');
    assert.equal(sampleTyping.splitLessonWording, 'ta_nimeh_takmil');
    assert.equal(sampleTyping.usesUnderscoreInTopic, false);
    assert.equal(sampleTyping.usesBracketsInTests, false);
    assert.equal(sampleTyping.usesPipeChar, false);
    assert.equal(detectEffectiveHumanitiesCounselorStyle(sampleInput.planner, 'diar'), 'admin', 'diar opening an admin-styled week auto-detects admin style');
    assert.equal(detectEffectiveHumanitiesCounselorStyle(emptyInput.planner, 'admin'), 'admin', 'Blank week keeps caller style');

    const diarPlanState = app.getInitialState();
    diarPlanState.student.fieldOfStudy = 'ادبیات و علوم انسانی';
    diarPlanState.planner.startDay = 'sat';
    diarPlanState.planner.dayCount = 7;
    diarPlanState.planner.rowCount = 6;
    diarPlanState.planner.hasNightRoutine = true;
    diarPlanState.planner.blocks = Array.from({ length: 6 }, () => Object.fromEntries(['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'].map((k) => [k, { topic: '', tests: '' }])));
    diarPlanState.planner.blocks[0].sat = { topic: 'ریاضی کرمی', tests: 'جلسه ۲۴ [نصف]' };
    diarPlanState.planner.blocks[1].sat = { topic: 'ریاضی کرمی', tests: 'جلسه ۲۴ [تکمیل]' };
    diarPlanState.planner.blocks[2].sat = { topic: 'فلسفه ۱۲ _ درسنامه', tests: 'مطالعه درس ۶ + حل ۳۰ تست آموزشی' };
    diarPlanState.planner.blocks[3].sat = { topic: 'تاریخ ۱۲', tests: 'مطالعه درس ۵ - نصف' };
    diarPlanState.planner.blocks[5].sat = { topic: 'عروض سماعی', tests: 'تمرین سماعی' };
    const diarInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(diarPlanState, { includeReportContext: true }));
    const diarTyping = extractHumanitiesTypingStyle(diarInput.planner);
    assert.equal(diarTyping.gradeNotation, 'digits');
    assert.equal(diarTyping.lessonUnitField, 'tests');
    assert.equal(diarTyping.testWording, 'with_hal_verb');
    assert.equal(diarTyping.videoPairWording, 'nesf_takmil_brackets');
    assert.equal(diarTyping.splitLessonWording, 'nesf_takmil_dash');
    assert.equal(diarTyping.usesUnderscoreInTopic, true);
    assert.equal(diarTyping.usesBracketsInTests, true);
    assert.equal(detectEffectiveHumanitiesCounselorStyle(diarInput.planner, 'admin'), 'diar', 'admin opening a diar-styled week auto-detects diar style');

    // Repair instruction prefers observed typingStyle.splitLessonWording over caller default
    assert.ok(buildHumanitiesRepairInstruction(badWarnings, 'diar', sampleTyping).includes('مطالعه درس تا نیمه'));
    assert.ok(buildHumanitiesRepairInstruction(badWarnings, 'admin', diarTyping).includes('مطالعه درس X - نصف'));

    // 11d. Stray '|' sanitizer on both server (resolveAiSettingsAndBlocks, applyRefinePatchToDraft) and client (normalizeAiPlanDraft)
    const pipeAiOutput = resolveAiSettingsAndBlocks({
      plannerSettings: { dayCount: 7, rowCount: 6, startDay: 'sun', hasNightRoutine: true, hiddenDays: [] },
      days: sampleInput.planner.orderedDays.map((d) => ({
        dayKey: d.key,
        parts: Array.from({ length: 6 }, (_, r) => {
          if (d.key === 'sun' && r === 0) return { topic: 'علوم و فنون | عطری جلسه ۳', tests: '' };
          if (d.key === 'sun' && r === 1) return { topic: 'امتحان دینی |', tests: '' };
          if (d.key === 'sun' && r === 2) return { topic: 'جامعه دهم | درس ۳', tests: '| ۱۵ تست آموزشی' };
          return { topic: 'تاریخ دهم درس ۲', tests: '۱۵ تست آموزشی' };
        }),
      })),
    }, sampleInput);
    assert.deepEqual({ ...pipeAiOutput.blocks[0].sun }, { topic: 'علوم و فنون', tests: 'عطری جلسه ۳' });
    assert.deepEqual({ ...pipeAiOutput.blocks[1].sun }, { topic: 'امتحان دینی', tests: '' });
    assert.deepEqual({ ...pipeAiOutput.blocks[2].sun }, { topic: 'جامعه دهم درس ۳', tests: '۱۵ تست آموزشی' });

    const pipePatchRes = applyRefinePatchToDraft({
      summary: ['پچ'],
      cellPatches: [{ dayKey: 'mon', partIndex: 0, topic: 'عربی | فلاح جلسه ۵', tests: '' }],
    }, simpleRefineInput, { allowReportUpdates: false });
    assert.deepEqual({ ...pipePatchRes.blocks[0].mon }, { topic: 'عربی', tests: 'فلاح جلسه ۵' });

    const clientPipeDraft = app.normalizeAiPlanDraft({
      blocks: makeWeekBlocks((dk, r) => (
        dk === 'sun' && r === 0 ? { topic: 'علوم و فنون | عطری جلسه ۳', tests: '' }
          : dk === 'sun' && r === 1 ? { topic: 'جبرانی |', tests: '' }
            : { topic: 'تاریخ دهم درس ۲', tests: '۱۵ تست آموزشی' }
      )),
      summary: ['تمیزسازی'],
    }, sample);
    assert.deepEqual({ ...clientPipeDraft.blocks[0].sun }, { topic: 'علوم و فنون', tests: 'عطری جلسه ۳' });
    assert.deepEqual({ ...clientPipeDraft.blocks[1].sun }, { topic: 'جبرانی', tests: '' });

    // If the counselor themselves uses literal '|' in currentWeekPlanner, preserve it untouched
    const customPipeState = app.getSampleState();
    customPipeState.planner.blocks[0].sun = { topic: 'فنون | ویژه', tests: '۲۰ تست' };
    const customPipeInput = sanitizeIncomingPayload(app.buildAiNextPlanPayload(customPipeState));
    const keptPipeOutput = resolveAiSettingsAndBlocks({
      plannerSettings: { dayCount: 7, rowCount: 6, startDay: 'sun', hasNightRoutine: true, hiddenDays: [] },
      days: customPipeInput.planner.orderedDays.map((d) => ({
        dayKey: d.key,
        parts: Array.from({ length: 6 }, (_, r) => (
          d.key === 'sun' && r === 0 ? { topic: 'فنون | ویژه ۲', tests: '۲۰ تست' } : { topic: 'تاریخ دهم درس ۲', tests: '۱۵ تست آموزشی' }
        )),
      })),
    }, customPipeInput);
    assert.equal(keptPipeOutput.blocks[0].sun.topic, 'فنون | ویژه ۲');
  }],
];
