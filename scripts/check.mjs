#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndexHtmlString, DIST_INDEX_PATH, listOrderedFiles } from './build.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const JSON_FILES = ['package.json', 'manifest.json'];
const ROOT_JS_FILES = ['sw.js', 'scripts/build.mjs', 'scripts/bump-version.mjs', 'scripts/check.mjs', 'scripts/serve.mjs'];
const APP_BUNDLE_ID = 'custom-app-bundle';
const ALLOWED_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript']);
const noop = () => {};

function createFakeElement(id = '') {
  const attrs = new Map();
  const classes = new Set();
  if (id) attrs.set('id', id);
  return {
    id,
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
    addEventListener: noop,
    removeEventListener: noop,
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

export function createAppTestContext({ innerWidth = 1280, innerHeight = 800, html = null } = {}) {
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
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    URL, Blob, TextEncoder, crypto, Intl, structuredClone,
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
    addEventListener: noop,
    removeEventListener: noop,
  };

  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(extractAppBundleCode(html), sandbox, { filename: 'custom-app-bundle.js' });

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
    assert.equal(app.parseTimeframeEndDate('۱۸ آذر تا', opts), null);
    assert.equal(app.parseTimeframeEndDate('', opts), null);
  }],
];

function main() {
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
  } catch (err) {
    fail('build / inline script check', err.message);
  }

  // 5. Runtime VM tests
  if (compiledHtml) {
    let passedTests = 0;
    for (const [name, fn] of runtimeTests) {
      try {
        fn(compiledHtml);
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
  main();
}
