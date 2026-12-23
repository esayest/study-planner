import assert from 'node:assert/strict';
import { createFakeElement, createUndoTestContext, noop } from './harness.mjs';

export const tests = [
  ['mobile Undo matches focused Ctrl+Z and reaches earlier text fields', (html) => {
    const { undo, button, makeField, edit, emit, sandbox } = createUndoTestContext(html);
    const first = makeField({ value: 'First' });
    const second = makeField({ value: 'Second' });
    first.focus();
    edit(first, 'First edit');
    second.focus();
    edit(second, 'Second edit');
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
    assert.equal(sandbox.document.activeElement, first);
    assert.equal(button.disabled, true);
    emit('keydown', second, { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    assert.equal(second.value, 'Second edit');
    assert.equal(button.disabled, false);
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
      assert.equal(button.disabled, false);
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
    for (const property of ['disabled', 'readOnly']) {
      field[property] = true;
      assert.equal(undo.getMobileUndoAction(), null);
      field[property] = false;
    }
    assert.equal(undo.getMobileUndoAction().field, field);
    sandbox.document.body.classList.add('auth-locked');
    assert.equal(undo.handleMobileUndo(), false);
    sandbox.document.body.classList.remove('auth-locked');
    fields.delete(field);
    undo.updateMobileUndoButton();
    assert.equal(button.disabled, true);
  }],
  ['mobile Undo restores a whole planner paste and retains earlier field history', (html) => {
    const { app, undo, button, makeField, edit, sandbox, fieldSelectors } = createUndoTestContext(html);
    const state = app.getInitialState();
    state.planner.blocks[0].sat = { topic: 'Source', tests: 'Source tests' };
    state.planner.blocks[0].sun = { topic: 'Original', tests: 'Original tests' };
    app.setState(state);
    undo.setActiveTab('planner');
    const field = makeField({ value: 'Earlier', highlight: true });
    edit(field, 'Earlier edit');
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
    assert.equal(button.disabled, false);
    assert.equal(undo.getMobileUndoAction().type, 'paste');
    button.dispatchEvent(new Event('click'));
    assert.equal(app.getState().planner.blocks[0].sun.topic, 'Original');
    assert.equal(app.getState().planner.blocks[0].sun.tests, 'Original tests');
    assert.equal(button.disabled, false);
    button.dispatchEvent(new Event('click'));
    assert.equal(app.getState().planner.blocks[0].sun.tests, 'Old tests');
    button.dispatchEvent(new Event('click'));
    assert.equal(app.getState().planner.blocks[0].sun.topic, 'Old topic');
    button.dispatchEvent(new Event('click'));
    assert.equal(undo.getEditableFieldValue(field), 'Earlier');
    assert.equal(button.disabled, true);
    app.cancelPendingSave();
  }],
  ['mobile Undo restores a cleared planner part together, including highlights and earlier edits', (html) => {
    const { app, undo, button, makeField, edit, sandbox, fieldSelectors } = createUndoTestContext(html);
    const state = app.getInitialState();
    state.planner.blocks[0].sat = { topic: 'Unchanged topic', tests: 'Unchanged tests' };
    state.planner.blocks[0].sun = { topic: 'Original topic', tests: 'Original tests' };
    app.setState(state);
    undo.setActiveTab('planner');
    const topic = makeField({ value: 'Original topic', highlight: true });
    const tests = makeField({ value: 'Original tests', highlight: true });
    for (const [field, name] of [[topic, 'topic'], [tests, 'tests']]) {
      field.setAttribute('data-row', '0');
      field.setAttribute('data-day', 'sun');
      field.setAttribute('data-field', name);
      fieldSelectors.set(`.planner-input-${name}[data-row="0"][data-day="sun"]`, field);
    }
    sandbox.requestAnimationFrame = noop;
    sandbox.document.querySelectorAll = selector => {
      if (selector === '.planner-input-topic') return [topic];
      if (selector === '.planner-input-tests') return [tests];
      return [];
    };
    undo.bindPlannerEditorEvents();
    edit(topic, '<mark class="marker-hl">Updated topic</mark>', 'insertFromPaste');
    edit(tests, '<mark class="marker-hl">Updated tests</mark>', 'insertFromPaste');
    tests.focus();
    app.clearSinglePart('sun', 0);
    assert.equal(app.getState().planner.blocks[0].sun.topic, '');
    assert.equal(app.getState().planner.blocks[0].sun.tests, '');
    assert.equal(undo.getEditableFieldValue(topic), '');
    assert.equal(undo.getEditableFieldValue(tests), '');
    assert.equal(button.disabled, false);
    assert.equal(undo.getMobileUndoAction().type, 'clear');
    assert.equal(app.getLastPastedUndoAction(), null);
    app.clearSinglePart('sun', 0);
    assert.equal(undo.getMobileUndoAction().type, 'clear', 'Clearing an empty part must keep the previous Undo');
    button.dispatchEvent(new Event('click'));
    assert.equal(app.getState().planner.blocks[0].sun.topic, '[[hl]]Updated topic[[/hl]]');
    assert.equal(app.getState().planner.blocks[0].sun.tests, '[[hl]]Updated tests[[/hl]]');
    assert.equal(undo.getEditableFieldValue(topic), '[[hl]]Updated topic[[/hl]]');
    assert.equal(undo.getEditableFieldValue(tests), '[[hl]]Updated tests[[/hl]]');
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'Unchanged topic');
    assert.equal(app.getState().planner.blocks[0].sat.tests, 'Unchanged tests');
    assert.equal(app.getLastPlannerUndoAction(), null);
    assert.equal(sandbox.document.activeElement, tests);
    button.dispatchEvent(new Event('click'));
    assert.equal(app.getState().planner.blocks[0].sun.tests, 'Original tests');
    button.dispatchEvent(new Event('click'));
    assert.equal(app.getState().planner.blocks[0].sun.topic, 'Original topic');
    assert.equal(button.disabled, true);
    app.clearSinglePart('sun', 0);
    edit(topic, 'New content after clear');
    assert.equal(app.getLastPlannerUndoAction(), null, 'A later edit must invalidate the grouped restore');
    app.cancelPendingSave();
  }],
  ['mobile Undo restores day and whole-column clears in one step without confirmation', (html) => {
    for (const scope of ['day', 'column']) {
      const { app, undo, button, makeField, edit, sandbox, fieldSelectors } = createUndoTestContext(html);
      const state = app.getInitialState();
      state.planner.rowCount = 3;
      state.planner.dayCount = 10;
      state.planner.hasNightRoutine = true;
      const cells = [
        { dayKey: 'sat', r: 0, topic: 'Unchanged topic', tests: 'Unchanged tests' },
        { dayKey: 'sun', r: 2, topic: 'Old topic', tests: 'Old tests' },
        { dayKey: scope === 'day' ? 'sun' : 'sat', r: scope === 'day' ? 0 : 2, topic: 'Topic only', tests: '' },
        { dayKey: scope === 'day' ? 'sun' : 'sat_2', r: scope === 'day' ? 1 : 2, topic: '', tests: 'Tests only' },
      ];
      for (const cell of cells) state.planner.blocks[cell.r][cell.dayKey] = { topic: cell.topic, tests: cell.tests };
      app.setState(state);
      undo.setActiveTab('planner');
      const plannerFields = [];
      const expectedCells = new Map();
      for (const cell of cells) {
        expectedCells.set(`${cell.dayKey}:${cell.r}`, { topic: cell.topic, tests: cell.tests });
        for (const name of ['topic', 'tests']) {
          const field = makeField({ value: cell[name], highlight: true });
          field.setAttribute('data-row', String(cell.r));
          field.setAttribute('data-day', cell.dayKey);
          field.setAttribute('data-field', name);
          plannerFields.push(field);
          fieldSelectors.set(`.planner-input-${name}[data-row="${cell.r}"][data-day="${cell.dayKey}"]`, field);
        }
      }
      sandbox.requestAnimationFrame = noop;
      sandbox.document.querySelectorAll = selector => {
        if (selector === '.planner-input-topic' || selector === '.planner-input-tests') {
          return plannerFields.filter(field => selector.endsWith(field.getAttribute('data-field')));
        }
        return [];
      };
      let modalShown = false;
      sandbox.document.createElement = () => {
        modalShown = true;
        return createFakeElement();
      };
      undo.bindPlannerEditorEvents();
      const topic = fieldSelectors.get('.planner-input-topic[data-row="2"][data-day="sun"]');
      const tests = fieldSelectors.get('.planner-input-tests[data-row="2"][data-day="sun"]');
      edit(topic, '<mark class="marker-hl">Updated topic</mark>', 'insertFromPaste');
      edit(tests, '<mark class="marker-hl">Updated tests</mark>', 'insertFromPaste');
      expectedCells.set('sun:2', { topic: '[[hl]]Updated topic[[/hl]]', tests: '[[hl]]Updated tests[[/hl]]' });
      const clear = () => scope === 'day' ? app.clearDay('sun') : app.clearPartColumn(2);
      sandbox.document.activeElement = null;
      clear();
      assert.equal(modalShown, false, `${scope} clear must not open a confirmation modal`);
      assert.equal(button.disabled, false, `${scope} clear must enable mobile Undo`);
      assert.equal(undo.getMobileUndoAction().type, 'clear');
      assert.equal(app.getLastPlannerUndoAction().cells.length, 3);
      assert.match(undo.renderPlannerClipboardBarHtml(), /۳ پارت پاک‌سازی شد/);
      for (const cell of cells.slice(1)) {
        assert.equal(app.getState().planner.blocks[cell.r][cell.dayKey].topic, '');
        assert.equal(app.getState().planner.blocks[cell.r][cell.dayKey].tests, '');
        for (const name of ['topic', 'tests']) {
          assert.equal(undo.getEditableFieldValue(fieldSelectors.get(`.planner-input-${name}[data-row="${cell.r}"][data-day="${cell.dayKey}"]`)), '');
        }
      }
      const pendingAction = app.getLastPlannerUndoAction();
      clear();
      assert.equal(app.getLastPlannerUndoAction().timestamp, pendingAction.timestamp, 'Clearing an empty scope must preserve Undo');
      button.dispatchEvent(new Event('click'));
      assert.equal(sandbox.document.activeElement, null, 'Mobile Undo must not open the keyboard');
      assert.equal(app.getLastPlannerUndoAction(), null);
      for (const cell of cells) {
        const expected = expectedCells.get(`${cell.dayKey}:${cell.r}`);
        assert.deepEqual({ ...app.getState().planner.blocks[cell.r][cell.dayKey] }, expected);
        for (const name of ['topic', 'tests']) {
          assert.equal(undo.getEditableFieldValue(fieldSelectors.get(`.planner-input-${name}[data-row="${cell.r}"][data-day="${cell.dayKey}"]`)), expected[name]);
        }
      }
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[2].sun.tests, 'Old tests');
      button.dispatchEvent(new Event('click'));
      assert.equal(app.getState().planner.blocks[2].sun.topic, 'Old topic');
      assert.equal(button.disabled, true);
      app.cancelPendingSave();
    }
  }],
  ['clearing a day while copying returns mobile controls to Undo and preserves the cleared action', (html) => {
    const { app, undo, button, sandbox, ensureElement } = createUndoTestContext(html);
    const bar = ensureElement('mobile-view-toggle-bar');
    bar.firstElementChild = createFakeElement();
    const controls = ensureElement('mobile-copy-controls');
    const counter = ensureElement('mobile-copy-selected-count');
    controls.querySelector = selector => selector === '#mobile-copy-selected-count' ? counter : null;
    let modalShown = false;
    sandbox.document.createElement = () => {
      modalShown = true;
      return createFakeElement();
    };
    const state = app.getInitialState();
    state.planner.blocks[0].sat = { topic: 'Topic', tests: 'Tests' };
    state.planner.blocks[1].sat = { topic: 'Another topic', tests: '' };
    app.setState(state);
    undo.setActiveTab('planner');
    app.toggleDaySelection('sat');
    assert.equal(bar.getAttribute('data-copy-mode'), 'true');
    assert.equal(button.disabled, true);
    app.clearDay('sat');
    assert.equal(modalShown, false);
    assert.equal(app.isCopyMode(), false);
    assert.equal(app.isMultiSelectMode(), false);
    assert.equal(app.getSelectedParts().length, 0);
    assert.equal(bar.getAttribute('data-copy-mode'), 'false');
    assert.equal(button.disabled, false);
    button.dispatchEvent(new Event('click'));
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'Topic');
    assert.equal(app.getState().planner.blocks[0].sat.tests, 'Tests');
    assert.equal(app.getState().planner.blocks[1].sat.topic, 'Another topic');
    app.cancelPendingSave();
  }],
  ['desktop planner clear uses the existing Undo bar and dismisses without restoring', (html) => {
    const { app, undo, sandbox, ensureElement } = createUndoTestContext(html);
    sandbox.innerWidth = 1280;
    sandbox.requestAnimationFrame = noop;
    const container = ensureElement('planner-clipboard-bar-container');
    const buttons = new Map();
    Object.defineProperty(container, 'innerHTML', {
      get: () => container.markup || '',
      set: markup => {
        container.markup = markup;
        buttons.clear();
        for (const match of markup.matchAll(/<button\b[^>]*\bid="([^"]+)"/g)) {
          buttons.set('#' + match[1], createFakeElement(match[1]));
        }
      },
    });
    container.querySelector = selector => buttons.get(selector) || null;
    const state = app.getInitialState();
    state.planner.blocks[0].sat = { topic: '[[hl]]Topic[[/hl]]', tests: 'Tests' };
    state.planner.blocks[1].sun = { topic: '', tests: 'Tests only' };
    app.setState(state);
    undo.setActiveTab('planner');
    app.clearSinglePart('sat', 0);
    assert.match(container.innerHTML, /hidden lg:flex/);
    assert.match(container.innerHTML, /۱ پارت پاک‌سازی شد/);
    assert.match(container.innerHTML, /بازگردانی محتوای پاک‌شده/);
    buttons.get('#btn-clipboard-undo').dispatchEvent(new Event('click', { cancelable: true }));
    assert.equal(app.getState().planner.blocks[0].sat.topic, '[[hl]]Topic[[/hl]]');
    assert.equal(app.getState().planner.blocks[0].sat.tests, 'Tests');
    assert.equal(container.innerHTML, '');
    app.clearSinglePart('sun', 1);
    buttons.get('#btn-dismiss-undo-bar').dispatchEvent(new Event('click', { cancelable: true }));
    assert.equal(app.getState().planner.blocks[1].sun.tests, '');
    assert.equal(container.innerHTML, '');
    assert.equal(app.getLastPlannerUndoAction(), null);
    app.clearSinglePart('sat', 0);
    app.setState(app.getInitialState());
    assert.equal(app.getLastPlannerUndoAction(), null, 'Opening another plan must clear the undo action');
    app.cancelPendingSave();
  }],
  ['mobile copy controls track selections, cancel and preserve desktop bars', (html) => {
    const { app, undo, sandbox, ensureElement } = createUndoTestContext(html);
    const bar = ensureElement('mobile-view-toggle-bar');
    const actions = createFakeElement();
    const controls = ensureElement('mobile-copy-controls');
    const counter = ensureElement('mobile-copy-selected-count');
    const cancelButton = ensureElement('btn-mobile-cancel-copy');
    const childElements = new Map([
      ['#mobile-copy-selected-count', counter],
      ['#btn-mobile-cancel-copy', cancelButton],
    ]);
    controls.querySelector = selector => childElements.get(selector) || null;
    bar.firstElementChild = actions;
    let mounted = false;
    const getElement = sandbox.document.getElementById;
    sandbox.document.getElementById = id => id === 'mobile-copy-controls' && !mounted ? null : getElement(id);
    sandbox.document.createElement = () => controls;
    actions.appendChild = el => { assert.equal(el, controls); mounted = true; };
    app.setState(app.getInitialState());
    undo.setActiveTab('planner');
    app.copySinglePart('sat', 0);
    assert.equal(bar.getAttribute('data-copy-mode'), 'true');
    assert.equal(counter.textContent, '۱ پارت انتخاب شده');
    assert.match(undo.renderPlannerClipboardBarHtml(), /hidden lg:flex/);
    app.togglePartSelection('sun', 0, false);
    assert.equal(counter.textContent, '۲ پارت انتخاب شده');
    sandbox.document.body.classList.add('keyboard-open');
    const pointer = new Event('pointerdown', { cancelable: true });
    cancelButton.dispatchEvent(pointer);
    assert.equal(pointer.defaultPrevented, false);
    cancelButton.dispatchEvent(new Event('click'));
    assert.equal(app.isCopyMode(), false);
    assert.equal(app.getSelectedParts().length, 0);
    assert.equal(bar.getAttribute('data-copy-mode'), 'false');
    app.copySinglePart('sat', 0);
    app.pasteClipboardAt('sun', 0);
    assert.equal(bar.getAttribute('data-copy-mode'), 'false');
    assert.match(undo.renderPlannerClipboardBarHtml(), /hidden lg:flex/);
    app.cancelPendingSave();
  }],
  ['planner ArrowLeft/ArrowRight respects plaintext LTR direction for numeric cells and RTL for Persian cells', (html) => {
    const { app, undo, sandbox, ensureElement } = createUndoTestContext(html);
    app.setState(app.getInitialState());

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
      el.closest = (sel) => (sel === (field === 'tests' ? '.planner-input-tests' : '.planner-input-topic') ? el : null);
      el.focus = () => { sandbox.document.activeElement = el; };
      el.scrollIntoView = () => {};
      return el;
    };

    const numCell = makeCell('sat', 1, 'tests', '۳۰');
    const rtlCell = makeCell('sat', 1, 'topic', 'فیزیک');
    const nextTests = makeCell('sat', 2, 'tests', '');
    const prevTests = makeCell('sat', 0, 'tests', '');
    const nextTopic = makeCell('sat', 2, 'topic', '');
    const prevTopic = makeCell('sat', 0, 'topic', '');

    const cellMap = new Map([
      ['.planner-input-tests[data-day="sat"][data-row="2"]', nextTests],
      ['.planner-input-tests[data-day="sat"][data-row="0"]', prevTests],
      ['.planner-input-topic[data-day="sat"][data-row="2"]', nextTopic],
      ['.planner-input-topic[data-day="sat"][data-row="0"]', prevTopic],
    ]);
    tableContainer.querySelector = (sel) => cellMap.get(sel) || null;
    tableContainer.querySelectorAll = () => [];
    const editorPanel = sandbox.document.getElementById('editor-content-panel');
    editorPanel.querySelector = (sel) => (sel === '#planner-editor-table-container' ? tableContainer : null);
    editorPanel.querySelectorAll = () => [];

    // Mock Selection so getEditableSelectionOffsets reads desired caret position
    let caretOffset = 0;
    sandbox.window.getSelection = () => ({
      rangeCount: 1,
      getRangeAt: () => ({
        startContainer: sandbox.document.activeElement.childNodes[0],
        startOffset: caretOffset,
        endContainer: sandbox.document.activeElement.childNodes[0],
        endOffset: caretOffset,
        collapsed: true,
        cloneRange: () => ({
          selectNodeContents: () => {},
          setEnd: () => {},
          cloneContents: () => ({
            childNodes: [{ nodeType: 3, nodeValue: sandbox.document.activeElement.childNodes[0].nodeValue.slice(0, caretOffset) }],
          }),
        }),
      }),
      removeAllRanges: () => {},
      addRange: () => {},
    });
    sandbox.document.createRange = () => ({
      selectNodeContents: () => {},
      setStart: () => {},
      setEnd: () => {},
      collapse: () => {},
      cloneContents: () => ({
        childNodes: [{ nodeType: 3, nodeValue: sandbox.document.activeElement.childNodes[0].nodeValue.slice(0, caretOffset) }],
      }),
    });
    const origCreateEl = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const d = origCreateEl(tag);
      d.childNodes = [];
      d.appendChild = (frag) => { d.childNodes = frag.childNodes || []; };
      return d;
    };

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

    // Numeric-only "۳۰" renders LTR: at end (offset 2, visual right), ArrowLeft moves inward (does NOT jump)
    assert.equal(pressArrow(numCell, 'ArrowLeft', 2).defaultPrevented, false);
    // At start (offset 0, visual left), ArrowLeft jumps left to next column
    assert.equal(pressArrow(numCell, 'ArrowLeft', 0).defaultPrevented, true);
    // At start (offset 0, visual left), ArrowRight moves inward (does NOT jump)
    assert.equal(pressArrow(numCell, 'ArrowRight', 0).defaultPrevented, false);
    // At end (offset 2, visual right), ArrowRight jumps right to previous column
    assert.equal(pressArrow(numCell, 'ArrowRight', 2).defaultPrevented, true);

    // Persian "فیزیک" renders RTL: at end (offset 5, visual left), ArrowLeft jumps left; at start (offset 0, visual right), ArrowRight jumps right
    assert.equal(pressArrow(rtlCell, 'ArrowLeft', 5).defaultPrevented, true);
    assert.equal(pressArrow(rtlCell, 'ArrowLeft', 0).defaultPrevented, false);
    assert.equal(pressArrow(rtlCell, 'ArrowRight', 0).defaultPrevented, true);
    assert.equal(pressArrow(rtlCell, 'ArrowRight', 5).defaultPrevented, false);
    app.cancelPendingSave();
  }],
  ['truncateHighlightedText(raw, 0), plain paste stripping, Shift+Click gating & copy-mode blur', (html) => {
    const { app, undo, sandbox, ensureElement } = createUndoTestContext(html);
    app.setState(app.getInitialState());

    // 1. truncateHighlightedText(raw, 0) must return empty string, not full text
    assert.equal(undo.truncateHighlightedText('[[hl]]hello[[/hl]]', 0), '');
    assert.equal(undo.truncateHighlightedText('hello', 0), '');
    assert.equal(undo.truncateHighlightedText('[[hl]]hello[[/hl]]', 2), '[[hl]]he[[/hl]]');

    // 2. Shift+Click inside planner card is allowed in normal editing, blocked only in copy/multi-select mode
    const tableContainer = ensureElement('planner-editor-table-scroll');
    const card = createFakeElement();
    card.closest = (sel) => (sel.includes('.planner-editor-card') ? card : null);
    let blurCount = 0;
    const focusedInput = createFakeElement();
    focusedInput.closest = (sel) => (sel.includes('.planner-input-topic') ? focusedInput : null);
    focusedInput.blur = () => { blurCount += 1; sandbox.document.activeElement = null; };
    tableContainer.contains = (el) => el === focusedInput || el === card;
    tableContainer.querySelectorAll = () => [];
    const editorPanel = sandbox.document.getElementById('editor-content-panel');
    editorPanel.querySelectorAll = () => [];
    undo.bindPlannerEditorEvents();

    const makeShiftMouseDown = () => {
      const ev = new Event('mousedown', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'target', { value: card });
      Object.defineProperty(ev, 'shiftKey', { value: true });
      tableContainer.dispatchEvent(ev);
      return ev;
    };
    assert.equal(makeShiftMouseDown().defaultPrevented, false, 'Shift+Click must work in normal editing');

    // 3. Entering copy mode blurs focused planner input and blocks Shift+Click text selection
    sandbox.document.activeElement = focusedInput;
    app.copySinglePart('sat', 0);
    assert.equal(blurCount, 1, 'Entering copy mode must blur focused planner input');
    assert.equal(makeShiftMouseDown().defaultPrevented, true, 'Shift+Click must be prevented in copy mode');
    app.resetPlannerCopying();
    app.cancelPendingSave();
  }],
];
