#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildIndexHtmlString, DIST_INDEX_PATH, listOrderedFiles } from './build.mjs';
import { APP_BUNDLE_ID, ROOT_DIR, cleanupAllTestContexts, createAppTestContext, getAttr } from './tests/harness.mjs';

export { createAppTestContext };

const __filename = fileURLToPath(import.meta.url);
const JSON_FILES = ['package.json', 'manifest.json'];
const CLASSIC_ROOT_SCRIPTS = ['sw.js', 'tailwind.config.cjs'];
const ROOT_ESM_SCRIPTS = ['scripts/build.mjs', 'scripts/bump-version.mjs', 'scripts/check.mjs', 'scripts/serve.mjs'];
const ALLOWED_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript']);

function checkScriptSyntax(relativePath, { strict = false, cjs = false } = {}) {
  try {
    const raw = fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
    const code = cjs
      ? `(function(exports, require, module, __filename, __dirname){\n${raw}\n})`
      : (strict ? `'use strict';\n${raw}` : raw);
    new vm.Script(code, { filename: relativePath });
    return null;
  } catch (err) {
    return err && err.message ? err.message : String(err);
  }
}

async function importEsmFile(relativePath) {
  return import(pathToFileURL(path.join(ROOT_DIR, relativePath)).href);
}

async function main() {
  const startedAt = performance.now();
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

  // 2. Scripts, tests & sw.js syntax (in-process via vm.Script + ESM import)
  const testsDir = path.join(ROOT_DIR, 'scripts', 'tests');
  const testScriptFiles = listOrderedFiles(testsDir, '.mjs').map((f) => path.join('scripts', 'tests', f));
  const esmScripts = [...ROOT_ESM_SCRIPTS, ...testScriptFiles];
  const loadedTests = [];
  let rootJsOk = true;

  for (const file of CLASSIC_ROOT_SCRIPTS) {
    const err = checkScriptSyntax(file, { cjs: file.endsWith('.cjs') });
    if (err) {
      rootJsOk = false;
      fail(file, err);
    }
  }
  for (const file of esmScripts) {
    try {
      const mod = await importEsmFile(file);
      if (file.endsWith('.test.mjs')) {
        const base = path.basename(file);
        for (const [name, fn] of mod.tests || []) {
          loadedTests.push({ file: base, name, fn });
        }
      }
    } catch (err) {
      rootJsOk = false;
      fail(file, err && err.message ? err.message : String(err));
    }
  }
  if (rootJsOk) pass(`scripts & sw.js (${CLASSIC_ROOT_SCRIPTS.length + esmScripts.length} files)`);

  // 3. src/js/*.js syntax (in-process strict script parse)
  const srcJsDir = path.join(ROOT_DIR, 'src', 'js');
  const jsModules = listOrderedFiles(srcJsDir, '.js');
  let srcJsOk = true;
  for (const mod of jsModules) {
    const rel = path.join('src', 'js', mod);
    const err = checkScriptSyntax(rel, { strict: true });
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

  // 5. Runtime VM tests (supports optional filter args: npm run check -- cloud-sync)
  if (compiledHtml && loadedTests.length > 0) {
    const selectedTests = filters.length === 0
      ? loadedTests
      : loadedTests.filter((t) => filters.some((f) => t.name.toLowerCase().includes(f) || t.file.toLowerCase().includes(f)));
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
        } finally {
          cleanupAllTestContexts();
        }
      }
      if (passedTests === selectedTests.length) {
        const suffix = filters.length > 0 ? ` [filtered from ${loadedTests.length}]` : '';
        pass(`runtime tests (${passedTests}/${selectedTests.length})${suffix}`);
      }
    }
  }

  const elapsed = ((performance.now() - startedAt) / 1000).toFixed(2);
  console.log(failures === 0 ? `\nPASS all checks (${elapsed}s)` : `\nFAIL ${failures} check(s) failed (${elapsed}s)`);
  process.exitCode = failures === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error('FAIL unexpected error:', err && err.stack ? err.stack : err);
    process.exitCode = 1;
  });
}
