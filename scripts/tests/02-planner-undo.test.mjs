import assert from 'node:assert/strict';
import { createAppTestContext, createFakeElement, createUndoTestContext, noop } from './harness.mjs';

function wirePlannerFields({ makeField, fieldSelectors, sandbox }, cells) {
  const all = [];
  for (const { dayKey, r, topic = '', tests = '' } of cells) {
    for (const [name, val] of [['topic', topic], ['tests', tests]]) {
      const el = makeField({ value: val, highlight: true });
      el.setAttribute('data-row', String(r));
      el.setAttribute('data-day', dayKey);
      el.setAttribute('data-field', name);
      all.push(el);
      fieldSelectors.set(`.planner-input-${name}[data-row="${r}"][data-day="${dayKey}"]`, el);
    }
  }
  sandbox.requestAnimationFrame = noop;
  sandbox.document.querySelectorAll = (sel) => (
    sel === '.planner-input-topic' || sel === '.planner-input-tests'
      ? all.filter((f) => sel.endsWith(f.getAttribute('data-field')))
      : []
  );
  return (dayKey, r, name) => fieldSelectors.get(`.planner-input-${name}[data-row="${r}"][data-day="${dayKey}"]`);
}

function setupMobileCopyBar(ensureElement) {
  const bar = ensureElement('mobile-view-toggle-bar');
  bar.firstElementChild = createFakeElement();
  const controls = ensureElement('mobile-copy-controls');
  const counter = ensureElement('mobile-copy-selected-count');
  const cancelBtn = ensureElement('btn-mobile-cancel-copy');
  const transferBtn = ensureElement('btn-mobile-copy-to-student');
  const transferLabel = ensureElement('mobile-copy-transfer-label');
  const map = {
    '#mobile-copy-selected-count': counter,
    '#btn-mobile-cancel-copy': cancelBtn,
    '#btn-mobile-copy-to-student': transferBtn,
    '#mobile-copy-transfer-label': transferLabel,
  };
  controls.querySelector = (sel) => map[sel] || null;
  return { bar, controls, counter, cancelBtn, transferBtn, transferLabel };
}

export const tests = [
  ['mobile Undo matches focused Ctrl+Z and reaches earlier text fields', (html) => {
    const { undo, button, makeField, edit, emit, sandbox } = createUndoTestContext(html);
    const first = makeField({ value: 'First' });
    const second = makeField({ value: 'Second' });
    first.focus(); edit(first, 'First edit');
    second.focus(); edit(second, 'Second edit');
    first.focus();

    assert.equal(button.disabled, false);
    const pointer = new Event('pointerdown', { cancelable: true });
    button.dispatchEvent(pointer);
    assert.equal(pointer.defaultPrevented, true);

    button.dispatchEvent(new Event('click'));
    assert.equal(first.value, 'First');
    assert.equal(second.value, 'Second edit');
    assert.equal(sandbox.document.activeElement, first);

    button.dispatchEvent(new Event('click'));
    assert.equal(second.value, 'Second');
    assert.equal(button.disabled, true);

    emit('keydown', second, { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    assert.equal(second.value, 'Second edit');
    button.dispatchEvent(new Event('click'));
    assert.equal(second.value, 'Second');

    edit(first, 'Keyboard undo');
    emit('keydown', first, { key: 'z', code: 'KeyZ', metaKey: true });
    assert.equal(first.value, 'First');
    assert.equal(button.disabled, true);
  }],

  ['mobile Undo restores cuts, pastes, highlighting and programmatic clears', (html) => {
    const { undo, button, makeField, edit, emit, sandbox } = createUndoTestContext(html);
    for (const highlight of [false, true]) {
      const field = makeField({ value: 'Original', highlight });
      field.focus();
      edit(field, '', 'deleteByCut');
      button.dispatchEvent(new Event('click'));
      assert.equal(undo.getEditableFieldValue(field), 'Original');

      edit(field, 'Pasted', 'insertFromPaste');
      button.dispatchEvent(new Event('click'));
      assert.equal(undo.getEditableFieldValue(field), 'Original');

      if (highlight) {
        undo.setHighlightSelection(field, 0, 8);
        assert.equal(undo.applyHighlightFromCurrentSelection('add'), true);
        assert.equal(undo.getEditableFieldValue(field), '[[hl]]Original[[/hl]]');
        button.dispatchEvent(new Event('click'));
        assert.equal(undo.getEditableFieldValue(field), 'Original');
        emit('keydown', field, { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
        assert.equal(undo.getEditableFieldValue(field), '[[hl]]Original[[/hl]]');
        undo.setEditableFieldValue(field, '', { recordUndo: true });
      } else {
        undo.recordTextInputUndoCheckpoint(field);
        field.value = '';
        undo.syncTextInputUndoCurrent(field);
      }
      sandbox.document.activeElement = null;
      button.dispatchEvent(new Event('click'));
      assert.equal(undo.getEditableFieldValue(field), highlight ? '[[hl]]Original[[/hl]]' : 'Original');
      assert.equal(sandbox.document.activeElement, null);
    }
  }],

  ['mobile Undo waits for keyboard composition and ignores unavailable fields', (html) => {
    const { undo, button, makeField, edit, emit, sandbox, fields } = createUndoTestContext(html);
    for (const highlight of [false, true]) {
      const field = makeField({ value: 'Before', highlight });
      field.focus();
      edit(field, 'Before edit');
      emit('compositionstart', field);
      assert.equal(button.disabled, true);
      assert.equal(undo.handleMobileUndo(), false);
      edit(field, 'Persian keyboard', 'insertCompositionText', { isComposing: true });
      emit('compositionend', field, { data: 'Persian keyboard' });
      assert.equal(button.disabled, false);
      button.dispatchEvent(new Event('click'));
      assert.equal(undo.getEditableFieldValue(field), 'Before edit');
      fields.delete(field);
    }
    sandbox.document.activeElement = null;
    const field = makeField();
    edit(field, 'Changed');
    for (const prop of ['disabled', 'readOnly']) {
      field[prop] = true;
      assert.equal(undo.getMobileUndoAction(), null);
      field[prop] = false;
    }
    assert.equal(undo.getMobileUndoAction().field, field);
    sandbox.document.body.classList.add('auth-locked');
    assert.equal(undo.handleMobileUndo(), false);
    sandbox.document.body.classList.remove('auth-locked');
    fields.delete(field);
    undo.updateMobileUndoButton();
    assert.equal(button.disabled, true);
  }],

  ['mobile Undo restores whole planner paste and cleared part/day/column scopes without confirmation', (html) => {
    // 1. Whole planner paste + earlier field history
    {
      const { app, undo, button, makeField, edit, sandbox, fieldSelectors } = createUndoTestContext(html);
      const state = app.getInitialState();
      state.planner.blocks[0].sat = { topic: 'Source', tests: 'Source tests' };
      state.planner.blocks[0].sun = { topic: 'Original', tests: 'Original tests' };
      app.setState(state);
      undo.setActiveTab('planner');

      const earlier = makeField({ value: 'Earlier', highlight: true });
      edit(earlier, 'Earlier edit');
      const topic = makeField({ value: 'Old topic', highlight: true });
      const tests = makeField({ value: 'Old tests', highlight: true });
      topic.addEventListener('input', () => { app.getState().planner.blocks[0].sun.topic = undo.getEditableFieldValue(topic); });
      tests.addEventListener('input', () => { app.getState().planner.blocks[0].sun.tests = undo.getEditableFieldValue(tests); });
      edit(topic, 'Original', 'insertFromPaste');
      edit(tests, 'Original tests', 'insertFromPaste');
      fieldSelectors.set('.planner-input-topic[data-row="0"][data-day="sun"]', topic);
      fieldSelectors.set('.planner-input-tests[data-row="0"][data-day="sun"]', tests);
      sandbox.document.activeElement = null;

      app.copySinglePart('sat', 0);
      assert.equal(button.disabled, true);
      app.pasteClipboardAt('sun', 0);
      assert.equal(undo.getMobileUndoAction().type, 'paste');
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[0].sun.topic, 'Original');
      assert.equal(app.getState().planner.blocks[0].sun.tests, 'Original tests');
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[0].sun.tests, 'Old tests');
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[0].sun.topic, 'Old topic');
      button.dispatchEvent(new Event('click'));
      assert.equal(undo.getEditableFieldValue(earlier), 'Earlier');
      assert.equal(button.disabled, true);
    }

    // 2. Single part clear with highlights + empty-clear preservation + invalidation on later edit
    {
      const ctx = createUndoTestContext(html);
      const { app, undo, button, edit, sandbox } = ctx;
      const state = app.getInitialState();
      state.planner.blocks[0].sat = { topic: 'Keep', tests: 'Keep tests' };
      state.planner.blocks[0].sun = { topic: 'Orig topic', tests: 'Orig tests' };
      app.setState(state);
      undo.setActiveTab('planner');
      const getField = wirePlannerFields(ctx, [{ dayKey: 'sun', r: 0, topic: 'Orig topic', tests: 'Orig tests' }]);
      const topic = getField('sun', 0, 'topic');
      const tests = getField('sun', 0, 'tests');
      undo.bindPlannerEditorEvents();

      edit(topic, '<mark class="marker-hl">Updated topic</mark>', 'insertFromPaste');
      edit(tests, '<mark class="marker-hl">Updated tests</mark>', 'insertFromPaste');
      tests.focus();
      app.clearSinglePart('sun', 0);
      assert.equal(app.getState().planner.blocks[0].sun.topic, '');
      assert.equal(undo.getMobileUndoAction().type, 'clear');
      assert.equal(app.getLastPastedUndoAction(), null);
      app.clearSinglePart('sun', 0); // clearing already-empty part keeps pending Undo
      assert.equal(undo.getMobileUndoAction().type, 'clear');

      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[0].sun.topic, '[[hl]]Updated topic[[/hl]]');
      assert.equal(app.getState().planner.blocks[0].sun.tests, '[[hl]]Updated tests[[/hl]]');
      assert.equal(app.getState().planner.blocks[0].sat.topic, 'Keep');
      assert.equal(sandbox.document.activeElement, tests);

      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[0].sun.tests, 'Orig tests');
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[0].sun.topic, 'Orig topic');

      app.clearSinglePart('sun', 0);
      edit(topic, 'After clear');
      assert.equal(app.getLastPlannerUndoAction(), null);
    }

    // 3. Day and column clears run immediately without confirm modal & restore in 1 step
    for (const scope of ['day', 'column']) {
      const ctx = createUndoTestContext(html);
      const { app, undo, button, edit, sandbox } = ctx;
      const state = app.getInitialState();
      state.planner.rowCount = 3;
      state.planner.dayCount = 10;
      state.planner.hasNightRoutine = true;
      const cells = [
        { dayKey: 'sat', r: 0, topic: 'Keep', tests: 'Keep' },
        { dayKey: 'sun', r: 2, topic: 'Old topic', tests: 'Old tests' },
        { dayKey: scope === 'day' ? 'sun' : 'sat', r: scope === 'day' ? 0 : 2, topic: 'Topic only', tests: '' },
        { dayKey: scope === 'day' ? 'sun' : 'sat_2', r: scope === 'day' ? 1 : 2, topic: '', tests: 'Tests only' },
      ];
      for (const c of cells) state.planner.blocks[c.r][c.dayKey] = { topic: c.topic, tests: c.tests };
      app.setState(state);
      undo.setActiveTab('planner');
      const getField = wirePlannerFields(ctx, cells);
      let modalShown = false;
      sandbox.document.createElement = () => { modalShown = true; return createFakeElement(); };
      undo.bindPlannerEditorEvents();

      edit(getField('sun', 2, 'topic'), '<mark class="marker-hl">New topic</mark>', 'insertFromPaste');
      edit(getField('sun', 2, 'tests'), '<mark class="marker-hl">New tests</mark>', 'insertFromPaste');
      sandbox.document.activeElement = null;
      const clear = () => (scope === 'day' ? app.clearDay('sun') : app.clearPartColumn(2));
      clear();

      assert.equal(modalShown, false, `${scope} clear must not open a confirmation modal`);
      assert.equal(app.getLastPlannerUndoAction().cells.length, 3);
      assert.match(undo.renderPlannerClipboardBarHtml(), /۳ پارت پاک‌سازی شد/);
      const ts = app.getLastPlannerUndoAction().timestamp;
      clear();
      assert.equal(app.getLastPlannerUndoAction().timestamp, ts, 'Empty clear preserves pending Undo');

      button.dispatchEvent(new Event('click'));
      assert.equal(sandbox.document.activeElement, null);
      assert.equal(app.getState().planner.blocks[2].sun.topic, '[[hl]]New topic[[/hl]]');
      assert.equal(app.getState().planner.blocks[2].sun.tests, '[[hl]]New tests[[/hl]]');
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[2].sun.tests, 'Old tests');
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[2].sun.topic, 'Old topic');
      assert.equal(button.disabled, true);
    }
  }],

  ['desktop Undo bar, mobile copy controls, and clearing during copy mode stay synchronized', (html) => {
    // 1. Clearing a day while copying exits copy mode and exposes Undo
    {
      const { app, undo, button, sandbox, ensureElement } = createUndoTestContext(html);
      const { bar } = setupMobileCopyBar(ensureElement);
      let modalShown = false;
      sandbox.document.createElement = () => { modalShown = true; return createFakeElement(); };
      const state = app.getInitialState();
      state.planner.blocks[0].sat = { topic: 'Topic', tests: 'Tests' };
      app.setState(state);
      undo.setActiveTab('planner');

      app.toggleDaySelection('sat');
      assert.equal(bar.getAttribute('data-copy-mode'), 'true');
      assert.equal(button.disabled, true);
      app.clearDay('sat');
      assert.equal(modalShown, false);
      assert.equal(app.isCopyMode(), false);
      assert.equal(bar.getAttribute('data-copy-mode'), 'false');
      assert.equal(button.disabled, false);
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[0].sat.topic, 'Topic');
    }

    // 2. Desktop Undo bar restores, dismisses without restoring, and clears on setState
    {
      const { app, undo, sandbox, ensureElement } = createUndoTestContext(html);
      sandbox.innerWidth = 1280;
      sandbox.requestAnimationFrame = noop;
      const container = ensureElement('planner-clipboard-bar-container');
      const buttons = new Map();
      Object.defineProperty(container, 'innerHTML', {
        get: () => container._html || '',
        set: (markup) => {
          container._html = markup;
          buttons.clear();
          for (const m of markup.matchAll(/<button\b[^>]*\bid="([^"]+)"/g)) buttons.set(`#${m[1]}`, createFakeElement(m[1]));
        },
      });
      container.querySelector = (sel) => buttons.get(sel) || null;
      const state = app.getInitialState();
      state.planner.blocks[0].sat = { topic: '[[hl]]Topic[[/hl]]', tests: 'Tests' };
      state.planner.blocks[1].sun = { topic: '', tests: 'Tests only' };
      app.setState(state);
      undo.setActiveTab('planner');

      app.clearSinglePart('sat', 0);
      assert.match(container.innerHTML, /hidden lg:flex/);
      assert.match(container.innerHTML, /۱ پارت پاک‌سازی شد/);
      buttons.get('#btn-clipboard-undo').dispatchEvent(new Event('click', { cancelable: true }));
      assert.equal(app.getState().planner.blocks[0].sat.topic, '[[hl]]Topic[[/hl]]');
      assert.equal(container.innerHTML, '');

      app.clearSinglePart('sun', 1);
      buttons.get('#btn-dismiss-undo-bar').dispatchEvent(new Event('click', { cancelable: true }));
      assert.equal(app.getState().planner.blocks[1].sun.tests, '');
      assert.equal(app.getLastPlannerUndoAction(), null);

      app.clearSinglePart('sat', 0);
      app.setState(app.getInitialState());
      assert.equal(app.getLastPlannerUndoAction(), null);
    }
  }],

  ['planner bidi ArrowLeft/ArrowRight navigation, truncateHighlightedText(raw, 0), and copy-mode blur', (html) => {
    const { app, undo, sandbox, ensureElement } = createUndoTestContext(html);
    app.setState(app.getInitialState());

    // 1. truncateHighlightedText(raw, 0) & partial slice
    assert.equal(undo.truncateHighlightedText('[[hl]]hello[[/hl]]', 0), '');
    assert.equal(undo.truncateHighlightedText('hello', 0), '');
    assert.equal(undo.truncateHighlightedText('[[hl]]hello[[/hl]]', 2), '[[hl]]he[[/hl]]');

    // 2. Bidi-aware ArrowLeft / ArrowRight on LTR numeric vs RTL Persian cells
    const tableContainer = ensureElement('planner-editor-table-scroll');
    const makeCell = (day, row, field, text) => {
      const el = createFakeElement();
      el.setAttribute('data-day', day);
      el.setAttribute('data-row', String(row));
      el.setAttribute('data-highlightable', 'true');
      el.setAttribute('contenteditable', 'true');
      el.className = field === 'tests' ? 'planner-input-tests' : 'planner-input-topic';
      el.childNodes = [{ nodeType: 3, nodeValue: text }];
      el.contains = (node) => node === el || el.childNodes.includes(node);
      el.closest = (sel) => (sel === `.${el.className}` ? el : null);
      el.focus = () => { sandbox.document.activeElement = el; };
      el.scrollIntoView = noop;
      return el;
    };
    const numCell = makeCell('sat', 1, 'tests', '۳۰');
    const rtlCell = makeCell('sat', 1, 'topic', 'فیزیک');
    const neighbors = new Map([
      ['.planner-input-tests[data-day="sat"][data-row="2"]', makeCell('sat', 2, 'tests', '')],
      ['.planner-input-tests[data-day="sat"][data-row="0"]', makeCell('sat', 0, 'tests', '')],
      ['.planner-input-topic[data-day="sat"][data-row="2"]', makeCell('sat', 2, 'topic', '')],
      ['.planner-input-topic[data-day="sat"][data-row="0"]', makeCell('sat', 0, 'topic', '')],
    ]);
    tableContainer.querySelector = (sel) => neighbors.get(sel) || null;
    tableContainer.querySelectorAll = () => [];
    const editorPanel = sandbox.document.getElementById('editor-content-panel');
    editorPanel.querySelector = (sel) => (sel === '#planner-editor-table-container' ? tableContainer : null);
    editorPanel.querySelectorAll = () => [];

    let caretOffset = 0;
    const slicedFrag = () => ({ childNodes: [{ nodeType: 3, nodeValue: sandbox.document.activeElement.childNodes[0].nodeValue.slice(0, caretOffset) }] });
    sandbox.window.getSelection = () => ({
      rangeCount: 1,
      getRangeAt: () => ({
        startContainer: sandbox.document.activeElement.childNodes[0], startOffset: caretOffset,
        endContainer: sandbox.document.activeElement.childNodes[0], endOffset: caretOffset,
        collapsed: true,
        cloneRange: () => ({ selectNodeContents: noop, setEnd: noop, cloneContents: slicedFrag }),
      }),
      removeAllRanges: noop, addRange: noop,
    });
    sandbox.document.createRange = () => ({ selectNodeContents: noop, setStart: noop, setEnd: noop, collapse: noop, cloneContents: slicedFrag });
    const origCreateEl = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const d = origCreateEl(tag);
      d.childNodes = [];
      d.appendChild = (frag) => { d.childNodes = frag.childNodes || []; };
      return d;
    };

    const card = createFakeElement();
    card.closest = (sel) => (sel.includes('.planner-editor-card') ? card : null);
    let blurCount = 0;
    const focusedInput = createFakeElement();
    focusedInput.closest = (sel) => (sel.includes('.planner-input-topic') ? focusedInput : null);
    focusedInput.blur = () => { blurCount += 1; sandbox.document.activeElement = null; };
    tableContainer.contains = (el) => el === focusedInput || el === card;

    undo.bindPlannerEditorEvents();

    const pressArrow = (target, key, offset) => {
      sandbox.document.activeElement = target;
      caretOffset = offset;
      const ev = new Event('keydown', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'target', { value: target });
      Object.defineProperty(ev, 'key', { value: key });
      tableContainer.dispatchEvent(ev);
      return ev;
    };
    // LTR numeric "۳۰" vs RTL Persian "فیزیک"
    assert.deepEqual(
      [pressArrow(numCell, 'ArrowLeft', 2).defaultPrevented, pressArrow(numCell, 'ArrowLeft', 0).defaultPrevented,
       pressArrow(numCell, 'ArrowRight', 0).defaultPrevented, pressArrow(numCell, 'ArrowRight', 2).defaultPrevented],
      [false, true, false, true]
    );
    assert.deepEqual(
      [pressArrow(rtlCell, 'ArrowLeft', 5).defaultPrevented, pressArrow(rtlCell, 'ArrowLeft', 0).defaultPrevented,
       pressArrow(rtlCell, 'ArrowRight', 0).defaultPrevented, pressArrow(rtlCell, 'ArrowRight', 5).defaultPrevented],
      [true, false, true, false]
    );

    // 3. Entering copy mode blurs focused planner input
    sandbox.document.activeElement = focusedInput;
    app.copySinglePart('sat', 0);
    assert.equal(blurCount, 1);
    app.resetPlannerCopying();
  }],

  ['cross-student planner copy preserves highlights & rest parts, handles edge paste, new-student, refresh & logout isolation', async (html) => {
    const ctx = createAppTestContext({ html, innerWidth: 1280, exposeUndoForTest: true, exposeCloudSyncForTest: true });
    const { app, sandbox, ensureElement } = ctx;
    const undo = sandbox.undoTest;
    const sync = sandbox.cloudSyncTest;

    const modal = ensureElement('students-manager-modal');
    modal.classList.add('hidden');
    const banner = ensureElement('students-modal-copy-banner');
    banner.classList.add('hidden');
    const bannerText = ensureElement('students-modal-copy-banner-text');
    const { bar: mobileBar, counter: mobileCounter, transferLabel } = setupMobileCopyBar(ensureElement);

    const stateA = app.getInitialState();
    stateA.student.fullName = 'علی محمدی';
    stateA.planner.rowCount = 6;
    stateA.planner.restTitle = 'استراحت علی';
    stateA.planner.blocks[0].sat = { topic: '[[hl]]فیزیک فصل ۱[[/hl]]', tests: '۳۰ تست' };
    stateA.planner.blocks[1].sat = { topic: 'متن مخفی علی', tests: '۱۰ تست', rest: true };
    stateA.planner.blocks[3].sat = { topic: 'ریاضی پارت ۴', tests: '۴۰ تست' };
    stateA.planner.blocks[0].mon = { topic: 'شیمی دوشنبه', tests: '۲۵ تست' };

    const stateB = app.getInitialState();
    stateB.student.fullName = 'رضا کریمی';
    stateB.planner.rowCount = 4;
    stateB.planner.restTitle = 'استراحت رضا';
    stateB.planner.blocks[1].sun = { topic: 'ادبیات قبلی', tests: '۲۰ تست' };
    stateB.planner.blocks[2].sun = { topic: 'عربی قبلی', tests: '۱۵ تست' };

    const dbRows = new Map([
      ['stu-a', { id: 'stu-a', counselor_id: 'c1', full_name: 'علی محمدی', plan_data: structuredClone(stateA), updated_at: '2026-12-20T08:00:00.000Z' }],
      ['stu-b', { id: 'stu-b', counselor_id: 'c1', full_name: 'رضا کریمی', plan_data: structuredClone(stateB), updated_at: '2026-12-20T09:00:00.000Z' }],
    ]);
    sync.setMockClient({
      from: () => {
        const filters = {};
        let op = 'select';
        let payload = null;
        const b = {
          select: () => b,
          order: () => Promise.resolve({ data: Array.from(dbRows.values()), error: null }),
          insert: (p) => { op = 'insert'; payload = p; return b; },
          update: (p) => { op = 'update'; payload = p; return b; },
          eq: (k, v) => { filters[k] = v; return b; },
          maybeSingle: async () => ({ data: dbRows.get(filters.id) || null, error: null }),
          single: async () => {
            if (op === 'insert') {
              const row = { id: 'stu-new', counselor_id: 'c1', ...payload, updated_at: '2026-12-20T10:00:00.000Z' };
              dbRows.set(row.id, row);
              return { data: structuredClone(row), error: null };
            }
            const row = dbRows.get(filters.id) || null;
            return { data: row ? structuredClone(row) : null, error: row ? null : new Error('not found') };
          },
        };
        return b;
      },
    });
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'c1' } });
    sync.setUserProfile({ id: 'c1', username: 'c1', display_name: 'مشاور ۱', role: 'counselor' });
    sync.setStudentsListCache(Array.from(dbRows.values()));

    // 1. Copy normal + rest part from Student A, re-open A (stays local copy), then open Student B (Paste-Only Mode)
    app.setState(stateA);
    sync.setActiveStudentTracking('stu-a', 'c1', 'علی محمدی', '2026-12-20T08:00:00.000Z');
    app.switchTab('planner');
    app.copySinglePart('sat', 0);
    app.togglePartSelection('sat', 1, false);
    sync.openStudentsModal();
    assert.equal(banner.classList.contains('hidden'), false);
    assert.equal(bannerText.textContent, '۲ پارت آماده جای‌گذاری');

    assert.equal(await sync.openStudentById('stu-a', { silent: true }), true);
    assert.equal(app.isCrossStudentPasteMode(), false);

    assert.equal(await sync.openStudentById('stu-b', { silent: true }), true);
    assert.equal(undo.getActiveTab(), 'planner');
    assert.equal(app.isCrossStudentPasteMode(), true);
    assert.equal(mobileBar.getAttribute('data-cross-paste'), 'true');
    assert.equal(mobileCounter.textContent, '۲ پارت آماده');
    assert.equal(transferLabel.textContent, 'تغییر دانش‌آموز');

    // Persisted clipboard strips hidden pre-rest text
    const stored = JSON.parse(sandbox.sessionStorage.getItem('forootan_kia_planner_clipboard_c1'));
    assert.equal(stored.items[1].rest, true);
    assert.equal(stored.items[1].topic, '');

    // Survives grid resize & tab switch, pastes onto Student B keeping B's rest message, Undo restores B
    app.getState().planner.rowCount = 5;
    undo.renderPlannerEditorHtml();
    app.switchTab('student');
    assert.equal(app.isCopyMode(), false);
    app.switchTab('planner');
    assert.equal(app.isCopyMode(), true);

    app.pasteClipboardAt('sun', 1);
    assert.equal(app.isCrossStudentPasteMode(), false);
    assert.equal(app.getState().planner.blocks[1].sun.topic, '[[hl]]فیزیک فصل ۱[[/hl]]');
    assert.equal(app.getState().planner.blocks[2].sun.rest, true);
    assert.equal(app.getState().planner.restTitle, 'استراحت رضا');

    assert.equal(app.undoPlannerAction(), true);
    assert.equal(app.getState().planner.blocks[1].sun.topic, 'ادبیات قبلی');
    assert.equal(Boolean(app.getState().planner.blocks[2].sun.rest), false);

    // 2. Diagonal selection -> new student creation -> zero-fit edge paste keeps clipboard -> partial paste clears it
    await sync.openStudentById('stu-a', { silent: true });
    app.copySinglePart('sat', 3);
    app.togglePartSelection('mon', 0, false);
    assert.ok(await sync.createNewCloudStudent({ fromCurrentState: false }));
    assert.equal(undo.getActiveTab(), 'student');
    assert.equal(app.isCrossStudentPasteMode(), true);
    app.switchTab('planner');
    app.getState().planner.rowCount = 3;
    app.pasteClipboardAt('fri', 2); // zero-fit preserves clipboard
    assert.equal(app.isCrossStudentPasteMode(), true);
    app.pasteClipboardAt('sat', 0); // partial fit writes mon:0 and clears clipboard
    assert.equal(app.getState().planner.blocks[0].mon.topic, 'شیمی دوشنبه');
    assert.equal(app.isCrossStudentPasteMode(), false);

    // 3. Session refresh restores clipboard & logout clears it
    app.copySinglePart('mon', 0);
    app.snapshotSelectionForCrossStudentPaste();
    app.switchTab('cover');
    await sync.loadWorkspaceForCurrentUser();
    assert.equal(undo.getActiveTab(), 'planner');
    assert.equal(app.isCrossStudentPasteMode(), true);

    sync.resetWorkspaceOnSignOut();
    assert.equal(app.isCrossStudentPasteMode(), false);
    assert.equal(sandbox.sessionStorage.getItem('forootan_kia_planner_clipboard_c1'), null);
  }],
];
