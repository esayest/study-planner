#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndexHtmlString, compactHtmlTemplate, compactJs, DIST_INDEX_PATH, listOrderedFiles } from './build.mjs';
import { buildUpdatePlan } from './bump-version.mjs';
import { createStaticServer, resolveSafeFilePath } from './serve.mjs';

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
        setUserProfile: profile => { currentUserProfile = profile; updateHeaderAccountUI(); },
        updateMobileYaldaControls,
        updateMobileRestControls,
        renderPlannerEditorHtml,
        setPlannerStartDay,
      };
    `;
    }
    if (exposeCloudSyncForTest) {
      testHooks += `
      window.cloudSyncTest = {
        setMockClient: client => { supabaseClient = client; },
        setAuthSession: session => { currentAuthSession = session; },
        setUserProfile: profile => { currentUserProfile = profile; },
        setStudentsListCache: list => { studentsListCache = Array.isArray(list) ? list : []; },
        setActiveStudentTracking,
        markLocalEditDirty: () => { localEditVersion++; setCloudDirtyFlag(true); },
        setCloudSyncFailed: val => { cloudSyncFailed = Boolean(val); },
        setDeferredSyncConflictKey: key => { deferredSyncConflictKey = String(key || ''); },
        setSyncConflictModalOpen: val => { isSyncConflictModalOpen = Boolean(val); },
        flushPendingSave,
        flushCloudSync,
        flushCloudSyncKeepalive,
        flushActiveStudentBeforeReset,
        hasActiveStudentNameChanged,
        hasRemoteTimestampChanged,
        handleLogout,
        handleNewPlan,
        resetWorkspaceOnSignOut,
        loadWorkspaceForCurrentUser,
        openStudentById,
        openStudentsModal,
        createNewCloudStudent,
        saveCurrentPlanAsStudent,
        handlePushNavigationTarget,
        consumePendingPushNavigationParams,
        sanitizeMeasuredHeightsCache,
        initApp,
        showSyncConflictModal,
        closeSyncConflictModal,
        findDuplicateStudentByName,
        patchPlannerPreviewCellDirect,
        patchReportPreviewCellDirect,
        scheduleStudentNotesDirectPatch,
        flushScheduledPagePatches,
        setMobileView,
        getPreviewIsDirty: () => previewIsDirty,
        getStatus: () => ({
          activeStudentId,
          activeStudentOriginalName,
          activeStudentUpdatedAt,
          pendingCloudSync,
          cloudSyncFailed,
          isCloudSyncInFlight,
          isSyncConflictModalOpen,
          deferredSyncConflictKey,
          localEditVersion,
          lastSyncedEditVersion,
          cloudSyncInFlightPromise,
          cloudSaveTimeout: Boolean(cloudSaveTimeout),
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
    assert.equal(app.schemaVersion, 8);
    assert.equal(versionBadge.textContent, app.toPersianDigits(pkg.version));
  }],
  ['initial & sample states are valid', (html) => {
    const { app } = createAppTestContext({ html });
    const init = app.getInitialState();
    assert.equal(init.meta.schemaVersion, 8);
    assert.equal(init.student.counselorPrivateNotes, '');
    assert.equal(init.report.showGrade10, true);
    assert.equal(init.report.showGrade11, true);
    assert.equal(init.report.showGrade12, true);
    const sample = app.getSampleState();
    assert.equal(sample.meta.schemaVersion, 8);
    assert.equal(sample.report.showGrade10, true);
    assert.equal(sample.report.showGrade11, true);
    assert.equal(sample.report.showGrade12, true);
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
    assert.equal(fromV6.report.showGrade10, true);
    assert.equal(fromV6.report.showGrade11, true);
    assert.equal(fromV6.report.showGrade12, true);

    const fromV7 = app.normalizeState({ meta: { schemaVersion: 7 }, student: { fullName: 'تست ۷' }, report: { showFarhangian: true } });
    assert.equal(fromV7.meta.schemaVersion, 8);
    assert.equal(fromV7.report.showGrade10, true);
    assert.equal(fromV7.report.showGrade11, true);
    assert.equal(fromV7.report.showGrade12, true);

    const explicitHidden = app.normalizeState({
      meta: { schemaVersion: 8 },
      student: { fullName: 'تست ۸' },
      report: { showGrade10: false, showGrade11: true, showGrade12: false },
    });
    assert.equal(explicitHidden.report.showGrade10, false);
    assert.equal(explicitHidden.report.showGrade11, true);
    assert.equal(explicitHidden.report.showGrade12, false);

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

    // Regression: «ماه» suffix, attached «*ماه», numeric + bare end day, and mixed numeric + named ranges
    const r1 = app.parseTimeframeEndDate('۱۵ آذر ماه تا ۲۰', opts);
    assert.equal(r1?.isoDate, '2026-12-11');
    assert.equal(r1?.startIsoDate, '2026-12-06');

    const r2 = app.parseTimeframeEndDate('۱۵ آبانماه تا ۲۲ آبانماه', opts);
    assert.equal(r2?.isoDate, '2026-11-13');
    assert.equal(r2?.startIsoDate, '2026-11-06');

    const r3 = app.parseTimeframeEndDate('۲۸ آبان تا ۴ آذرماه', opts);
    assert.equal(r3?.isoDate, '2026-11-25');
    assert.equal(r3?.startIsoDate, '2026-11-19');

    const r4 = app.parseTimeframeEndDate('۱۴۰۵/۰۹/۱۵ تا ۲۲', opts);
    assert.equal(r4?.isoDate, '2026-12-13');
    assert.equal(r4?.startIsoDate, '2026-12-06');

    const r5 = app.parseTimeframeEndDate('۱۴۰۵/۰۹/۱۵ تا ۲۲ آذر', opts);
    assert.equal(r5?.isoDate, '2026-12-13');
    assert.equal(r5?.startIsoDate, '2026-12-06');

    const r6 = app.parseTimeframeEndDate('۱۴۰۵/۰۸/۲۸ تا ۴ آذر', opts);
    assert.equal(r6?.isoDate, '2026-11-25');
    assert.equal(r6?.startIsoDate, '2026-11-19');

    const r7 = app.parseTimeframeEndDate('۲۸ آبان تا ۰۴/۰۹/۱۴۰۵', opts);
    assert.equal(r7?.isoDate, '2026-11-25');
    assert.equal(r7?.startIsoDate, '2026-11-19');

    const r8 = app.parseTimeframeEndDate('۱۴۰۴/۱۲/۲۸ تا ۵ فروردین', opts);
    assert.equal(r8?.isoDate, '2026-03-25');
    assert.equal(r8?.startIsoDate, '2026-03-19');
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
    for (const theme of ['navy', 'pink', 'autumn', 'winter']) {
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
  ['winter theme renders seasonal cover folio, doodles, quote, and interior palettes', (html) => {
    const ctx = createAppTestContext({ html });
    const st = structuredClone(ctx.app.getSampleState());
    st.meta.theme = 'winter';
    st.meta.showCoverDoodles = true;
    st.meta.showCoverQuote = true;
    st.meta.coverQuote = 'تلاش پیوسته، زمستان را به بهار می‌رساند.';
    st.meta.coverQuoteAuthor = 'مشاور';
    ctx.app.setState(st);

    assert.equal(ctx.app.getState().meta.theme, 'winter');
    const previewHtml = ctx.getPreviewHtml();
    assert.ok(previewHtml.includes('page-cover theme-winter'), 'expected winter cover page class');
    assert.ok(previewHtml.includes('assets/cover-winter-bg.jpg'), 'expected winter cover artwork src');
    assert.ok(previewHtml.includes('cover-winter-folio'), 'expected winter editorial folio card');
    assert.ok(previewHtml.includes('cover-doodle-layer-winter'), 'expected winter doodle layer inside folio');
    assert.ok(previewHtml.includes('cover-quote-winter'), 'expected winter quote box');
    assert.ok(previewHtml.includes('page-planner') && previewHtml.includes('theme-winter'), 'expected winter planner page');
    assert.ok(previewHtml.includes('page-student theme-winter'), 'expected winter student dossier page');
    assert.ok(previewHtml.includes('page-report theme-winter'), 'expected winter report page');
    assert.ok(previewHtml.includes('bg-[#2b4c6f]'), 'expected winter icy river slate-blue table header');

    const editorPanel = ctx.ensureElement('editor-content-panel');
    ctx.app.renderAll();
    assert.ok(String(editorPanel.innerHTML).includes('data-theme="winter"'), 'expected winter theme picker button in cover editor');
    assert.ok(String(editorPanel.innerHTML).includes('>زمستان<'), 'expected Persian label for winter theme');
    assert.ok(String(editorPanel.innerHTML).includes('>پاییز<'), 'expected Persian label for autumn theme');

    // Switching away from winter to pink/navy must remove stale theme-winter class on #pdf-pages-wrapper
    const wrapper = ctx.ensureElement('pdf-pages-wrapper');
    for (const nextTheme of ['pink', 'navy', 'autumn', 'winter']) {
      const nextSt = structuredClone(ctx.app.getState());
      nextSt.meta.theme = nextTheme;
      ctx.app.setState(nextSt);
      for (const candidate of ['navy', 'pink', 'autumn', 'winter']) {
        assert.equal(
          wrapper.classList.contains(`theme-${candidate}`),
          candidate === nextTheme,
          `expected #pdf-pages-wrapper theme-${candidate} to be ${candidate === nextTheme} after switching to ${nextTheme}`
        );
      }
    }
  }],
  ['study report grade toggles default on, update selector bar & preview, preserve data, and exclude Tizhooshan', (html) => {
    const ctx = createAppTestContext({ html });
    const { app, sandbox, ensureElement } = ctx;
    const editorPanel = ensureElement('editor-content-panel');
    let latestEditorHtml = '';
    let currentToggleList = [];
    const toggleByGrade = new Map();
    Object.defineProperty(editorPanel, 'innerHTML', {
      get: () => latestEditorHtml,
      set: (val) => {
        latestEditorHtml = String(val ?? '');
        currentToggleList = [];
        toggleByGrade.clear();
        for (const match of latestEditorHtml.matchAll(/<input\b([^>]*class="[^"]*report-grade-toggle[^"]*"[^>]*)>/g)) {
          const attrs = match[1];
          const id = getAttr(attrs, 'id') || '';
          const gradeKey = getAttr(attrs, 'data-grade') || '';
          const el = createFakeElement(id);
          el.setAttribute('data-grade', gradeKey);
          el.checked = /\bchecked\b/.test(attrs);
          currentToggleList.push(el);
          toggleByGrade.set(gradeKey, el);
        }
      },
      enumerable: true,
      configurable: true,
    });
    sandbox.document.querySelectorAll = (sel) => (sel === '.report-grade-toggle' ? currentToggleList : []);

    const getSelectorTabKeys = (editorHtml) => {
      const barMatch = editorHtml.match(/<div class="report-grade-tabs[\s\S]*?<\/div>/);
      if (!barMatch) return [];
      return [...barMatch[0].matchAll(/data-grade="([^"]+)"/g)].map(m => m[1]);
    };

    // 1. All 4 high-school streams render the 3 grade toggles before Farhangian & video-classes toggles, enabled by default in sky color
    for (const field of ['علوم تجربی', 'ریاضی و فیزیک', 'ادبیات و علوم انسانی', 'علوم و معارف اسلامی']) {
      const st = app.getInitialState();
      st.student.fieldOfStudy = field;
      app.setState(st);
      app.switchTab('report');
      const editorHtml = ctx.getEditorHtml();
      const idxG10 = editorHtml.indexOf('id="report-grade10-toggle"');
      const idxG11 = editorHtml.indexOf('id="report-grade11-toggle"');
      const idxG12 = editorHtml.indexOf('id="report-grade12-toggle"');
      const idxFar = editorHtml.indexOf('id="report-farhangian-toggle"');
      const idxVid = editorHtml.indexOf('id="report-video-classes-toggle"');
      assert.ok(idxG10 > 0 && idxG11 > idxG10 && idxG12 > idxG11 && idxFar > idxG12 && idxVid > idxFar, `Expected 3 grade toggles before Farhangian & video-classes toggles for ${field}`);
      assert.equal(toggleByGrade.get('grade10')?.checked, true);
      assert.equal(toggleByGrade.get('grade11')?.checked, true);
      assert.equal(toggleByGrade.get('grade12')?.checked, true);
      for (const gradeId of ['report-grade10-toggle', 'report-grade11-toggle', 'report-grade12-toggle']) {
        const labelRe = new RegExp(`<label for="${gradeId}"[^>]*border-sky-300/90 bg-sky-50/70 text-sky-950`);
        assert.match(editorHtml, labelRe, `Expected sky color scheme on ${gradeId} for ${field}`);
      }
      assert.ok(editorHtml.includes('bg-sky-400 w-2 h-2 rounded-full'), `Expected sky header dot on grade table for ${field}`);
      assert.ok(!editorHtml.includes('bg-amber-400 w-2 h-2 rounded-full'), `Unexpected amber header dot on grade table for ${field}`);
      assert.ok(!editorHtml.includes('bg-purple-400 w-2 h-2 rounded-full'), `Unexpected purple header dot on grade table for ${field}`);
      assert.deepEqual(getSelectorTabKeys(editorHtml), ['grade10', 'grade11', 'grade12', 'all']);
      const previewHtml = ctx.getPreviewHtml();
      assert.ok(previewHtml.includes('data-grade="grade10"'));
      assert.ok(previewHtml.includes('data-grade="grade11"'));
      assert.ok(previewHtml.includes('data-grade="grade12"'));
    }

    // 2. Interactive toggle disabling updates selector bar, active tab fallback, and preview while keeping data intact
    const state = app.getInitialState();
    state.student.fieldOfStudy = 'علوم تجربی';
    state.report.tajrobiProgress.grade10.zist10.status = 'فصل ۳ تمام';
    app.setState(state);
    app.switchTab('report');

    // Disable active grade10 -> selector drops grade10, falls back to grade11, preview omits grade10
    const g10Toggle = toggleByGrade.get('grade10');
    g10Toggle.checked = false;
    g10Toggle.dispatchEvent(new Event('change'));
    assert.equal(app.isReportGradeEnabled('grade10'), false);
    assert.deepEqual([...app.getEnabledStreamGradeKeys()], ['grade11', 'grade12']);
    assert.equal(toggleByGrade.get('grade10')?.checked, false);
    assert.equal(toggleByGrade.get('grade11')?.checked, true);
    assert.equal(toggleByGrade.get('grade12')?.checked, true);
    let editorHtml = ctx.getEditorHtml();
    assert.deepEqual(getSelectorTabKeys(editorHtml), ['grade11', 'grade12', 'all']);
    assert.match(editorHtml, /data-grade="grade11"[^>]*aria-pressed="true"/);
    let previewHtml = ctx.getPreviewHtml();
    assert.ok(!previewHtml.includes('data-grade="grade10"'));
    assert.ok(previewHtml.includes('data-grade="grade11"'));
    assert.ok(previewHtml.includes('data-grade="grade12"'));
    assert.equal(app.getState().report.tajrobiProgress.grade10.zist10.status, 'فصل ۳ تمام');

    // Disable grade11 too -> only grade12 remains (no redundant "all" tab)
    const g11Toggle = toggleByGrade.get('grade11');
    g11Toggle.checked = false;
    g11Toggle.dispatchEvent(new Event('change'));
    editorHtml = ctx.getEditorHtml();
    assert.deepEqual(getSelectorTabKeys(editorHtml), ['grade12']);
    assert.match(editorHtml, /data-grade="grade12"[^>]*aria-pressed="true"/);
    previewHtml = ctx.getPreviewHtml();
    assert.ok(!previewHtml.includes('data-grade="grade10"'));
    assert.ok(!previewHtml.includes('data-grade="grade11"'));
    assert.ok(previewHtml.includes('data-grade="grade12"'));

    // Disable grade12 too -> empty state in editor, no .page-report in preview, toggles still present
    const g12Toggle = toggleByGrade.get('grade12');
    g12Toggle.checked = false;
    g12Toggle.dispatchEvent(new Event('change'));
    editorHtml = ctx.getEditorHtml();
    assert.deepEqual(getSelectorTabKeys(editorHtml), []);
    assert.ok(editorHtml.includes('id="report-grade10-toggle"'));
    assert.ok(editorHtml.includes('هیچ پایه یا جدولی برای نمایش در کارنامه فعال نیست'));
    previewHtml = ctx.getPreviewHtml();
    assert.ok(!previewHtml.includes('class="a4-page page-report'));

    // With all 3 grades disabled, enabling Farhangian renders standalone Farhangian tab & page
    const farOnly = structuredClone(app.getState());
    farOnly.report.showFarhangian = true;
    app.setState(farOnly);
    app.switchTab('report');
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['farhangian']);
    assert.ok(ctx.getPreviewHtml().includes('data-grade="farhangian"'));
    assert.ok(!ctx.getPreviewHtml().includes('data-grade="grade10"'));

    // With all 3 grades & Farhangian disabled, enabling Video Classes renders standalone classes tab & page-4
    const videoOnly = structuredClone(app.getState());
    videoOnly.report.showFarhangian = false;
    videoOnly.report.showVideoClasses = true;
    videoOnly.report.videoClasses = [{ id: 'v1', subject: 'زیست', source: 'کلاس آنلاین', progress: 'جلسه ۵' }];
    app.setState(videoOnly);
    app.switchTab('report');
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['classes']);
    assert.ok(ctx.getPreviewHtml().includes('id="pdf-page-4"'));
    assert.ok(ctx.getPreviewHtml().includes('پیشروی کلاس‌ها و منابع'));

    // Re-enabling grade10 restores tab & previously entered grade10 data in preview
    const g10Reenable = toggleByGrade.get('grade10');
    g10Reenable.checked = true;
    g10Reenable.dispatchEvent(new Event('change'));
    assert.deepEqual(getSelectorTabKeys(ctx.getEditorHtml()), ['grade10', 'classes', 'all']);
    assert.ok(ctx.getPreviewHtml().includes('فصل ۳ تمام'));

    // 3. patchPreviewPage('report') cleanly removes existing .page-report when all sections turn off and restores when re-enabled
    const wrapper = ensureElement('pdf-pages-wrapper');
    const mockReportPage = createFakeElement('pdf-page-4');
    let reportPageRemoved = false;
    mockReportPage.remove = () => { reportPageRemoved = true; };
    const origQuerySelector = wrapper.querySelector;
    const origQuerySelectorAll = wrapper.querySelectorAll;
    const origCreateEl = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const el = origCreateEl(tag);
      let raw = '';
      Object.defineProperty(el, 'innerHTML', {
        get: () => raw,
        set: (v) => {
          raw = String(v ?? '');
          el.children = raw.includes('class="a4-page') ? [createFakeElement()] : [];
        },
        configurable: true,
      });
      el.children = [];
      return el;
    };
    wrapper.querySelector = (sel) => (sel === '.a4-page' ? createFakeElement('pdf-page-1') : null);
    wrapper.querySelectorAll = (sel) => {
      if (sel === '.page-report') return reportPageRemoved ? [] : [mockReportPage];
      if (sel === '.a4-page') return reportPageRemoved ? [1, 2, 3] : [1, 2, 3, 4];
      return [];
    };
    const allOff = app.getInitialState();
    allOff.student.fieldOfStudy = 'علوم تجربی';
    allOff.report.showGrade10 = false;
    allOff.report.showGrade11 = false;
    allOff.report.showGrade12 = false;
    allOff.report.showFarhangian = false;
    allOff.report.showVideoClasses = false;
    app.setState(allOff);
    reportPageRemoved = false;
    app.patchPreviewPage('report');
    assert.equal(reportPageRemoved, true, 'patchPreviewPage(report) must remove existing .page-report when 0 report sections are enabled');
    // Re-enable grade12 while 0 .page-report elements exist -> triggers renderPreviewPages() and restores report HTML
    app.getState().report.showGrade12 = true;
    app.patchPreviewPage('report');
    assert.ok(ctx.getPreviewHtml().includes('data-grade="grade12"'), 'patchPreviewPage(report) must restore report page when a grade is re-enabled');
    wrapper.querySelector = origQuerySelector;
    wrapper.querySelectorAll = origQuerySelectorAll;
    sandbox.document.createElement = origCreateEl;

    // 4. Tizhooshan does not show grade toggles and ignores showGrade10/11/12 flags
    const tiz = app.getInitialState();
    tiz.student.fieldOfStudy = 'تیزهوشان';
    tiz.report.showGrade10 = false;
    tiz.report.showGrade11 = false;
    tiz.report.showGrade12 = false;
    app.setState(tiz);
    app.switchTab('report');
    const tizEditor = ctx.getEditorHtml();
    assert.ok(!tizEditor.includes('report-grade10-toggle'));
    assert.ok(!tizEditor.includes('report-grade11-toggle'));
    assert.ok(!tizEditor.includes('report-grade12-toggle'));
    assert.ok(!tizEditor.includes('report-farhangian-toggle'));
    assert.ok(tizEditor.includes('report-video-classes-toggle'));
    assert.deepEqual(getSelectorTabKeys(tizEditor), ['tahsili', 'tahlili', 'all']);
    const tizPreview = ctx.getPreviewHtml();
    assert.ok(tizPreview.includes('data-grade="tahsili"'));
    assert.ok(tizPreview.includes('data-grade="tahlili"'));
    app.cancelPendingSave();
  }],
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
  ['Yalda part works for all counselors, auto-merges contiguous spans, preserves hidden study text, and renders pure Persian congratulations', (html) => {
    const { app, undo, ensureElement, getPreviewHtml, getEditorHtml } = createUndoTestContext(html);
    const bar = ensureElement('mobile-view-toggle-bar');
    bar.firstElementChild = createFakeElement();
    const state = app.getInitialState();
    state.planner.rowCount = 7;
    state.planner.hasNightRoutine = true;
    while (state.planner.blocks.length < 7) {
      state.planner.blocks.push(JSON.parse(JSON.stringify(state.planner.blocks[0])));
    }
    state.planner.blocks[3].sun = { topic: 'فارسی دهم درس ۴', tests: '۲۰ تست' };
    state.planner.blocks[4].sun = { topic: 'ریاضی فصل ۲', tests: '۱۵ تست' };
    app.setState(state);

    // Regular counselor sees bottom floating bar trigger on Page 2 Planner (and not on Cover)
    undo.setUserProfile({ id: 'u_counselor', username: 'c1', display_name: 'مشاور', role: 'counselor' });
    app.switchTab('cover');
    assert.equal(bar.getAttribute('data-yalda-available'), 'false');
    app.switchTab('planner');
    assert.equal(bar.getAttribute('data-yalda-available'), 'true');
    assert.ok(getEditorHtml().includes('btn-desktop-yalda-mode'), 'Counselor should see desktop Yalda chip');

    // Enter Yalda mode as counselor and mark 4 consecutive parts (3..6, including Night Routine at 6) via Shift+click
    assert.equal(app.enterYaldaMode(), true);
    assert.equal(app.isYaldaMode(), true);
    assert.equal(bar.getAttribute('data-yalda-mode'), 'true');
    assert.match(undo.renderPlannerClipboardBarHtml(), /btn-yalda-mode-done/);
    assert.equal(app.togglePlannerCellYalda('sun', 3, false), true);
    assert.equal(app.togglePlannerCellYalda('sun', 6, true), true);
    // Also mark a single non-adjacent part on Monday
    assert.equal(app.togglePlannerCellYalda('mon', 1, false), true);

    const sunSegments = app.getPlannerDaySegments('sun');
    assert.equal(sunSegments.length, 4, '3 normal cells + 1 merged 4-part Yalda segment');
    assert.deepEqual({ ...sunSegments[3] }, { type: 'yalda', startRow: 3, endRow: 6, span: 4 });

    // Underlying topic/tests are preserved and empty-unit warning is suppressed on Yalda cell
    assert.equal(app.getState().planner.blocks[3].sun.topic, 'فارسی دهم درس ۴');
    assert.equal(app.getState().planner.blocks[3].sun.tests, '۲۰ تست');
    assert.equal(app.getPlannerCellEmptyUnitWarning(app.getState().planner.blocks[3].sun), null);
    assert.ok(getEditorHtml().includes('متن قبلی محفوظ است'));

    // Preview HTML merges the 4 parts with colspan="4", renders pure congratulations (no mention of rest)
    const previewHtml = getPreviewHtml();
    assert.match(previewHtml, /colspan="4"[^>]*data-yalda-span="4"/);
    assert.match(previewHtml, /colspan="1"[^>]*data-yalda-span="1"/);
    assert.ok(previewHtml.includes('شب یلدا مبارک'));
    assert.ok(previewHtml.includes('با آرزوی شبی گرم، شاد و پر از لحظات قشنگ در کنار خانواده'));
    assert.ok(!previewHtml.includes('استراحت'), 'Yalda banner must not mention rest');

    // Customizing Yalda message & presets updates preview and normalizes cleanly
    const poetic = app.YALDA_MESSAGE_PRESETS.find(p => p.id === 'poetic');
    assert.equal(app.setPlannerYaldaMessage({ title: poetic.title, subtitle: poetic.subtitle }), true);
    assert.ok(getPreviewHtml().includes(poetic.title));
    assert.ok(getPreviewHtml().includes(poetic.subtitle));
    const roundtripped = app.normalizeState(JSON.parse(JSON.stringify(app.getState())));
    assert.equal(roundtripped.planner.blocks[3].sun.yalda, true);
    assert.equal(roundtripped.planner.blocks[6].sun.yalda, true);
    assert.equal(roundtripped.planner.yaldaTitle, poetic.title);
    assert.equal(roundtripped.planner.yaldaSubtitle, poetic.subtitle);

    // Shifting startDay keeps Yalda aligned with the row data
    undo.setPlannerStartDay(app.getState(), 'sun');
    assert.equal(app.getState().planner.blocks[3].mon.yalda, true);

    app.exitYaldaMode();
    assert.equal(app.isYaldaMode(), false);
    assert.equal(bar.getAttribute('data-yalda-mode'), 'false');
    app.cancelPendingSave();
  }],
  ['Yalda copy/paste, removal, and clear/undo work for counselors and admins and restore state', (html) => {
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

    // Regular counselor marks two parts as Yalda and copies one to another day
    undo.setUserProfile({ id: 'u_counselor', username: 'c1', display_name: 'مشاور', role: 'counselor' });
    app.switchTab('planner');
    assert.equal(app.enterYaldaMode(), true);
    app.togglePlannerCellYalda('sat', 0, false);
    app.togglePlannerCellYalda('sat', 1, false);
    app.exitYaldaMode();

    assert.match(getPreviewHtml(), /colspan="2"[^>]*data-yalda-span="2"/);
    app.copySinglePart('sat', 0);
    app.pasteClipboardAt('tue', 0);
    assert.equal(app.getState().planner.blocks[0].tue.yalda, true, 'Counselor copy/paste preserves Yalda');
    app.undoPlannerAction();
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[0].tue), false, 'Undo reverses pasted Yalda');

    // Admin also retains full Yalda access
    undo.setUserProfile({ id: 'u_admin', username: 'admin', display_name: 'مدیر', role: 'admin' });
    app.copySinglePart('sat', 0);
    app.pasteClipboardAt('wed', 0);
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[0].wed), true, 'Admin copy/paste preserves Yalda');

    // Removing Yalda on sat:0 restores preserved topic/tests underneath, Mobile Undo restores Yalda
    assert.equal(app.removeYaldaSinglePart('sat', 0), true);
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[0].sat), false);
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'زیست فصل ۱');
    assert.equal(app.getState().planner.blocks[0].sat.tests, '۳۰ تست');
    assert.equal(button.disabled, false);
    button.dispatchEvent(new Event('click'));
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[0].sat), true, 'Mobile Undo restores removed Yalda');

    // Clear Day clears Yalda cells too, and Undo restores them cleanly
    app.clearDay('sat');
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[0].sat), false);
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[1].sat), false);
    app.undoPlannerAction();
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[0].sat), true);
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[1].sat), true);
    assert.equal(app.getState().planner.blocks[1].sat.topic, 'شیمی فصل ۲');

    app.cancelPendingSave();
  }],
  ['Rest part coexists with Yalda, auto-merges contiguous spans separately from Yalda, preserves study text, and supports presets', (html) => {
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

    // Available only on Planner tab, alongside Yalda
    undo.setUserProfile({ id: 'u_counselor', username: 'c1', display_name: 'مشاور', role: 'counselor' });
    app.switchTab('cover');
    assert.equal(bar.getAttribute('data-rest-available'), 'false');
    app.switchTab('planner');
    assert.equal(bar.getAttribute('data-rest-available'), 'true');
    assert.equal(bar.getAttribute('data-yalda-available'), 'true');
    assert.ok(getEditorHtml().includes('btn-desktop-rest-mode'), 'Counselor should see desktop Rest chip');
    assert.ok(getEditorHtml().includes('btn-desktop-yalda-mode'), 'Counselor should see desktop Yalda chip');

    // Entering Rest mode exits Yalda mode cleanly
    assert.equal(app.enterYaldaMode(), true);
    assert.equal(app.isYaldaMode(), true);
    assert.equal(app.enterRestMode(), true);
    assert.equal(app.isRestMode(), true);
    assert.equal(app.isYaldaMode(), false);
    assert.equal(bar.getAttribute('data-rest-mode'), 'true');
    assert.equal(bar.getAttribute('data-yalda-mode'), 'false');
    assert.match(undo.renderPlannerClipboardBarHtml(), /btn-rest-mode-done/);

    // Mark sun:2..4 as Rest via Shift+click, sun:5..6 as Yalda, and mon:1 as single Rest
    assert.equal(app.togglePlannerCellRest('sun', 2, false), true);
    assert.equal(app.togglePlannerCellRest('sun', 4, true), true);
    assert.equal(app.togglePlannerCellRest('mon', 1, false), true);
    assert.equal(app.enterYaldaMode(), true);
    assert.equal(app.togglePlannerCellYalda('sun', 5, false), true);
    assert.equal(app.togglePlannerCellYalda('sun', 6, false), true);

    // Adjacent Rest and Yalda segments must remain separate
    const sunSegments = app.getPlannerDaySegments('sun');
    assert.equal(sunSegments.length, 4, '2 normal cells + 3-part Rest + 2-part Yalda');
    assert.deepEqual({ ...sunSegments[2] }, { type: 'rest', startRow: 2, endRow: 4, span: 3 });
    assert.deepEqual({ ...sunSegments[3] }, { type: 'yalda', startRow: 5, endRow: 6, span: 2 });

    // Switching a Yalda cell to Rest replaces Yalda cleanly while keeping preserved study text
    assert.equal(app.enterRestMode(), true);
    assert.equal(app.togglePlannerCellRest('sun', 5, false), true);
    assert.equal(app.isPlannerCellRest(app.getState().planner.blocks[5].sun), true);
    assert.equal(app.isPlannerCellYalda(app.getState().planner.blocks[5].sun), false);
    const updatedSunSegments = app.getPlannerDaySegments('sun');
    assert.deepEqual({ ...updatedSunSegments[2] }, { type: 'rest', startRow: 2, endRow: 5, span: 4 });
    assert.deepEqual({ ...updatedSunSegments[3] }, { type: 'yalda', startRow: 6, endRow: 6, span: 1 });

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
    assert.equal(roundtripped.planner.blocks[6].sun.yalda, true);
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
  ['Safari < 16.4 compatibility: zero regex lookbehinds in src/js and long highlighted sentence split works', (html) => {
    const srcJsDir = path.join(ROOT_DIR, 'src', 'js');
    for (const file of listOrderedFiles(srcJsDir, '.js')) {
      const content = fs.readFileSync(path.join(srcJsDir, file), 'utf8');
      assert.equal(
        /\(\?<[=!]/.test(content),
        false,
        `Found ES2018 lookbehind in src/js/${file} (breaks Safari < 16.4)`
      );
    }
    const { app } = createAppTestContext({ html });
    const longLine = `${'مرور دقیق [[hl]]فصل اول زیست[[/hl]] با تست زمان‌دار. '.repeat(9)}جمع‌بندی نهایی!`;
    const pages = app.partitionStudentNotes(longLine, 430, 580);
    assert.ok(Array.isArray(pages) && pages.length >= 1);
    const joined = pages.flat().join(' ');
    assert.ok(joined.includes('[[hl]]فصل اول زیست[[/hl]]'));
    assert.ok(joined.includes('جمع‌بندی نهایی!'));
    app.cancelPendingSave();
  }],
  ['logout falls back to local signOut when network signOut fails or browser is offline', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const signOutCalls = [];
    const wireAutoConfirm = () => {
      sandbox.document.body.appendChild = (overlay) => {
        const confirmBtn = createFakeElement('btn-modal-confirm');
        const origQuery = overlay.querySelector;
        overlay.querySelector = (sel) => (sel === '#btn-modal-confirm' ? confirmBtn : origQuery(sel));
        setTimeout(() => confirmBtn.dispatchEvent(new Event('click')), 0);
      };
    };

    // Case 1: online global signOut returns an error -> must invoke scope: 'local'
    wireAutoConfirm();
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'u-logout-1' } });
    sync.setUserProfile({ id: 'u-logout-1', role: 'counselor', display_name: 'مشاور ۱' });
    sync.setMockClient({
      auth: {
        signOut: async (opts) => {
          signOutCalls.push(opts || null);
          if (!opts) return { error: new Error('network failed') };
          return { error: null };
        },
      },
    });
    sync.handleLogout();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(signOutCalls.length, 2);
    assert.equal(signOutCalls[0], null);
    assert.deepEqual({ ...signOutCalls[1] }, { scope: 'local' });

    // Case 2: offline -> directly calls scope: 'local'
    signOutCalls.length = 0;
    sandbox.navigator.onLine = false;
    sync.setAuthSession({ access_token: 'tok-2', user: { id: 'u-logout-2' } });
    sync.handleLogout();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(signOutCalls.length, 1);
    assert.deepEqual({ ...signOutCalls[0] }, { scope: 'local' });
    app.cancelPendingSave();
  }],
  ['manual save and force-overwrite errors after a prior sync are not swallowed', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'stu-manual-err';
    const state = app.getInitialState();
    state.student.fullName = 'نرگس راد';
    app.setState(state);
    app.cancelPendingSave();

    let shouldFail = false;
    sync.setMockClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: studentId, full_name: 'نرگس راد', updated_at: '2026-12-15T10:00:00.000Z' },
              error: null,
            }),
          }),
        }),
        update: (payload) => {
          const chain = {
            eq: () => chain,
            select: () => ({
              maybeSingle: async () => {
                if (shouldFail) {
                  return { data: null, error: { message: 'Bad Request', status: 400 } };
                }
                return {
                  data: {
                    id: studentId,
                    counselor_id: 'c-1',
                    full_name: payload.full_name,
                    field_of_study: payload.field_of_study,
                    weeks_passed: payload.weeks_passed,
                    school_name: payload.school_name,
                    updated_at: payload.updated_at,
                  },
                  error: null,
                };
              },
            }),
          };
          return chain;
        },
      }),
    });
    sync.setAuthSession({ access_token: 'tok', user: { id: 'c-1' } });
    sync.setActiveStudentTracking(studentId, 'c-1', 'نرگس راد', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();

    // First sync succeeds -> lastSyncedEditVersion === localEditVersion
    const first = await sync.flushCloudSync({ silent: true });
    assert.equal(first.ok, true);
    assert.equal(sync.getStatus().lastSyncedEditVersion, sync.getStatus().localEditVersion);

    // Subsequent manual save fails with non-retryable 400 -> must set cloudSyncFailed = true (not swallowed!)
    shouldFail = true;
    sync.saveCurrentPlanAsStudent();
    await new Promise((r) => setTimeout(r, 25));
    const st = sync.getStatus();
    assert.equal(st.cloudSyncFailed, true, 'Manual save error must set cloudSyncFailed instead of being swallowed');
    assert.equal(st.pendingCloudSync, true);
    app.cancelPendingSave();
  }],
  ['startup blank fallback without local draft clears stale activeStudentId instead of binding empty plan', async (html) => {
    const { app, sandbox, storage } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const uid = 'u-startup-offline';
    storage.set(`forootan_kia_active_student_${uid}`, 'stu-server-real');
    storage.set(`forootan_kia_active_student_name_${uid}`, 'امیرحسین واقعی');
    storage.set(`forootan_kia_active_student_updated_at_${uid}`, '2026-12-15T10:00:00.000Z');
    sandbox.navigator.onLine = false;
    sync.setAuthSession({ access_token: 'tok', user: { id: uid } });
    sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور تست' });

    await sync.loadWorkspaceForCurrentUser();
    assert.equal(sync.getStatus().activeStudentId, null, 'Offline blank fallback must not stay bound to server student');
    assert.equal(storage.has(`forootan_kia_active_student_${uid}`), false);
    app.cancelPendingSave();
  }],
  ['keepalive blocks during unresolved conflict or failed sync and does not lock unnamed initial name', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'stu-ka-1';
    const state = app.getInitialState();
    state.student.fullName = 'عل';
    app.setState(state);
    app.cancelPendingSave();

    let fetchCount = 0;
    sandbox.fetch = async () => {
      fetchCount += 1;
      return {
        ok: true,
        json: async () => [{ id: studentId, full_name: 'عل', updated_at: '2026-12-15T10:05:00.000Z' }],
      };
    };

    sync.setAuthSession({
      access_token: 'valid-tok',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'c-1' },
    });
    sync.setActiveStudentTracking(studentId, 'c-1', 'دانش‌آموز بدون نام', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();

    // Conflict modal open -> keepalive must NOT dispatch
    sync.setSyncConflictModalOpen(true);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'conflict' });
    sync.setSyncConflictModalOpen(false);

    // Deferred conflict -> keepalive must NOT dispatch
    sync.setDeferredSyncConflictKey(`${studentId}|2026-12-15T10:01:00.000Z`);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'conflict' });
    sync.setDeferredSyncConflictKey('');

    // Permanent sync failure -> keepalive must NOT dispatch
    sync.setCloudSyncFailed(true);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'syncFailed' });
    sync.setCloudSyncFailed(false);
    assert.equal(fetchCount, 0);

    // Unnamed student keepalive succeeds -> must NOT lock activeStudentOriginalName to partial name 'عل'
    const kaRes = sync.flushCloudSyncKeepalive();
    assert.deepEqual({ ...kaRes }, { sent: true, reason: 'dispatched' });
    await sync.getStatus().cloudSyncInFlightPromise;
    assert.equal(sync.getStatus().activeStudentOriginalName, 'دانش‌آموز بدون نام');
    app.getState().student.fullName = 'علی رضایی';
    assert.equal(sync.hasActiveStudentNameChanged(), false);
    app.cancelPendingSave();
  }],
  ['session sign-out aborts reset flush, New Plan invalidates background openStudentById, and createNewCloudStudent preserves mid-flight edits', async (html) => {
    const { app, sandbox, ensureElement } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;

    // 1. Sign-out during flushActiveStudentBeforeReset must return false
    let releaseSync = null;
    sync.setMockClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: () => new Promise((resolve) => {
              releaseSync = () => resolve({ data: { id: 'stu-a', full_name: 'الف', updated_at: '2026-12-15T10:00:00.000Z' }, error: null });
            }),
          }),
        }),
        update: () => {
          const chain = {
            eq: () => chain,
            select: () => ({ maybeSingle: async () => ({ data: { id: 'stu-a', full_name: 'الف', updated_at: '2026-12-15T10:01:00.000Z' }, error: null }) }),
          };
          return chain;
        },
      }),
    });
    const stA = app.getInitialState();
    stA.student.fullName = 'الف';
    app.setState(stA);
    app.cancelPendingSave();
    sync.setAuthSession({ access_token: 'tok-a', user: { id: 'u-a' } });
    sync.setActiveStudentTracking('stu-a', 'u-a', 'الف', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();
    const resetFlushPromise = sync.flushActiveStudentBeforeReset();
    sync.resetWorkspaceOnSignOut();
    releaseSync();
    assert.equal(await resetFlushPromise, false, 'Sign-out mid-flush must abort reset');

    // 2. Background openStudentById must not clobber handleNewPlan
    let resolveBgOpen = null;
    sync.setAuthSession({ access_token: 'tok-b', user: { id: 'u-b' } });
    sync.setUserProfile({ id: 'u-b', role: 'counselor', display_name: 'مشاور ب' });
    sync.setMockClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: () => new Promise((resolve) => {
              const remotePlan = app.getInitialState();
              remotePlan.student.fullName = 'پرونده قدیمی';
              resolveBgOpen = () => resolve({
                data: { id: 'stu-old', counselor_id: 'u-b', full_name: 'پرونده قدیمی', plan_data: remotePlan, updated_at: '2026-12-15T10:00:00.000Z' },
                error: null,
              });
            }),
          }),
        }),
      }),
    });
    const bgOpenPromise = sync.openStudentById('stu-old', { abortOnLocalEdit: true, silent: true });
    sandbox.document.body.appendChild = (overlay) => {
      const confirmBtn = createFakeElement('btn-modal-confirm');
      const origQuery = overlay.querySelector;
      overlay.querySelector = (sel) => (sel === '#btn-modal-confirm' ? confirmBtn : origQuery(sel));
      setTimeout(() => confirmBtn.dispatchEvent(new Event('click')), 0);
    };
    sync.handleNewPlan();
    await new Promise((r) => setTimeout(r, 25));
    resolveBgOpen();
    assert.equal(await bgOpenPromise, false, 'Stale background openStudentById must abort after New Plan');
    assert.equal(app.getState().student.fullName, '');

    // 3. createNewCloudStudent({ fromCurrentState: true }) preserves edits typed while insert is in-flight
    let resolveInsert = null;
    const planToSave = app.getInitialState();
    planToSave.student.fullName = 'سارا جدید';
    planToSave.planner.blocks[0].sat.topic = 'نسخه اول';
    app.setState(planToSave);
    app.cancelPendingSave();
    sync.setStudentsListCache([]);
    sync.setMockClient({
      from: () => ({
        insert: (payload) => ({
          select: () => ({
            single: () => new Promise((resolve) => {
              resolveInsert = () => resolve({
                data: {
                  id: 'stu-new-1',
                  counselor_id: 'u-b',
                  full_name: payload.full_name,
                  plan_data: payload.plan_data,
                  updated_at: '2026-12-15T11:00:00.000Z',
                },
                error: null,
              });
            }),
          }),
        }),
      }),
    });
    const createPromise = sync.createNewCloudStudent({ fromCurrentState: true });
    await new Promise((r) => setTimeout(r, 0));
    // User types while insert is in flight
    app.getState().planner.blocks[0].sat.topic = 'ویرایش حین ذخیره';
    sync.markLocalEditDirty();
    resolveInsert();
    const created = await createPromise;
    assert.equal(created?.id, 'stu-new-1');
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'ویرایش حین ذخیره');
    assert.equal(sync.getStatus().pendingCloudSync, true);
    app.cancelPendingSave();

    // 4. Duplicate update uses monotonic getNextSyncTimestamp (never earlier than dupStudent.updated_at)
    let capturedUpdateTimestamp = null;
    sync.setActiveStudentTracking(null);
    sync.setStudentsListCache([{ id: 'stu-dup', counselor_id: 'u-b', full_name: 'سارا جدید', updated_at: '2099-01-01T00:00:00.000Z' }]);
    sync.setMockClient({
      from: () => ({
        update: (payload) => {
          capturedUpdateTimestamp = payload.updated_at;
          return {
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'stu-dup',
                    counselor_id: 'u-b',
                    full_name: payload.full_name,
                    plan_data: payload.plan_data,
                    updated_at: payload.updated_at,
                  },
                  error: null,
                }),
              }),
            }),
          };
        },
      }),
    });
    await sync.createNewCloudStudent({ fromCurrentState: true });
    assert.ok(Date.parse(capturedUpdateTimestamp) > Date.parse('2099-01-01T00:00:00.000Z'));

    // 5. resetWorkspaceOnSignOut clears admin counselor filter & modal DOM completely
    const filterEl = ensureElement('students-counselor-filter');
    filterEl.classList.remove('hidden');
    filterEl.innerHTML = '<option value="c2">مشاور مخفی</option>';
    filterEl.value = 'c2';
    const searchEl = ensureElement('students-search-input');
    searchEl.value = 'جستجو';
    const listEl = ensureElement('students-modal-list');
    listEl.innerHTML = '<div>leak</div>';
    const adminListEl = ensureElement('admin-counselors-list');
    adminListEl.innerHTML = '<div>admin-leak</div>';
    const newPassEl = ensureElement('new-counselor-password');
    newPassEl.type = 'text';
    newPassEl.value = 'secret123';

    sync.resetWorkspaceOnSignOut();
    assert.equal(filterEl.classList.contains('hidden'), true);
    assert.equal(filterEl.value, '');
    assert.equal(filterEl.innerHTML.includes('مشاور مخفی'), false);
    assert.equal(searchEl.value, '');
    assert.equal(listEl.innerHTML, '');
    assert.equal(adminListEl.innerHTML, '');
    assert.equal(newPassEl.value, '');
    assert.equal(newPassEl.type, 'password');

    // Offline counselor opening Students modal also enforces hidden/empty counselor filter
    filterEl.classList.remove('hidden');
    filterEl.value = 'c2';
    ensureElement('students-manager-modal');
    sandbox.navigator.onLine = false;
    sync.setUserProfile({ id: 'u-c', role: 'counselor', display_name: 'مشاور' });
    sync.openStudentsModal();
    assert.equal(filterEl.classList.contains('hidden'), true);
    assert.equal(filterEl.value, '');
    app.cancelPendingSave();
  }],
  ['desktop tab CSS allows shrinking beside fullscreen button and serve.mjs blocks backslash open redirects', async () => {
    const mobileCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '03-editor-mobile.css'), 'utf8');
    assert.equal(
      /^\.editor-tab-btn\s*\{\s*flex-shrink:\s*0\s*!important;\s*\}/m.test(mobileCss),
      false,
      'Global .editor-tab-btn { flex-shrink: 0 !important; } must not clip #btn-editor-fullscreen on desktop'
    );
    assert.ok(mobileCss.includes('body:not(.pc-editor-fullscreen) #editor-nav-tabs .editor-tab-btn'));

    // serve.mjs rejects backslash and encoded-backslash paths
    assert.deepEqual(resolveSafeFilePath('/\\assets', path.join(ROOT_DIR, 'dist')), { errorStatus: 400, filePath: null });
    assert.deepEqual(resolveSafeFilePath('/%5Cassets', path.join(ROOT_DIR, 'dist')), { errorStatus: 400, filePath: null });

    // Live HTTP test for canonical directory redirects (no protocol-relative Location)
    const server = createStaticServer(path.join(ROOT_DIR, 'dist'));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const rawGet = (reqPath) => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: reqPath, method: 'GET' }, (res) => {
        res.resume();
        resolve({ status: res.statusCode, location: res.headers.location || null });
      });
      req.on('error', reject);
      req.end();
    });
    try {
      const backslashRes = await rawGet('/\\assets');
      assert.equal(backslashRes.status, 400);
      assert.equal(backslashRes.location, null);

      const doubleSlashRes = await rawGet('//assets');
      assert.equal(doubleSlashRes.status, 301);
      assert.equal(doubleSlashRes.location, '/assets/');

      const dirQueryRes = await rawGet('/assets?v=2');
      assert.equal(dirQueryRes.status, 301);
      assert.equal(dirQueryRes.location, '/assets/?v=2');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }],
  ['performance optimizations: compactJs edge cases, direct preview patchers, empty-unit cache, and non-blocking SW optional assets', (html) => {
    // 1. compactJs preserves tricky JS grammar (regex vs division, property keywords, template expressions, operators)
    const trickySamples = [
      'function f(a, b) { if (a) /foo\\/bar/.test(b); return (a + b) / 2; }',
      'const x = obj.return / 2; const y = 1 .toString(); const z = a + +b - -c;',
      'const s = `hello ${a ? `nested ${b / 2}` : /re\\/x/.source} // not a comment`;',
      'function g() { const r = /[/*]+/g; /* block\ncomment */ return\n42; }',
    ];
    for (const sample of trickySamples) {
      const compacted = compactJs(sample);
      new vm.Script(compacted);
      assert.ok(!compacted.includes('block\ncomment'), 'Block comments must be stripped');
    }
    assert.equal(vm.runInNewContext(`(${compactJs('function g() { /* multi\nline */ return\n42; }')})()`), undefined, 'Newline after return (ASI) must be preserved');
    assert.ok(compactJs('const s = `a // b /* c */`;').includes('a // b /* c */'), 'Template literal text must remain verbatim');
    assert.ok(compactJs('const y = 1 .toString();').includes('1 .toString()'), 'Space before numeric property dot must be preserved');
    assert.ok(compactJs('const z = a + +b - -c;').includes('+ +') && compactJs('const z = a + +b - -c;').includes('- -'), 'Unary +/- separation must be preserved');
    const htmlTpl = '<!-- strip -->\n  <div>ok</div>\n  <pre>\n    keep\n  </pre>';
    const compactedTpl = compactHtmlTemplate(htmlTpl);
    assert.ok(!compactedTpl.includes('strip'));
    assert.ok(compactedTpl.includes('\n    keep\n'));

    // 2. Direct preview data attributes exist for Video Classes, General Books, and Student Notes grid
    const ctx = createAppTestContext({ html, innerWidth: 1280, innerHeight: 800 });
    const { app } = ctx;
    const state = app.getInitialState();
    state.student.fieldOfStudy = 'علوم تجربی';
    state.student.extraNotes = 'نکته اول\nنکته دوم';
    state.report.showVideoClasses = true;
    state.report.videoClasses = [{ id: 'vc_1', subject: 'زیست', source: 'آکادمی', progress: 'جلسه ۳' }];
    app.setState(state);
    const previewHtml = ctx.getPreviewHtml();
    assert.ok(previewHtml.includes('data-student-notes-grid="0"'), 'Page 3 must expose data-student-notes-grid="0" for direct patching');
    assert.ok(previewHtml.includes('data-video-class-id="vc_1"'), 'Video class preview row must carry data-video-class-id');
    assert.ok(previewHtml.includes('data-field="progress"'), 'Video class preview cells must carry data-field');

    // General report preview rows carry data-book-id & data-field
    const genState = app.getInitialState();
    genState.student.fieldOfStudy = 'عمومی';
    genState.report.books = [{ id: 'b_1', name: 'کتاب تست', topicsCovered: 'فصل ۱', notes: 'خوب' }];
    app.setState(genState);
    const genPreviewHtml = ctx.getPreviewHtml();
    assert.ok(genPreviewHtml.includes('data-book-id="b_1"'), 'General report preview row must carry data-book-id');
    assert.ok(genPreviewHtml.includes('data-field="topicsCovered"'), 'General report preview cells must carry data-field');

    // 3. Planner editor emits data-part-cols for direct CSS fullscreen sizing (replacing :has)
    app.switchTab('planner');
    assert.ok(ctx.getEditorHtml().includes(`data-part-cols="${genState.planner.rowCount}"`), 'Planner scroll wrapper must set data-part-cols');
    const mobileCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', '03-editor-mobile.css'), 'utf8');
    assert.ok(!mobileCss.includes(':has('), '03-editor-mobile.css should use direct attributes/classes instead of :has()');

    // 4. Empty-unit warning cache returns consistent results across repeated lookups
    const w1 = app.getPlannerCellEmptyUnitWarning({ topic: 'فارسی دهم درس ۴', tests: '' });
    const w2 = app.getPlannerCellEmptyUnitWarning({ topic: 'فارسی دهم درس ۴', tests: '' });
    const wNone = app.getPlannerCellEmptyUnitWarning({ topic: 'فارسی دهم درس ۳', tests: '' });
    assert.ok(w1 && w1.hasWarning && w1.signature === 'farsi:10:4');
    assert.deepEqual(w2, w1);
    assert.equal(wNone, null);

    // 5. Service Worker keeps heavy non-critical assets in OPTIONAL_ASSETS rather than blocking CORE_ASSETS
    const swText = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
    const coreMatch = swText.match(/const CORE_ASSETS = \[([\s\S]*?)\];/);
    const optMatch = swText.match(/const OPTIONAL_ASSETS = \[([\s\S]*?)\];/);
    assert.ok(coreMatch && optMatch, 'sw.js must define CORE_ASSETS and OPTIONAL_ASSETS');
    assert.ok(!coreMatch[1].includes('cover-autumn-bg.jpg') && !coreMatch[1].includes('icon-512.png'), 'Heavy seasonal covers & 512px icons must not block SW install in CORE_ASSETS');
    assert.ok(optMatch[1].includes('cover-autumn-bg.jpg') && optMatch[1].includes('icon-512.png'), 'Heavy optional assets must still be pre-cached via OPTIONAL_ASSETS');
    app.cancelPendingSave();
  }],
  ['responsiveness optimizations: SVG sprite reuse, hidden-preview deferral, direct-patch cache invalidation, and name-key cache', (html) => {
    // 1. Template includes shared SVG symbol sprite and planner editor uses <use href="#sp-ico-...">
    assert.ok(html.includes('id="sp-ico-copy"') && html.includes('id="sp-ico-trash"'), 'HTML must include shared planner SVG symbol sprite');
    const ctx = createAppTestContext({ html, innerWidth: 1280, innerHeight: 800, exposeCloudSyncForTest: true });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;
    const sample = app.getSampleState();
    app.setState(sample);
    app.switchTab('planner');
    const plannerHtml = ctx.getEditorHtml();
    assert.ok(plannerHtml.includes('href="#sp-ico-copy"'), 'Planner cards must reference #sp-ico-copy symbol');
    assert.ok(plannerHtml.includes('href="#sp-ico-trash"'), 'Planner cards must reference #sp-ico-trash symbol');

    // 2. Hidden-preview deferral skips building A4 HTML when mobile preview panel is display:none and flushes when shown
    const mobCtx = createAppTestContext({ html, innerWidth: 390, innerHeight: 844, exposeCloudSyncForTest: true });
    const mobSync = mobCtx.sandbox.cloudSyncTest;
    const mobEditor = mobCtx.ensureElement('editor-panel-wrapper');
    const mobPreview = mobCtx.ensureElement('preview-panel-wrapper');
    mobCtx.app.setState(mobCtx.app.getInitialState());
    mobSync.setMobileView('editor');
    assert.equal(mobPreview.style.display, 'none');
    const prevHtmlBeforeHiddenEdit = mobCtx.getPreviewHtml();
    const updatedState = structuredClone(mobCtx.app.getState());
    updatedState.student.fullName = 'دانش‌آموز مخفی موبایل';
    mobCtx.app.setState(updatedState);
    assert.equal(mobSync.getPreviewIsDirty(), true, 'renderPreviewPages must defer & mark previewIsDirty when preview panel is hidden');
    assert.equal(mobCtx.getPreviewHtml(), prevHtmlBeforeHiddenEdit, 'Hidden preview DOM must not be rebuilt while hidden on mobile editor');
    assert.equal(mobEditor.style.display, 'flex');
    mobSync.setMobileView('preview');
    assert.equal(mobSync.getPreviewIsDirty(), false, 'Switching to mobile preview must flush deferred preview render');
    assert.ok(mobCtx.getPreviewHtml().includes('دانش‌آموز مخفی موبایل'), 'Flushed mobile preview must contain latest student name');
    mobCtx.app.cancelPendingSave();

    // 3. Direct planner preview cell cache hits on repeated typing and invalidates on patchPreviewPage
    const wrapper = ensureElement('pdf-pages-wrapper');
    let queryCount = 0;
    const makeMockPlannerDom = (versionTag) => {
      const topicText = createFakeElement();
      const topicInner = createFakeElement();
      const testBar = createFakeElement();
      const td = createFakeElement();
      td.isConnected = true;
      td._v = versionTag;
      td.hasAttribute = () => false;
      td.querySelector = (sel) => {
        if (sel === '.planner-topic-text') return topicText;
        if (sel === '.planner-topic-inner') return topicInner;
        if (sel === '.planner-test-bar') return testBar;
        return null;
      };
      const tr = createFakeElement();
      tr.querySelector = (sel) => (sel === 'td[data-row="0"]' ? td : null);
      return { tr, td, topicInner };
    };
    let currentMock = makeMockPlannerDom('v1');
    const origWrapperQs = wrapper.querySelector;
    wrapper.querySelector = (sel) => {
      if (sel === '.page-planner tbody tr[data-day="sat"]') {
        queryCount += 1;
        return currentMock.tr;
      }
      return origWrapperQs ? origWrapperQs.call(wrapper, sel) : null;
    };
    sandbox.requestAnimationFrame = noop;
    assert.equal(sync.patchPlannerPreviewCellDirect('sat', 0, 'topic', 'ریاضی ۱'), true);
    assert.equal(queryCount, 1);
    assert.equal(currentMock.topicInner.textContent, 'ریاضی ۱');
    assert.equal(sync.patchPlannerPreviewCellDirect('sat', 0, 'topic', 'ریاضی ۲'), true);
    assert.equal(queryCount, 1, 'Second direct cell patch should reuse cached preview cell nodes');
    assert.equal(currentMock.topicInner.textContent, 'ریاضی ۲');
    // Simulate stale node after rebuild (isConnected = false) -> must re-query and patch new node
    currentMock.td.isConnected = false;
    currentMock = makeMockPlannerDom('v2');
    assert.equal(sync.patchPlannerPreviewCellDirect('sat', 0, 'topic', 'فیزیک ۳'), true);
    assert.equal(queryCount, 2, 'Disconnected cached node must trigger fresh DOM lookup');
    assert.equal(currentMock.topicInner.textContent, 'فیزیک ۳');
    wrapper.querySelector = origWrapperQs;

    // 4. Report direct cell patch uses pre-seeded _knownRowH without reading offsetHeight synchronously
    let offsetHeightReads = 0;
    const mockReportTr = createFakeElement();
    mockReportTr._knownRowH = 28;
    Object.defineProperty(mockReportTr, 'offsetHeight', {
      get() { offsetHeightReads += 1; return 28; },
      configurable: true,
    });
    const mockReportTd = createFakeElement();
    mockReportTd.isConnected = true;
    mockReportTd.closest = (sel) => (sel === 'tr' ? mockReportTr : null);
    wrapper.querySelector = (sel) => (
      sel === '.page-report td[data-grade="grade10"][data-subject="zist10"][data-row="status"]'
        ? mockReportTd
        : null
    );
    assert.equal(sync.patchReportPreviewCellDirect('tajrobi', 'grade10', 'zist10', 'status', 'فصل ۱'), true);
    assert.equal(offsetHeightReads, 0, 'patchReportPreviewCellDirect must reuse _knownRowH without forcing synchronous layout');
    assert.equal(mockReportTr._prevDirectRowH, 28);
    wrapper.querySelector = origWrapperQs;

    // 5. findDuplicateStudentByName WeakMap cache stays accurate after in-place full_name mutation
    const cachedStu = { id: 'stu-cache-1', counselor_id: 'c-1', full_name: 'علي رضايي' };
    sync.setStudentsListCache([cachedStu]);
    assert.equal(sync.findDuplicateStudentByName('علی رضایی', { counselorId: 'c-1' })?.id, 'stu-cache-1');
    cachedStu.full_name = 'سارا کریمی';
    assert.equal(sync.findDuplicateStudentByName('علی رضایی', { counselorId: 'c-1' }), null, 'Renamed student must invalidate cached name key');
    assert.equal(sync.findDuplicateStudentByName('سارا كريمي', { counselorId: 'c-1' })?.id, 'stu-cache-1');

    // 6. Coalesced student notes direct patch flushes synchronously via flushScheduledPagePatches
    const stNotes = app.getSampleState();
    stNotes.student.extraNotes = 'نکته اولیه';
    app.setState(stNotes);
    app.getState().student.extraNotes = 'نکته تازه پس از فلاش';
    assert.equal(sync.scheduleStudentNotesDirectPatch(), true);
    assert.equal(ctx.getPreviewHtml().includes('نکته تازه پس از فلاش'), false, 'Coalesced notes patch should wait for rAF/flush rather than rebuilding synchronously on keystroke');
    sync.flushScheduledPagePatches();
    assert.ok(ctx.getPreviewHtml().includes('نکته تازه پس از فلاش'), 'flushScheduledPagePatches must flush coalesced extraNotes patch to preview');
    app.cancelPendingSave();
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
