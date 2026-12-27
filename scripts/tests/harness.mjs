import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildIndexHtmlString, DIST_INDEX_PATH } from '../build.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const APP_BUNDLE_ID = 'custom-app-bundle';
export const noop = () => {};
export { DIST_INDEX_PATH };

export function getAttr(attrs, name) {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null;
}

export function createFakeElement(id = '') {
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
        getActiveTab: () => activeTab,
        setUserProfile: profile => { currentUserProfile = profile; updateHeaderAccountUI(); },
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
        patchVideoClassPreviewCellDirect,
        patchGeneralBookPreviewCellDirect,
        prefetchStudentsList,
        fetchStudentsList,
        checkAndFixAllDomOverflow,
        invalidateOverflowVerification,
        getVerifiedOverflowSections: () => ({ ...verifiedOverflowSections }),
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

export function createUndoTestContext(html) {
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
