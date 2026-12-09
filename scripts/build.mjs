#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const TEMPLATE_PATH = path.join(SRC_DIR, 'template.html');
const STYLES_DIR = path.join(SRC_DIR, 'styles');
const JS_DIR = path.join(SRC_DIR, 'js');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');
export const DIST_INDEX_PATH = path.join(DIST_DIR, 'index.html');

const STYLES_MARKER = '/* @INJECT_STYLES */';
const SCRIPT_MARKER = '/* @INJECT_APP_SCRIPT */';

const STATIC_ROOT_FILES = ['manifest.json', 'sw.js'];
const STATIC_ROOT_DIRS = ['js', 'assets'];
const EXCLUDED_ASSET_FILES = new Set(['Study Planner App Icon.png']);

export function listOrderedFiles(dirPath, extension) {
  return fs
    .readdirSync(dirPath)
    .filter((name) => name.endsWith(extension))
    .sort((a, b) => a.localeCompare(b, 'en'));
}

export function buildIndexHtmlString() {
  const template = fs.readFileSync(TEMPLATE_PATH, 'utf8').replace(/\r\n/g, '\n');

  if (!template.includes(STYLES_MARKER)) {
    throw new Error(`Missing ${STYLES_MARKER} marker in src/template.html`);
  }
  if (!template.includes(SCRIPT_MARKER)) {
    throw new Error(`Missing ${SCRIPT_MARKER} marker in src/template.html`);
  }

  const styleFiles = listOrderedFiles(STYLES_DIR, '.css');
  const jsFiles = listOrderedFiles(JS_DIR, '.js');

  if (styleFiles.length === 0) {
    throw new Error('No CSS files found in src/styles/');
  }
  if (jsFiles.length === 0) {
    throw new Error('No JS files found in src/js/');
  }

  const cssBundle = styleFiles
    .map((file) => fs.readFileSync(path.join(STYLES_DIR, file), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, ''))
    .join('\n');

  const jsBundle = jsFiles
    .map((file) => fs.readFileSync(path.join(JS_DIR, file), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, ''))
    .join('\n');

  const html = template
    .replace(STYLES_MARKER, () => cssBundle)
    .replace(SCRIPT_MARKER, () => jsBundle);

  return { html, styleFiles, jsFiles };
}

function copyDirRecursive(srcDir, destDir, excludedNames = null) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (excludedNames && excludedNames.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath, excludedNames);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function buildDist() {
  const { html, styleFiles, jsFiles } = buildIndexHtmlString();

  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(DIST_INDEX_PATH, html, 'utf8');

  for (const file of STATIC_ROOT_FILES) {
    const srcPath = path.join(ROOT_DIR, file);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, path.join(DIST_DIR, file));
    }
  }

  for (const dir of STATIC_ROOT_DIRS) {
    const srcPath = path.join(ROOT_DIR, dir);
    const destPath = path.join(DIST_DIR, dir);
    if (fs.existsSync(srcPath)) {
      fs.rmSync(destPath, { recursive: true, force: true });
      copyDirRecursive(srcPath, destPath, dir === 'assets' ? EXCLUDED_ASSET_FILES : null);
    }
  }

  return { html, styleFiles, jsFiles };
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const { html, styleFiles, jsFiles } = checkOnly ? buildIndexHtmlString() : buildDist();

  if (checkOnly) {
    if (!fs.existsSync(DIST_INDEX_PATH)) {
      console.error('[BUILD CHECK FAILED] dist/index.html not found. Run "npm run build".');
      process.exit(1);
    }
    const existing = fs.readFileSync(DIST_INDEX_PATH, 'utf8').replace(/\r\n/g, '\n');
    if (existing !== html) {
      console.error('[BUILD CHECK FAILED] dist/index.html is out of sync with src/. Run "npm run build".');
      process.exit(1);
    }
    console.log(`[BUILD CHECK PASS] dist/index.html matches src/ (${styleFiles.length} CSS, ${jsFiles.length} JS modules).`);
    return;
  }

  const sizeKB = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`[BUILD] Built dist/index.html + static assets from src/ (${styleFiles.length} CSS + ${jsFiles.length} JS modules, ${sizeKB} KB)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
