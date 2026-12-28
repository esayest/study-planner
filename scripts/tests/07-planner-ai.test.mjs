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
    assert.match(plainPayload.profile.counselorPrivateNotes, /علوم و فنون نیاز به پیگیری بیشتر روی بخش آرایه‌ها دارد/);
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

    // PC fullscreen Page 2 setup bar sizes the AI chip identically to the Rest chip
    const mobileCss = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/03b-editor-mobile.css'), 'utf8');
    assert.match(
      mobileCss,
      /body\.pc-editor-fullscreen:not\(\.is-printing\):not\(\.auth-locked\)\s+\.planner-night-toggle-chip,\s*body\.pc-editor-fullscreen:not\(\.is-printing\):not\(\.auth-locked\)\s+#btn-planner-ai-next-week,\s*body\.pc-editor-fullscreen:not\(\.is-printing\):not\(\.auth-locked\)\s+#btn-desktop-rest-mode\s*\{\s*min-height:\s*30px\s*!important;/,
    );
    assert.match(
      html,
      /body\.pc-editor-fullscreen:not\(\.is-printing\):not\(\.auth-locked\)\s+#btn-planner-ai-next-week,body\.pc-editor-fullscreen:not\(\.is-printing\):not\(\.auth-locked\)\s+#btn-desktop-rest-mode\{min-height:30px!important;/,
    );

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
    assert.match(src, /DEFAULT_REASONING_EFFORT\s*=\s*'high'/);
    assert.equal(/DEFAULT_REPORT_REASONING_EFFORT/.test(src), false, 'reportOnly should share the same high default reasoning effort');
    assert.equal(/lowerEffortForFallback/.test(src), false, 'Fallback models must not downgrade reasoning effort below high');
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
      'high',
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

    // Reasoning effort: defaults to high across all modes (including reportOnly)
    assert.equal(resolveReasoningEffortForRequest(''), 'high');
    assert.equal(resolveReasoningEffortForRequest('high'), 'high');
    assert.equal(resolveReasoningEffortForRequest('medium'), 'medium');
    assert.equal(resolveReasoningEffortForRequest('minimal'), 'minimal');
    assert.equal(resolveReasoningEffortForRequest('off'), null);

    // Counselor-only notes are hoisted to top-level prompt fields and wired into both normal & reportOnly prompts
    assert.match(src, /clampPreservingHeadAndTail/);
    assert.match(src, /counselorHighlightedNotes/);
    assert.match(src, /buildUserPromptPayload/);
    assert.match(src, /حفظ محرمانگی/);

    const promptFnStart = src.indexOf('function buildReportOnlySystemPrompt(');
    const promptFnEnd = src.indexOf('function buildResponseSchema(');
    assert.ok(promptFnStart !== -1 && promptFnEnd > promptFnStart);
    const reportPromptSrc = src.slice(promptFnStart, promptFnEnd);
    assert.match(reportPromptSrc, /counselorPrivateNotes/);
    assert.match(reportPromptSrc, /counselorHighlightedNotes/);
    assert.match(reportPromptSrc, /اطلاعات نامرتبط/);
    assert.match(reportPromptSrc, /۱۰۰٪ نادیده بگیر/);
    assert.match(src, /scrubIrrelevantSensitiveTokens/);

    const sysFnStart = src.indexOf('function buildSystemPrompt(');
    const sysFnEnd = src.indexOf('async function callOpenAiCompatibleModel(');
    assert.ok(sysFnStart !== -1 && sysFnEnd > sysFnStart);
    const promptBuildersJs = src
      .slice(sysFnStart, sysFnEnd)
      .replace(/:\s*ReturnType<[^>]+>/g, '')
      .replace(/\):\s*(?:string|Record<string,\s*unknown>)\s*\{/g, ') {')
      .replace(/const counselorNotesFields:\s*Record<string,\s*unknown>\s*=/g, 'const counselorNotesFields =');
    const evalPromptBuilders = new Function(
      `${promptBuildersJs}\nreturn { buildSystemPrompt, buildUserPromptPayload };`,
    );
    const { buildSystemPrompt, buildUserPromptPayload } = evalPromptBuilders();

    const mockInput = {
      profile: {
        fieldOfStudy: 'ادبیات و علوم انسانی',
        exams: 'قلم‌چی',
        weeksPassed: '2',
        timeframe: '۲۴ آبان تا ۳۰ آبان',
        academicYear: '۱۴۰۵ - ۱۴۰۶',
        extraNotes: 'گزارش کار هر شب',
        counselorPrivateNotes: 'پنج‌شنبه‌ها کلاس مدرسه دارد، نهایتاً ۳ پارت بچین.\nآرایه‌های فنون تقویت شود.',
      },
      counselorPrivateNotes: 'پنج‌شنبه‌ها کلاس مدرسه دارد، نهایتاً ۳ پارت بچین.\nآرایه‌های فنون تقویت شود.',
      counselorHighlightedNotes: ['پنج‌شنبه‌ها کلاس مدرسه دارد، نهایتاً ۳ پارت بچین.'],
      planner: {
        rowCount: 6,
        dayCount: 7,
        startDay: 'sat',
        hasNightRoutine: true,
        orderedDays: [{ key: 'sat', label: 'شنبه', cycle: 1 }],
        hiddenDays: [],
        blocks: [],
      },
      constraints: {
        topicMaxLength: 500,
        testsMaxLength: 200,
        preserveRestParts: true,
        reportOnly: false,
        advanceReportProgress: true,
        nextWeeksPassed: '3',
        nextTimeframe: '۱ آذر تا ۷ آذر',
      },
      instruction: '',
      report: { streamKey: 'humanities', progress: [], books: [], videoClasses: [] },
    };

    const sysPrompt = buildSystemPrompt(mockInput);
    assert.match(sysPrompt, /توجه الزامی/);
    assert.match(sysPrompt, /counselorPrivateNotes/);
    assert.match(sysPrompt, /counselorHighlightedNotes/);
    assert.match(sysPrompt, /خارج از PDF/);
    assert.match(sysPrompt, /فیلتر ارتباط/);
    assert.match(sysPrompt, /موارد نامرتبط/);
    assert.match(sysPrompt, /هیچ تغییر مصنوعی ایجاد نکن/);

    const normalUserPayload = buildUserPromptPayload(mockInput, { totalStudyPartsFilled: 10 });
    assert.equal(normalUserPayload.counselorPrivateNotes, mockInput.counselorPrivateNotes);
    assert.deepEqual(normalUserPayload.counselorHighlightedNotes, mockInput.counselorHighlightedNotes);
    assert.equal('counselorPrivateNotes' in normalUserPayload.academicProfile, false, 'counselorPrivateNotes should be hoisted to top level instead of buried in academicProfile');
    assert.match(normalUserPayload.counselorInstruction, /counselorPrivateNotes/);
    assert.match(normalUserPayload.counselorInstruction, /نامرتبط، اداری، شخصی یا قدیمی را کاملاً نادیده بگیر/);

    const reportOnlyInput = {
      ...mockInput,
      constraints: { ...mockInput.constraints, reportOnly: true },
    };
    const reportUserPayload = buildUserPromptPayload(reportOnlyInput, { totalStudyPartsFilled: 10 });
    assert.equal(reportUserPayload.counselorPrivateNotes, mockInput.counselorPrivateNotes);
    assert.deepEqual(reportUserPayload.counselorHighlightedNotes, mockInput.counselorHighlightedNotes);
    assert.match(reportUserPayload.counselorInstruction, /counselorPrivateNotes/);
    assert.match(reportUserPayload.counselorInstruction, /نامرتبط، اداری، شخصی یا قدیمی را کاملاً نادیده بگیر/);
  }],

  ['AI payload preserves long/highlighted counselor-only notes, scrubs phone numbers, and surfaces notes indicator in AI modal', (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeUndoForTest: true });
    sandbox.undoTest.setUserProfile({ id: 'u1', username: 'admin1', role: 'admin' });

    const state = app.getSampleState();
    const headRule = 'قانون دائمی ابتدا: پنج‌شنبه‌ها کلاس مدرسه دارد، حداکثر ۳ پارت.';
    const filler = `\n${'یادداشت هفتگی تستی برای بررسی ظرفیت بالاتر از ۸۰۰ کاراکتر. '.repeat(85)}`;
    const tailRule = '\nآخرین یادداشت هفته ۴: [[hl]]فنون آرایه‌ها دو پارت اضافه شود[[/hl]] — تماس والدین 09123456789 یا ۰۹۱۶۰۱۷۴۸۱۲ — کارت 6037-9918-1234-5678 شبا IR120560080180000123456789 ایمیل parent@example.com لینک https://t.me/counselor_group';
    state.student.counselorPrivateNotes = `${headRule}${filler}${tailRule}`;
    app.setState(state);

    const payload = app.buildAiNextPlanPayload(state, { includeReportContext: true });
    const plainNotes = payload.profile.counselorPrivateNotes;
    assert.ok(plainNotes.length > 800 && plainNotes.length <= 4000, `Expected preserved length in (800, 4000], got ${plainNotes.length}`);
    assert.ok(plainNotes.includes(headRule), 'Head of long counselor-only notes must be preserved');
    assert.ok(plainNotes.includes('فنون آرایه‌ها دو پارت اضافه شود'), 'Tail of long counselor-only notes must be preserved');
    assert.equal(plainNotes.includes('[[hl]]'), false, 'Highlight markup must be stripped');
    assert.equal(plainNotes.includes('09123456789'), false, 'Latin mobile phone numbers must be scrubbed');
    assert.equal(plainNotes.includes('۰۹۱۶۰۱۷۴۸۱۲'), false, 'Persian mobile phone numbers must be scrubbed');
    assert.equal(plainNotes.includes('6037-9918-1234-5678'), false, 'Bank card numbers must be scrubbed');
    assert.equal(plainNotes.includes('IR120560080180000123456789'), false, 'Sheba/IBAN numbers must be scrubbed');
    assert.equal(plainNotes.includes('parent@example.com'), false, 'Email addresses must be scrubbed');
    assert.equal(plainNotes.includes('https://t.me/counselor_group'), false, 'URLs must be scrubbed');
    assert.deepEqual(Array.from(payload.profile.counselorHighlightedNotes), ['فنون آرایه‌ها دو پارت اضافه شود']);

    // Report-only mode also carries counselor-only notes
    const reportPayload = app.buildAiNextPlanPayload(state, { reportOnly: true });
    assert.equal(reportPayload.profile.counselorPrivateNotes, plainNotes);
    assert.deepEqual(Array.from(reportPayload.profile.counselorHighlightedNotes), ['فنون آرایه‌ها دو پارت اضافه شود']);

    // Verify AI modal renders counselor-only notes indicator when non-empty and omits it when empty
    const renderModalHtmlForNotes = (notesVal) => {
      state.student.counselorPrivateNotes = notesVal;
      app.setState(state);
      let createdOverlay = null;
      let createdCard = null;
      sandbox.document.createElement = () => {
        const el = createFakeElement();
        if (!createdOverlay) {
          createdOverlay = el;
        } else if (!createdCard) {
          createdCard = el;
        }
        return el;
      };
      sandbox.document.querySelectorAll = (sel) => (sel === '#planner-ai-modal-overlay' && createdOverlay ? [createdOverlay] : []);
      assert.equal(app.openPlannerAiModal(), true);
      const htmlOut = createdCard ? createdCard.innerHTML : '';
      app.closePlannerAiModal();
      app.cancelPendingSave();
      return htmlOut;
    };

    const modalWithNotes = renderModalHtmlForNotes('نکته ۱: آرایه‌های فنون تقویت شود\nنکته ۲: جمعه مرور تجمیعی');
    assert.match(modalWithNotes, /planner-ai-counselor-notes-box/);
    assert.match(modalWithNotes, /لحاظ شدن یادداشت‌های مشاور/);
    assert.match(modalWithNotes, /آرایه‌های فنون تقویت شود/);
    assert.equal(modalWithNotes.includes('موارد نامرتبط، اداری'), false, 'Counselor notes disclaimer clutter should be removed from AI modal');
    assert.equal(modalWithNotes.includes('planner-ai-opt-report"'), false, 'Report progress toggle should be removed from modal (always enabled)');
    assert.equal(modalWithNotes.includes('پیشروی جدول پیشرفت و منابع'), false);
    assert.equal(modalWithNotes.includes('planner-ai-switch'), false, 'AI modal options should use standard checkboxes instead of switch toggles');
    assert.match(modalWithNotes, /type="checkbox"[^>]*accent-indigo-600[^>]*id="planner-ai-opt-advance"/);
    assert.match(modalWithNotes, /id="planner-ai-opt-rest"\s*\/>/, 'Preserve rest parts checkbox should be unchecked by default');
    assert.equal(/id="planner-ai-opt-rest"[^>]*\bchecked\b/.test(modalWithNotes), false);
    assert.match(modalWithNotes, /flex-wrap-reverse[^"]*sm:flex-nowrap/);
    assert.match(modalWithNotes, /id="btn-planner-ai-close-x"[^>]*bg-slate-200\/70[^>]*hover:bg-slate-200[^>]*active:scale-95[^>]*text-slate-500[^>]*hover:text-slate-800/);
    assert.match(modalWithNotes, /id="btn-planner-ai-close-x"[^>]*><svg class="w-4 h-4"[^>]*><path[^>]*stroke-width="2\.2" d="M6 18L18 6M6 6l12 12"\/><\/svg><\/button>/);
    assert.match(modalWithNotes, /id="btn-planner-ai-cancel"[^>]*whitespace-nowrap/);
    assert.match(modalWithNotes, /id="btn-planner-ai-generate"[^>]*whitespace-nowrap/);

    const modalWithoutNotes = renderModalHtmlForNotes('   ');
    assert.equal(modalWithoutNotes.includes('planner-ai-counselor-notes-box'), false);

    // Toggling reportOnly or advanceMetadata updates options and hides/shows next-week & next-date indicators
    const reportOnlyInput = createFakeElement('planner-ai-opt-report-only');
    const advanceRow = createFakeElement('planner-ai-row-advance');
    const advanceInput = createFakeElement('planner-ai-opt-advance');
    advanceInput.checked = true;
    const restRow = createFakeElement('planner-ai-row-rest');
    const restInput = createFakeElement('planner-ai-opt-rest');
    restInput.checked = true;
    const nextWeekPart = createFakeElement('next-week-part');
    const nextDatePart = createFakeElement('next-date-part');
    const currentWeekPart = createFakeElement('current-week-part');
    currentWeekPart.classList.add('text-slate-500', 'font-semibold');
    const currentDatePart = createFakeElement('current-date-part');
    currentDatePart.classList.add('text-slate-500', 'font-semibold');
    const bySelector = {
      '#planner-ai-opt-report-only': reportOnlyInput,
      '#planner-ai-row-advance': advanceRow,
      '#planner-ai-opt-advance': advanceInput,
      '#planner-ai-row-rest': restRow,
      '#planner-ai-opt-rest': restInput,
    };
    const bySelectorAll = {
      '.planner-ai-next-part': [nextWeekPart, nextDatePart],
      '.planner-ai-current-part': [currentWeekPart, currentDatePart],
    };
    let toggleOverlay = null;
    let toggleCard = null;
    sandbox.document.createElement = () => {
      const el = createFakeElement();
      if (!toggleOverlay) {
        toggleOverlay = el;
      } else if (!toggleCard) {
        toggleCard = el;
        el.querySelector = (sel) => bySelector[sel] || null;
        el.querySelectorAll = (sel) => bySelectorAll[sel] || [];
      }
      return el;
    };
    sandbox.document.querySelectorAll = (sel) => (sel === '#planner-ai-modal-overlay' && toggleOverlay ? [toggleOverlay] : []);

    assert.equal(app.openPlannerAiModal(), true);
    // Initially advanceMetadata is ON: next-week and next-date indicators are visible
    assert.equal(nextWeekPart.classList.contains('hidden'), false);
    assert.equal(nextDatePart.classList.contains('hidden'), false);

    // Turning advanceMetadata OFF hides next-week & next-date indicators and promotes current text to bold
    advanceInput.checked = false;
    advanceInput.dispatchEvent({ type: 'change', target: advanceInput });
    assert.equal(nextWeekPart.classList.contains('hidden'), true);
    assert.equal(nextDatePart.classList.contains('hidden'), true);
    assert.equal(currentWeekPart.classList.contains('text-slate-800'), true);
    assert.equal(currentWeekPart.classList.contains('font-bold'), true);
    assert.equal(currentDatePart.classList.contains('text-slate-800'), true);

    // Toggling reportOnly ON then OFF while advanceMetadata is OFF must keep next-week & next-date hidden
    reportOnlyInput.checked = true;
    reportOnlyInput.dispatchEvent({ type: 'change', target: reportOnlyInput });
    assert.equal(nextWeekPart.classList.contains('hidden'), true);
    assert.equal(nextDatePart.classList.contains('hidden'), true);
    reportOnlyInput.checked = false;
    reportOnlyInput.dispatchEvent({ type: 'change', target: reportOnlyInput });
    assert.equal(advanceInput.checked, false);
    assert.equal(nextWeekPart.classList.contains('hidden'), true);
    assert.equal(nextDatePart.classList.contains('hidden'), true);

    // Turning advanceMetadata back ON shows next-week & next-date indicators again
    advanceInput.checked = true;
    advanceInput.dispatchEvent({ type: 'change', target: advanceInput });
    assert.equal(nextWeekPart.classList.contains('hidden'), false);
    assert.equal(nextDatePart.classList.contains('hidden'), false);
    assert.equal(currentWeekPart.classList.contains('text-slate-500'), true);
    assert.equal(currentDatePart.classList.contains('text-slate-500'), true);

    // Simulate user turning rest ON first, then toggling reportOnly ON
    restInput.checked = true;
    restInput.dispatchEvent({ type: 'change', target: restInput });

    reportOnlyInput.checked = true;
    reportOnlyInput.dispatchEvent({ type: 'change', target: reportOnlyInput });
    assert.equal(advanceInput.disabled, true);
    assert.equal(advanceInput.checked, false);
    assert.equal(restInput.disabled, true);
    assert.equal(restInput.checked, false);
    assert.equal(nextWeekPart.classList.contains('hidden'), true);
    assert.equal(nextDatePart.classList.contains('hidden'), true);

    // Turning reportOnly OFF restores previous choices and next-week/date indicators
    reportOnlyInput.checked = false;
    reportOnlyInput.dispatchEvent({ type: 'change', target: reportOnlyInput });
    assert.equal(advanceInput.disabled, false);
    assert.equal(advanceInput.checked, true);
    assert.equal(restInput.disabled, false);
    assert.equal(restInput.checked, true);
    assert.equal(nextWeekPart.classList.contains('hidden'), false);
    assert.equal(nextDatePart.classList.contains('hidden'), false);

    app.closePlannerAiModal();
    app.cancelPendingSave();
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

  ['AI client handles NDJSON streaming heartbeats, stall/total timeouts, network errors, and 401 token refresh', async (html) => {
    const { app, sandbox } = createAppTestContext({
      html,
      exposeUndoForTest: true,
      exposeCloudSyncForTest: true,
    });
    sandbox.undoTest.setUserProfile({ id: 'u1', username: 'admin1', role: 'admin' });
    sandbox.cloudSyncTest.setAuthSession({ user: { id: 'u1' } });
    sandbox.AbortController = AbortController;
    sandbox.TextDecoder = TextDecoder;
    const sample = app.getSampleState();
    app.setState(sample);
    const payload = app.buildAiNextPlanPayload(sample);

    const enc = new TextEncoder();
    const makeChunkedNdjsonResponse = (chunks) => {
      let idx = 0;
      return {
        ok: true,
        status: 200,
        headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/x-ndjson; charset=utf-8' : null) },
        body: {
          getReader() {
            return {
              async read() {
                if (idx >= chunks.length) return { done: true, value: undefined };
                return { done: false, value: enc.encode(chunks[idx++]) };
              },
              async cancel() {},
            };
          },
        },
      };
    };

    // 1. NDJSON stream delivers status + heartbeat + fallback progress events and resolves final result
    let refreshCalls = 0;
    let currentToken = 'expired-token';
    sandbox.cloudSyncTest.setMockClient({
      auth: {
        async getSession() {
          return {
            data: { session: { access_token: currentToken, expires_at: Math.floor(Date.now() / 1000) - 30 } },
            error: null,
          };
        },
        async refreshSession() {
          refreshCalls++;
          currentToken = `fresh-token-${refreshCalls}`;
          return {
            data: { session: { access_token: currentToken, expires_at: Math.floor(Date.now() / 1000) + 3600 } },
            error: null,
          };
        },
      },
    });

    const seenProgress = [];
    let lastAcceptHeader = '';
    let lastAuthHeader = '';
    sandbox.fetch = async (_url, init) => {
      lastAcceptHeader = init.headers.Accept;
      lastAuthHeader = init.headers.Authorization;
      return makeChunkedNdjsonResponse([
        '{"type":"status","stage":"starting","model":"gemini-helium"}\n{"type":"heartbeat","stage":"starting",',
        '"elapsedMs":4500}\n{"type":"status","stage":"fallback","model":"gemini-4-hydrogen"}\n',
        `${JSON.stringify({ type: 'result', status: 200, data: { blocks: sample.planner.blocks, summary: ['OK'], model: 'gemini-4-hydrogen' } })}\n`,
      ]);
    };

    const streamRes = await app.requestAiNextPlan(payload, {
      onProgress: (ev) => seenProgress.push(ev),
    });
    assert.equal(refreshCalls, 1, 'Expired JWT should be refreshed before sending request');
    assert.equal(lastAuthHeader, 'Bearer fresh-token-1');
    assert.match(lastAcceptHeader, /application\/x-ndjson/);
    assert.equal(streamRes.model, 'gemini-4-hydrogen');
    assert.equal(seenProgress.length, 3);
    assert.equal(seenProgress[2].stage, 'fallback');

    // 2. HTTP 401 triggers one automatic session refresh and retry
    let authAttempts = 0;
    sandbox.cloudSyncTest.setMockClient({
      auth: {
        async getSession() {
          return {
            data: { session: { access_token: 'stale-token', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
            error: null,
          };
        },
        async refreshSession() {
          refreshCalls++;
          return {
            data: { session: { access_token: 'retried-fresh-token', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
            error: null,
          };
        },
      },
    });
    sandbox.fetch = async (_url, init) => {
      authAttempts++;
      if (authAttempts === 1) {
        return { ok: false, status: 401, headers: { get: () => 'application/json' }, async json() { return { error: 'expired' }; } };
      }
      assert.equal(init.headers.Authorization, 'Bearer retried-fresh-token');
      return { ok: true, status: 200, headers: { get: () => 'application/json' }, async json() { return { blocks: sample.planner.blocks, model: 'gemini-helium' }; } };
    };
    const retriedRes = await app.requestAiNextPlan(payload);
    assert.equal(authAttempts, 2);
    assert.equal(retriedRes.model, 'gemini-helium');

    // 3. NDJSON stream error event maps cleanly to Persian error
    sandbox.fetch = async () => makeChunkedNdjsonResponse([
      '{"type":"status","stage":"starting"}\n',
      '{"type":"error","status":503,"error":"سرویس شلوغ است"}\n',
    ]);
    await assert.rejects(() => app.requestAiNextPlan(payload), /سرویس شلوغ است/);

    // 4. Prematurely closed NDJSON stream without result fails cleanly instead of returning empty data
    sandbox.fetch = async () => makeChunkedNdjsonResponse([
      '{"type":"status","stage":"starting"}\n',
    ]);
    await assert.rejects(() => app.requestAiNextPlan(payload), /پیش از دریافت پاسخ کامل قطع شد/);

    // 5. Silent stalled NDJSON stream aborts via stallTimeoutMs (never spins infinitely)
    sandbox.fetch = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/x-ndjson; charset=utf-8' },
      body: {
        getReader() {
          let cancelReject = null;
          return {
            read() {
              return new Promise((_resolve, reject) => {
                cancelReject = reject;
              });
            },
            async cancel() {
              if (cancelReject) {
                const e = new Error('aborted');
                e.name = 'AbortError';
                cancelReject(e);
              }
            },
          };
        },
      },
    });
    await assert.rejects(
      () => app.requestAiNextPlan(payload, { stallTimeoutMs: 60, totalTimeoutMs: 500 }),
      /ارتباط شبکه با سرویس هوش مصنوعی متوقف یا قطع شد/,
    );

    // 6. Hanging fetch() (before headers) aborts cleanly via totalTimeoutMs
    sandbox.fetch = (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const e = new Error('aborted');
        e.name = 'AbortError';
        reject(e);
      });
    });
    await assert.rejects(
      () => app.requestAiNextPlan(payload, { totalTimeoutMs: 60 }),
      /زمان پاسخ‌دهی سرویس هوش مصنوعی به پایان رسید/,
    );

    // 7. Browser TypeError: Failed to fetch maps to clear Persian network message
    sandbox.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(
      () => app.requestAiNextPlan(payload),
      /خطا در برقراری ارتباط با سرور هوش مصنوعی/,
    );

    // 8. NDJSON continuation seamlessly resumes fallback model in a fresh Edge Function invocation
    const sentBodies = [];
    const continuationProgress = [];
    sandbox.fetch = async (_url, init) => {
      const parsedBody = JSON.parse(init.body);
      sentBodies.push(parsedBody);
      if (sentBodies.length === 1) {
        return makeChunkedNdjsonResponse([
          '{"type":"status","stage":"starting","model":"gemini-helium","attempt":1,"totalModels":3}\n',
          '{"type":"continue","nextModelIndex":1,"stage":"fallback","model":"gemini-4-hydrogen","attempt":2,"totalModels":3}\n',
        ]);
      }
      return makeChunkedNdjsonResponse([
        '{"type":"status","stage":"fallback","model":"gemini-4-hydrogen","attempt":2,"totalModels":3}\n',
        `${JSON.stringify({ type: 'result', status: 200, data: { blocks: sample.planner.blocks, summary: ['Continued OK'], model: 'gemini-4-hydrogen' } })}\n`,
      ]);
    };
    const continuedRes = await app.requestAiNextPlan(payload, {
      onProgress: (ev) => continuationProgress.push(ev),
    });
    assert.equal(sentBodies.length, 2);
    assert.equal(sentBodies[0].constraints.allowContinuation, true);
    assert.equal(sentBodies[0].constraints.startModelIndex, undefined);
    assert.equal(sentBodies[1].constraints.allowContinuation, true);
    assert.equal(sentBodies[1].constraints.startModelIndex, 1);
    assert.equal(continuedRes.model, 'gemini-4-hydrogen');
    assert.equal(continuationProgress.some((ev) => ev.type === 'continue' && ev.stage === 'fallback'), true);
    // Original caller payload must not be mutated with transport fields
    assert.equal('allowContinuation' in payload.constraints, false);
    assert.equal('startModelIndex' in payload.constraints, false);
  }],

  ['Edge Function implements NDJSON keep-alive streaming, high-effort timeouts, continuation handoff, and effort/temperature compatibility', () => {
    const fnPath = path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'index.ts');
    const src = fs.readFileSync(fnPath, 'utf8');

    assert.match(src, /TOTAL_REQUEST_BUDGET_MS\s*=\s*138000/);
    assert.match(src, /PRIMARY_FIRST_TOKEN_TIMEOUT_MS\s*=\s*95000/);
    assert.match(src, /FALLBACK_FIRST_TOKEN_TIMEOUT_MS\s*=\s*85000/);
    assert.match(src, /UPSTREAM_TIMEOUT_MS\s*=\s*125000/);
    assert.match(src, /STREAM_CHUNK_IDLE_TIMEOUT_MS\s*=\s*30000/);
    assert.match(src, /POST_FIRST_TOKEN_EXTENSION_MS\s*=\s*60000/);
    assert.match(src, /CONTINUATION_MIN_BUDGET_MS\s*=\s*85000/);
    assert.match(src, /PASS2_MIN_BUDGET_MS\s*=\s*45000/);
    assert.match(src, /CLIENT_HEARTBEAT_INTERVAL_MS/);
    assert.match(src, /MAX_STREAMED_CONTENT_CHARS/);
    assert.match(src, /application\/x-ndjson/);
    assert.match(src, /X-Accel-Buffering/);
    assert.match(src, /text\/event-stream/);
    assert.match(src, /type:\s*'continue'/);
    assert.match(src, /shouldOmitTemperatureForModel/);
    assert.match(src, /normalizeEffortForModel/);
    assert.equal(/lowerEffortForFallback/.test(src), false, 'All three models must retain high reasoning effort on fallback');
    assert.match(src, /sleepAbortable/);
    assert.match(src, /runAiGeneration/);

    // Verify helper behavior for Gemini 4 / Helium compatibility
    const hStart = src.indexOf('function getBareModelName(');
    const hEnd = src.indexOf('function sleepAbortable(');
    assert.ok(hStart !== -1 && hEnd > hStart);
    const compatJs = src
      .slice(hStart, hEnd)
      .replace(/\):\s*(?:boolean|string\s*\|\s*null|string)\s*\{/g, ') {')
      .replace(/(\b(?:model|effort|rawText))\s*:\s*(?:string\s*\|\s*null|string)/g, '$1');
    const {
      shouldOmitTemperatureForModel,
      normalizeEffortForModel,
      extractUpstreamErrorMessage,
    } = new Function(`${compatJs}\nreturn { shouldOmitTemperatureForModel, normalizeEffortForModel, extractUpstreamErrorMessage };`)();

    assert.equal(shouldOmitTemperatureForModel('gemini-helium'), true);
    assert.equal(shouldOmitTemperatureForModel('google/gemini-4-hydrogen'), true);
    assert.equal(shouldOmitTemperatureForModel('gemini-3.8-flash'), true);
    assert.equal(shouldOmitTemperatureForModel('gpt-4o'), false);

    assert.equal(normalizeEffortForModel('gemini-helium', 'high'), 'high');
    assert.equal(normalizeEffortForModel('gemini-4-hydrogen', 'high'), 'high');
    assert.equal(normalizeEffortForModel('gemini-3.8-flash', 'high'), 'high');
    assert.equal(normalizeEffortForModel('gemini-4-hydrogen', 'minimal'), 'low');
    assert.equal(normalizeEffortForModel('google/gemini-4-hydrogen', 'minimal'), 'low');
    assert.equal(normalizeEffortForModel('gemini-helium', 'minimal'), 'minimal');
    assert.equal(normalizeEffortForModel('gemini-helium', 'medium'), 'medium');
    assert.equal(normalizeEffortForModel('gemini-helium', null), null);

    assert.equal(extractUpstreamErrorMessage('{"error":{"message":"Model overloaded"}}'), 'Model overloaded');
    assert.equal(extractUpstreamErrorMessage('<html><body><h1>524 A timeout occurred</h1></body></html>'), '524 A timeout occurred');
  }],

  ['AI in-place draft refinement builds PII-free payload, computes cell/report diffs, respects explicit rest edits, and supports Edge Function surgical prompts', (html) => {
    const { app } = createAppTestContext({ html });
    const sample = app.getSampleState();
    sample.planner.blocks[0].sat = { topic: 'استراحت قبل', tests: '', rest: true };
    sample.report.videoClasses = [{ id: 'vc1', subject: 'فنون', source: 'عطری', progress: 'جلسه ۱' }];
    app.setState(sample);

    const makeBlocks = (overrideFn) => Array.from({ length: 6 }, (_, r) => {
      const row = {};
      for (const dk of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
        row[dk] = (r === 0 && dk === 'sat')
          ? { topic: '', tests: '', rest: true }
          : { topic: `درس ${dk} ${r + 1}`, tests: '۱۵ تست' };
      }
      if (overrideFn) overrideFn(row, r);
      return row;
    });

    const draftV1 = app.normalizeAiPlanDraft(
      {
        blocks: makeBlocks(),
        planBlueprint: [
          { subject: 'فیزیک', lastWeekEnd: 'فصل ۱', nextWeekGoal: 'فصل ۲', targetParts: 4 },
        ],
        summary: ['پیش‌نویس اولیه آماده شد'],
        reportUpdates: {
          progress: [{ gradeKey: 'grade10', subjectId: 'fonoun', status: 'جلسه ۲ عطری' }],
          books: [{ id: 'b1', topicsCovered: 'فصل ۱ تا ۳' }],
          videoClasses: [{ id: 'vc1', progress: 'جلسه ۲' }],
        },
        model: 'gemini-helium',
      },
      sample,
      { preserveRestParts: true, advanceMetadata: true, includeReportContext: true },
    );

    // Empty refinement instruction must throw
    assert.throws(
      () => app.buildAiRefinePlanPayload(sample, draftV1, '   '),
      /تغییر مورد نظر/,
    );

    // Refinement payload strips PII and includes serialized draft + instruction
    const refinePayload = app.buildAiRefinePlanPayload(
      sample,
      draftV1,
      'فیزیک دوشنبه رو بیار سه‌شنبه، تست‌های زیست رو بکن ۳۰ تا — تماس 09123456789 یا ۰۹۱۶۰۱۷۴۸۱۲',
      { instruction: 'نکته اولیه', advanceMetadata: true, preserveRestParts: true },
    );
    const serialized = JSON.stringify(refinePayload);
    for (const forbidden of ['علیرضا', 'محمدی', '09160174812', '09123456789', '۰۹۱۶۰۱۷۴۸۱۲', 'شیخ انصاری']) {
      assert.equal(serialized.includes(forbidden), false, `PII leaked into refine payload: ${forbidden}`);
    }
    assert.equal(refinePayload.instruction, 'نکته اولیه');
    assert.match(refinePayload.refinement.instruction, /فیزیک دوشنبه رو بیار سه‌شنبه/);
    assert.equal(refinePayload.refinement.draft.reportOnly, false);
    assert.equal(refinePayload.refinement.draft.plannerSettings.dayCount, 7);
    assert.equal(refinePayload.refinement.draft.plannerSettings.rowCount, 6);
    assert.equal(refinePayload.refinement.draft.days.length, 7);
    const satDraft = refinePayload.refinement.draft.days.find((d) => d.dayKey === 'sat');
    assert.equal(satDraft.parts[0].rest, true);
    assert.equal(refinePayload.refinement.draft.reportUpdates.progress[0].subjectId, 'fonoun');
    assert.equal(refinePayload.refinement.draft.reportUpdates.books[0].id, 'b1');
    assert.equal(refinePayload.refinement.draft.reportUpdates.videoClasses[0].id, 'vc1');

    // Refinement normalization allows explicitly removing an original rest cell when requested
    const draftV2 = app.normalizeAiPlanDraft(
      {
        blocks: makeBlocks((row, r) => {
          if (r === 0) {
            row.sat = { topic: 'فیزیک دهم', tests: '۲۰ تست' }; // explicitly replaced original rest cell
            row.mon = { topic: 'ادبیات دهم', tests: '۱۵ تست' };
            row.tue = { topic: 'فیزیک دهم', tests: '۳۰ تست' };
          }
        }),
        summary: ['فیزیک به سه‌شنبه منتقل شد و استراحت شنبه برداشته شد'],
        reportUpdates: {
          progress: [{ gradeKey: 'grade10', subjectId: 'fonoun', status: 'جلسه ۳ عطری' }],
          books: [], // removed b1 update
          videoClasses: [{ id: 'vc1', progress: 'جلسه ۲' }], // unchanged
        },
        model: 'gemini-helium',
      },
      sample,
      { preserveRestParts: true, advanceMetadata: true, includeReportContext: true, isRefinement: true },
    );

    assert.equal(draftV2.blocks[0].sat.rest, undefined);
    assert.equal(draftV2.blocks[0].sat.topic, 'فیزیک دهم');

    // Diff accurately identifies exact changed cells and Page 4 changes
    const diff = app.computeAiDraftRefinementDiff(draftV1, draftV2);
    assert.deepEqual(Array.from(diff.changedCellKeys).sort(), ['mon:0', 'sat:0', 'tue:0']);
    assert.equal(diff.changedCellCount, 3);
    assert.equal(diff.changedCountByDay.mon, 1);
    assert.equal(diff.changedCountByDay.tue, 1);
    assert.equal(diff.changedCountByDay.sat, 1);
    assert.equal(diff.layoutChanged, false);
    assert.deepEqual(Array.from(diff.changedReportProgressKeys), ['grade10:fonoun']);
    assert.deepEqual(Array.from(diff.changedReportBookIds), []);
    assert.deepEqual(Array.from(diff.changedReportVideoIds), []);
    assert.equal(diff.removedReportCount, 1);
    assert.equal(diff.changedReportCount, 2);

    // Report-only refinement payload works cleanly
    const reportV1 = app.normalizeAiPlanDraft(
      {
        reportOnly: true,
        summary: ['صفحه ۴ آماده شد'],
        reportUpdates: {
          progress: [{ gradeKey: 'grade10', subjectId: 'fonoun', status: 'جلسه ۲' }],
          books: [],
          videoClasses: [],
        },
      },
      sample,
      { reportOnly: true },
    );
    const reportRefinePayload = app.buildAiRefinePlanPayload(sample, reportV1, 'فنون دهم رو بکن جلسه ۳', { reportOnly: true });
    assert.equal(reportRefinePayload.constraints.reportOnly, true);
    assert.equal(reportRefinePayload.refinement.draft.reportOnly, true);
    assert.equal(reportRefinePayload.refinement.draft.days, undefined);
    assert.equal(reportRefinePayload.refinement.draft.reportUpdates.progress[0].status, 'جلسه ۲');

    // Verify Edge Function refinement prompt builders & payload shapes
    const fnPath = path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'index.ts');
    const src = fs.readFileSync(fnPath, 'utf8');
    assert.match(src, /function buildRefineSystemPrompt\(/);
    assert.match(src, /function buildReportOnlyRefineSystemPrompt\(/);
    assert.match(src, /input\.refinement\?\.draft\.plannerSettings/);

    const sysFnStart = src.indexOf('function buildSystemPrompt(');
    const sysFnEnd = src.indexOf('async function callOpenAiCompatibleModel(');
    const promptBuildersJs = src
      .slice(sysFnStart, sysFnEnd)
      .replace(/:\s*ReturnType<[^>]+>/g, '')
      .replace(/\):\s*(?:string|Record<string,\s*unknown>)\s*\{/g, ') {')
      .replace(/const counselorNotesFields:\s*Record<string,\s*unknown>\s*=/g, 'const counselorNotesFields =');
    const { buildRefineSystemPrompt, buildUserPromptPayload } = new Function(
      `${promptBuildersJs}\nreturn { buildRefineSystemPrompt, buildUserPromptPayload };`,
    )();

    const mockRefineInput = {
      profile: {
        fieldOfStudy: 'ادبیات و علوم انسانی',
        exams: 'قلم‌چی',
        weeksPassed: '2',
        timeframe: '۲۴ آبان تا ۳۰ آبان',
        academicYear: '۱۴۰۵ - ۱۴۰۶',
        extraNotes: '',
        counselorPrivateNotes: '',
      },
      counselorPrivateNotes: '',
      counselorHighlightedNotes: [],
      planner: {
        rowCount: 6,
        dayCount: 7,
        startDay: 'sat',
        hasNightRoutine: true,
        orderedDays: [{ key: 'sat', label: 'شنبه', cycle: 1 }],
        hiddenDays: [],
        blocks: [],
      },
      constraints: {
        topicMaxLength: 500,
        testsMaxLength: 200,
        preserveRestParts: true,
        reportOnly: false,
        advanceReportProgress: true,
        nextWeeksPassed: '3',
        nextTimeframe: '۱ آذر تا ۷ آذر',
      },
      instruction: 'نکته اولیه',
      report: { streamKey: 'humanities', progress: [], books: [], videoClasses: [] },
      refinement: {
        instruction: 'فیزیک دوشنبه رو بیار سه‌شنبه',
        draft: {
          reportOnly: false,
          plannerSettings: { dayCount: 5, rowCount: 7, startDay: 'mon', hasNightRoutine: false, hiddenDays: ['fri'] },
          days: [{ dayKey: 'mon', parts: [{ topic: 'فیزیک', tests: '۲۰ تست' }] }],
          planBlueprint: [],
          summary: ['پیش‌نویس ۱'],
          reportUpdates: { progress: [], books: [], videoClasses: [] },
        },
      },
    };

    const refineSys = buildRefineSystemPrompt(mockRefineInput);
    assert.match(refineSys, /حفظ عین‌به‌عین بخش‌های دست‌نخورده/);
    assert.match(refineSys, /dayCount=5/);
    assert.match(refineSys, /rowCount=7/);
    assert.match(refineSys, /startDay="mon"/);

    const refineUser = buildUserPromptPayload(mockRefineInput, { totalStudyPartsFilled: 10 });
    assert.equal(refineUser.mode, 'refine_plan');
    assert.equal(refineUser.refinementInstruction, 'فیزیک دوشنبه رو بیار سه‌شنبه');
    assert.equal(refineUser.currentDraft.plannerSettings.dayCount, 5);
    assert.equal(refineUser.originalInstruction, 'نکته اولیه');

    const refineReportUser = buildUserPromptPayload(
      { ...mockRefineInput, constraints: { ...mockRefineInput.constraints, reportOnly: true } },
      { totalStudyPartsFilled: 10 },
    );
    assert.equal(refineReportUser.mode, 'refine_report_only');
    assert.equal(refineReportUser.refinementInstruction, 'فیزیک دوشنبه رو بیار سه‌شنبه');
    assert.ok(refineReportUser.currentDraft && refineReportUser.currentDraft.reportUpdates);
  }],

  ['AI Review modal supports in-place refinement, revision badges, revert to previous draft, and 1-click Undo after apply', async (html) => {
    const { app, sandbox } = createAppTestContext({
      html,
      innerWidth: 390,
      innerHeight: 844,
      exposeUndoForTest: true,
      exposeCloudSyncForTest: true,
    });
    const undo = sandbox.undoTest;
    sandbox.undoTest.setUserProfile({ id: 'u1', username: 'admin1', role: 'admin' });
    sandbox.cloudSyncTest.setMockClient({
      auth: {
        async getSession() {
          return { data: { session: { access_token: 'admin-jwt' } }, error: null };
        },
      },
    });
    sandbox.cloudSyncTest.setAuthSession({ user: { id: 'u1' } });
    sandbox.AbortController = AbortController;

    const state = app.getSampleState();
    app.setState(state);
    undo.setActiveTab('planner');
    const origMonTopic = state.planner.blocks[0].mon.topic;

    const makeAiBlocks = (monTopic, tueTopic) => Array.from({ length: 6 }, (_, r) => {
      const row = {};
      for (const dk of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
        if (r === 0 && dk === 'mon') row[dk] = { topic: monTopic, tests: '۲۰ تست' };
        else if (r === 0 && dk === 'tue') row[dk] = { topic: tueTopic, tests: '۱۵ تست' };
        else row[dk] = { topic: `مبحث ${dk} پ${r + 1}`, tests: '۱۰ تست' };
      }
      return row;
    });

    const sentRequests = [];
    sandbox.fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      sentRequests.push(body);
      if (!body.refinement) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          async json() {
            return {
              blocks: makeAiBlocks('فیزیک دهم', 'ادبیات دهم'),
              summary: ['نسخه اولیه آماده شد'],
              model: 'gemini-helium',
            };
          },
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        async json() {
          return {
            blocks: makeAiBlocks('ادبیات دهم', 'فیزیک دهم'),
            summary: ['فیزیک از دوشنبه به سه‌شنبه منتقل شد'],
            model: 'gemini-helium',
          };
        },
      };
    };

    // Wire a lightweight interactive fake card that exposes querySelector for buttons & inputs on each render
    const controls = {
      generateBtn: null,
      refineBtn: null,
      refineInput: null,
      revertBtn: null,
      applyBtn: null,
    };
    const rebindControls = () => {
      controls.generateBtn = createFakeElement('btn-planner-ai-generate');
      controls.refineBtn = createFakeElement('btn-planner-ai-refine');
      controls.refineInput = createFakeElement('planner-ai-refine-instruction');
      controls.revertBtn = createFakeElement('btn-planner-ai-revert-draft');
      controls.applyBtn = createFakeElement('btn-planner-ai-apply');
    };
    rebindControls();

    let createdOverlay = null;
    let createdCard = null;
    let lastCardHtml = '';
    sandbox.document.createElement = () => {
      const el = createFakeElement();
      if (!createdOverlay) {
        createdOverlay = el;
        el.querySelector = (sel) => {
          if (sel === '#btn-planner-ai-apply') return controls.applyBtn;
          return null;
        };
      } else if (!createdCard) {
        createdCard = el;
        Object.defineProperty(el, 'innerHTML', {
          get() { return lastCardHtml; },
          set(val) {
            lastCardHtml = String(val || '');
            rebindControls();
          },
        });
        el.querySelector = (sel) => {
          if (sel === '#btn-planner-ai-generate') return controls.generateBtn;
          if (sel === '#btn-planner-ai-refine') return controls.refineBtn;
          if (sel === '#planner-ai-refine-instruction') return controls.refineInput;
          if (sel === '#btn-planner-ai-revert-draft') return controls.revertBtn;
          return null;
        };
        el.querySelectorAll = () => [];
      }
      return el;
    };
    sandbox.document.querySelectorAll = (sel) => (sel === '#planner-ai-modal-overlay' && createdOverlay ? [createdOverlay] : []);

    const flushMicrotasks = async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
      await new Promise((r) => setTimeout(r, 10));
    };

    assert.equal(app.openPlannerAiModal(), true);

    // 1. Generate v1 draft -> Review renders in-place refinement box
    controls.generateBtn.dispatchEvent({ type: 'click', target: controls.generateBtn });
    await flushMicrotasks();
    assert.equal(sentRequests.length, 1);
    assert.equal(sentRequests[0].refinement, undefined);
    assert.match(lastCardHtml, /id="planner-ai-refine-instruction"/);
    assert.match(lastCardHtml, /id="btn-planner-ai-refine"/);
    assert.match(lastCardHtml, /اصلاح همین پیش‌نویس/);
    assert.equal(lastCardHtml.includes('btn-planner-ai-revert-draft'), false, 'v1 should not show revert button yet');

    // 2. Empty refinement click shows error without calling server
    controls.refineBtn.dispatchEvent({ type: 'click', target: controls.refineBtn });
    await flushMicrotasks();
    assert.equal(sentRequests.length, 1);
    assert.match(lastCardHtml, /تغییر مورد نظر/);

    // 3. Submit surgical refinement -> sends refinement payload, renders v2 + diff badges + revert button
    controls.refineInput.value = 'فیزیک دوشنبه رو بیار سه‌شنبه';
    controls.refineInput.dispatchEvent({ type: 'input', target: controls.refineInput });
    controls.refineBtn.dispatchEvent({ type: 'click', target: controls.refineBtn });
    await flushMicrotasks();
    assert.equal(sentRequests.length, 2);
    assert.equal(sentRequests[1].refinement.instruction, 'فیزیک دوشنبه رو بیار سه‌شنبه');
    assert.equal(sentRequests[1].refinement.draft.days.length, 7);
    assert.match(lastCardHtml, /نسخه ۲/);
    assert.match(lastCardHtml, /اصلاح‌شده/);
    assert.match(lastCardHtml, /btn-planner-ai-revert-draft/);

    // 4. Revert restores v1 cleanly
    controls.revertBtn.dispatchEvent({ type: 'click', target: controls.revertBtn });
    assert.equal(lastCardHtml.includes('نسخه ۲'), false);
    assert.equal(lastCardHtml.includes('btn-planner-ai-revert-draft'), false);

    // 5. Refine again and Apply -> appState gets refined cells, and 1-click Undo reverts to original week
    controls.refineInput.value = 'فیزیک دوشنبه رو بیار سه‌شنبه';
    controls.refineInput.dispatchEvent({ type: 'input', target: controls.refineInput });
    controls.refineBtn.dispatchEvent({ type: 'click', target: controls.refineBtn });
    await flushMicrotasks();
    assert.equal(sentRequests.length, 3);

    controls.applyBtn.dispatchEvent({ type: 'click', target: controls.applyBtn });
    assert.equal(app.getState().planner.blocks[0].mon.topic, 'ادبیات دهم');
    assert.equal(app.getState().planner.blocks[0].tue.topic, 'فیزیک دهم');

    sandbox.document.activeElement = null;
    assert.equal(undo.handleMobileUndo(), true);
    assert.equal(app.getState().planner.blocks[0].mon.topic, origMonTopic);
    app.cancelPendingSave();
  }],

  ['AI planner can add/delete/rename books & videoClasses, clear Page 4 fields safely, toggle visibility settings, and 1-click Undo restores all', (html) => {
    const { app, undo, sandbox } = createUndoTestContext(html);
    const state = app.getSampleState();
    state.report.showGrade10 = true;
    state.report.showGrade11 = false;
    state.report.showGrade12 = true;
    state.report.showFarhangian = false;
    state.report.showVideoClasses = false;
    state.report.humanitiesProgress.grade10.fonoun = { status: 'جلسه ۲ عطری', r1: 'ج۱', r2: 'مرور اشتباه', r3: '' };
    state.report.books = [
      { id: 'b1', name: 'کتاب قدیم', topicsCovered: 'فصل ۱', notes: 'یادداشت قدیم' },
      { id: 'b2', name: 'کتاب حذفی', topicsCovered: 'فصل ۲', notes: '' },
      { id: 'b_blank', name: '', topicsCovered: '', notes: '' },
    ];
    state.report.videoClasses = [
      { id: 'vc1', subject: 'فنون', source: 'استاد قدیم', progress: 'جلسه ۱' },
      { id: 'vc2', subject: 'عربی', source: 'استاد حذف', progress: 'جلسه ۲' },
      { id: 'vc_blank', subject: '', source: '', progress: '' },
    ];
    app.setState(state);
    undo.setActiveTab('report');

    // 1. Payload includes settings, disabled grades' subjects (so AI can enable & edit), and blank book/video rows
    const payload = app.buildAiNextPlanPayload(state, { reportOnly: true });
    assert.equal(payload.report.settings.showGrade10, true);
    assert.equal(payload.report.settings.showGrade11, false);
    assert.equal(payload.report.settings.showFarhangian, false);
    assert.equal(payload.report.settings.showVideoClasses, false);
    assert.ok(payload.report.progress.some((p) => p.gradeKey === 'grade11' && p.subjectId === 'fonoun'));
    assert.ok(payload.report.progress.some((p) => p.gradeKey === 'farhangian' && p.subjectId === 'hoosh'));
    assert.ok(payload.report.books.some((b) => b.id === 'b_blank'), 'Blank book rows with id must be sent');
    assert.ok(payload.report.videoClasses.some((v) => v.id === 'vc_blank'), 'Blank video rows with id must be sent');

    // 2. Normalization supports settings, clearing via clearFields (without wiping accidental empty strings),
    //    renaming book/video metadata, adding/deleting rows, and auto-enabling showVideoClasses on add
    const draft = app.normalizeAiPlanDraft(
      {
        reportOnly: true,
        summary: ['تغییرات کامل صفحه ۴ اعمال شد'],
        reportUpdates: {
          settings: {
            showGrade11: true,
            showGrade12: false,
            showFarhangian: true,
          },
          progress: [
            {
              gradeKey: 'grade10',
              subjectId: 'fonoun',
              status: 'جلسه ۳ عطری',
              r1: '', // accidental empty string without clearFields must NOT wipe existing r1
              clearFields: ['r2'], // explicit clear MUST clear r2
            },
            {
              gradeKey: 'farhangian',
              subjectId: 'hoosh',
              status: 'فصل ۱ کامل',
            },
          ],
          books: [
            { action: 'update', id: 'b1', name: 'کتاب ویرایش‌شده', clearFields: ['notes'] },
            { action: 'update', id: 'b_blank', name: 'کتاب پرشده', topicsCovered: 'درس ۱' },
            { action: 'delete', id: 'b2' },
            { action: 'add', name: 'منبع جدید خیلی سبز', topicsCovered: 'فصل ۱ و ۲', notes: 'تست زوج' },
            { action: 'update', id: 'nonexistent', name: 'نباید ثبت شود' },
          ],
          videoClasses: [
            { action: 'update', id: 'vc1', subject: 'علوم و فنون ۱۰', source: 'استاد عطری', clearFields: ['progress'] },
            { action: 'delete', id: 'vc2' },
            { action: 'add', subject: 'فلسفه', source: 'استاد جعفری', progress: 'جلسات ۱ تا ۳' },
          ],
        },
        model: 'gemini-helium',
      },
      state,
      { reportOnly: true },
    );

    // Auto-enabled showVideoClasses because a new video class was added while hidden
    assert.equal(draft.reportUpdates.settings.showGrade11, true);
    assert.equal(draft.reportUpdates.settings.showGrade12, false);
    assert.equal(draft.reportUpdates.settings.showFarhangian, true);
    assert.equal(draft.reportUpdates.settings.showVideoClasses, true);
    assert.equal(draft.reportUpdates.settingsList.length, 4);

    // Progress: r1 untouched, r2 explicitly cleared
    const fonounPatch = draft.reportUpdates.progress.find((p) => p.gradeKey === 'grade10' && p.subjectId === 'fonoun');
    assert.equal(fonounPatch.fields.status, 'جلسه ۳ عطری');
    assert.equal('r1' in fonounPatch.fields, false, 'Untouched field with empty string must not be cleared');
    assert.equal(fonounPatch.fields.r2, '');
    assert.deepEqual(Array.from(fonounPatch.clearedFields), ['r2']);

    // Books: 2 updates + 1 delete + 1 add (nonexistent update ignored)
    assert.equal(draft.reportUpdates.books.length, 4);
    // Video classes: 1 update + 1 delete + 1 add
    assert.equal(draft.reportUpdates.videoClasses.length, 3);

    // Refinement serialization & diff handle settings, clearFields, adds, deletes, and metadata edits
    const refinePayload = app.buildAiRefinePlanPayload(state, draft, 'پایه دوازدهم رو مخفی نکن', { reportOnly: true });
    const serRu = refinePayload.refinement.draft.reportUpdates;
    assert.equal(serRu.settings.showGrade12, false);
    assert.deepEqual(Array.from(serRu.progress[0].clearFields), ['r2']);
    assert.equal(serRu.books.some((b) => b.action === 'add' && b.name === 'منبع جدید خیلی سبز'), true);
    assert.equal(serRu.books.some((b) => b.action === 'delete' && b.id === 'b2'), true);
    assert.equal(serRu.videoClasses.some((v) => v.action === 'add' && v.subject === 'فلسفه'), true);

    const draftV2 = app.normalizeAiPlanDraft(
      {
        reportOnly: true,
        summary: ['پایه دوازدهم حفظ شد'],
        reportUpdates: {
          settings: { showGrade11: true, showFarhangian: true, showVideoClasses: true },
          progress: [
            { gradeKey: 'grade10', subjectId: 'fonoun', status: 'جلسه ۳ عطری', clearFields: ['r2'] },
            { gradeKey: 'farhangian', subjectId: 'hoosh', status: 'فصل ۱ کامل' },
          ],
          books: [
            { action: 'update', id: 'b1', name: 'کتاب ویرایش‌شده', clearFields: ['notes'] },
            { action: 'update', id: 'b_blank', name: 'کتاب پرشده', topicsCovered: 'درس ۱' },
            { action: 'delete', id: 'b2' },
            { action: 'add', id: 'ai_book_1', name: 'منبع جدید خیلی سبز', topicsCovered: 'فصل ۱ تا ۳', notes: 'تست زوج' },
          ],
          videoClasses: [
            { action: 'update', id: 'vc1', subject: 'علوم و فنون ۱۰', source: 'استاد عطری', clearFields: ['progress'] },
            { action: 'delete', id: 'vc2' },
            { action: 'add', id: 'ai_vc_1', subject: 'فلسفه', source: 'استاد جعفری', progress: 'جلسات ۱ تا ۳' },
          ],
        },
      },
      state,
      { reportOnly: true },
    );
    const diff = app.computeAiDraftRefinementDiff(draft, draftV2);
    assert.equal(diff.removedReportCount, 1, 'Removed showGrade12 setting change should be counted');
    assert.deepEqual(Array.from(diff.changedReportBookIds), ['ai_book_1']);

    // 3. Apply all Page 4 edits
    assert.equal(app.applyAiNextPlanDraft(draft, { silent: true }), true);
    const after = app.getState().report;
    assert.equal(after.showGrade11, true);
    assert.equal(after.showGrade12, false);
    assert.equal(after.showFarhangian, true);
    assert.equal(after.showVideoClasses, true);
    assert.equal(after.humanitiesProgress.grade10.fonoun.status, 'جلسه ۳ عطری');
    assert.equal(after.humanitiesProgress.grade10.fonoun.r1, 'ج۱');
    assert.equal(after.humanitiesProgress.grade10.fonoun.r2, '');
    assert.equal(after.humanitiesProgress.farhangian.hoosh.status, 'فصل ۱ کامل');
    assert.equal(after.books.length, 3);
    assert.equal(after.books.find((b) => b.id === 'b1').name, 'کتاب ویرایش‌شده');
    assert.equal(after.books.find((b) => b.id === 'b1').notes, '');
    assert.equal(after.books.find((b) => b.id === 'b_blank').name, 'کتاب پرشده');
    assert.equal(after.books.some((b) => b.id === 'b2'), false);
    assert.equal(after.books.some((b) => b.name === 'منبع جدید خیلی سبز' && b.topicsCovered === 'فصل ۱ و ۲'), true);
    assert.equal(after.videoClasses.length, 3);
    assert.equal(after.videoClasses.find((v) => v.id === 'vc1').subject, 'علوم و فنون ۱۰');
    assert.equal(after.videoClasses.find((v) => v.id === 'vc1').source, 'استاد عطری');
    assert.equal(after.videoClasses.find((v) => v.id === 'vc1').progress, '');
    assert.equal(after.videoClasses.some((v) => v.id === 'vc2'), false);
    assert.equal(after.videoClasses.some((v) => v.subject === 'فلسفه' && v.source === 'استاد جعفری'), true);

    // 4. 1-click Undo restores toggles, cleared fields, renamed rows, deleted rows, and removes added rows
    sandbox.document.activeElement = null;
    assert.equal(undo.handleMobileUndo(), true);
    const restored = app.getState().report;
    assert.equal(restored.showGrade11, false);
    assert.equal(restored.showGrade12, true);
    assert.equal(restored.showFarhangian, false);
    assert.equal(restored.showVideoClasses, false);
    assert.equal(restored.humanitiesProgress.grade10.fonoun.status, 'جلسه ۲ عطری');
    assert.equal(restored.humanitiesProgress.grade10.fonoun.r1, 'ج۱');
    assert.equal(restored.humanitiesProgress.grade10.fonoun.r2, 'مرور اشتباه');
    assert.equal(restored.humanitiesProgress.farhangian.hoosh.status, '');
    assert.deepEqual(restored.books.map((b) => b.id), ['b1', 'b2', 'b_blank']);
    assert.equal(restored.books[0].name, 'کتاب قدیم');
    assert.equal(restored.books[0].notes, 'یادداشت قدیم');
    assert.deepEqual(restored.videoClasses.map((v) => v.id), ['vc1', 'vc2', 'vc_blank']);
    assert.equal(restored.videoClasses[0].subject, 'فنون');
    assert.equal(restored.videoClasses[0].source, 'استاد قدیم');
    assert.equal(restored.videoClasses[0].progress, 'جلسه ۱');

    // 5. Stream toggle eligibility & minimum 1 book guard
    const tiz = app.getInitialState();
    tiz.student.fieldOfStudy = 'تیزهوشان';
    tiz.report.books = [{ id: 'only_book', name: 'تک کتاب', topicsCovered: '', notes: '' }];
    tiz.report.showVideoClasses = false;
    const tizDraft = app.normalizeAiPlanDraft(
      {
        reportOnly: true,
        summary: ['تیزهوشان'],
        reportUpdates: {
          settings: { showGrade10: false, showFarhangian: true, showVideoClasses: true },
          progress: [],
          books: [{ action: 'delete', id: 'only_book' }],
          videoClasses: [],
        },
      },
      tiz,
      { reportOnly: true },
    );
    assert.equal('showGrade10' in tizDraft.reportUpdates.settings, false, 'Tizhooshan must ignore grade toggles');
    assert.equal('showFarhangian' in tizDraft.reportUpdates.settings, false, 'Tizhooshan must ignore Farhangian toggle');
    assert.equal(tizDraft.reportUpdates.settings.showVideoClasses, true);
    assert.equal(tizDraft.reportUpdates.books.length, 0, 'Cannot delete the sole remaining book without adding a replacement');

    // 6. Edge Function schema exposes full Page 4 edit controls
    const fnSrc = fs.readFileSync(path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'index.ts'), 'utf8');
    assert.match(fnSrc, /function buildReportUpdatesSchema\(/);
    assert.match(fnSrc, /showGrade10:\s*\{\s*type:\s*'boolean'\s*\}/);
    assert.match(fnSrc, /clearFields:/);
    assert.match(fnSrc, /enum:\s*\['update',\s*'add',\s*'delete'\]/);
    app.cancelPendingSave();
  }],

  ['AI planner unlocks and utilizes previously rest parts and non-active hiddenDays when preserveRestParts is false, with 1-click Undo', (html) => {
    const { app, undo, sandbox } = createUndoTestContext(html);
    const state = app.getSampleState();
    state.planner.hiddenDays = ['fri'];
    state.planner.blocks[0].sat = { topic: '', tests: '', rest: true };
    state.planner.blocks[0].fri = { topic: 'قدیمی جمعه', tests: '' };
    app.setState(state);
    undo.setActiveTab('planner');

    // 1. Edge Function prompts & user payload explicitly unlock hiddenDays & rest parts when preserveRestParts is false
    const fnPath = path.join(ROOT_DIR, 'supabase', 'functions', 'generate-next-plan', 'index.ts');
    const src = fs.readFileSync(fnPath, 'utf8');
    assert.match(src, /hiddenDays:\s*input\.constraints\.preserveRestParts\s*\?\s*input\.planner\.hiddenDays\s*:\s*\[\]/);

    const sysFnStart = src.indexOf('function buildSystemPrompt(');
    const sysFnEnd = src.indexOf('async function callOpenAiCompatibleModel(');
    const promptBuildersJs = src
      .slice(sysFnStart, sysFnEnd)
      .replace(/:\s*ReturnType<[^>]+>/g, '')
      .replace(/\):\s*(?:string|Record<string,\s*unknown>)\s*\{/g, ') {')
      .replace(/const counselorNotesFields:\s*Record<string,\s*unknown>\s*=/g, 'const counselorNotesFields =');
    const { buildSystemPrompt, buildUserPromptPayload } = new Function(
      `${promptBuildersJs}\nreturn { buildSystemPrompt, buildUserPromptPayload };`,
    )();

    const makeMockInput = (preserveRestParts) => ({
      profile: {
        fieldOfStudy: 'ادبیات و علوم انسانی',
        exams: 'قلم‌چی',
        weeksPassed: '2',
        timeframe: '۲۴ آبان تا ۳۰ آبان',
        academicYear: '۱۴۰۵ - ۱۴۰۶',
        extraNotes: '',
        counselorPrivateNotes: '',
      },
      counselorPrivateNotes: '',
      counselorHighlightedNotes: [],
      planner: {
        rowCount: 6,
        dayCount: 7,
        startDay: 'sat',
        hasNightRoutine: false,
        orderedDays: [
          { key: 'sat', label: 'شنبه', cycle: 1 },
          { key: 'fri', label: 'جمعه', cycle: 1 },
        ],
        hiddenDays: ['fri'],
        blocks: [
          { sat: { topic: '', tests: '', rest: true }, fri: { topic: '', tests: '', hidden: true } },
        ],
      },
      constraints: {
        topicMaxLength: 500,
        testsMaxLength: 200,
        preserveRestParts,
        reportOnly: false,
        advanceReportProgress: false,
        nextWeeksPassed: '3',
        nextTimeframe: '۱ آذر تا ۷ آذر',
      },
      instruction: '',
      report: undefined,
    });

    const unlockedInput = makeMockInput(false);
    const unlockedSys = buildSystemPrompt(unlockedInput);
    assert.match(unlockedSys, /خاموش \(false\) است/);
    assert.match(unlockedSys, /plannerSettings\.hiddenDays = \[\]/);
    assert.match(unlockedSys, /هیچ‌یک از پارت‌های rest: true هفته قبل را تکرار نکن/);

    const unlockedUser = buildUserPromptPayload(unlockedInput, { totalStudyPartsFilled: 10 });
    assert.equal(unlockedUser.targetNextWeek.preserveRestAndHiddenDays, false);
    assert.deepEqual(unlockedUser.targetNextWeek.defaultHiddenDays, []);
    assert.deepEqual(unlockedUser.targetNextWeek.unlockedFromLastWeek, {
      previouslyHiddenDaysToActivate: ['fri'],
      previouslyRestSlotsToSchedule: 1,
    });
    assert.match(unlockedUser.counselorInstruction, /تمام روزهای تعطیل هفته قبل را فعال کن/);

    const preservedInput = makeMockInput(true);
    const preservedSys = buildSystemPrompt(preservedInput);
    assert.match(preservedSys, /روشن است/);
    const preservedUser = buildUserPromptPayload(preservedInput, { totalStudyPartsFilled: 10 });
    assert.equal(preservedUser.targetNextWeek.preserveRestAndHiddenDays, true);
    assert.equal('defaultHiddenDays' in preservedUser.targetNextWeek, false);

    // 2. Client normalizeAiPlanDraft activates hiddenDays and replaces rest parts when preserveRestParts is false
    const aiBlocks = Array.from({ length: 6 }, (_, r) => {
      const row = {};
      for (const dk of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
        row[dk] = { topic: `مبحث فعال ${dk} پ${r + 1}`, tests: '۲۰ تست' };
      }
      return row;
    });

    // Even when rawResponse omits plannerSettings, preserveRestParts=false must default hiddenDays to []
    const draftNoSettings = app.normalizeAiPlanDraft(
      { blocks: aiBlocks, summary: ['همه روزها و پارت‌ها فعال شدند'], model: 'gemini-helium' },
      state,
      { preserveRestParts: false, advanceMetadata: false, includeReportContext: false },
    );
    assert.deepEqual(Array.from(draftNoSettings.hiddenDays), []);
    assert.equal(draftNoSettings.layoutChanged, true);
    assert.equal(draftNoSettings.blocks[0].sat.rest, undefined);
    assert.equal(draftNoSettings.blocks[0].sat.topic, 'مبحث فعال sat پ1');
    assert.equal(draftNoSettings.blocks[0].fri.topic, 'مبحث فعال fri پ1');

    // Explicit plannerSettings.hiddenDays still respected when counselor asked for a different holiday day
    const draftCustomHoliday = app.normalizeAiPlanDraft(
      {
        plannerSettings: { dayCount: 7, rowCount: 6, startDay: 'sun', hasNightRoutine: true, hiddenDays: ['thu'] },
        blocks: aiBlocks,
        summary: ['پنج‌شنبه تعطیل و جمعه فعال شد'],
      },
      state,
      { preserveRestParts: false, advanceMetadata: false, includeReportContext: false },
    );
    assert.deepEqual(Array.from(draftCustomHoliday.hiddenDays), ['thu']);
    assert.equal(draftCustomHoliday.blocks[0].fri.topic, 'مبحث فعال fri پ1');

    // 3. Applying draftNoSettings clears hiddenDays, fills Friday & Saturday slot 0, and 1-click Undo restores both
    assert.equal(app.applyAiNextPlanDraft(draftNoSettings, { advanceMetadata: false, applyReportUpdates: false, silent: true }), true);
    assert.deepEqual(Array.from(app.getState().planner.hiddenDays), []);
    assert.equal(app.getState().planner.blocks[0].sat.rest, undefined);
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'مبحث فعال sat پ1');
    assert.equal(app.getState().planner.blocks[0].fri.topic, 'مبحث فعال fri پ1');

    sandbox.document.activeElement = null;
    assert.equal(undo.handleMobileUndo(), true);
    assert.deepEqual(Array.from(app.getState().planner.hiddenDays), ['fri']);
    assert.equal(app.getState().planner.blocks[0].sat.rest, true);
    assert.equal(app.getState().planner.blocks[0].fri.topic, 'قدیمی جمعه');
    app.cancelPendingSave();
  }],
];
