#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const TEMPLATE_PATH = path.join(SRC_DIR, 'template.html');
const TAILWIND_CONFIG_PATH = path.join(ROOT_DIR, 'tailwind.config.cjs');
const TAILWIND_INPUT_PATH = path.join(SRC_DIR, 'tailwind.css');
const TAILWIND_CLI_PATH = path.join(ROOT_DIR, 'node_modules', 'tailwindcss', 'lib', 'cli.js');
const STYLES_DIR = path.join(SRC_DIR, 'styles');
const JS_DIR = path.join(SRC_DIR, 'js');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');
export const DIST_INDEX_PATH = path.join(DIST_DIR, 'index.html');
export const DIST_STANDALONE_PATH = path.join(DIST_DIR, 'index-mobile-standalone.html');

const STYLES_MARKER = '/* @INJECT_STYLES */';
const SCRIPT_MARKER = '/* @INJECT_APP_SCRIPT */';

const STATIC_ROOT_FILES = ['manifest.json', 'sw.js'];
const STATIC_ROOT_DIRS = ['js', 'assets'];
const EXCLUDED_ASSET_FILES = new Set(['Study Planner App Icon.png']);

const MIME_BY_EXT = {
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const isRemoteOrData = (href) => /^(?:https?:|\/\/|data:|blob:)/i.test(href.trim());
const escapeInlineScript = (code) => code.replace(/<\/(script)\b/gi, '<\\/$1');
const escapeInlineStyle = (css) => css.replace(/<\/(style)\b/gi, '<\\/$1');

/** Safe CSS minifier preserving strings, url(...), calc(...), media queries, and descendant selectors. */
export function minifyCss(css) {
  let out = '';
  let quote = '';
  let pendingSpace = false;
  const len = css.length;

  for (let i = 0; i < len; i++) {
    const ch = css[i];
    const next = i + 1 < len ? css[i + 1] : '';

    if (quote) {
      out += ch;
      if (ch === '\\' && next) {
        out += next;
        i++;
      } else if (ch === quote) {
        quote = '';
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      if (pendingSpace) {
        const last = out.length > 0 ? out[out.length - 1] : '';
        if (last && last !== '{' && last !== '}' && last !== ';' && last !== ',') {
          out += ' ';
        }
        pendingSpace = false;
      }
      quote = ch;
      out += ch;
      continue;
    }

    if (ch === '/' && next === '*') {
      const endIdx = css.indexOf('*/', i + 2);
      if (endIdx === -1) break;
      i = endIdx + 1;
      pendingSpace = true;
      continue;
    }

    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f') {
      pendingSpace = true;
      continue;
    }

    if (ch === '{' || ch === '}' || ch === ';' || ch === ',') {
      if (ch === '}' && out.endsWith(';')) {
        out = out.slice(0, -1);
      }
      pendingSpace = false;
      out += ch;
      continue;
    }

    if (pendingSpace) {
      const last = out.length > 0 ? out[out.length - 1] : '';
      if (last && last !== '{' && last !== '}' && last !== ';' && last !== ',') {
        out += ' ';
      }
      pendingSpace = false;
    }
    out += ch;
  }

  return out.trim();
}

export function compileTailwindCss() {
  if (!fs.existsSync(TAILWIND_CLI_PATH)) {
    throw new Error('Tailwind CSS CLI not found in node_modules. Run "npm ci" (or "npm install") first.');
  }
  if (!fs.existsSync(TAILWIND_CONFIG_PATH)) {
    throw new Error(`Missing Tailwind config: ${TAILWIND_CONFIG_PATH}`);
  }
  if (!fs.existsSync(TAILWIND_INPUT_PATH)) {
    throw new Error(`Missing Tailwind entry stylesheet: ${TAILWIND_INPUT_PATH}`);
  }

  const result = spawnSync(
    process.execPath,
    [
      TAILWIND_CLI_PATH,
      '-c', TAILWIND_CONFIG_PATH,
      '-i', TAILWIND_INPUT_PATH,
      '--minify',
    ],
    {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      env: { ...process.env, BROWSERSLIST_IGNORE_OLD_DATA: '1' },
    }
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `Tailwind CSS build failed (exit ${result.status}): ${(result.stderr || result.stdout || '').trim()}`
    );
  }
  const compiled = result.stdout.replace(/\r\n/g, '\n').trim();
  if (!compiled) {
    throw new Error('Tailwind CSS build produced empty output.');
  }
  return compiled;
}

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

  const tailwindCss = compileTailwindCss();
  const customCssRaw = styleFiles
    .map((file) => fs.readFileSync(path.join(STYLES_DIR, file), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, ''))
    .join('\n');
  const customCssBundle = minifyCss(customCssRaw);
  const cssBundle = escapeInlineStyle(`${tailwindCss}\n${customCssBundle}`);

  const jsBundle = jsFiles
    .map((file) => fs.readFileSync(path.join(JS_DIR, file), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, ''))
    .join('\n');

  const html = template
    .replace(STYLES_MARKER, () => cssBundle)
    .replace(SCRIPT_MARKER, () => jsBundle);

  return { html, styleFiles, jsFiles, tailwindSizeKB: (Buffer.byteLength(tailwindCss, 'utf8') / 1024).toFixed(1) };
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
  const { html, styleFiles, jsFiles, tailwindSizeKB } = buildIndexHtmlString();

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

  return { html, styleFiles, jsFiles, tailwindSizeKB };
}

export function buildStandalone({ inputFile = DIST_INDEX_PATH, outputFile = DIST_STANDALONE_PATH } = {}) {
  if (!fs.existsSync(inputFile)) {
    throw new Error(`Input file not found: ${inputFile}`);
  }

  const inputDir = path.dirname(inputFile);
  let html = fs.readFileSync(inputFile, 'utf8').replace(/\r\n/g, '\n');

  const inlineLocalAsset = (ref) => {
    const cleanRef = ref.replace(/[?#].*$/, '');
    const assetPath = path.resolve(inputDir, cleanRef);
    if (!fs.existsSync(assetPath)) {
      throw new Error(`Missing required asset: ${ref}`);
    }
    const mime = MIME_BY_EXT[path.extname(assetPath).toLowerCase()] || 'application/octet-stream';
    return `data:${mime};base64,${fs.readFileSync(assetPath).toString('base64')}`;
  };

  // 1. Remove external manifest.json / preload links and inline local icon <link> tags
  html = html.replace(/^[ \t]*<link\b([^>]*?)>[ \t]*\n?/gim, (fullMatch, attrs) => {
    if (/\brel=(["'])(?:manifest|preload)\1/i.test(attrs)) return '';
    const hrefMatch = attrs.match(/\bhref=(["'])([^"']+)\1/i);
    if (!hrefMatch || isRemoteOrData(hrefMatch[2])) return fullMatch;
    const assetPath = path.resolve(inputDir, hrefMatch[2].replace(/[?#].*$/, ''));
    if (!fs.existsSync(assetPath)) return '';
    return fullMatch.replace(hrefMatch[0], () => `href="${inlineLocalAsset(hrefMatch[2])}"`);
  });

  // 2. Inline local fonts in <style> blocks and image asset constants in JS
  const INLINEABLE_EXT = /\.(?:woff2|png|jpe?g|webp|svg)$/i;
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_full, attrs, cssBody) => {
    const inlinedCss = cssBody.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (m, _q, ref) => {
      const cleanRef = ref.replace(/[?#].*$/, '');
      if (isRemoteOrData(ref) || !INLINEABLE_EXT.test(cleanRef)) return m;
      return `url('${inlineLocalAsset(ref)}')`;
    });
    return `<style${attrs}>${inlinedCss}</style>`;
  });

  const inlinedFontCount = (html.match(/data:font\/woff2;base64,/g) || []).length;
  if (inlinedFontCount !== 8) {
    throw new Error(`Expected 8 inlined @font-face payloads, found ${inlinedFontCount}.`);
  }

  for (const name of ['DARK_LOGO_SRC', 'LIGHT_LOGO_SRC', 'AUTUMN_COVER_BG_SRC', 'WINTER_COVER_BG_SRC']) {
    const pattern = new RegExp(`(const ${name} = ")([^"]+)(";)`);
    html = html.replace(pattern, (m, before, ref, after) =>
      isRemoteOrData(ref) ? m : before + inlineLocalAsset(ref) + after
    );
    if (!new RegExp(`const ${name} = "data:image\\/`).test(html)) {
      throw new Error(`Could not inline local asset into ${name}.`);
    }
  }

  // 3. Inline local <script src="..."> tags
  const missingScripts = [];
  html = html.replace(
    /<script\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)>\s*<\/script>/gi,
    (fullMatch, before, _q, src, after) => {
      if (isRemoteOrData(src)) return fullMatch;
      const assetPath = path.resolve(inputDir, src.replace(/[?#].*$/, ''));
      if (!fs.existsSync(assetPath)) {
        missingScripts.push(src);
        return fullMatch;
      }
      const code = escapeInlineScript(fs.readFileSync(assetPath, 'utf8'));
      const extraAttrs = `${before} ${after}`.replace(/\b(?:defer|async)\b/gi, '').replace(/\s+/g, ' ').trim();
      return `<script${extraAttrs ? ` ${extraAttrs}` : ''} data-inlined-src="${src}">\n${code}\n</script>`;
    }
  );
  if (missingScripts.length > 0) {
    throw new Error(`Missing required JS asset(s): ${missingScripts.join(', ')}`);
  }

  // 4. Verify standalone mobile file:// guards & embedded bundle syntax
  if (!html.includes('function createSwitchableAuthStorage() {\n    const memoryFallback = new Map();')) {
    throw new Error('Missing in-memory fallback in createSwitchableAuthStorage().');
  }
  if (!html.includes("sessionStorage.getItem(STORAGE_KEY_MOBILE_VIEW)) || 'editor'; } catch (e)")) {
    throw new Error('Missing try/catch guard on mobile view sessionStorage read.');
  }
  const bundleMatch = html.match(/<script id="custom-app-bundle">([\s\S]*?)<\/script>/);
  if (!bundleMatch) {
    throw new Error('Could not locate <script id="custom-app-bundle">.');
  }
  new Function(bundleMatch[1]);

  fs.writeFileSync(outputFile, html, 'utf8');
  return { outputFile, sizeKB: (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1) };
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const standalone = args.includes('--standalone');

  if (checkOnly) {
    const { html, styleFiles, jsFiles } = buildIndexHtmlString();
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

  const { html, styleFiles, jsFiles, tailwindSizeKB } = buildDist();
  const sizeKB = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`[BUILD] dist/index.html (Tailwind ${tailwindSizeKB} KB + ${styleFiles.length} CSS + ${jsFiles.length} JS modules, ${sizeKB} KB)`);

  if (standalone) {
    const res = buildStandalone();
    console.log(`[BUILD] dist/index-mobile-standalone.html (${res.sizeKB} KB)`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    main();
  } catch (err) {
    console.error(`[BUILD FAILED] ${err.message}`);
    process.exit(1);
  }
}
