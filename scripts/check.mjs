#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndexHtmlString, DIST_INDEX_PATH, listOrderedFiles } from './build.mjs';
import { buildUpdatePlan } from './bump-version.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const JSON_FILES = ['package.json', 'manifest.json'];
const ROOT_JS_FILES = ['sw.js', 'tailwind.config.cjs', 'scripts/build.mjs', 'scripts/bump-version.mjs', 'scripts/check.mjs', 'scripts/serve.mjs'];
const APP_BUNDLE_ID = 'custom-app-bundle';
const ALLOWED_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript']);
const noop = () => {};

function createFakeElement(id = '') {
  const attrs = new Map();
  const classes = new Set();
  const listeners = new Map();
  if (id) attrs.set('id', id);
  const element = {
    id,
    nodeType: 1,
    tagName: 'DIV',
    style: { setProperty: noop, removeProperty: noop },
    className: '',
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, force) => {
        const next = force === undefined ? !classes.has(name) : Boolean(force);
        if (next) classes.add(name);
        else classes.delete(name);
        return next;
      },
      contains: (name) => classes.has(name),
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
    dispatchEvent: (event) => {
      if (!event.target) Object.defineProperty(event, 'target', { value: element, configurable: true });
      if (!element.disabled) {
        for (const fn of listeners.get(event.type) || []) fn(event);
      }
      return !event.defaultPrevented;
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    removeAttribute: (k) => attrs.delete(k),
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    appendChild: noop,
    remove: noop,
    focus: noop,
    innerHTML: '',
    textContent: '',
  };
  return element;
}

let cachedBundleCode = null;
function extractAppBundleCode(compiledHtml = null) {
  if (!compiledHtml && cachedBundleCode) return cachedBundleCode;
  const html = compiledHtml || buildIndexHtmlString().html;
  const match = html.match(/<script\s+id="custom-app-bundle"[^>]*>([\s\S]*?)<\/script>/);
  if (!match || !match[1]) {
    throw new Error(`Could not extract #${APP_BUNDLE_ID} from compiled src/ HTML`);
  }
  cachedBundleCode = match[1];
  return cachedBundleCode;
}

export function createAppTestContext({ innerWidth = 1280, innerHeight = 800, html = null, exposeUndoForTest = false, exposeCloudSyncForTest = false } = {}) {
  const storage = new Map();
  const session = new Map();
  const elements = new Map();

  const ensureElement = (id) => {
    if (!elements.has(id)) elements.set(id, createFakeElement(id));
    return elements.get(id);
  };

  const previewWrapper = createFakeElement('pdf-pages-wrapper');
  let latestPreviewHtml = '';
  Object.defineProperty(previewWrapper, 'innerHTML', {
    get: () => latestPreviewHtml,
    set: (val) => {
      latestPreviewHtml = String(val ?? '');
    },
    enumerable: true,
    configurable: true,
  });
  elements.set('pdf-pages-wrapper', previewWrapper);

  const editorPanel = ensureElement('editor-content-panel');
  const dossierCounter = ensureElement('dossier-notes-counter');
  const counselorCounter = ensureElement('dossier-counselor-notes-counter');
  const versionBadge = ensureElement('app-version-badge');

  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, Event,
    URL, Blob, TextEncoder, crypto, Intl, structuredClone,
    requestAnimationFrame: (fn) => { fn(); return 0; },
    cancelAnimationFrame: noop,
    window: null,
    document: {
      readyState: 'loading',
      title: 'Test Study Planner',
      documentElement: createFakeElement('html'),
      body: createFakeElement('body'),
      head: createFakeElement('head'),
      activeElement: null,
      getElementById: (id) => (elements.has(id) ? elements.get(id) : null),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => createFakeElement(),
      addEventListener: noop,
      removeEventListener: noop,
    },
    navigator: { onLine: true, userAgent: 'node-check-harness' },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
      clear: () => storage.clear(),
      get length() { return storage.size; },
      key: (i) => Array.from(storage.keys())[i] ?? null,
    },
    sessionStorage: {
      getItem: (k) => (session.has(k) ? session.get(k) : null),
      setItem: (k, v) => session.set(k, String(v)),
      removeItem: (k) => session.delete(k),
      clear: () => session.clear(),
    },
    innerWidth,
    innerHeight,
    scrollTo: noop,
    addEventListener: noop,
    removeEventListener: noop,
  };

  sandbox.window = sandbox;
  vm.createContext(sandbox);
  let bundleCode = extractAppBundleCode(html);
  if (exposeUndoForTest || exposeCloudSyncForTest) {
    const closingIife = bundleCode.lastIndexOf('})();');
    assert.ok(closingIife > 0, 'App bundle must end with an IIFE');
    let testHooks = '';
    if (exposeUndoForTest) {
      testHooks += `
      window.undoTest = {
        bindGlobalEvents, attachTextInputUndoHistory, ensureHighlightFieldHistory,
        setEditableFieldValue, getEditableFieldValue, updateMobileUndoButton,
        getMobileUndoAction, handleMobileUndo, recordHighlightHistoryAfterInput,
        recordTextInputUndoCheckpoint, syncTextInputUndoCurrent,
        applyHighlightFromCurrentSelection, renderPlannerClipboardBarHtml,
        updateMobileCopyControls, bindPlannerEditorEvents,
        truncateHighlightedText, insertPlainOrHighlightedTextAtSelection,
        getTextHistory: el => textInputHistory.get(el),
        getHighlightHistory: el => highlightFieldHistory.get(el),
        setHighlightSelection: (el, start, end) => { highlightToolbarContext = { el, start, end }; },
        setActiveTab: tab => { activeTab = tab; },
      };
    `;
    }
    if (exposeCloudSyncForTest) {
      testHooks += `
      window.cloudSyncTest = {
        setMockClient: client => { supabaseClient = client; },
        setAuthSession: session => { currentAuthSession = session; },
        setActiveStudentTracking,
        markLocalEditDirty: () => { localEditVersion++; setCloudDirtyFlag(true); },
        flushPendingSave,
        flushCloudSync,
        flushCloudSyncKeepalive,
        hasRemoteTimestampChanged,
        handlePushNavigationTarget,
        consumePendingPushNavigationParams,
        sanitizeMeasuredHeightsCache,
        initApp,
        showSyncConflictModal,
        closeSyncConflictModal,
        getStatus: () => ({
          activeStudentId,
          activeStudentUpdatedAt,
          pendingCloudSync,
          isCloudSyncInFlight,
          isSyncConflictModalOpen,
          deferredSyncConflictKey,
          localEditVersion,
          lastSyncedEditVersion,
          cloudSyncInFlightPromise,
        }),
      };
    `;
    }
    bundleCode = bundleCode.slice(0, closingIife) + testHooks + bundleCode.slice(closingIife);
  }
  vm.runInContext(bundleCode, sandbox, { filename: 'custom-app-bundle.js' });

  return {
    app: sandbox.StudyPlannerApp,
    sandbox,
    storage,
    ensureElement,
    getPreviewHtml: () => latestPreviewHtml,
    getEditorHtml: () => editorPanel.innerHTML,
    dossierCounter,
    counselorCounter,
    versionBadge,
  };
}

function createUndoTestContext(html) {
  const ctx = createAppTestContext({ html, innerWidth: 390, exposeUndoForTest: true });
  const { sandbox, ensureElement } = ctx;
  const undo = sandbox.undoTest;
  const panel = ensureElement('editor-content-panel');
  const fields = new Set();
  const eventListeners = new Map();
  const button = ensureElement('btn-mobile-undo');
  const toolbar = ensureElement('highlight-floating-toolbar');
  const fieldSelectors = new Map();
  panel.contains = el => fields.has(el);
  sandbox.document.body.contains = el => fields.has(el) || el === toolbar;
  sandbox.document.addEventListener = (type, fn, options) => {
    if (!eventListeners.has(type)) eventListeners.set(type, []);
    eventListeners.get(type).push({ fn, capture: options === true || Boolean(options?.capture) });
  };
  sandbox.document.querySelector = selector => fieldSelectors.get(selector) || null;
  const emit = (type, target, properties = {}) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: target });
    for (const [key, value] of Object.entries(properties)) Object.defineProperty(event, key, { value });
    for (const listener of eventListeners.get(type) || []) {
      if (listener.capture) listener.fn(event);
    }
    target.dispatchEvent(event);
    for (const listener of eventListeners.get(type) || []) {
      if (!listener.capture) listener.fn(event);
    }
    return event;
  };
  const makeField = ({ value = '', highlight = false } = {}) => {
    const field = createFakeElement();
    field.disabled = false;
    field.readOnly = false;
    field.tagName = highlight ? 'DIV' : 'INPUT';
    field.value = value;
    field.selectionStart = value.length;
    field.selectionEnd = value.length;
    field.setSelectionRange = (start, end) => { field.selectionStart = start; field.selectionEnd = end; };
    field.focus = () => {
      sandbox.document.activeElement = field;
      emit('focusin', field);
    };
    field.closest = selector => highlight && selector === '[data-highlightable="true"]' ? field : null;
    if (highlight) {
      field.setAttribute('data-highlightable', 'true');
      field.setAttribute('contenteditable', 'true');
      let editorHtml = '';
      field.childNodes = [];
      Object.defineProperty(field, 'innerHTML', {
        get: () => editorHtml,
        set: (next) => {
          editorHtml = String(next);
          field.childNodes = [];
          for (const part of editorHtml.matchAll(/<mark class="marker-hl">([^<]*)<\/mark>|([^<]+)/g)) {
            if (part[1] !== undefined) {
              const mark = createFakeElement();
              mark.tagName = 'MARK';
              mark.childNodes = [{ nodeType: 3, nodeValue: part[1] }];
              field.childNodes.push(mark);
            } else {
              field.childNodes.push({ nodeType: 3, nodeValue: part[2] });
            }
          }
        },
      });
      field.innerHTML = value;
      undo.ensureHighlightFieldHistory(field);
    } else {
      undo.attachTextInputUndoHistory(field);
    }
    const dispatch = field.dispatchEvent;
    field.dispatchEvent = event => {
      const result = dispatch(event);
      if (event.type === 'input' && event.bubbles) {
        for (const { fn } of eventListeners.get('input') || []) fn(event);
      }
      return result;
    };
    fields.add(field);
    return field;
  };
  const edit = (field, value, inputType = 'insertText', extra = {}) => {
    emit('beforeinput', field, { inputType });
    if (field.tagName === 'INPUT') {
      field.value = value;
      field.setSelectionRange(value.length, value.length);
    } else {
      field.innerHTML = value;
    }
    emit('input', field, { inputType, data: value, ...extra });
  };
  undo.bindGlobalEvents();
  return { ...ctx, undo, button, fields, makeField, emit, edit, fieldSelectors };
}

function summarizeNodeCheckError(stderr, stdout) {
  const lines = String(stderr || stdout || '').trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const location = lines.find((line) => /:\d+(?::\d+)?$/.test(line));
  const message = lines.find((line) => /^\w*Error:/.test(line));
  return [location, message].filter(Boolean).join(' — ');
}

function checkJsFile(relativePath) {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT_DIR, relativePath)], { encoding: 'utf8' });
  if (result.error) return result.error.message;
  if (result.status === 0) return null;
  return summarizeNodeCheckError(result.stderr, result.stdout) || `exit code ${result.status}`;
}

function getAttr(attrs, name) {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null;
}

const runtimeTests = [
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
    assert.equal(app.schemaVersion, 7);
    assert.equal(versionBadge.textContent, app.toPersianDigits(pkg.version));
  }],
  ['initial & sample states are valid', (html) => {
    const { app } = createAppTestContext({ html });
    const init = app.getInitialState();
    assert.equal(init.meta.schemaVersion, 7);
    assert.equal(init.student.counselorPrivateNotes, '');
    const sample = app.getSampleState();
    assert.equal(sample.meta.schemaVersion, 7);
    assert.ok(sample.student.counselorPrivateNotes.length > 0);
    const val = app.validateState(sample);
    assert.equal(val.isValid, true);
    assert.equal(val.warnings.length, 0);
  }],
  ['schema migration v0/v6 -> v7 & legacy counselorNotes compatibility', (html) => {
    const { app } = createAppTestContext({ html });
    const fromV6 = app.normalizeState({ meta: { schemaVersion: 6 }, student: { fullName: 'تست', extraNotes: 'نکته ۱' } });
    assert.equal(fromV6.meta.schemaVersion, 7);
    assert.equal(fromV6.student.extraNotes, 'نکته ۱');
    assert.equal(fromV6.student.counselorPrivateNotes, '');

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
  }],
  ['cloud sync serializes flushCloudSync & keepalive without overwriting newer edits or returning arrays', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'student-race-1';
    const initialUpdatedAt = '2026-12-15T10:00:00.000Z';

    const state = app.getInitialState();
    state.student.fullName = 'علی رضایی';
    state.student.schoolName = 'مدرسه ۱';
    app.setState(state);
    app.cancelPendingSave();

    let serverRow = {
      id: studentId,
      counselor_id: 'counselor-1',
      full_name: 'علی رضایی',
      field_of_study: state.student.fieldOfStudy,
      weeks_passed: state.student.weeksPassed,
      school_name: 'مدرسه ۱',
      plan_data: structuredClone(state),
      updated_at: initialUpdatedAt,
    };

    let releaseUpdateV1 = null;
    let updateV1Started = null;
    const updateV1StartedPromise = new Promise((resolve) => { updateV1Started = resolve; });
    const updateFiltersSeen = [];

    const mockSupabase = {
      from(table) {
        assert.equal(table, 'students');
        const filters = {};
        let op = 'select';
        let pendingPayload = null;
        const builder = {
          select() { return builder; },
          update(payload) { op = 'update'; pendingPayload = payload; return builder; },
          eq(col, val) { filters[col] = val; return builder; },
          async maybeSingle() {
            if (op === 'select') {
              if (!serverRow || filters.id !== serverRow.id) return { data: null, error: null };
              return { data: { id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at }, error: null };
            }
            updateFiltersSeen.push({ ...filters });
            updateV1Started();
            await new Promise((resolve) => { releaseUpdateV1 = resolve; });
            if (!serverRow || filters.id !== serverRow.id) return { data: null, error: null };
            if (filters.updated_at && filters.updated_at !== serverRow.updated_at) {
              return { data: null, error: null };
            }
            serverRow = { ...serverRow, ...pendingPayload };
            return { data: { ...serverRow }, error: null };
          },
        };
        return builder;
      },
    };

    const keepaliveCalls = [];
    sandbox.fetch = async (url, init) => {
      const parsedUrl = new URL(url);
      const expectedUpdatedAt = parsedUrl.searchParams.get('updated_at');
      const body = JSON.parse(init.body);
      keepaliveCalls.push({ url, expectedUpdatedAt, schoolName: body.school_name, updatedAt: body.updated_at });
      if (expectedUpdatedAt && expectedUpdatedAt !== `eq.${serverRow.updated_at}`) {
        return { ok: true, json: async () => [] };
      }
      serverRow = { ...serverRow, ...body };
      return {
        ok: true,
        json: async () => [{ id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at }],
      };
    };

    sync.setMockClient(mockSupabase);
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'counselor-1' } });
    sync.setActiveStudentTracking(studentId, 'counselor-1', 'علی رضایی', initialUpdatedAt);

    // Edit v1 -> start flushCloudSync and pause mid-UPDATE
    app.getState().student.schoolName = 'مدرسه ۲ (v1)';
    sync.markLocalEditDirty();
    const v1Promise = sync.flushCloudSync({ silent: true });
    await updateV1StartedPromise;

    // Edit v2 while v1 is in-flight, then hide tab and trigger keepalive flush
    app.getState().student.schoolName = 'مدرسه ۳ (v2)';
    sync.markLocalEditDirty();
    sandbox.document.visibilityState = 'hidden';
    const keepaliveAttempt = sync.flushPendingSave({ forUnload: true });
    assert.deepEqual({ ...keepaliveAttempt }, { sent: false, reason: 'inFlight' });
    assert.equal(keepaliveCalls.length, 0, 'Must not dispatch concurrent keepalive PATCH while flushCloudSync is in flight');

    // Release v1 -> should commit v1 with updated_at lock, then chain keepalive for v2 with T1
    releaseUpdateV1();
    const v1Result = await v1Promise;
    assert.equal(v1Result.ok, true);
    assert.equal(updateFiltersSeen[0].updated_at, initialUpdatedAt, 'flushCloudSync UPDATE must include optimistic lock');

    // Await chained keepalive promise and verify it resolves to an object (not an array)
    const chainedPromise = sync.getStatus().cloudSyncInFlightPromise;
    assert.ok(chainedPromise, 'Chained keepalive sync should start for newer v2 edits when tab is hidden');
    const chainedResult = await chainedPromise;
    assert.equal(Array.isArray(chainedResult), false, 'cloudSyncInFlightPromise must not resolve to an array');
    assert.equal(chainedResult.ok, true);
    assert.equal(keepaliveCalls.length, 1);
    assert.equal(keepaliveCalls[0].schoolName, 'مدرسه ۳ (v2)');
    assert.equal(serverRow.school_name, 'مدرسه ۳ (v2)', 'Server must hold v2, never overwritten by stale v1');
    assert.equal(sync.getStatus().pendingCloudSync, false);
    assert.equal(sync.getStatus().activeStudentUpdatedAt, serverRow.updated_at);
    app.cancelPendingSave();
  }],
  ['flushCloudSync detects remote conflict between SELECT and UPDATE without clobbering or clearing tracking', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'student-conflict-1';
    const initialUpdatedAt = '2026-12-15T10:00:00.000Z';
    const remoteUpdatedAt = '2026-12-15T10:05:00.000Z';

    const state = app.getInitialState();
    state.student.fullName = 'سارا محمدی';
    state.student.schoolName = 'نسخه محلی';
    app.setState(state);
    app.cancelPendingSave();

    let serverRow = {
      id: studentId,
      counselor_id: 'counselor-1',
      full_name: 'سارا محمدی',
      school_name: 'نسخه اولیه',
      updated_at: initialUpdatedAt,
    };
    let selectCount = 0;

    const mockSupabase = {
      from() {
        const filters = {};
        let op = 'select';
        let pendingPayload = null;
        const builder = {
          select() { return builder; },
          update(payload) { op = 'update'; pendingPayload = payload; return builder; },
          eq(col, val) { filters[col] = val; return builder; },
          async maybeSingle() {
            if (op === 'select') {
              selectCount += 1;
              const snapshot = { id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at };
              // Simulate another device updating the row right after initial SELECT passes
              if (selectCount === 1) {
                serverRow = { ...serverRow, school_name: 'نسخه دستگاه دیگر', updated_at: remoteUpdatedAt };
              }
              return { data: snapshot, error: null };
            }
            if (filters.updated_at && filters.updated_at !== serverRow.updated_at) {
              return { data: null, error: null };
            }
            serverRow = { ...serverRow, ...pendingPayload };
            return { data: { ...serverRow }, error: null };
          },
        };
        return builder;
      },
    };

    sync.setMockClient(mockSupabase);
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'counselor-1' } });
    sync.setActiveStudentTracking(studentId, 'counselor-1', 'سارا محمدی', initialUpdatedAt);
    sync.markLocalEditDirty();

    const res = await sync.flushCloudSync({ silent: true });
    assert.equal(res.ok, false);
    assert.equal(res.conflict, true);
    assert.equal(res.serverUpdatedAt, remoteUpdatedAt);
    assert.equal(serverRow.school_name, 'نسخه دستگاه دیگر', 'Concurrent remote edit must not be overwritten');
    assert.equal(sync.getStatus().activeStudentId, studentId, 'Must not treat optimistic-lock mismatch as notFound');
    assert.equal(sync.getStatus().pendingCloudSync, true);
    app.cancelPendingSave();
  }],
  ['keepalive rejects expired JWTs and conflict detection catches clock skew & sub-second edits', (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const state = app.getInitialState();
    state.student.fullName = 'رضا احمدی';
    app.setState(state);
    app.cancelPendingSave();

    let fetchCalled = false;
    sandbox.fetch = async () => { fetchCalled = true; return { ok: true, json: async () => [] }; };

    sync.setAuthSession({
      access_token: 'expired-tok',
      expires_at: Math.floor(Date.now() / 1000) - 60,
      user: { id: 'counselor-1' },
    });
    sync.setActiveStudentTracking('student-exp-1', 'counselor-1', 'رضا احمدی', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();

    const res = sync.flushCloudSyncKeepalive();
    assert.deepEqual({ ...res }, { sent: false, reason: 'tokenExpired' });
    assert.equal(fetchCalled, false, 'Expired JWT must not fire keepalive PATCH');

    // Clock skew (remote earlier than local) and sub-second changes must both register as changed
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:08.000Z', '2026-12-15T10:00:10.000Z'), true);
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:10.250Z', '2026-12-15T10:00:10.000Z'), true);
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:10.000+00:00', '2026-12-15T10:00:10.000Z'), false);
    app.cancelPendingSave();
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
  ['sw.js push deep links stay within subpath scope, queue while locked, and confirm modals carry .no-print', (html) => {
    // 1. Validate sw.js buildSafePushTargetUrl directly in an isolated VM
    const swCode = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
    const swSandbox = {
      URL,
      self: {
        addEventListener: () => {},
        registration: { scope: 'https://esayest.github.io/study-planner/' },
      },
    };
    vm.createContext(swSandbox);
    vm.runInContext(swCode, swSandbox, { filename: 'sw.js' });
    assert.equal(
      swSandbox.buildSafePushTargetUrl({ url: '/?student=abc', studentId: 'abc' }, 'https://esayest.github.io/study-planner/'),
      'https://esayest.github.io/study-planner/?student=abc'
    );
    assert.equal(
      swSandbox.buildSafePushTargetUrl({ studentId: 'abc' }, 'https://esayest.github.io/study-planner/'),
      'https://esayest.github.io/study-planner/?student=abc'
    );
    assert.equal(
      swSandbox.buildSafePushTargetUrl({ url: 'https://evil.example/phish', studentId: 'abc' }, 'https://esayest.github.io/study-planner/'),
      'https://esayest.github.io/study-planner/?student=abc'
    );

    // 2. Push target arriving while unauthenticated is queued and consumed on login
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    assert.equal(sync.handlePushNavigationTarget({ studentId: 'stu-42', openStudents: false }), false);
    assert.deepEqual(
      { ...sync.consumePendingPushNavigationParams() },
      { studentId: 'stu-42', openStudents: false }
    );
    assert.equal(sync.consumePendingPushNavigationParams(), null);

    // 3. Dynamic confirm modal includes .no-print so it never prints over A4 pages
    let createdModal = null;
    sandbox.document.body.appendChild = (el) => { createdModal = el; };
    app.showConfirmModal({ title: 'تست', message: 'پیام تست' });
    assert.ok(createdModal && createdModal.className.includes('no-print'), 'Confirm modal overlay must include .no-print');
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
  ['sync conflict modal closes cleanly on sign-out and respects deferral after dismissal', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'student-defer-1';
    const initialUpdatedAt = '2026-12-15T10:00:00.000Z';
    const remoteUpdatedAt = '2026-12-15T10:05:00.000Z';

    const state = app.getInitialState();
    state.student.fullName = 'نرگس کریمی';
    app.setState(state);
    app.cancelPendingSave();

    const overlays = [];
    const cancelListeners = [];
    const origCreateEl = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const el = origCreateEl(tag);
      el.isConnected = true;
      el.remove = () => {
        el.isConnected = false;
        const idx = overlays.indexOf(el);
        if (idx >= 0) overlays.splice(idx, 1);
      };
      const cancelBtn = origCreateEl('button');
      cancelBtn.addEventListener = (type, fn) => { if (type === 'click') cancelListeners.push(fn); };
      el.querySelector = (sel) => (sel === '#btn-sync-conflict-cancel' ? cancelBtn : null);
      return el;
    };
    sandbox.document.body.appendChild = (el) => { overlays.push(el); };
    sandbox.document.querySelectorAll = (sel) => (sel === '#sync-conflict-modal-overlay' ? overlays.slice() : []);

    const mockSupabase = {
      from() {
        const builder = {
          select() { return builder; },
          eq() { return builder; },
          async maybeSingle() {
            return { data: { id: studentId, full_name: 'نرگس کریمی', updated_at: remoteUpdatedAt }, error: null };
          },
        };
        return builder;
      },
    };
    sync.setMockClient(mockSupabase);
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'counselor-1' } });
    sync.setActiveStudentTracking(studentId, 'counselor-1', 'نرگس کریمی', initialUpdatedAt);
    sync.markLocalEditDirty();

    // First conflict opens modal
    const r1 = await sync.flushCloudSync({ silent: true });
    assert.equal(r1.conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, true);
    assert.equal(overlays.length, 1);

    // Dismissing with "فعلاً دست نزن" defers this conflict
    cancelListeners.pop()();
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);
    assert.equal(sync.getStatus().deferredSyncConflictKey, `${studentId}|${remoteUpdatedAt}`);

    // Subsequent silent sync does NOT pop the modal back up
    const r2 = await sync.flushCloudSync({ silent: true });
    assert.equal(r2.conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);

    // Explicit non-silent sync DOES show the modal again, and closeSyncConflictModal(true) removes it cleanly
    const r3 = await sync.flushCloudSync({ silent: false });
    assert.equal(r3.conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, true);
    sync.closeSyncConflictModal(true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);
    assert.equal(overlays.length, 0);
    app.cancelPendingSave();
  }],
  ['planner preview test badges keep day background colors without bg-white conflict', (html) => {
    const ctx = createAppTestContext({ html });
    const sample = ctx.app.getSampleState();
    for (const theme of ['navy', 'pink', 'autumn']) {
      const st = structuredClone(sample);
      st.meta.theme = theme;
      ctx.app.setState(st);
      const previewHtml = ctx.getPreviewHtml();
      const badges = [...previewHtml.matchAll(/class="planner-test-badge ([^"]+)"/g)].map(m => m[1]);
      assert.ok(badges.length > 0, `expected planner test badges for theme ${theme}`);
      for (const cls of badges) {
        assert.ok(!/\bbg-white\b/.test(cls), `planner-test-badge must not include bg-white (${theme}): ${cls}`);
      }
    }
  }],
];

async function main() {
  let failures = 0;
  const pass = (msg) => console.log(`PASS ${msg}`);
  const fail = (msg, detail) => {
    failures += 1;
    console.error(`FAIL ${msg}${detail ? `: ${detail}` : ''}`);
  };

  // 1. JSON files
  let jsonOk = true;
  for (const file of JSON_FILES) {
    try {
      JSON.parse(fs.readFileSync(path.join(ROOT_DIR, file), 'utf8').replace(/^\uFEFF/, ''));
    } catch (err) {
      jsonOk = false;
      fail(file, err.message);
    }
  }
  if (jsonOk) pass(`JSON (${JSON_FILES.join(', ')})`);

  // 2. Scripts & sw.js syntax
  let rootJsOk = true;
  for (const file of ROOT_JS_FILES) {
    const err = checkJsFile(file);
    if (err) {
      rootJsOk = false;
      fail(file, err);
    }
  }
  if (rootJsOk) pass(`scripts & sw.js (${ROOT_JS_FILES.length} files)`);

  // 3. src/js/*.js syntax
  const srcJsDir = path.join(ROOT_DIR, 'src', 'js');
  const jsModules = listOrderedFiles(srcJsDir, '.js');
  let srcJsOk = true;
  for (const mod of jsModules) {
    const rel = path.join('src', 'js', mod);
    const err = checkJsFile(rel);
    if (err) {
      srcJsOk = false;
      fail(rel, err);
    }
  }
  if (srcJsOk) pass(`src/js syntax (${jsModules.length} modules)`);

  // 4. Build sync & inline script compilation
  let compiledHtml = null;
  try {
    const { html, styleFiles, jsFiles } = buildIndexHtmlString();
    compiledHtml = html;
    if (fs.existsSync(DIST_INDEX_PATH)) {
      const existing = fs.readFileSync(DIST_INDEX_PATH, 'utf8').replace(/\r\n/g, '\n');
      if (existing !== html) {
        fail('src -> dist/index.html sync', 'dist/index.html is out of sync; run "npm run build"');
      } else {
        pass(`src -> dist/index.html sync (${styleFiles.length} CSS, ${jsFiles.length} JS)`);
      }
    } else {
      pass(`src compile (${styleFiles.length} CSS, ${jsFiles.length} JS)`);
    }

    let inlineCount = 0;
    let appBundleFound = false;
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gid)) {
      const attrs = match[1];
      const code = match[2];
      if (getAttr(attrs, 'src') !== null) continue;
      const type = getAttr(attrs, 'type');
      if (type !== null && !ALLOWED_SCRIPT_TYPES.has(type.trim().toLowerCase())) continue;
      if (getAttr(attrs, 'id') === APP_BUNDLE_ID && code.trim()) appBundleFound = true;
      inlineCount += 1;
      new vm.Script(code, { filename: 'dist/index.html' });
    }
    if (!appBundleFound) fail('inline scripts', `#${APP_BUNDLE_ID} missing or empty`);
    else pass(`inline scripts (${inlineCount} checked)`);

    if (/js\/tailwindcss\.js/i.test(html)) {
      fail('build-time Tailwind CSS', 'dist/index.html still references runtime js/tailwindcss.js');
    } else if (!html.includes('.bg-slate-900') || !html.includes('.font-peyda')) {
      fail('build-time Tailwind CSS', 'compiled Tailwind utility classes missing from dist/index.html');
    } else {
      pass('build-time Tailwind CSS compiled & inlined');
    }
  } catch (err) {
    fail('build / inline script check', err.message);
  }

  // 5. Runtime VM tests
  if (compiledHtml) {
    let passedTests = 0;
    for (const [name, fn] of runtimeTests) {
      try {
        await fn(compiledHtml);
        passedTests += 1;
      } catch (err) {
        fail(`test: ${name}`, err && err.message ? err.message : String(err));
      }
    }
    if (passedTests === runtimeTests.length) {
      pass(`runtime tests (${passedTests}/${runtimeTests.length})`);
    }
  }

  console.log(failures === 0 ? '\nPASS all checks' : `\nFAIL ${failures} check(s) failed`);
  process.exitCode = failures === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error('FAIL unexpected error:', err && err.stack ? err.stack : err);
    process.exitCode = 1;
  });
}
