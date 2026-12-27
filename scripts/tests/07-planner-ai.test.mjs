import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT_DIR, createAppTestContext, createFakeElement, createUndoTestContext } from './harness.mjs';

export const tests = [
  ['Jalali week and timeframe advancement handles month, year, numeric, and empty cases', (html) => {
    const { app } = createAppTestContext({ html });

    assert.equal(app.incrementWeeksPassed('1'), '2');
    assert.equal(app.incrementWeeksPassed('۱۲'), '۱۳');
    assert.equal(app.incrementWeeksPassed('هفته ۴'), 'هفته ۵');
    assert.equal(app.incrementWeeksPassed(''), '');
    assert.equal(app.incrementWeeksPassed('بدون عدد'), 'بدون عدد');

    const sameMonth = app.advanceJalaliTimeframe('۱۷ آبان تا ۲۳ آبان', 7, { academicYear: '۱۴۰۵ - ۱۴۰۶' });
    assert.ok(sameMonth);
    assert.equal(sameMonth.timeframe, '۲۴ آبان تا ۳۰ آبان');

    const crossMonth = app.advanceJalaliTimeframe('۲۱ آبان تا ۲۷ آبان', 7, { academicYear: '۱۴۰۵ - ۱۴۰۶' });
    assert.ok(crossMonth);
    assert.equal(crossMonth.timeframe, '۲۸ آبان تا ۴ آذر');

    // 1404 is not a Jalali leap year (Esfand has 29 days)
    const crossYear = app.advanceJalaliTimeframe('۲۳ اسفند ۱۴۰۴ تا ۲۹ اسفند ۱۴۰۴', 7, { academicYear: '۱۴۰۴ - ۱۴۰۵' });
    assert.ok(crossYear);
    assert.equal(crossYear.timeframe, '۱ فروردین ۱۴۰۵ تا ۷ فروردین ۱۴۰۵');

    const numericSlash = app.advanceJalaliTimeframe('1405/08/17 تا 1405/08/23', 7, { academicYear: '۱۴۰۵ - ۱۴۰۶' });
    assert.ok(numericSlash);
    assert.equal(numericSlash.timeframe, '1405/08/24 تا 1405/08/30');

    assert.equal(app.advanceJalaliTimeframe('', 7), null);
    assert.equal(app.advanceJalaliTimeframe('بدون تاریخ', 7), null);
  }],

  ['AI payload strictly strips all PII, carries report catalog, and uses only the active week', (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sample = app.getSampleState();
    sample.planner.hiddenDays = ['fri'];
    sample.planner.blocks[0].sat = { topic: 'مخفی شود', tests: 'تست', rest: true };
    sample.planner.blocks[1].sun = { topic: '[[hl]]فیزیک[[/hl]] دهم', tests: '[[hl]]۲۰ تست[[/hl]]' };
    app.setState(sample);

    sandbox.cloudSyncTest.setStudentsListCache([
      { id: 'other-1', full_name: 'دانش‌آموز محرمانه دیگر', school_name: 'مدرسه محرمانه' },
    ]);

    const payload = app.buildAiNextPlanPayload(sample, {
      instruction: 'فنون جلسه ۲ تکرار شود',
      includeReportContext: true,
      preserveRestParts: true,
      advanceMetadata: true,
    });

    const serialized = JSON.stringify(payload);
    for (const forbidden of [
      'علیرضا',
      'محمدی',
      '09160174812',
      'شیخ انصاری',
      'دزفول',
      'محمد شکیبا',
      'فروتن',
      'دانش‌آموز محرمانه دیگر',
      'مدرسه محرمانه',
    ]) {
      assert.equal(serialized.includes(forbidden), false, `PII leaked into AI payload: ${forbidden}`);
    }

    const plainPayload = JSON.parse(serialized);
    assert.equal(plainPayload.profile.fieldOfStudy, 'ادبیات و علوم انسانی');
    assert.equal(plainPayload.profile.exams, 'قلم‌چی، آکادمی');
    assert.equal(plainPayload.planner.rowCount, 6);
    assert.equal(plainPayload.planner.orderedDays.length, 7);
    assert.deepEqual(plainPayload.planner.blocks[0].sat, { topic: '', tests: '', rest: true });
    assert.deepEqual(plainPayload.planner.blocks[0].fri, { topic: '', tests: '', hidden: true });
    assert.deepEqual(plainPayload.planner.blocks[1].sun, { topic: 'فیزیک دهم', tests: '۲۰ تست' });
    assert.equal(plainPayload.constraints.advanceReportProgress, true);
    assert.equal(plainPayload.constraints.nextWeeksPassed, '2');
    assert.equal(plainPayload.constraints.nextTimeframe, '۲۴ آبان تا ۳۰ آبان');
    assert.equal(plainPayload.instruction, 'فنون جلسه ۲ تکرار شود');
    assert.equal(plainPayload.report.streamKey, 'humanities');
    assert.ok(Array.isArray(plainPayload.report.progress) && plainPayload.report.progress.some((p) => p.gradeKey === 'grade10' && p.subjectId === 'fonoun'));
    assert.ok(Array.isArray(plainPayload.report.books) && plainPayload.report.books[0].id === 'b1');

    const noReportPayload = app.buildAiNextPlanPayload(sample, { includeReportContext: false });
    assert.equal(noReportPayload.report, undefined);
    assert.equal(noReportPayload.constraints.advanceReportProgress, false);
  }],

  ['AI next-week feature is strictly gated to admin users in UI and network requests', async (html) => {
    const { app, sandbox } = createAppTestContext({
      html,
      exposeUndoForTest: true,
      exposeCloudSyncForTest: true,
    });
    let fetchCalls = 0;
    let studentQueries = 0;
    sandbox.fetch = async (url, init) => {
      fetchCalls++;
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            blocks: app.getSampleState().planner.blocks,
            summary: ['پیشروی عادی'],
            model: 'gemini-helium',
            echoUrl: url,
            echoAuth: init && init.headers && init.headers.Authorization,
          };
        },
      };
    };
    sandbox.cloudSyncTest.setMockClient({
      auth: {
        async getSession() {
          return { data: { session: { access_token: 'admin-jwt-token' } }, error: null };
        },
      },
      from(table) {
        if (table === 'students') studentQueries++;
        throw new Error(`Unexpected table query during AI generation: ${table}`);
      },
    });
    sandbox.cloudSyncTest.setAuthSession({ user: { id: 'u1' } });

    const sample = app.getSampleState();
    app.setState(sample);

    // Non-admin counselor: hidden UI & blocked request
    sandbox.undoTest.setUserProfile({ id: 'u1', username: 'counselor1', role: 'counselor' });
    assert.equal(app.isPlannerAiEnabled(), false);
    const counselorHtml = sandbox.undoTest.renderPlannerEditorHtml();
    assert.match(counselorHtml, /id="btn-planner-ai-next-week"[^>]*class="hidden\b/);
    await assert.rejects(
      () => app.requestAiNextPlan({ planner: {} }),
      /فقط برای مدیر سامانه/,
    );
    assert.equal(fetchCalls, 0);

    // Admin user: visible UI & Edge Function call without touching students table
    sandbox.undoTest.setUserProfile({ id: 'u1', username: 'admin1', role: 'admin' });
    assert.equal(app.isPlannerAiEnabled(), true);
    const adminHtml = sandbox.undoTest.renderPlannerEditorHtml();
    assert.match(adminHtml, /id="btn-planner-ai-next-week"[^>]*class="inline-flex\b/);

    const payload = app.buildAiNextPlanPayload(sample);
    const res = await app.requestAiNextPlan(payload);
    assert.equal(fetchCalls, 1);
    assert.equal(studentQueries, 0);
    assert.match(res.echoUrl, /\/functions\/v1\/generate-next-plan$/);
    assert.equal(res.echoAuth, 'Bearer admin-jwt-token');
  }],

  ['AI draft validates blueprint and Page 4 updates, preserves rest/hidden cells, flags empty units, and Undo reverts Page 2 and Page 4 together', (html) => {
    const { app, undo, button, sandbox } = createUndoTestContext(html);
    const state = app.getSampleState();
    state.planner.hiddenDays = ['fri'];
    state.planner.blocks[0].sat = { topic: 'قبل از استراحت', tests: '', rest: true };
    state.planner.blocks[0].fri = { topic: 'جمعه مخفی', tests: 'نباید تغییر کند' };
    state.report.humanitiesProgress.grade10.fonoun.status = 'جلسه ۲ عطری';
    state.report.videoClasses = [{ id: 'vc1', subject: 'علوم و فنون', source: 'عطری', progress: 'جلسه ۲' }];
    app.setState(state);
    undo.setActiveTab('planner');

    const prevSunTopic = state.planner.blocks[0].sun.topic;
    const prevSunTests = state.planner.blocks[0].sun.tests;
    const prevWeeks = state.student.weeksPassed;
    const prevTimeframe = state.student.timeframe;
    const prevBookTopics = state.report.books[0].topicsCovered;

    const longTopic = 'آ'.repeat(600);
    const longTests = 'ب'.repeat(300);
    const aiRawBlocks = Array.from({ length: 6 }, (_, r) => {
      const row = {};
      for (const dayKey of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
        row[dayKey] = {
          topic: r === 0 && dayKey === 'sun'
            ? 'جامعه دهم درس ۱۴'
            : (r === 1 && dayKey === 'mon' ? longTopic : `مبحث جدید هفته ۲ (${dayKey}-${r})`),
          tests: r === 1 && dayKey === 'mon' ? longTests : `۲۰ تست مروری (${r + 1})`,
        };
      }
      return row;
    });

    const draft = app.normalizeAiPlanDraft(
      {
        planBlueprint: [
          { subject: 'علوم و فنون', lastWeekEnd: 'جلسه ۲ عطری', nextWeekGoal: 'جلسه ۳ و ۴ عطری + مرور', targetParts: 6 },
        ],
        blocks: aiRawBlocks,
        summary: ['دروس یک مرحله جلو رفتند'],
        reportUpdates: {
          progress: [
            { gradeKey: 'grade10', subjectId: 'fonoun', status: 'جلسه ۴ عطری', r1: 'ج۱ تا ج۳' },
            { gradeKey: 'grade10', subjectId: 'nonexistent_subject', status: 'نباید ثبت شود' },
          ],
          books: [
            { id: 'b1', topicsCovered: 'فصل ۱ تا ۳ دوازدهم کامل' },
            { id: 'fake-book', topicsCovered: 'نباید ثبت شود' },
          ],
          videoClasses: [
            { id: 'vc1', progress: 'تا پایان جلسه ۴' },
            { id: 'fake-vc', progress: 'نباید ثبت شود' },
          ],
        },
        model: 'gemini-helium',
      },
      state,
      { preserveRestParts: true, advanceMetadata: true, includeReportContext: true },
    );

    // Locked rest cell & hidden day stay protected
    assert.equal(draft.blocks[0].sat.rest, true);
    assert.equal(draft.blocks[0].sat.topic, 'قبل از استراحت');
    assert.equal(draft.blocks[0].fri.topic, 'جمعه مخفی');
    // Oversized text clamped to schema limits (topic: 500, tests: 200)
    assert.equal(draft.blocks[1].mon.topic.length, 500);
    assert.equal(draft.blocks[1].mon.tests.length, 200);
    // Blueprint & strictly validated Page 4 updates
    assert.equal(draft.blueprint.length, 1);
    assert.equal(draft.blueprint[0].subject, 'علوم و فنون');
    assert.equal(draft.reportUpdates.progress.length, 1);
    assert.equal(draft.reportUpdates.books.length, 1);
    assert.equal(draft.reportUpdates.videoClasses.length, 1);
    assert.equal(draft.reportUpdates.totalCount, 3);
    // Empty textbook unit flagged in draft warnings
    assert.equal(draft.warnings.length, 1);
    assert.equal(draft.warnings[0].dayKey, 'sun');
    assert.equal(draft.nextWeeksPassed, '2');
    assert.equal(draft.nextTimeframe, '۲۴ آبان تا ۳۰ آبان');

    // Apply draft (Page 2 + metadata + Page 4)
    assert.equal(app.applyAiNextPlanDraft(draft, { advanceMetadata: true, applyReportUpdates: true, silent: true }), true);
    assert.equal(app.getState().planner.blocks[0].sun.topic, 'جامعه دهم درس ۱۴');
    assert.equal(app.getState().student.weeksPassed, '2');
    assert.equal(app.getState().student.timeframe, '۲۴ آبان تا ۳۰ آبان');
    assert.equal(app.getState().report.humanitiesProgress.grade10.fonoun.status, 'جلسه ۴ عطری');
    assert.equal(app.getState().report.humanitiesProgress.grade10.fonoun.r1, 'ج۱ تا ج۳');
    assert.equal(app.getState().report.books[0].topicsCovered, 'فصل ۱ تا ۳ دوازدهم کامل');
    assert.equal(app.getState().report.videoClasses[0].progress, 'تا پایان جلسه ۴');
    // Paste-only compatibility remains null while unified Undo has ai-generate action
    assert.equal(app.getLastPastedUndoAction(), null);
    assert.equal(app.getLastPlannerUndoAction().type, 'ai-generate');
    assert.match(undo.renderPlannerClipboardBarHtml(), /هوش مصنوعی/);
    assert.equal(button.disabled, false);

    // Mobile Undo restores the entire previous week (Page 2 + metadata + Page 4) in one click
    sandbox.document.activeElement = null;
    assert.equal(undo.handleMobileUndo(), true);
    assert.equal(app.getState().planner.blocks[0].sun.topic, prevSunTopic);
    assert.equal(app.getState().planner.blocks[0].sun.tests, prevSunTests);
    assert.equal(app.getState().planner.blocks[0].sat.rest, true);
    assert.equal(app.getState().student.weeksPassed, prevWeeks);
    assert.equal(app.getState().student.timeframe, prevTimeframe);
    assert.equal(app.getState().report.humanitiesProgress.grade10.fonoun.status, 'جلسه ۲ عطری');
    assert.equal(app.getState().report.humanitiesProgress.grade10.fonoun.r1, '');
    assert.equal(app.getState().report.books[0].topicsCovered, prevBookTopics);
    assert.equal(app.getState().report.videoClasses[0].progress, 'جلسه ۲');
    assert.equal(app.getLastPlannerUndoAction(), null);
  }],

  ['AI reportOnly mode updates only Page 4 without modifying Page 2, week number, or timeframe and supports 1-click Undo', (html) => {
    const { app, undo, button, sandbox } = createUndoTestContext(html);
    const state = app.getSampleState();
    state.report.humanitiesProgress.grade10.jameeh.status = '';
    app.setState(state);
    undo.setActiveTab('planner');

    const beforeBlocks = JSON.stringify(app.getState().planner.blocks);
    const beforeWeeks = app.getState().student.weeksPassed;
    const beforeTimeframe = app.getState().student.timeframe;

    const payload = app.buildAiNextPlanPayload(state, {
      reportOnly: true,
      includeReportContext: false,
      advanceMetadata: true,
    });
    assert.equal(payload.constraints.reportOnly, true);
    assert.equal(payload.constraints.advanceMetadata, false);
    assert.equal(payload.constraints.advanceReportProgress, true);
    assert.ok(payload.report && payload.report.progress.length > 0);

    const draft = app.normalizeAiPlanDraft(
      {
        reportOnly: true,
        summary: ['دروس تکمیل‌شده هفته ۱ در صفحه ۴ ثبت شد'],
        reportUpdates: {
          progress: [
            { gradeKey: 'grade10', subjectId: 'jameeh', status: 'تا پایان درس ۲', r1: 'درس ۱ و ۲' },
          ],
          books: [],
          videoClasses: [],
        },
        model: 'gemini-helium',
      },
      state,
      { reportOnly: true },
    );

    assert.equal(draft.reportOnly, true);
    assert.equal(draft.blocks.length, 0);
    assert.equal(draft.reportUpdates.totalCount, 1);

    assert.equal(app.applyAiNextPlanDraft(draft, { silent: true }), true);
    // Page 2 and metadata completely untouched
    assert.equal(JSON.stringify(app.getState().planner.blocks), beforeBlocks);
    assert.equal(app.getState().student.weeksPassed, beforeWeeks);
    assert.equal(app.getState().student.timeframe, beforeTimeframe);
    // Page 4 updated
    assert.equal(app.getState().report.humanitiesProgress.grade10.jameeh.status, 'تا پایان درس ۲');
    assert.equal(app.getState().report.humanitiesProgress.grade10.jameeh.r1, 'درس ۱ و ۲');
    assert.equal(app.getLastPlannerUndoAction().type, 'ai-report-only');
    assert.match(undo.renderPlannerClipboardBarHtml(), /صفحه ۴/);
    assert.equal(button.disabled, false);

    // Undo works even from Page 4 (report tab)
    undo.setActiveTab('report');
    sandbox.document.activeElement = null;
    assert.equal(undo.handleMobileUndo(), true);
    assert.equal(app.getState().report.humanitiesProgress.grade10.jameeh.status, '');
    assert.equal(app.getState().report.humanitiesProgress.grade10.jameeh.r1, '');
    assert.equal(app.getLastPlannerUndoAction(), null);
  }],

  ['AI can dynamically change dayCount, rowCount, startDay, hasNightRoutine, and hiddenDays with synced timeframe and full 1-click Undo', (html) => {
    const { app, undo, sandbox } = createUndoTestContext(html);
    const state = app.getSampleState();
    app.setState(state);
    undo.setActiveTab('planner');

    const prevRowCount = state.planner.rowCount;
    const prevDayCount = state.planner.dayCount;
    const prevStartDay = state.planner.startDay;
    const prevHasNight = state.planner.hasNightRoutine;
    const prevSunTopic = state.planner.blocks[0].sun.topic;
    const prevTimeframe = state.student.timeframe;

    const nextKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'mon_2', 'tue_2', 'wed_2'];
    const aiBlocks = Array.from({ length: 8 }, (_, r) => {
      const row = {};
      nextKeys.forEach((k) => {
        row[k] = k === 'fri'
          ? { topic: '', tests: '' }
          : { topic: `درس جدید ${k} پ${r + 1}`, tests: '۲۰ تست' };
      });
      return row;
    });

    const draft = app.normalizeAiPlanDraft(
      {
        plannerSettings: {
          dayCount: 10,
          rowCount: 8,
          startDay: 'mon',
          hasNightRoutine: false,
          hiddenDays: ['fri'],
        },
        blocks: aiBlocks,
        summary: ['برنامه به ۱۰ روزه از دوشنبه با ۸ پارت تغییر یافت'],
        model: 'gemini-helium',
      },
      state,
      { advanceMetadata: true, preserveRestParts: true },
    );

    assert.equal(draft.layoutChanged, true);
    assert.equal(draft.dayCount, 10);
    assert.equal(draft.rowCount, 8);
    assert.equal(draft.startDay, 'mon');
    assert.equal(draft.hasNightRoutine, false);
    assert.deepEqual(Array.from(draft.hiddenDays), ['fri']);
    assert.ok(draft.layoutChanges.length >= 4);
    // Timeframe auto-advances by 10 days (24 Aban -> 3 Azar)
    assert.equal(draft.nextTimeframe, '۲۴ آبان تا ۳ آذر');

    assert.equal(app.applyAiNextPlanDraft(draft, { advanceMetadata: true, silent: true }), true);
    assert.equal(app.getState().planner.dayCount, 10);
    assert.equal(app.getState().planner.rowCount, 8);
    assert.equal(app.getState().planner.startDay, 'mon');
    assert.equal(app.getState().planner.hasNightRoutine, false);
    assert.deepEqual(Array.from(app.getState().planner.hiddenDays), ['fri']);
    assert.equal(app.getState().planner.blocks[7].wed_2.topic, 'درس جدید wed_2 پ8');
    assert.equal(app.getState().student.timeframe, '۲۴ آبان تا ۳ آذر');

    // 1-click Undo restores original 7-day x 6-part sun layout, cells, and timeframe
    sandbox.document.activeElement = null;
    assert.equal(undo.handleMobileUndo(), true);
    assert.equal(app.getState().planner.dayCount, prevDayCount);
    assert.equal(app.getState().planner.rowCount, prevRowCount);
    assert.equal(app.getState().planner.startDay, prevStartDay);
    assert.equal(app.getState().planner.hasNightRoutine, prevHasNight);
    assert.equal(app.getState().planner.blocks[0].sun.topic, prevSunTopic);
    assert.equal(app.getState().student.timeframe, prevTimeframe);
    assert.equal(app.getLastPlannerUndoAction(), null);
  }],

  ['Edge Function enforces admin role, zero student table access, telemetry analysis, blueprint reasoning, and configurable secrets', () => {
    const fnPath = path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'index.ts');
    const src = fs.readFileSync(fnPath, 'utf8');
    assert.match(src, /callerProfile\.role !== 'admin'/);
    assert.equal(/\.from\(\s*['"]students['"]\s*\)/.test(src), false, 'Edge Function must never query students table');
    assert.match(src, /analyzeCurrentWeek/);
    assert.match(src, /planBlueprint/);
    assert.match(src, /plannerSettings/);
    assert.match(src, /resolveAiSettingsAndBlocks/);
    assert.match(src, /reportUpdates/);
    assert.match(src, /buildReportOnlySchema/);
    assert.match(src, /buildReportOnlySystemPrompt/);
    assert.match(src, /فقط ثبت پیشرفت گذشته/);
    assert.match(src, /reasoning_effort/);
    assert.match(src, /AI_API_KEY/);
    assert.match(src, /AI_BASE_URL/);
    assert.match(src, /AI_MODEL/);
    assert.match(src, /AI_REASONING_EFFORT/);
    assert.match(src, /ALLOWED_AI_MODELS\s*=\s*\[\s*'gemini-helium',\s*'gemini-4-hydrogen',\s*'gemini-3\.8-flash',?\s*\]/);
    assert.equal(/gemini-2\.5-flash/.test(src), false, 'Edge Function must not reference disallowed Gemini 2.5 models');
    assert.match(src, /DEFAULT_REASONING_EFFORT\s*=\s*'medium'/);
    assert.equal(/DEFAULT_REPORT_REASONING_EFFORT/.test(src), false, 'reportOnly should share the same medium default reasoning effort');
    assert.match(src, /resolveModelsForRequest/);
    assert.match(src, /resolveReasoningEffortForRequest/);
    assert.match(src, /generativelanguage\.googleapis\.com\/v1beta\/openai/);

    // Execute the pure model/effort routing helpers extracted from index.ts to verify behavior
    const fnStart = src.indexOf('function parseModelsList(');
    const fnEnd = src.indexOf('Deno.serve(');
    assert.ok(fnStart !== -1 && fnEnd > fnStart, 'Expected routing helpers before Deno.serve');
    const helpersJs = src
      .slice(fnStart, fnEnd)
      .replace(/new Map<[^>]+>\(\)/g, 'new Map()')
      .replace(/\):\s*(?:string\[\]|string\s*\|\s*null|number|string)\s*\{/g, ') {')
      .replace(/(\b(?:raw|configuredModelsRaw|configuredEffortRaw|fallback))\s*:\s*(?:string\[\]|string\s*\|\s*null|string)/g, '$1');
    const evalHelpers = new Function(
      'ALLOWED_AI_MODELS',
      'DEFAULT_REASONING_EFFORT',
      `${helpersJs}\nreturn { resolveModelsForRequest, resolveReasoningEffortForRequest };`,
    );
    const {
      resolveModelsForRequest,
      resolveReasoningEffortForRequest,
    } = evalHelpers(
      ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash'],
      'medium',
    );

    const expectedModels = ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash'];

    // Strictly allows only helium -> hydrogen -> 3.8 flash in that exact order
    assert.deepEqual(resolveModelsForRequest(''), expectedModels);
    assert.deepEqual(resolveModelsForRequest('gemini-2.5-flash, gemini-2.5-flash-lite, gpt-4o'), expectedModels);
    assert.deepEqual(resolveModelsForRequest('gemini-3.8-flash, gemini-helium'), expectedModels);
    assert.deepEqual(resolveModelsForRequest('gemini-helium, gemini-4-hydrogen, gemini-3.8-flash'), expectedModels);
    // Preserves optional gateway prefix (e.g. google/) while enforcing the same 3 models & order
    assert.deepEqual(
      resolveModelsForRequest('google/gemini-3.8-flash, google/gemini-2.5-flash'),
      ['google/gemini-helium', 'google/gemini-4-hydrogen', 'google/gemini-3.8-flash'],
    );

    // Reasoning effort: defaults to medium across all modes (including reportOnly)
    assert.equal(resolveReasoningEffortForRequest(''), 'medium');
    assert.equal(resolveReasoningEffortForRequest('high'), 'high');
    assert.equal(resolveReasoningEffortForRequest('minimal'), 'minimal');
    assert.equal(resolveReasoningEffortForRequest('off'), null);
  }],

  ['AI modal does not auto-focus instruction textarea on phones or touch devices, but still focuses on desktop', (html) => {
    const runOpenModalCase = ({ innerWidth, coarsePointer = false }) => {
      const { app, sandbox } = createAppTestContext({
        html,
        innerWidth,
        innerHeight: 844,
        exposeUndoForTest: true,
      });
      sandbox.undoTest.setUserProfile({ id: 'u1', username: 'admin1', role: 'admin' });
      app.setState(app.getSampleState());

      sandbox.matchMedia = (query) => ({
        media: String(query || ''),
        matches: String(query || '').includes('pointer: coarse') ? coarsePointer : false,
      });

      const pendingTimers = [];
      sandbox.setTimeout = (fn) => {
        pendingTimers.push(fn);
        return pendingTimers.length;
      };

      let focusCount = 0;
      const instructionEl = createFakeElement('planner-ai-instruction');
      instructionEl.focus = () => { focusCount++; };

      let blurCount = 0;
      const previousActiveEl = createFakeElement('prev-input');
      previousActiveEl.blur = () => { blurCount++; };
      sandbox.document.activeElement = previousActiveEl;

      let createdOverlay = null;
      sandbox.document.createElement = () => {
        const el = createFakeElement();
        if (!createdOverlay) {
          createdOverlay = el;
          el.querySelector = (sel) => (sel === '#planner-ai-instruction' ? instructionEl : null);
        }
        return el;
      };
      sandbox.document.querySelectorAll = (sel) => (sel === '#planner-ai-modal-overlay' && createdOverlay ? [createdOverlay] : []);

      assert.equal(app.openPlannerAiModal(), true);
      for (const fn of pendingTimers.splice(0)) fn();
      app.closePlannerAiModal();
      app.cancelPendingSave();
      return { focusCount, blurCount };
    };

    // Phone viewport: must NOT focus textarea (no default soft keyboard), and blurs previous active field
    assert.deepEqual(runOpenModalCase({ innerWidth: 390, coarsePointer: true }), { focusCount: 0, blurCount: 1 });
    assert.deepEqual(runOpenModalCase({ innerWidth: 768, coarsePointer: false }), { focusCount: 0, blurCount: 1 });

    // Wide touch device (e.g. tablet / landscape phone with coarse pointer): must NOT auto-focus textarea
    assert.deepEqual(runOpenModalCase({ innerWidth: 1280, coarsePointer: true }), { focusCount: 0, blurCount: 1 });

    // Desktop with fine pointer: still focuses instruction textarea for fast typing
    assert.deepEqual(runOpenModalCase({ innerWidth: 1280, coarsePointer: false }), { focusCount: 1, blurCount: 0 });
  }],
];
