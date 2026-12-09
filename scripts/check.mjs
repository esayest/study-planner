import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndexHtmlString, DIST_INDEX_PATH, listOrderedFiles } from './build.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const JSON_FILES = ['package.json', 'manifest.json'];
const JS_FILES = ['sw.js', 'scripts/serve.mjs', 'scripts/build.mjs', 'scripts/build-standalone.mjs', 'scripts/check.mjs'];
const HTML_LABEL = 'dist/index.html';
const APP_BUNDLE_ID = 'custom-app-bundle';
const ALLOWED_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript']);

let failureCount = 0;

function reportPass(label) {
  console.log(`PASS ${label}`);
}

function reportFail(label, detail) {
  failureCount += 1;
  console.log(`FAIL ${label}${detail ? `: ${detail}` : ''}`);
}

function readText(relativePath) {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

function checkJson(relativePath) {
  try {
    const raw = readText(relativePath).replace(/^\uFEFF/, '');
    JSON.parse(raw);
    reportPass(relativePath);
  } catch (err) {
    reportFail(relativePath, err.message);
  }
}

function summarizeNodeCheckError(stderr, stdout) {
  const lines = String(stderr || stdout || '')
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return '';

  const location = lines.find((line) => /:\d+(?::\d+)?$/.test(line));
  const message = lines.find((line) => /^\w*Error:/.test(line));
  return [location, message].filter(Boolean).join(' — ');
}

function checkJsSyntax(relativePath) {
  const absolutePath = path.join(ROOT_DIR, relativePath);
  const result = spawnSync(process.execPath, ['--check', absolutePath], { encoding: 'utf8' });

  if (result.error) {
    reportFail(relativePath, result.error.message);
    return;
  }

  if (result.status === 0) {
    reportPass(relativePath);
    return;
  }

  const detail = summarizeNodeCheckError(result.stderr, result.stdout);
  reportFail(relativePath, detail || `node --check exited with code ${result.status}`);
}

function getAttribute(attributes, name) {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = attributes.match(pattern);
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? '';
}

function countLineBreaks(text, endIndex) {
  let count = 0;
  for (let i = 0; i < endIndex; i += 1) {
    if (text.charCodeAt(i) === 10) count += 1;
  }
  return count;
}

function getErrorLine(err) {
  const stack = String((err && err.stack) || '');
  const firstLine = stack.split('\n')[0] || '';
  const match = firstLine.match(/:(\d+)(?::\d+)?$/);
  return match ? Number(match[1]) : null;
}

function checkInlineScripts(htmlSource) {
  const html = htmlSource;
  if (typeof html !== 'string' || !html) {
    reportFail(HTML_LABEL, 'compiled HTML is empty');
    return;
  }

  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gid;
  let checkedCount = 0;
  let appBundleFound = false;
  let appBundleNonEmpty = false;
  const inlineErrors = [];

  for (const match of html.matchAll(scriptPattern)) {
    const attributes = match[1];
    const code = match[2];

    if (getAttribute(attributes, 'src') !== null) continue;

    const typeValue = getAttribute(attributes, 'type');
    if (typeValue !== null && !ALLOWED_SCRIPT_TYPES.has(typeValue.trim().toLowerCase())) {
      continue;
    }

    const isAppBundle = getAttribute(attributes, 'id') === APP_BUNDLE_ID;
    if (isAppBundle) {
      appBundleFound = true;
      if (code.trim().length > 0) appBundleNonEmpty = true;
    }

    checkedCount += 1;
    const bodyStart = match.indices[2][0];
    const lineOffset = countLineBreaks(html, bodyStart);

    try {
      new vm.Script(code, { filename: HTML_LABEL, lineOffset });
    } catch (err) {
      const line = getErrorLine(err);
      const location = line ? `near line ${line}` : `inline script #${checkedCount}`;
      inlineErrors.push(`${location}: ${err.message}`);
    }
  }

  if (!appBundleFound) {
    reportFail(HTML_LABEL, `inline script id="${APP_BUNDLE_ID}" was not found`);
    return;
  }

  if (!appBundleNonEmpty) {
    reportFail(HTML_LABEL, `inline script id="${APP_BUNDLE_ID}" is empty`);
    return;
  }

  if (inlineErrors.length > 0) {
    reportFail(HTML_LABEL, inlineErrors.join('; '));
    return;
  }

  const scriptLabel = checkedCount === 1 ? 'inline script' : 'inline scripts';
  reportPass(`${HTML_LABEL} (${checkedCount} ${scriptLabel} checked, ${APP_BUNDLE_ID} present)`);
}

function checkSourceModulesAndBuild() {
  const srcJsDir = path.join(ROOT_DIR, 'src', 'js');
  if (!fs.existsSync(srcJsDir)) {
    reportFail('src/js', 'directory not found');
    return null;
  }

  const jsModules = listOrderedFiles(srcJsDir, '.js');
  for (const mod of jsModules) {
    checkJsSyntax(path.join('src', 'js', mod));
  }

  try {
    const { html, styleFiles, jsFiles } = buildIndexHtmlString();
    if (fs.existsSync(DIST_INDEX_PATH)) {
      const existing = fs.readFileSync(DIST_INDEX_PATH, 'utf8').replace(/\r\n/g, '\n');
      if (existing !== html) {
        reportFail('src -> dist/index.html sync', 'dist/index.html is out of sync with src/; run "npm run build"');
      } else {
        reportPass(`src -> dist/index.html sync (${styleFiles.length} CSS, ${jsFiles.length} JS modules)`);
      }
    } else {
      reportPass(`src build check (${styleFiles.length} CSS, ${jsFiles.length} JS modules; run "npm run build" to populate dist/)`);
    }
    return html;
  } catch (err) {
    reportFail('src -> dist/index.html build', err.message);
    return null;
  }
}

for (const file of JSON_FILES) checkJson(file);
for (const file of JS_FILES) checkJsSyntax(file);
const compiledHtml = checkSourceModulesAndBuild();
if (compiledHtml) checkInlineScripts(compiledHtml);

if (failureCount === 0) {
  console.log('\nPASS all checks');
  process.exitCode = 0;
} else {
  const label = failureCount === 1 ? 'check' : 'checks';
  console.log(`\nFAIL ${failureCount} ${label} failed`);
  process.exitCode = 1;
}
