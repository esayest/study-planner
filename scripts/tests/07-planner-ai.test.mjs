import fs from 'node:fs';
import path from 'node:path';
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
    sample.planner.blocks[1].sun = { topic: '[[hl]]فیزیک[[/hl]] دهم', tests: '[[hl]]۲۰ تست[[/hl]]' };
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
    assert.deepEqual(plain.planner.blocks[1].sun, { topic: 'فیزیک دهم', tests: '۲۰ تست' });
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

  ['AI feature is gated to admins and allowlisted users (diar) in UI, client requests, and Edge Function contract', async (html) => {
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

    // Regular counselor blocked
    sandbox.undoTest.setUserProfile({ id: 'u1', username: 'counselor1', role: 'counselor' });
    assert.equal(app.isPlannerAiEnabled(), false);
    assert.match(sandbox.undoTest.renderPlannerEditorHtml(), /id="btn-planner-ai-next-week"[^>]*class="hidden\b/);
    await assert.rejects(() => app.requestAiNextPlan({ planner: {} }), /فقط برای کاربران مجاز/);
    assert.equal(fetchCalls, 0);

    // Allowlisted counselor (diar, case-insensitive) & admin allowed without touching students table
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

    // Edge Function security invariants
    const src = fs.readFileSync(path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'index.ts'), 'utf8');
    assert.equal(/\.from\(\s*['"]students['"]\s*\)/.test(src), false, 'Edge Function must never query students table');
    assert.equal(/gemini-2\.5-flash/.test(src), false, 'Edge Function must not reference disallowed Gemini 2.5 models');
    assert.match(src, /PLANNER_AI_ALLOWED_USERNAMES\s*=\s*new Set<string>\(\[\s*'diar',?\s*\]\)/);
    assert.match(src, /if \(!isCallerAllowedForPlannerAi\(callerProfile\)\)/);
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
          ? { topic: 'شیمی دهم', tests: '۱۵ تست', rest: true } // stray rest alongside real content must not wipe content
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
    assert.equal(layoutDraft.blocks[0].sat.topic, 'شیمی دهم');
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

    // 3. reportOnly mode (with & without advanceMetadata) + Tizhooshan toggle/sole-book guards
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

    const tiz = app.getInitialState();
    tiz.student.fieldOfStudy = 'تیزهوشان';
    tiz.report.books = [{ id: 'only', name: 'تک کتاب', topicsCovered: '', notes: '' }];
    const tizDraft = app.normalizeAiPlanDraft({
      reportOnly: true,
      summary: ['تیزهوشان'],
      reportUpdates: { settings: { showGrade10: false, showFarhangian: true, showVideoClasses: true }, books: [{ action: 'delete', id: 'only' }] },
    }, tiz, { reportOnly: true });
    assert.equal('showGrade10' in tizDraft.reportUpdates.settings || 'showFarhangian' in tizDraft.reportUpdates.settings, false);
    assert.equal(tizDraft.reportUpdates.settings.showVideoClasses, true);
    assert.equal(tizDraft.reportUpdates.books.length, 0, 'Cannot delete sole remaining book');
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
      const refPayload = app.buildAiRefinePlanPayload(sample, v1, 'فیزیک دوشنبه رو بیار سه‌شنبه — تماس 09123456789');
      assert.equal(JSON.stringify(refPayload).includes('09123456789'), false);
      assert.equal(JSON.stringify(refPayload).includes('علیرضا'), false);
      assert.equal(refPayload.refinement.draft.days.length, 7);

      const v2 = app.normalizeAiPlanDraft({
        blocks: makeWeekBlocks((dk, r) => {
          if (r === 0 && dk === 'sat') return { topic: 'فیزیک دهم', tests: '۲۰ تست' };
          if (r === 0 && dk === 'mon') return { topic: 'ادبیات', tests: '۱۵ تست' };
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
          r === 0 && dk === 'mon' ? { topic: body.refinement ? 'ادبیات دهم' : 'فیزیک دهم', tests: '۲۰ تست' }
            : r === 0 && dk === 'tue' ? { topic: body.refinement ? 'فیزیک دهم' : 'ادبیات دهم', tests: '۱۵ تست' }
              : { topic: `مبحث ${dk} ${r}`, tests: '۱۰ تست' }
        ));
        return { ok: true, status: 200, headers: { get: () => 'application/json' }, async json() { return { blocks, summary: ['OK'], model: 'gemini-helium' }; } };
      };

      const modal = createMockAiModal(sandbox, {
        cardIds: ['planner-ai-opt-counselor-notes', 'btn-planner-ai-generate', 'btn-planner-ai-refine', 'planner-ai-refine-instruction', 'btn-planner-ai-revert-draft'],
        overlayIds: ['btn-planner-ai-back', 'btn-planner-ai-apply'],
      });
      const c = modal.controls;

      assert.equal(app.openPlannerAiModal(), true);
      // Uncheck counselor notes -> both generate and refine omit counselor notes
      c['planner-ai-opt-counselor-notes'].checked = false;
      c['planner-ai-opt-counselor-notes'].dispatchEvent({ type: 'change', target: c['planner-ai-opt-counselor-notes'] });
      c['btn-planner-ai-generate'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-generate'] });
      await flushMicrotasks();
      assert.equal(sent.length, 1);
      assert.equal(sent[0].profile.counselorPrivateNotes, '');
      assert.equal(modal.getHtml().includes('btn-planner-ai-revert-draft'), false);

      // Empty refine blocked client-side
      c['btn-planner-ai-refine'].dispatchEvent({ type: 'click', target: c['btn-planner-ai-refine'] });
      await flushMicrotasks();
      assert.equal(sent.length, 1);

      // Submit surgical refinement -> v2 + revert button
      c['planner-ai-refine-instruction'].value = 'فیزیک دوشنبه رو بیار سه‌شنبه';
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
      assert.equal(app.getState().planner.blocks[0].mon.topic, 'ادبیات دهم');
      assert.equal(app.getState().planner.blocks[0].tue.topic, 'فیزیک دهم');

      sandbox.document.activeElement = null;
      assert.equal(undo.handleMobileUndo(), true);
      assert.equal(app.getState().planner.blocks[0].mon.topic, origMon);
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
];
