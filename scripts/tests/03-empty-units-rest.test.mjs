import assert from 'node:assert/strict';
import { createAppTestContext, createFakeElement, createUndoTestContext, noop } from './harness.mjs';

export const tests = [
  ['empty-unit detector covers all 7 empty units across Persian writing styles with zero false positives', (html) => {
    const { app } = createAppTestContext({ html });
    const matchKeys = (topic, tests = '') =>
      Array.from(app.detectEmptyPlannerUnits(topic, tests), m => `${m.subjectKey}:${m.grade}:${m.unit}`);

    // 1. All 7 canonical empty/optional units + variations (مرور، ارقام فارسی/عربی/انگلیسی، حروفی، پایه/شماره کتاب، ترتیب معکوس، د۴، بازه، هایلایت، تفکیک مبحث/تست)
    const positives = [
      // جامعه شناسی دهم درس 14
      ['جامعه شناسی دهم درس 14', '', ['jameeh:10:14']],
      ['جامعه‌شناسی دهم درس ۱۴', '', ['jameeh:10:14']],
      ['جامعهشناسی دهم درس ۱۴', '', ['jameeh:10:14']],
      ['جامعۀ شناسي دهم درس ١٤', '', ['jameeh:10:14']],
      ['جامعه دهم درس 14', '', ['jameeh:10:14']],
      ['جامعه ی دهم درس ۱۴', '', ['jameeh:10:14']],
      ['جامعه ۱۰ درس ۱۴', '', ['jameeh:10:14']],
      ['جامعه 10 درس 14', '', ['jameeh:10:14']],
      ['جامعه10درس14', '', ['jameeh:10:14']],
      ['جامعه(۱۰)درس(۱۴)', '', ['jameeh:10:14']],
      ['جامعه دهم مرور 14', '', ['jameeh:10:14']],
      ['جامعه شناسی دهم مرور ۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم مرور ۱۳و۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم مرور ۱۲تا۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم مرور ۱۳ و ۱۴ + ۲۰ تست', '', ['jameeh:10:14']],
      ['جامعه دهم درس چهارده', '', ['jameeh:10:14']],
      ['جامعه دهم درس چهاردهم', '', ['jameeh:10:14']],
      ['جامعه شناسی ۱ درس ۱۴', '', ['jameeh:10:14']],
      ['جامعه 1 مرور 14', '', ['jameeh:10:14']],
      ['جامعه دهم د۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم ۱۴', '', ['jameeh:10:14']],
      ['جامعهدهم درس۱۴', '', ['jameeh:10:14']],
      ['مرور جامعه دهم ۱۴', '', ['jameeh:10:14']],
      ['درس ۱۴ جامعه دهم', '', ['jameeh:10:14']],
      ['جامعه درس ۱۴ دهم', '', ['jameeh:10:14']],
      ['جامعه دهم مرور ۱ تا ۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم از درس ۱۲ تا درس ۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم فصل ۲ درس ۱۴', '', ['jameeh:10:14']],
      ['جامعه دهم جمع‌بندی ۱۴', '', ['jameeh:10:14']],
      ['جامعه شناسی دهم', 'درس ۱۴ + ۱۵ تست آموزشی', ['jameeh:10:14']],
      ['جامعه دهم', 'مرور ۱۴', ['jameeh:10:14']],
      ['جامعه', 'دهم درس ۱۴', ['jameeh:10:14']],
      ['جامعه', '۱۰ درس ۱۴', ['jameeh:10:14']],
      ['جامعه ۱', 'درس ۱۴', ['jameeh:10:14']],

      // فارسی دهم درس 4 و 15
      ['فارسی دهم درس 4', '', ['farsi:10:4']],
      ['فارسی دهم درس 15', '', ['farsi:10:15']],
      ['فارسي دهم درس ٤', '', ['farsi:10:4']],
      ['فارسی دهم مرور ۴', '', ['farsi:10:4']],
      ['فارسی دهم مرور ۱۵', '', ['farsi:10:15']],
      ['فارسی ۱۰ درس ۴', '', ['farsi:10:4']],
      ['فارسی ۱۰ درس: ۴', '', ['farsi:10:4']],
      ['فارسی دهم مرور ۱الی۱۵', '', ['farsi:10:15']],
      ['فارسی 10 مرور 15', '', ['farsi:10:15']],
      ['فارسی10درس4', '', ['farsi:10:4']],
      ['فارسی ۱ درس ۴', '', ['farsi:10:4']],
      ['فارسی (۱) درس ۱۵', '', ['farsi:10:15']],
      ['ادبیات فارسی دهم درس ۴', '', ['farsi:10:4']],
      ['ادبیات دهم مرور ۱۵', '', ['farsi:10:15']],
      ['ادبیات عمومی دهم درس ۴', '', ['farsi:10:4']],
      ['تاریخ ادبیات فارسی دهم درس ۴', '', ['farsi:10:4']],
      ['فارسی دهم درس چهار', '', ['farsi:10:4']],
      ['فارسی دهم درس چهارم', '', ['farsi:10:4']],
      ['فارسی دهم درس پانزده', '', ['farsi:10:15']],
      ['فارسی دهم درس پانزدهم', '', ['farsi:10:15']],
      ['فارسی دهم مرور پونزده', '', ['farsi:10:15']],
      ['فارسی دهم مرور پونزدهم', '', ['farsi:10:15']],
      ['فارسی دهم د۴', '', ['farsi:10:4']],
      ['فارسی دهم د.۱۵', '', ['farsi:10:15']],
      ['فارسی دهم درس‌های ۴ و ۱۵', '', ['farsi:10:4', 'farsi:10:15']],
      ['فارسی دهم دروس ۳ و ۴', '', ['farsi:10:4']],
      ['فارسی دهم مرور ۳و۴', '', ['farsi:10:4']],
      ['فارسی دهم مرور ۳، ۴، ۵', '', ['farsi:10:4']],
      ['فارسی دهم مرور ۳-۴', '', ['farsi:10:4']],
      ['فارسی دهم مرور ۳-۴-۵', '', ['farsi:10:4']],
      ['فارسی دهم درس ۴/۵', '', ['farsi:10:4']],
      ['فارسی دهم درس ۳ تا ۴', '', ['farsi:10:4']],
      ['فارسی دهم درس ۴ تا ۶', '', ['farsi:10:4']],
      ['فارسی دهم از درس ۳ تا درس ۴', '', ['farsi:10:4']],
      ['درس ۴ فارسی دهم', '', ['farsi:10:4']],
      ['مرور ۱۵ فارسی ۱۰', '', ['farsi:10:15']],
      ['فارسی درس ۴ دهم', '', ['farsi:10:4']],
      ['پایه دهم فارسی درس ۴', '', ['farsi:10:4']],
      ['مرور فارسی دهم ۴', '', ['farsi:10:4']],
      ['فارسی دهم ۴', '', ['farsi:10:4']],
      ['فارسی دهم چهارم', '', ['farsi:10:4']],
      ['فارسی دهم درس ۱۵ تست', '', ['farsi:10:15']],
      ['فارسی دهم درس ۴ لغات', '', ['farsi:10:4']],
      ['فارسی دهم درس ۴ صفحه ۳۰', '', ['farsi:10:4']],
      ['فارسی دهم بدون تست درس ۴', '', ['farsi:10:4']],
      ['[[hl]]فارسی دهم[[/hl]] درس [[hl]]۴[[/hl]]', '', ['farsi:10:4']],
      ['فارسی دهم', 'درس ۴ + ۱۵ تست آموزشی', ['farsi:10:4']],
      ['فارسی دهم درس ۳', 'مرور درس ۴', ['farsi:10:4']],

      // فارسی یازدهم درس 4 و 13
      ['فارسی یازدهم درس 4', '', ['farsi:11:4']],
      ['فارسی یازدهم درس 13', '', ['farsi:11:13']],
      ['فارسی یازدهم مرور ۴', '', ['farsi:11:4']],
      ['فارسی یازدهم مرور ۱۳', '', ['farsi:11:13']],
      ['فارسی ۱۱ درس ۴', '', ['farsi:11:4']],
      ['فارسی 11 مرور 13', '', ['farsi:11:13']],
      ['فارسی۱۱مرور۱۳', '', ['farsi:11:13']],
      ['فارسی ۲ درس ۴', '', ['farsi:11:4']],
      ['فارسی 2 مرور 13', '', ['farsi:11:13']],
      ['فارسی یازدهم درس سیزده', '', ['farsi:11:13']],
      ['فارسی یازدهم درس سیزدهم', '', ['farsi:11:13']],
      ['فارسی یازدهم د۱۳', '', ['farsi:11:13']],
      ['فارسی یازدهم ۱۳', '', ['farsi:11:13']],
      ['فارسی یازدهم فصل ۴ درس ۱۳', '', ['farsi:11:13']],
      ['فارسی دهم و یازدهم درس ۱۳', '', ['farsi:11:13']],
      ['فارسی ۱ و ۲ درس ۴', '', ['farsi:10:4', 'farsi:11:4']],
      ['فارسی یازدهم', 'مرور ۱۳ + ۱۵ تست', ['farsi:11:13']],
      ['فارسی', '۱۱ درس ۱۳', ['farsi:11:13']],

      // فارسی دوازدهم درس 4 و 15
      ['فارسی دوازدهم درس 4', '', ['farsi:12:4']],
      ['فارسی دوازدهم درس 15', '', ['farsi:12:15']],
      ['فارسی دوازدهم مرور ۴', '', ['farsi:12:4']],
      ['فارسی دوازدهم مرور ۱۵', '', ['farsi:12:15']],
      ['فارسی ۱۲ درس ۴', '', ['farsi:12:4']],
      ['فارسی 12 مرور 15', '', ['farsi:12:15']],
      ['فارسی ۳ درس ۴', '', ['farsi:12:4']],
      ['فارسی 3 مرور 15', '', ['farsi:12:15']],
      ['فارسی دوازدهم درس پانزدهم', '', ['farsi:12:15']],
      ['فارسی دوازدهم د:۱۵', '', ['farsi:12:15']],
      ['فارسی دوازدهم ۱۵', '', ['farsi:12:15']],
      ['مرور درس ۱۵ فارسی دوازدهم', '', ['farsi:12:15']],
      ['فارسی دهم و دوازدهم درس ۱۵', '', ['farsi:10:15', 'farsi:12:15']],
      ['فارسی دهم درس ۳\nفارسی دوازدهم درس ۱۵', '', ['farsi:12:15']],
      ['عربی دهم درس ۱ + فارسی دوازدهم درس ۴', '', ['farsi:12:4']],
      ['فارسی دوازدهم', 'درس ۱۵ + تست', ['farsi:12:15']],
    ];

    for (const [topic, tests, expected] of positives) {
      assert.deepEqual(
        matchKeys(topic, tests),
        expected,
        `Expected ${JSON.stringify(expected)} for topic="${topic}" tests="${tests}"`
      );
    }

    // 2. False-positive suite: MUST ALL return []
    const negatives = [
      // Wrong grades or valid lessons
      ['جامعه یازدهم درس ۱۴', ''],
      ['جامعه دوازدهم درس ۱۴', ''],
      ['جامعه ۱۱ مرور ۱۴', ''],
      ['جامعه دهم درس ۱۳', ''],
      ['جامعه دهم مرور ۱و۲', ''],
      ['جامعه دهم درس ۴', ''],
      ['فارسی یازدهم درس ۱۵', ''],
      ['فارسی دوازدهم درس ۱۳', ''],
      ['فارسی دهم درس ۱۳', ''],
      ['فارسی دهم درس ۱۴', ''],
      ['فارسی یازدهم درس ۱۴', ''],
      ['فارسی دوازدهم درس ۱۴', ''],
      ['فارسی دهم درس ۳', ''],
      ['فارسی دهم درس ۵', ''],
      ['فارسی دهم درس ۴۰', ''],
      ['فارسی دهم درس ۴۱', ''],
      ['فارسی دهم درس ۵ و ۱۶', ''],

      // Middle school / elementary / unspecified grade
      ['فارسی نهم درس ۴', ''],
      ['فارسی هشتم درس ۴', ''],
      ['فارسی هفتم درس ۴', ''],
      ['فارسی ششم درس ۴', ''],
      ['فارسی اول درس ۴', ''],
      ['فارسی پایه ۹ درس ۴', ''],
      ['فارسی ۹ درس ۴', ''],
      ['فارسی درس ۴', ''],
      ['جامعه درس ۱۴', ''],
      ['فارسی ۱ و ۴', ''],
      ['فارسی ۱ تا ۴', ''],
      ['فارسی ۱ - ۴', ''],
      ['فارسی ۱ ۴', ''],
      ['فارسی ۱۰ و ۱۵', ''],
      ['فارسی ۱۰ تا ۱۵', ''],
      ['فارسی درس ۱۰ و ۱۵', ''],
      ['جامعه درس ۱۰ و ۱۴', ''],

      // Quantifiers, counts, chapters, sessions, pages, exams, dates, times, decimals
      ['فارسی دهم ۱۵ تست', ''],
      ['فارسی دهم مرور ۱۵ تست', ''],
      ['فارسی دهم درس ۳ و ۱۵ تست', ''],
      ['جامعه دهم ۱۴ تست آموزشی', ''],
      ['فارسی دهم ۴ صفحه', ''],
      ['فارسی دهم مرور ۴ صفحه', ''],
      ['فارسی دهم ص ۱۵', ''],
      ['فارسی دهم صفحه ۴ تا ۱۵', ''],
      ['فارسی دهم ۴ تا ۵ صفحه', ''],
      ['فارسی دهم مرور ۴ تا ۶ تست', ''],
      ['فارسی دهم ۴ یا ۵ تست', ''],
      ['فارسی دهم ۱۵ تا تست', ''],
      ['فارسی دهم ۱۵ د', ''],
      ['فارسی دهم ۴۵ دقیقه', ''],
      ['فارسی دهم ۴ ساعت', ''],
      ['فارسی دهم ۱۴ تا ۱۵ عصر', ''],
      ['فارسی دهم ۴ پارت', ''],
      ['فارسی دهم بار چهارم', ''],
      ['فارسی دهم دور چهارم', ''],
      ['فارسی دهم ۴ درس اول', ''],
      ['فارسی دهم مرور ۴ درس اول', ''],
      ['فارسی دهم ۱۵ لغت', ''],
      ['فارسی دهم مرور ۱۵ لغت', ''],
      ['فارسی دهم ۱۵٪', ''],
      ['فارسی دهم (۱۵) تست', ''],
      ['فارسی دهم فصل ۴', ''],
      ['فارسی یازدهم فصل ۴', ''],
      ['فارسی دهم فصل ۴ درس ۳', ''],
      ['فارسی دهم جلسه ۴', ''],
      ['فارسی دهم مرور ج۴', ''],
      ['جامعه دهم آزمون ۱۴', ''],
      ['فارسی دهم تست ۱۵', ''],
      ['جامعه دهم هفته ۱۴', ''],
      ['فارسی دهم 14:00 تا 15:30', ''],
      ['جامعه دهم ساعت 14:00', ''],
      ['فارسی دهم 1405/04/15', ''],
      ['فارسی دهم ۴/۱۵', ''],
      ['فارسی دهم ۴ آبان', ''],
      ['فارسی دهم درس ۴.۵', ''],

      // Bare numbers in tests box (test counts)
      ['فارسی دهم', '۱۵'],
      ['فارسی دهم', '۴'],
      ['جامعه دهم', '۱۴'],
      ['فارسی دهم', '۱۵ تست آموزشی'],
      ['فارسی دهم', 'درس ۳ + ۱۵'],
      ['فارسی ۱', '۴'],

      // Wide ranges & explicit exclusions
      ['فارسی دهم درس ۱ تا ۶', ''],
      ['فارسی دهم مرور ۱ تا ۱۸', ''],
      ['فارسی یازدهم مرور ۱ تا ۱۶', ''],
      ['جامعه دهم مرور ۱ تا ۱۳', ''],
      ['فارسی دهم از درس ۱ تا درس ۱۰', ''],
      ['فارسی دهم درس ۱ تا ۵ بجز ۴', ''],
      ['فارسی دهم مرور ۳ تا ۵ به جز درس ۴', ''],
      ['فارسی دهم بدون درس ۴', ''],
      ['جامعه دهم غیر از ۱۴', ''],
      ['فارسی دهم منهای ۴', ''],

      // Other subjects & look-alikes
      ['زیست جامع دهم درس ۱۴', ''],
      ['ریاضی جامع دهم درس ۱۴', ''],
      ['تاریخ دهم درس ۱۴', ''],
      ['عربی دهم درس ۴', ''],
      ['علوم و فنون دهم درس ۴', ''],
      ['فنون یازدهم درس ۴', ''],
      ['ادبیات اختصاصی دهم درس ۴', ''],
      ['ادبیات تخصصی یازدهم درس ۴', ''],
      ['ادبیات عربی دهم درس ۴', ''],
      ['تاریخ ادبیات دهم درس ۴', ''],
      ['نگارش دهم درس ۴', ''],
      ['نگارش فارسی دهم درس ۴', ''],
      ['فارسی و نگارش دهم درس ۴', ''],
      ['دینی دوازدهم درس ۴', ''],

      // Cross-subject & cross-grade isolation
      ['فارسی دهم درس ۳ + عربی دهم درس ۴', ''],
      ['جامعه دهم درس ۲\nجامعه یازدهم درس ۱۴', ''],
      ['فارسی دهم درس ۱۳ و یازدهم درس ۵', ''],
      ['فارسی یازدهم درس ۱۵ و دوازدهم درس ۱۳', ''],
      ['فارسی دهم درس ۳', 'عربی دهم درس ۴'],
      ['جامعه دهم درس ۱', 'تاریخ دهم درس ۱۴'],
    ];

    for (const [topic, tests] of negatives) {
      assert.deepEqual(
        matchKeys(topic, tests),
        [],
        `Expected NO warning (false positive!) for topic="${topic}" tests="${tests}"`
      );
    }

    // 3. Entire sample state must have zero false positives
    const sample = app.getSampleState();
    for (const block of sample.planner.blocks) {
      for (const cell of Object.values(block)) {
        assert.deepEqual(matchKeys(cell.topic, cell.tests), [], `Sample cell triggered warning: ${cell.topic} / ${cell.tests}`);
      }
    }
    app.cancelPendingSave();
  }],
  ['planner editor marks empty-unit cards red, swaps copy pill for warning pill, and syncs live on edit/clear/undo/paste', (html) => {
    const ctx = createUndoTestContext(html);
    const { app, undo, sandbox, makeField, edit, ensureElement, fieldSelectors } = ctx;
    const state = app.getInitialState();
    state.planner.blocks[0].sat = { topic: 'فارسی دهم درس ۴', tests: '۱۵ تست آموزشی' };
    state.planner.blocks[0].sun = { topic: 'فارسی دهم درس ۳', tests: '۱۵ تست آموزشی' };
    app.setState(state);
    app.switchTab('planner');

    // 1. Initial editor HTML: warning card is red with warning pill instead of copy pill; normal card keeps copy pill; preview stays clean
    const editorHtml = ctx.getEditorHtml();
    const satCardMatch = editorHtml.match(/<div\s+class="[^"]*planner-editor-card[^"]*"[^>]*data-day="sat"[^>]*data-row="0"[\s\S]*?<\/td>/);
    const sunCardMatch = editorHtml.match(/<div\s+class="[^"]*planner-editor-card[^"]*"[^>]*data-day="sun"[^>]*data-row="0"[\s\S]*?<\/td>/);
    assert.ok(satCardMatch, 'Expected sat row 0 card markup');
    assert.ok(sunCardMatch, 'Expected sun row 0 card markup');
    assert.ok(satCardMatch[0].includes('planner-card-empty-unit-warning'), 'Warning card must include red warning class');
    assert.ok(satCardMatch[0].includes('data-empty-unit-warning="true"'), 'Warning card must set data-empty-unit-warning="true"');
    assert.ok(satCardMatch[0].includes('bg-red-100/90') && satCardMatch[0].includes('border-red-500'), 'Warning card must have red box styles');
    assert.ok(satCardMatch[0].includes('btn-empty-unit-warning') && satCardMatch[0].includes('درس آزاد'), 'Warning card must render red warning pill');
    assert.ok(!satCardMatch[0].includes('btn-copy-single-part'), 'Warning card must replace copy pill with warning pill');
    assert.ok(satCardMatch[0].includes('btn-clear-single-part'), 'Warning card must keep delete button pill');

    assert.ok(!sunCardMatch[0].includes('planner-card-empty-unit-warning'), 'Normal card must not have red warning class');
    assert.ok(sunCardMatch[0].includes('data-empty-unit-warning="false"'), 'Normal card must set data-empty-unit-warning="false"');
    assert.ok(sunCardMatch[0].includes('btn-copy-single-part'), 'Normal card must render copy button pill');
    assert.ok(!sunCardMatch[0].includes('btn-empty-unit-warning'), 'Normal card must not render warning pill');

    const previewHtml = ctx.getPreviewHtml();
    assert.ok(!previewHtml.includes('planner-card-empty-unit-warning'), 'PDF preview must never include editor warning styling');
    assert.ok(!previewHtml.includes('btn-empty-unit-warning'), 'PDF preview must never include warning pills');

    // 2. Live DOM sync on typing, clearing, undo, and paste
    const makeCardMock = (dayKey, rowIdx, defaultClasses) => {
      const card = createFakeElement();
      const slot = createFakeElement();
      card.setAttribute('data-day', dayKey);
      card.setAttribute('data-row', String(rowIdx));
      card.setAttribute('data-default-classes', defaultClasses);
      card.setAttribute('data-empty-unit-warning', 'false');
      card.setAttribute('data-empty-unit-sig', '');
      card.querySelector = (sel) => (sel === '.planner-card-header-slot' ? slot : null);
      card.querySelectorAll = () => [];
      card._slot = slot;
      return card;
    };

    const satCard = makeCardMock('sat', 0, 'bg-white/95 border border-blue-200/90');
    const sunCard = makeCardMock('sun', 0, 'bg-white/95 border border-purple-200/90');
    satCard.setAttribute('data-empty-unit-warning', 'true');
    satCard.setAttribute('data-empty-unit-sig', 'farsi:10:4');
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
    fieldSelectors.set('.planner-editor-card[data-day="sat"][data-row="0"]', satCard);
    fieldSelectors.set('.planner-editor-card[data-day="sun"][data-row="0"]', sunCard);

    sandbox.requestAnimationFrame = noop;
    sandbox.document.querySelectorAll = (sel) => {
      if (sel === '.planner-input-topic') return [satTopic, sunTopic];
      if (sel === '.planner-input-tests') return [satTests, sunTests];
      if (sel === '.planner-editor-card') return [satCard, sunCard];
      return [];
    };

    const tableContainer = ensureElement('planner-editor-table-scroll');
    const toastContainer = ensureElement('toast-container');
    const toasts = [];
    toastContainer.children = toasts;
    toastContainer.appendChild = (el) => { toasts.push(el); };

    undo.bindPlannerEditorEvents();

    // Typing an empty unit in sun turns it red & swaps pill live
    edit(sunTopic, 'جامعه شناسی دهم مرور ۱۴');
    assert.equal(sunCard.getAttribute('data-empty-unit-warning'), 'true');
    assert.ok(sunCard.className.includes('planner-card-empty-unit-warning'));
    assert.ok(sunCard._slot.innerHTML.includes('btn-empty-unit-warning'));
    assert.ok(!sunCard._slot.innerHTML.includes('btn-copy-single-part'));

    // Clicking the warning pill displays an informative toast
    const fakeWarnBtn = createFakeElement();
    fakeWarnBtn.setAttribute('data-warning-message', 'هشدار: «جامعه‌شناسی دهم درس ۱۴» درس آزاد (بدون محتوا و اختیاری) است.');
    fakeWarnBtn.closest = (sel) => (sel === '.btn-empty-unit-warning' ? fakeWarnBtn : null);
    const clickEv = new Event('click', { bubbles: true, cancelable: true });
    Object.defineProperty(clickEv, 'target', { value: fakeWarnBtn });
    tableContainer.dispatchEvent(clickEv);
    assert.equal(toasts.length, 1, 'Clicking warning pill should show warning toast');
    assert.ok(toasts[0].className.includes('toast-warning'));

    // Editing sun away from empty unit restores normal card & copy pill live
    edit(sunTopic, 'جامعه شناسی دهم مرور ۱۳');
    assert.equal(sunCard.getAttribute('data-empty-unit-warning'), 'false');
    assert.ok(!sunCard.className.includes('planner-card-empty-unit-warning'));
    assert.ok(sunCard._slot.innerHTML.includes('btn-copy-single-part'));
    assert.ok(!sunCard._slot.innerHTML.includes('btn-empty-unit-warning'));

    // Clearing sat removes its warning; Undo restores its warning
    app.clearSinglePart('sat', 0);
    assert.equal(satCard.getAttribute('data-empty-unit-warning'), 'false');
    assert.ok(satCard._slot.innerHTML.includes('btn-copy-single-part'));
    app.undoPlannerAction();
    assert.equal(satCard.getAttribute('data-empty-unit-warning'), 'true');
    assert.ok(satCard.className.includes('planner-card-empty-unit-warning'));
    assert.ok(satCard._slot.innerHTML.includes('btn-empty-unit-warning'));

    // Pasting warning cell sat onto sun marks sun red & swaps its pill; pasting valid cell over sat clears sat
    app.copySinglePart('sat', 0);
    app.pasteClipboardAt('sun', 0);
    assert.equal(sunCard.getAttribute('data-empty-unit-warning'), 'true');
    assert.ok(sunCard.className.includes('planner-card-empty-unit-warning'));
    assert.ok(sunCard._slot.innerHTML.includes('btn-empty-unit-warning'));
    edit(sunTopic, 'فارسی دهم درس ۵');
    app.copySinglePart('sun', 0);
    app.pasteClipboardAt('sat', 0);
    assert.equal(satCard.getAttribute('data-empty-unit-warning'), 'false');
    assert.ok(!satCard.className.includes('planner-card-empty-unit-warning'));
    assert.ok(satCard._slot.innerHTML.includes('btn-copy-single-part'));

    app.cancelPendingSave();
  }],
  ['Legacy Yalda cells migrate cleanly to Rest parts on load while stripping Yalda fields and preserving study text', (html) => {
    const { app, ensureElement, getPreviewHtml, getEditorHtml } = createUndoTestContext(html);
    const bar = ensureElement('mobile-view-toggle-bar');
    bar.firstElementChild = createFakeElement();

    assert.equal(typeof app.enterYaldaMode, 'undefined', 'Yalda mode API should be removed');
    assert.equal(app.SPECIAL_PLANNER_PARTS.yalda, undefined, 'Yalda should be removed from SPECIAL_PLANNER_PARTS');
    assert.ok(app.SPECIAL_PLANNER_PARTS.rest, 'Rest should remain registered in SPECIAL_PLANNER_PARTS');

    const legacy = app.getInitialState();
    legacy.planner.rowCount = 6;
    legacy.planner.yaldaTitle = 'شب یلدا مبارک';
    legacy.planner.yaldaSubtitle = 'متن قدیمی یلدا';
    legacy.planner.blocks[2].sun = { topic: 'فارسی دهم درس ۴', tests: '۲۰ تست', yalda: true };
    legacy.planner.blocks[3].sun = { topic: '', tests: '', yalda: true };
    legacy.planner.blocks[4].sun = { topic: 'ریاضی', tests: '۱۰ تست', rest: true };

    const migrated = app.normalizeState(JSON.parse(JSON.stringify(legacy)));
    assert.equal('yaldaTitle' in migrated.planner, false, 'yaldaTitle should be stripped');
    assert.equal('yaldaSubtitle' in migrated.planner, false, 'yaldaSubtitle should be stripped');
    assert.equal(migrated.planner.blocks[2].sun.yalda, undefined, 'yalda flag should be stripped');
    assert.equal(migrated.planner.blocks[2].sun.rest, true, 'legacy yalda cell converts to rest');
    assert.equal(migrated.planner.blocks[2].sun.topic, 'فارسی دهم درس ۴', 'preserved topic survives migration');
    assert.equal(migrated.planner.blocks[2].sun.tests, '۲۰ تست', 'preserved tests survive migration');
    assert.equal(migrated.planner.blocks[3].sun.rest, true);
    assert.equal(migrated.planner.blocks[4].sun.rest, true);

    app.setState(migrated);
    app.switchTab('planner');
    assert.ok(!getEditorHtml().includes('btn-desktop-yalda-mode'), 'Desktop Yalda chip should be removed');
    assert.ok(getEditorHtml().includes('btn-desktop-rest-mode'), 'Desktop Rest chip should remain');

    const sunSegments = app.getPlannerDaySegments('sun');
    assert.equal(sunSegments.length, 4, '2 normal + 3-part merged Rest + 1 normal');
    assert.deepEqual({ ...sunSegments[2] }, { type: 'rest', startRow: 2, endRow: 4, span: 3 });

    const previewHtml = getPreviewHtml();
    assert.match(previewHtml, /colspan="3"[^>]*data-rest-span="3"/);
    assert.ok(!previewHtml.includes('شب یلدا مبارک'), 'Legacy Yalda banner copy must not render');
    assert.ok(previewHtml.includes('استراحت'));

    app.cancelPendingSave();
  }],
  ['Rest part works for all counselors, auto-merges contiguous spans, preserves hidden study text, and supports presets', (html) => {
    const { app, undo, ensureElement, getPreviewHtml, getEditorHtml } = createUndoTestContext(html);
    const bar = ensureElement('mobile-view-toggle-bar');
    bar.firstElementChild = createFakeElement();
    const state = app.getInitialState();
    state.planner.rowCount = 7;
    state.planner.hasNightRoutine = true;
    while (state.planner.blocks.length < 7) {
      state.planner.blocks.push(JSON.parse(JSON.stringify(state.planner.blocks[0])));
    }
    state.planner.blocks[2].sun = { topic: 'فارسی دهم درس ۴', tests: '۲۰ تست' };
    state.planner.blocks[3].sun = { topic: 'ریاضی فصل ۲', tests: '۱۵ تست' };
    app.setState(state);

    // Available only on Planner tab
    undo.setUserProfile({ id: 'u_counselor', username: 'c1', display_name: 'مشاور', role: 'counselor' });
    app.switchTab('cover');
    assert.equal(bar.getAttribute('data-rest-available'), 'false');
    app.switchTab('planner');
    assert.equal(bar.getAttribute('data-rest-available'), 'true');
    assert.ok(getEditorHtml().includes('btn-desktop-rest-mode'), 'Counselor should see desktop Rest chip');

    // Enter Rest mode and mark sun:2..5 via Shift+click (including adjacent cells) plus mon:1 as single Rest
    assert.equal(app.enterRestMode(), true);
    assert.equal(app.isRestMode(), true);
    assert.equal(bar.getAttribute('data-rest-mode'), 'true');
    assert.match(undo.renderPlannerClipboardBarHtml(), /btn-rest-mode-done/);

    assert.equal(app.togglePlannerCellRest('sun', 2, false), true);
    assert.equal(app.togglePlannerCellRest('sun', 5, true), true);
    assert.equal(app.togglePlannerCellRest('mon', 1, false), true);

    const sunSegments = app.getPlannerDaySegments('sun');
    assert.equal(sunSegments.length, 4, '2 normal cells + 4-part Rest + 1 normal');
    assert.deepEqual({ ...sunSegments[2] }, { type: 'rest', startRow: 2, endRow: 5, span: 4 });

    // Underlying topic/tests are preserved and empty-unit warning is suppressed on Rest cell
    assert.equal(app.getState().planner.blocks[2].sun.topic, 'فارسی دهم درس ۴');
    assert.equal(app.getState().planner.blocks[2].sun.tests, '۲۰ تست');
    assert.equal(app.getPlannerCellEmptyUnitWarning(app.getState().planner.blocks[2].sun), null);
    assert.ok(getEditorHtml().includes('متن قبلی محفوظ است'));

    // Preview HTML merges Rest cells with colspan="4" and default short crisp copy
    const previewHtml = getPreviewHtml();
    assert.match(previewHtml, /colspan="4"[^>]*data-rest-span="4"/);
    assert.match(previewHtml, /colspan="1"[^>]*data-rest-span="1"/);
    assert.ok(previewHtml.includes('استراحت'));
    assert.ok(previewHtml.includes('تجدید قوا و بازیابی انرژی'));

    // Customizing Rest message via presets updates preview and normalizes cleanly
    const motivating = app.REST_MESSAGE_PRESETS.find(p => p.id === 'motivating');
    assert.ok(motivating, 'Motivating Rest preset should exist');
    assert.equal(app.setPlannerRestMessage({ title: motivating.title, subtitle: motivating.subtitle }), true);
    assert.ok(getPreviewHtml().includes(motivating.title));
    assert.ok(getPreviewHtml().includes(motivating.subtitle));
    const roundtripped = app.normalizeState(JSON.parse(JSON.stringify(app.getState())));
    assert.equal(roundtripped.planner.blocks[2].sun.rest, true);
    assert.equal(roundtripped.planner.blocks[5].sun.rest, true);
    assert.equal(roundtripped.planner.restTitle, motivating.title);
    assert.equal(roundtripped.planner.restSubtitle, motivating.subtitle);

    // Shifting startDay keeps Rest aligned with the row data
    undo.setPlannerStartDay(app.getState(), 'sun');
    assert.equal(app.getState().planner.blocks[2].mon.rest, true);

    app.exitRestMode();
    assert.equal(app.isRestMode(), false);
    assert.equal(bar.getAttribute('data-rest-mode'), 'false');
    app.cancelPendingSave();
  }],
  ['Rest copy/paste, quick removal, and clear/undo restore state cleanly', (html) => {
    const { app, undo, button, ensureElement, getPreviewHtml } = createUndoTestContext(html);
    const bar = ensureElement('mobile-view-toggle-bar');
    bar.firstElementChild = createFakeElement();
    const controls = ensureElement('mobile-copy-controls');
    const counter = ensureElement('mobile-copy-selected-count');
    controls.querySelector = selector => selector === '#mobile-copy-selected-count' ? counter : null;

    const state = app.getInitialState();
    state.planner.blocks[0].sat = { topic: 'زیست فصل ۱', tests: '۳۰ تست' };
    state.planner.blocks[1].sat = { topic: 'شیمی فصل ۲', tests: '۲۵ تست' };
    app.setState(state);

    undo.setUserProfile({ id: 'u_counselor', username: 'c1', display_name: 'مشاور', role: 'counselor' });
    app.switchTab('planner');
    assert.equal(app.enterRestMode(), true);
    app.togglePlannerCellRest('sat', 0, false);
    app.togglePlannerCellRest('sat', 1, false);
    app.exitRestMode();

    assert.match(getPreviewHtml(), /colspan="2"[^>]*data-rest-span="2"/);
    app.copySinglePart('sat', 0);
    app.pasteClipboardAt('tue', 0);
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].tue), true, 'Copy/paste preserves Rest');
    app.undoPlannerAction();
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].tue), false, 'Undo reverses pasted Rest');

    // Quick removal restores preserved topic/tests underneath, Mobile Undo restores Rest
    assert.equal(app.removeRestSinglePart('sat', 0), true);
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].sat), false);
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'زیست فصل ۱');
    assert.equal(app.getState().planner.blocks[0].sat.tests, '۳۰ تست');
    assert.equal(button.disabled, false);
    button.dispatchEvent(new Event('click'));
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].sat), true, 'Mobile Undo restores removed Rest');

    // Clear Day clears Rest cells too, and Undo restores them cleanly
    app.clearDay('sat');
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].sat), false);
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[1].sat), false);
    app.undoPlannerAction();
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[0].sat), true);
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[1].sat), true);
    assert.equal(app.getState().planner.blocks[1].sat.topic, 'شیمی فصل ۲');

    app.cancelPendingSave();
  }],
];
