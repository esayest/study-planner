#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildIndexHtmlString, DIST_INDEX_PATH, listOrderedFiles } from './build.mjs';
import { APP_BUNDLE_ID, ROOT_DIR, createAppTestContext, getAttr } from './tests/harness.mjs';

export { createAppTestContext };

const __filename = fileURLToPath(import.meta.url);
const JSON_FILES = ['package.json', 'manifest.json'];
const ROOT_JS_FILES = ['sw.js', 'tailwind.config.cjs', 'scripts/build.mjs', 'scripts/bump-version.mjs', 'scripts/check.mjs', 'scripts/serve.mjs'];
const ALLOWED_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript']);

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

async function loadRuntimeTests() {
  const testsDir = path.join(ROOT_DIR, 'scripts', 'tests');
  const testFiles = listOrderedFiles(testsDir, '.test.mjs');
  const loaded = [];
  for (const file of testFiles) {
    const mod = await import(pathToFileURL(path.join(testsDir, file)).href);
    for (const [name, fn] of mod.tests || []) {
      loaded.push({ file, name, fn });
    }
  }
  return loaded;
}

async function main() {
  const filters = process.argv.slice(2).map((a) => a.trim().toLowerCase()).filter(Boolean);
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

  // 2. Scripts, tests & sw.js syntax
  const testsDir = path.join(ROOT_DIR, 'scripts', 'tests');
  const testScriptFiles = listOrderedFiles(testsDir, '.mjs').map((f) => path.join('scripts', 'tests', f));
  const allRootScripts = [...ROOT_JS_FILES, ...testScriptFiles];
  let rootJsOk = true;
  for (const file of allRootScripts) {
    const err = checkJsFile(file);
    if (err) {
      rootJsOk = false;
      fail(file, err);
    }
  }
  if (rootJsOk) pass(`scripts & sw.js (${allRootScripts.length} files)`);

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

  // 5. Runtime VM tests (supports optional filter args: npm run check -- cloud-sync)
  if (compiledHtml) {
    const allTests = await loadRuntimeTests();
    const selectedTests = filters.length === 0
      ? allTests
      : allTests.filter((t) => filters.some((f) => t.name.toLowerCase().includes(f) || t.file.toLowerCase().includes(f)));
    if (selectedTests.length === 0) {
      fail('runtime tests filter', `no tests matched: ${filters.join(', ')}`);
    } else {
      let passedTests = 0;
      for (const { name, fn } of selectedTests) {
        try {
          await fn(compiledHtml);
          passedTests += 1;
        } catch (err) {
          fail(`test: ${name}`, err && err.message ? err.message : String(err));
        }
      }
      if (passedTests === selectedTests.length) {
        const suffix = filters.length > 0 ? ` [filtered from ${allTests.length}]` : '';
        pass(`runtime tests (${passedTests}/${selectedTests.length})${suffix}`);
      }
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
