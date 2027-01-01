import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildIndexHtmlString } from '../build.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const APP_BUNDLE_ID = 'custom-app-bundle';
export const noop = () => {};

const QUIET_CONSOLE = { log: noop, info: noop, warn: noop, error: noop, debug: noop };
const activeCleanups = new Set();

export function cleanupAllTestContexts() {
  for (const fn of activeCleanups) {
    try { fn(); } catch { /* ignore teardown errors */ }
  }
  activeCleanups.clear();
}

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

const UNDO_HOOKS = `
window.undoTest = {
  bindGlobalEvents, attachTextInputUndoHistory, ensureHighlightFieldHistory,
  setEditableFieldValue, getEditableFieldValue, updateMobileUndoButton,
  getMobileUndoAction, handleMobileUndo, recordTextInputUndoCheckpoint,
  syncTextInputUndoCurrent, applyHighlightFromCurrentSelection,
  renderPlannerClipboardBarHtml, bindPlannerEditorEvents, truncateHighlightedText,
  setHighlightSelection: (el, start, end) => { highlightToolbarContext = { el, start, end }; },
  setActiveTab: tab => { activeTab = tab; },
  getActiveTab: () => activeTab,
  setUserProfile: profile => { currentUserProfile = profile; updateHeaderAccountUI(); },
  renderPlannerEditorHtml, setPlannerStartDay, syncAuthColorScheme,
};`;

const CLOUD_SYNC_HOOKS = `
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
  flushPendingSave, flushCloudSync, flushCloudSyncKeepalive, flushActiveStudentBeforeReset,
  hasActiveStudentNameChanged, hasRemoteTimestampChanged,
  handleLogout, handleNewPlan, resetWorkspaceOnSignOut, loadWorkspaceForCurrentUser,
  openStudentById, openStudentsModal, createNewCloudStudent, saveCurrentPlanAsStudent,
  handlePushNavigationTarget, consumePendingPushNavigationParams,
  sanitizeMeasuredHeightsCache, initApp, closeSyncConflictModal,
  findDuplicateStudentByName, fetchStudentsList, setMobileView,
  getPreviewIsDirty: () => previewIsDirty, getEncodedPdfCaptureCss,
  initAuthSystem, bindCloudAndModalEvents, drainOfflinePendingSyncQueue,
  getOfflinePendingStudent, getOfflinePendingCount, stashStudentToOfflinePendingQueue,
  deleteCloudStudent, callManageCounselors, fetchUrlAsDataUri, syncImportedJsonWithServer,
  createBlackoutSafeSupabaseFetch, getSwitchableAuthStorage, isDefinitiveAuthError,
  markServerUnreachable, markServerReachable, isEffectivelyOffline,
  syncStudentsSnapshotsForOffline, getOfflineReadinessStats, hydrateOfflineVaultIds,
  getStudentSnapshotFromOfflineCacheAsync, putStudentSnapshotsBatchInVault,
  getStatus: () => ({
    activeStudentId, activeStudentOriginalName, pendingCloudSync, cloudSyncFailed,
    isSyncConflictModalOpen, deferredSyncConflictKey, cloudSyncInFlightPromise,
    needsOnlineAuthVerification, isServerTemporarilyUnreachable: isServerTemporarilyUnreachable(),
  }),
};`;

let cachedSourceHtml = null;
let cachedBaseBundle = null;
const compiledScriptCache = new Map();

function getCompiledBundleScript(compiledHtml, { exposeUndoForTest, exposeCloudSyncForTest }) {
  const html = compiledHtml || cachedSourceHtml || buildIndexHtmlString().html;
  if (html !== cachedSourceHtml) {
    cachedSourceHtml = html;
    compiledScriptCache.clear();
    const match = html.match(/<script\s+id="custom-app-bundle"[^>]*>([\s\S]*?)<\/script>/);
    if (!match || !match[1]) {
      throw new Error(`Could not extract #${APP_BUNDLE_ID} from compiled src/ HTML`);
    }
    cachedBaseBundle = match[1];
  }
  const cacheKey = `${exposeUndoForTest ? 1 : 0}:${exposeCloudSyncForTest ? 1 : 0}`;
  if (compiledScriptCache.has(cacheKey)) return compiledScriptCache.get(cacheKey);

  let code = cachedBaseBundle;
  if (exposeUndoForTest || exposeCloudSyncForTest) {
    const closingIife = code.lastIndexOf('})();');
    assert.ok(closingIife > 0, 'App bundle must end with an IIFE');
    const hooks = `${exposeUndoForTest ? UNDO_HOOKS : ''}${exposeCloudSyncForTest ? CLOUD_SYNC_HOOKS : ''}`;
    code = code.slice(0, closingIife) + hooks + code.slice(closingIife);
  }
  const script = new vm.Script(code, { filename: 'custom-app-bundle.js' });
  compiledScriptCache.set(cacheKey, script);
  return script;
}

export function createAppTestContext({
  innerWidth = 1280,
  innerHeight = 800,
  html = null,
  exposeUndoForTest = false,
  exposeCloudSyncForTest = false,
  prefersDark = null,
  initialStorage = null,
  initialAuthLocked = false,
  verbose = false,
} = {}) {
  const storage = new Map();
  if (initialStorage && typeof initialStorage === 'object') {
    for (const [k, v] of Object.entries(initialStorage)) {
      if (v !== null && v !== undefined) storage.set(k, String(v));
    }
  }
  const session = new Map();
  const elements = new Map();
  const trackedTimeouts = new Set();
  const trackedIntervals = new Set();
  let systemPrefersDark = Boolean(prefersDark);
  const darkMediaListeners = new Set();
  const lightMediaListeners = new Set();

  const ensureElement = (id) => {
    if (!elements.has(id)) elements.set(id, createFakeElement(id));
    return elements.get(id);
  };

  const previewWrapper = createFakeElement('pdf-pages-wrapper');
  let latestPreviewHtml = '';
  Object.defineProperty(previewWrapper, 'innerHTML', {
    get: () => latestPreviewHtml,
    set: (val) => { latestPreviewHtml = String(val ?? ''); },
    enumerable: true,
    configurable: true,
  });
  elements.set('pdf-pages-wrapper', previewWrapper);

  const editorPanel = ensureElement('editor-content-panel');
  const dossierCounter = ensureElement('dossier-notes-counter');
  const counselorCounter = ensureElement('dossier-counselor-notes-counter');
  const versionBadge = ensureElement('app-version-badge');
  const metaThemeColor = createFakeElement('meta-theme-color');
  metaThemeColor.setAttribute('name', 'theme-color');
  metaThemeColor.setAttribute('content', '#f1f5f9');
  const docBody = createFakeElement('body');
  if (initialAuthLocked) docBody.classList.add('auth-locked');

  const createMockMatchMedia = () => (query) => {
    const q = String(query || '');
    const isDarkQuery = q.includes('prefers-color-scheme: dark');
    const isLightQuery = q.includes('prefers-color-scheme: light');
    const targetSet = isDarkQuery ? darkMediaListeners : (isLightQuery ? lightMediaListeners : new Set());
    return {
      media: q,
      get matches() {
        if (isDarkQuery) return systemPrefersDark;
        if (isLightQuery) return !systemPrefersDark;
        return false;
      },
      addEventListener: (type, fn) => { if (type === 'change' && typeof fn === 'function') targetSet.add(fn); },
      removeEventListener: (type, fn) => { if (type === 'change') targetSet.delete(fn); },
      addListener: (fn) => { if (typeof fn === 'function') targetSet.add(fn); },
      removeListener: (fn) => targetSet.delete(fn),
    };
  };

  const setSystemPrefersDark = (nextDark) => {
    systemPrefersDark = Boolean(nextDark);
    for (const fn of Array.from(darkMediaListeners)) fn({ matches: systemPrefersDark });
    for (const fn of Array.from(lightMediaListeners)) fn({ matches: !systemPrefersDark });
  };

  const trackedSetTimeout = (fn, delay, ...args) => {
    const handle = setTimeout((...cbArgs) => {
      trackedTimeouts.delete(handle);
      fn(...cbArgs);
    }, delay, ...args);
    trackedTimeouts.add(handle);
    return handle;
  };
  const trackedClearTimeout = (handle) => {
    trackedTimeouts.delete(handle);
    clearTimeout(handle);
  };
  const trackedSetInterval = (fn, delay, ...args) => {
    const handle = setInterval(fn, delay, ...args);
    trackedIntervals.add(handle);
    return handle;
  };
  const trackedClearInterval = (handle) => {
    trackedIntervals.delete(handle);
    clearInterval(handle);
  };

  const sandbox = {
    console: verbose ? console : QUIET_CONSOLE,
    setTimeout: trackedSetTimeout,
    clearTimeout: trackedClearTimeout,
    setInterval: trackedSetInterval,
    clearInterval: trackedClearInterval,
    Event, URL, Blob, Headers, TextEncoder, TextDecoder, AbortController,
    crypto, Intl, structuredClone, atob, btoa,
    requestAnimationFrame: (fn) => { fn(); return 0; },
    cancelAnimationFrame: noop,
    window: null,
    matchMedia: prefersDark === null ? undefined : createMockMatchMedia(),
    document: {
      readyState: 'loading',
      title: 'Test Study Planner',
      documentElement: createFakeElement('html'),
      body: docBody,
      head: createFakeElement('head'),
      activeElement: null,
      getElementById: (id) => (elements.has(id) ? elements.get(id) : null),
      querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? metaThemeColor : null),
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
  const script = getCompiledBundleScript(html, { exposeUndoForTest, exposeCloudSyncForTest });
  script.runInContext(sandbox);

  const cleanup = () => {
    for (const h of trackedTimeouts) clearTimeout(h);
    trackedTimeouts.clear();
    for (const h of trackedIntervals) clearInterval(h);
    trackedIntervals.clear();
    try { sandbox.StudyPlannerApp?.cancelPendingSave?.(); } catch { /* ignore */ }
  };
  activeCleanups.add(cleanup);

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
    metaThemeColor,
    setSystemPrefersDark,
    cleanup,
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
  panel.contains = (el) => fields.has(el);
  sandbox.document.body.contains = (el) => fields.has(el) || el === toolbar;
  sandbox.document.addEventListener = (type, fn, options) => {
    if (!eventListeners.has(type)) eventListeners.set(type, []);
    eventListeners.get(type).push({ fn, capture: options === true || Boolean(options?.capture) });
  };
  sandbox.document.querySelector = (selector) => fieldSelectors.get(selector) || null;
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
    field.closest = (selector) => (highlight && selector === '[data-highlightable="true"]' ? field : null);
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
    field.dispatchEvent = (event) => {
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

/** Auto-clicks #btn-modal-confirm whenever a confirm modal overlay is appended. */
export function wireAutoConfirm(sandbox) {
  sandbox.document.body.appendChild = (overlay) => {
    const confirmBtn = createFakeElement('btn-modal-confirm');
    const origQuery = overlay.querySelector;
    overlay.querySelector = (sel) => (sel === '#btn-modal-confirm' ? confirmBtn : (origQuery ? origQuery.call(overlay, sel) : null));
    setTimeout(() => confirmBtn.dispatchEvent(new Event('click')), 0);
  };
}

/** Flushes queued microtasks + a short macrotask tick for async UI event flows. */
export async function flushMicrotasks(delayMs = 5) {
  for (let i = 0; i < 12; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, delayMs));
}

/** Mounts an interactive fake AI modal overlay + card in `sandbox` and exposes live control elements. */
export function createMockAiModal(sandbox, { cardIds = [], overlayIds = [] } = {}) {
  const controls = {};
  const rebind = () => {
    for (const id of [...cardIds, ...overlayIds]) controls[id] = createFakeElement(id);
  };
  rebind();
  let overlay = null;
  let card = null;
  let cardHtml = '';
  const overlaySet = new Set(overlayIds);
  const cardSet = new Set(cardIds);
  sandbox.document.createElement = () => {
    const el = createFakeElement();
    if (!overlay) {
      overlay = el;
      el.querySelector = (sel) => {
        const id = sel.startsWith('#') ? sel.slice(1) : '';
        return overlaySet.has(id) ? controls[id] : null;
      };
    } else if (!card) {
      card = el;
      Object.defineProperty(el, 'innerHTML', {
        get: () => cardHtml,
        set: (v) => {
          cardHtml = String(v || '');
          rebind();
        },
        configurable: true,
      });
      el.querySelector = (sel) => {
        const id = sel.startsWith('#') ? sel.slice(1) : '';
        return cardSet.has(id) ? controls[id] : null;
      };
      el.querySelectorAll = () => [];
    }
    return el;
  };
  sandbox.document.querySelectorAll = (sel) => (sel === '#planner-ai-modal-overlay' && overlay ? [overlay] : []);
  return {
    controls,
    getHtml: () => cardHtml,
    reset: () => { overlay = null; card = null; cardHtml = ''; rebind(); },
  };
}
