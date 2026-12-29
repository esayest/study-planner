import assert from 'node:assert/strict';
import { createAppTestContext, createFakeElement, createUndoTestContext, noop } from './harness.mjs';

export const tests = [
  ['empty-unit detector covers all 7 empty units across Persian writing styles with zero false positives', (html) => {
    const { app } = createAppTestContext({ html });
    const matchKeys = (topic, tests = '') =>
      Array.from(app.detectEmptyPlannerUnits(topic, tests), (m) => `${m.subjectKey}:${m.grade}:${m.unit}`);

    // Representative positive cases across all 7 canonical units & writing styles
    const positives = [
      // جامعه‌شناسی دهم درس ۱۴
      ['جامعه شناسی دهم درس 14', '', ['jameeh:10:14']],
      ['جامعه‌شناسی دهم مرور ۱۴', '', ['jameeh:10:14']],
      ['جامعه۱۰درس۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم مرور ۱۲تا۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم درس چهاردهم', '', ['jameeh:10:14']],
      ['جامعه ۱ د۱۴', '', ['jameeh:10:14']],
      ['درس ۱۴ جامعه دهم', '', ['jameeh:10:14']],
      ['جامعه دهم فصل ۲ درس ۱۴', '', ['jameeh:10:14']],
      ['جامعه شناسی دهم', 'درس ۱۴ + ۱۵ تست', ['jameeh:10:14']],
      ['جامعه ۱', 'درس ۱۴', ['jameeh:10:14']],

      // فارسی دهم درس ۴ و ۱۵
      ['فارسی دهم درس 4', '', ['farsi:10:4']],
      ['فارسی دهم درس 15', '', ['farsi:10:15']],
      ['فارسی دهم درس‌های ۴ و ۱۵', '', ['farsi:10:4', 'farsi:10:15']],
      ['ادبیات فارسی دهم درس چهارم', '', ['farsi:10:4']],
      ['فارسی دهم مرور پونزدهم', '', ['farsi:10:15']],
      ['فارسی ۱ د.۱۵', '', ['farsi:10:15']],
      ['فارسی دهم مرور ۳-۴-۵', '', ['farsi:10:4']],
      ['مرور ۱۵ فارسی ۱۰', '', ['farsi:10:15']],
      ['[[hl]]فارسی دهم[[/hl]] درس [[hl]]۴[[/hl]]', '', ['farsi:10:4']],
      ['فارسی دهم درس ۳', 'مرور درس ۴', ['farsi:10:4']],

      // فارسی یازدهم درس ۴ و ۱۳
      ['فارسی یازدهم درس 4', '', ['farsi:11:4']],
      ['فارسی ۱۱ مرور ۱۳', '', ['farsi:11:13']],
      ['فارسی ۲ درس سیزدهم', '', ['farsi:11:13']],
      ['فارسی ۱ و ۲ درس ۴', '', ['farsi:10:4', 'farsi:11:4']],
      ['فارسی یازدهم', 'مرور ۱۳ + ۱۵ تست', ['farsi:11:13']],

      // فارسی دوازدهم درس ۴ و ۱۵
      ['فارسی دوازدهم درس 4', '', ['farsi:12:4']],
      ['فارسی ۱۲ مرور ۱۵', '', ['farsi:12:15']],
      ['فارسی ۳ د:۱۵', '', ['farsi:12:15']],
      ['فارسی دهم و دوازدهم درس ۱۵', '', ['farsi:10:15', 'farsi:12:15']],
      ['عربی دهم درس ۱ + فارسی دوازدهم درس ۴', '', ['farsi:12:4']],
      ['فارسی دوازدهم', 'درس ۱۵ + تست', ['farsi:12:15']],
    ];
    for (const [topic, tests, expected] of positives) {
      assert.deepEqual(matchKeys(topic, tests), expected, `Expected ${JSON.stringify(expected)} for "${topic}" / "${tests}"`);
    }

    // Representative false-positive guards across every category
    const negatives = [
      // Wrong grades or valid lessons
      ['جامعه یازدهم درس ۱۴', ''],
      ['جامعه دهم درس ۱۳', ''],
      ['فارسی یازدهم درس ۱۵', ''],
      ['فارسی دوازدهم درس ۱۳', ''],
      ['فارسی دهم درس ۳', ''],
      ['فارسی دهم درس ۴۰', ''],
      // Middle school or unspecified grade
      ['فارسی نهم درس ۴', ''],
      ['فارسی درس ۴', ''],
      ['فارسی ۱ تا ۴', ''],
      ['فارسی ۱۰ و ۱۵', ''],
      // Quantifiers, pages, sessions, time, dates, decimals
      ['فارسی دهم ۱۵ تست', ''],
      ['جامعه دهم ۱۴ تست آموزشی', ''],
      ['فارسی دهم ۴ صفحه', ''],
      ['فارسی دهم مرور ۴ تا ۶ تست', ''],
      ['فارسی دهم ۴۵ دقیقه', ''],
      ['فارسی دهم ۴ درس اول', ''],
      ['فارسی دهم ۱۵ لغت', ''],
      ['فارسی دهم فصل ۴ درس ۳', ''],
      ['فارسی دهم جلسه ۴', ''],
      ['جامعه دهم آزمون ۱۴', ''],
      ['فارسی دهم 14:00 تا 15:30', ''],
      ['فارسی دهم 1405/04/15', ''],
      ['فارسی دهم درس ۴.۵', ''],
      // Bare numbers in tests box
      ['فارسی دهم', '۱۵'],
      ['جامعه دهم', '۱۴'],
      ['فارسی ۱', '۴'],
      // Wide ranges & explicit exclusions
      ['فارسی دهم درس ۱ تا ۶', ''],
      ['فارسی دهم درس ۱ تا ۵ بجز ۴', ''],
      ['فارسی دهم بدون درس ۴', ''],
      ['جامعه دهم غیر از ۱۴', ''],
      // Other subjects & look-alikes
      ['زیست جامع دهم درس ۱۴', ''],
      ['عربی دهم درس ۴', ''],
      ['علوم و فنون دهم درس ۴', ''],
      ['ادبیات اختصاصی دهم درس ۴', ''],
      ['تاریخ ادبیات دهم درس ۴', ''],
      ['نگارش فارسی دهم درس ۴', ''],
      // Cross-subject / cross-grade isolation
      ['فارسی دهم درس ۳ + عربی دهم درس ۴', ''],
      ['جامعه دهم درس ۲\nجامعه یازدهم درس ۱۴', ''],
      ['فارسی دهم درس ۳', 'عربی دهم درس ۴'],
      ['تست‌زنی و جمع‌بندی فصل ۲ زیست‌شناسی', '۴۰ تست زمان‌دار'],
    ];
    for (const [topic, tests] of negatives) {
      assert.deepEqual(matchKeys(topic, tests), [], `False positive for "${topic}" / "${tests}"`);
    }

    // Entire sample state must have zero false positives
    for (const block of app.getSampleState().planner.blocks) {
      for (const cell of Object.values(block)) {
        assert.deepEqual(matchKeys(cell.topic, cell.tests), [], `Sample cell triggered warning: ${cell.topic}`);
      }
    }
  }],

  ['planner editor marks empty-unit cards red, swaps copy pill for warning pill, and syncs live on edit/clear/undo/paste', (html) => {
    const ctx = createUndoTestContext(html);
    const { app, undo, sandbox, makeField, edit, fieldSelectors } = ctx;
    const state = app.getInitialState();
    state.planner.blocks[0].sat = { topic: 'فارسی دهم درس ۴', tests: '۱۵ تست آموزشی' };
    state.planner.blocks[0].sun = { topic: 'فارسی دهم درس ۳', tests: '۱۵ تست آموزشی' };
    app.setState(state);
    app.switchTab('planner');

    const editorHtml = ctx.getEditorHtml();
    const satCardHtml = editorHtml.match(/<div\s+class="[^"]*planner-editor-card[^"]*"[^>]*data-day="sat"[^>]*data-row="0"[\s\S]*?<\/td>/)?.[0] || '';
    const sunCardHtml = editorHtml.match(/<div\s+class="[^"]*planner-editor-card[^"]*"[^>]*data-day="sun"[^>]*data-row="0"[\s\S]*?<\/td>/)?.[0] || '';
    assert.ok(satCardHtml.includes('planner-card-empty-unit-warning') && satCardHtml.includes('data-empty-unit-warning="true"'));
    assert.ok(satCardHtml.includes('btn-empty-unit-warning') && !satCardHtml.includes('btn-copy-single-part'));
    assert.ok(!sunCardHtml.includes('planner-card-empty-unit-warning') && sunCardHtml.includes('btn-copy-single-part'));

    const previewHtml = ctx.getPreviewHtml();
    assert.ok(!previewHtml.includes('planner-card-empty-unit-warning') && !previewHtml.includes('btn-empty-unit-warning'));

    const makeCardMock = (dayKey, hasWarn) => {
      const card = createFakeElement();
      const slot = createFakeElement();
      card.setAttribute('data-day', dayKey);
      card.setAttribute('data-row', '0');
      card.setAttribute('data-default-classes', 'bg-white/95 border');
      card.setAttribute('data-empty-unit-warning', hasWarn ? 'true' : 'false');
      card.setAttribute('data-empty-unit-sig', hasWarn ? 'farsi:10:4' : '');
      card.querySelector = (sel) => (sel === '.planner-card-header-slot' ? slot : null);
      card._slot = slot;
      fieldSelectors.set(`.planner-editor-card[data-day="${dayKey}"][data-row="0"]`, card);
      return card;
    };
    const satCard = makeCardMock('sat', true);
    const sunCard = makeCardMock('sun', false);
    const satTopic = makeField({ value: 'فارسی دهم درس ۴', highlight: true });
    const satTests = makeField({ value: '۱۵ تست آموزشی', highlight: true });
    const sunTopic = makeField({ value: 'فارسی دهم درس ۳', highlight: true });
    const sunTests = makeField({ value: '۱۵ تست آموزشی', highlight: true });
    for (const [el, day, field] of [[satTopic, 'sat', 'topic'], [satTests, 'sat', 'tests'], [sunTopic, 'sun', 'topic'], [sunTests, 'sun', 'tests']]) {
      el.setAttribute('data-day', day);
      el.setAttribute('data-row', '0');
      el.setAttribute('data-field', field);
      fieldSelectors.set(`.planner-input-${field}[data-row="0"][data-day="${day}"]`, el);
    }

    sandbox.requestAnimationFrame = noop;
    sandbox.document.querySelectorAll = (sel) => (
      sel === '.planner-input-topic' ? [satTopic, sunTopic]
        : sel === '.planner-input-tests' ? [satTests, sunTests]
          : sel === '.planner-editor-card' ? [satCard, sunCard] : []
    );

    undo.bindPlannerEditorEvents();

    // Typing an empty unit turns card red & swaps pill; editing away, clearing/undo & paste stay synced
    edit(sunTopic, 'جامعه شناسی دهم مرور ۱۴');
    assert.equal(sunCard.getAttribute('data-empty-unit-warning'), 'true');
    assert.ok(sunCard._slot.innerHTML.includes('btn-empty-unit-warning'));

    edit(sunTopic, 'جامعه شناسی دهم مرور ۱۳');
    assert.equal(sunCard.getAttribute('data-empty-unit-warning'), 'false');
    assert.ok(sunCard._slot.innerHTML.includes('btn-copy-single-part'));

    app.clearSinglePart('sat', 0);
    assert.equal(satCard.getAttribute('data-empty-unit-warning'), 'false');
    app.undoPlannerAction();
    assert.equal(satCard.getAttribute('data-empty-unit-warning'), 'true');

    app.copySinglePart('sat', 0);
    app.pasteClipboardAt('sun', 0);
    assert.equal(sunCard.getAttribute('data-empty-unit-warning'), 'true');
  }],

  ['Rest part auto-merges contiguous spans, migrates legacy Yalda cells, preserves study text, and supports presets/copy/undo', (html) => {
    const { app, undo, button, ensureElement, getPreviewHtml } = createUndoTestContext(html);
    const bar = ensureElement('mobile-view-toggle-bar');
    bar.firstElementChild = createFakeElement();
    const controls = ensureElement('mobile-copy-controls');
    const counter = ensureElement('mobile-copy-selected-count');
    controls.querySelector = (sel) => (sel === '#mobile-copy-selected-count' ? counter : null);

    // Legacy Yalda fields migrate cleanly to Rest while preserving study text
    const legacy = app.getInitialState();
    legacy.planner.yaldaTitle = 'شب یلدا';
    legacy.planner.blocks[2].sun = { topic: 'فارسی دهم درس ۴', tests: '۲۰ تست', yalda: true };
    const migrated = app.normalizeState(structuredClone(legacy));
    assert.equal('yaldaTitle' in migrated.planner, false);
    assert.equal(migrated.planner.blocks[2].sun.yalda, undefined);
    assert.equal(migrated.planner.blocks[2].sun.rest, true);
    assert.equal(migrated.planner.blocks[2].sun.topic, 'فارسی دهم درس ۴');

    const state = app.getInitialState();
    state.planner.rowCount = 7;
    state.planner.hasNightRoutine = true;
    while (state.planner.blocks.length < 7) state.planner.blocks.push(structuredClone(state.planner.blocks[0]));
    state.planner.blocks[0].sat = { topic: 'زیست فصل ۱', tests: '۳۰ تست' };
    state.planner.blocks[1].sat = { topic: 'شیمی فصل ۲', tests: '۲۵ تست' };
    state.planner.blocks[2].sun = { topic: 'فارسی دهم درس ۴', tests: '۲۰ تست' };
    app.setState(state);

    undo.setUserProfile({ id: 'u1', username: 'c1', display_name: 'مشاور', role: 'counselor' });
    app.switchTab('cover');
    assert.equal(bar.getAttribute('data-rest-available'), 'false');
    app.switchTab('planner');
    assert.equal(bar.getAttribute('data-rest-available'), 'true');

    // Shift+click range merge + single rest cell; preserves study text & suppresses empty-unit warning
    assert.equal(app.enterRestMode(), true);
    assert.equal(app.togglePlannerCellRest('sun', 2, false), true);
    assert.equal(app.togglePlannerCellRest('sun', 5, true), true);
    assert.equal(app.togglePlannerCellRest('sat', 0, false), true);
    assert.equal(app.togglePlannerCellRest('sat', 1, false), true);
    app.exitRestMode();

    assert.deepEqual({ ...app.getPlannerDaySegments('sun')[2] }, { type: 'rest', startRow: 2, endRow: 5, span: 4 });
    assert.equal(app.getState().planner.blocks[2].sun.topic, 'فارسی دهم درس ۴');
    assert.equal(app.getPlannerCellEmptyUnitWarning(app.getState().planner.blocks[2].sun), null);
    assert.match(getPreviewHtml(), /colspan="4"[^>]*data-rest-span="4"/);

    // Preset customization & round-trip normalization
    const motivating = app.REST_MESSAGE_PRESETS.find((p) => p.id === 'motivating');
    assert.equal(app.setPlannerRestMessage({ title: motivating.title, subtitle: motivating.subtitle }), true);
    assert.ok(getPreviewHtml().includes(motivating.title));
    assert.equal(app.normalizeState(structuredClone(app.getState())).planner.restTitle, motivating.title);

    // Copy/paste Rest, quick removal + mobile Undo, and clearDay + Undo
    app.copySinglePart('sat', 0);
    app.pasteClipboardAt('tue', 0);
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].tue), true);
    app.undoPlannerAction();
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].tue), false);

    assert.equal(app.removeRestSinglePart('sat', 0), true);
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].sat), false);
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'زیست فصل ۱');
    button.dispatchEvent(new Event('click'));
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].sat), true);

    app.clearDay('sat');
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].sat), false);
    app.undoPlannerAction();
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].sat), true);
    assert.equal(app.getState().planner.blocks[1].sat.topic, 'شیمی فصل ۲');

    // Shifting startDay keeps Rest aligned
    undo.setPlannerStartDay(app.getState(), 'sun');
    assert.equal(app.getState().planner.blocks[2].mon.rest, true);
  }],
];
