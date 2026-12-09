#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
function getFlagValue(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

const inputArg = getFlagValue('--input', null);
const outputArg = getFlagValue('--output', null);
const inputFile = inputArg ? path.resolve(process.cwd(), inputArg) : path.join(ROOT_DIR, 'dist', 'index.html');
const outputFile = outputArg ? path.resolve(process.cwd(), outputArg) : path.join(ROOT_DIR, 'dist', 'index-mobile-standalone.html');
const inputDir = path.dirname(inputFile);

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

const escapeInlineScript = (code) =>
  code.replace(/<\/(script)\b/gi, '<\\/$1');

function applyStandaloneHardening(html) {
  // 1. Add in-memory fallback in createSwitchableAuthStorage for restricted mobile file:// / content:// WebViews
  const authStorageFind = [
    "  function createSwitchableAuthStorage() {",
    "    return {",
    "      getItem(key) {",
    "        try {",
    "          const mode = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(AUTH_PERSIST_MODE_KEY)) ||",
    "            (typeof localStorage !== 'undefined' && localStorage.getItem(AUTH_PERSIST_MODE_KEY));",
    "          if (mode === 'session' && typeof sessionStorage !== 'undefined') {",
    "            return sessionStorage.getItem(key);",
    "          }",
    "          const fromLocal = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;",
    "          if (fromLocal !== null && fromLocal !== undefined) return fromLocal;",
    "          return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null;",
    "        } catch (e) {",
    "          return null;",
    "        }",
    "      },",
    "      setItem(key, value) {",
    "        try {",
    "          const mode = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(AUTH_PERSIST_MODE_KEY)) ||",
    "            (typeof localStorage !== 'undefined' && localStorage.getItem(AUTH_PERSIST_MODE_KEY)) ||",
    "            'local';",
    "          if (mode === 'session') {",
    "            if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value);",
    "            if (typeof localStorage !== 'undefined') localStorage.removeItem(key);",
    "          } else {",
    "            if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);",
    "            if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);",
    "          }",
    "        } catch (e) {}",
    "      },",
    "      removeItem(key) {",
    "        try { if (typeof localStorage !== 'undefined') localStorage.removeItem(key); } catch (e) {}",
    "        try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key); } catch (e) {}",
    "      }",
    "    };",
    "  }",
  ].join('\n');

  const authStorageReplace = [
    "  function createSwitchableAuthStorage() {",
    "    const memoryFallback = new Map();",
    "    return {",
    "      getItem(key) {",
    "        try {",
    "          const mode = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(AUTH_PERSIST_MODE_KEY)) ||",
    "            (typeof localStorage !== 'undefined' && localStorage.getItem(AUTH_PERSIST_MODE_KEY));",
    "          if (mode === 'session' && typeof sessionStorage !== 'undefined') {",
    "            const v = sessionStorage.getItem(key);",
    "            if (v !== null && v !== undefined) return v;",
    "          } else {",
    "            const fromLocal = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;",
    "            if (fromLocal !== null && fromLocal !== undefined) return fromLocal;",
    "            const fromSession = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null;",
    "            if (fromSession !== null && fromSession !== undefined) return fromSession;",
    "          }",
    "        } catch (e) {}",
    "        return memoryFallback.has(key) ? memoryFallback.get(key) : null;",
    "      },",
    "      setItem(key, value) {",
    "        memoryFallback.set(key, String(value));",
    "        try {",
    "          const mode = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(AUTH_PERSIST_MODE_KEY)) ||",
    "            (typeof localStorage !== 'undefined' && localStorage.getItem(AUTH_PERSIST_MODE_KEY)) ||",
    "            'local';",
    "          if (mode === 'session') {",
    "            if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value);",
    "            if (typeof localStorage !== 'undefined') localStorage.removeItem(key);",
    "          } else {",
    "            if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);",
    "            if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);",
    "          }",
    "        } catch (e) {}",
    "      },",
    "      removeItem(key) {",
    "        memoryFallback.delete(key);",
    "        try { if (typeof localStorage !== 'undefined') localStorage.removeItem(key); } catch (e) {}",
    "        try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key); } catch (e) {}",
    "      }",
    "    };",
    "  }",
  ].join('\n');

  if (html.includes('function createSwitchableAuthStorage() {\n    const memoryFallback = new Map();')) {
    console.log('[HARDENED] Auth storage in-memory fallback already present.');
  } else if (html.includes(authStorageFind)) {
    html = html.replace(authStorageFind, () => authStorageReplace);
    console.log('[HARDENED] Added in-memory fallback to auth storage.');
  } else {
    console.error('[ABORTED] Could not locate createSwitchableAuthStorage() for standalone hardening.');
    process.exit(1);
  }

  // 2. Guard sessionStorage read in initApp against SecurityError on opaque mobile origins
  const mobileViewFind =
    "        const savedMobileView = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(STORAGE_KEY_MOBILE_VIEW)) || 'editor';";
  const mobileViewReplace =
    "        const savedMobileView = (() => { try { return (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(STORAGE_KEY_MOBILE_VIEW)) || 'editor'; } catch (e) { return 'editor'; } })();";

  if (html.includes(mobileViewReplace)) {
    console.log('[HARDENED] Mobile view sessionStorage read already guarded.');
  } else if (html.includes(mobileViewFind)) {
    html = html.replace(mobileViewFind, () => mobileViewReplace);
    console.log('[HARDENED] Guarded sessionStorage read on mobile startup.');
  } else {
    console.error('[ABORTED] Could not locate mobile view sessionStorage read for standalone hardening.');
    process.exit(1);
  }

  return html;
}

function main() {
  if (!fs.existsSync(inputFile)) {
    console.error(`[ERROR] Input file not found: ${inputFile}`);
    process.exit(1);
  }

  let html = fs.readFileSync(inputFile, 'utf8').replace(/\r\n/g, '\n');

  // 1. Remove external manifest.json link and inline local icon <link> tags as base64 data URIs
  //    (Done BEFORE inlining external JS so script bundles are never touched by HTML/CSS regexes.)
  html = html.replace(/^[ \t]*<link\b([^>]*?)>[ \t]*\n?/gim, (fullMatch, attrs) => {
    if (/\brel=(["'])manifest\1/i.test(attrs)) {
      console.log('[REMOVED] External manifest.json link (not needed in standalone file).');
      return '';
    }
    const hrefMatch = attrs.match(/\bhref=(["'])([^"']+)\1/i);
    if (!hrefMatch || isRemoteOrData(hrefMatch[2])) return fullMatch;

    const href = hrefMatch[2].replace(/[?#].*$/, '');
    const assetPath = path.resolve(inputDir, href);
    if (!fs.existsSync(assetPath)) {
      console.warn(`[WARN] Icon not found, removing link: ${href}`);
      return '';
    }
    const mime = MIME_BY_EXT[path.extname(assetPath).toLowerCase()] || 'application/octet-stream';
    const b64 = fs.readFileSync(assetPath).toString('base64');
    const dataUri = `data:${mime};base64,${b64}`;
    console.log(`[INLINED ICON] ${href} (${(b64.length / 1024).toFixed(1)} KB)`);
    return fullMatch.replace(hrefMatch[0], () => `href="${dataUri}"`);
  });

  // 2. Re-inline local font/logo references inside <style> blocks and JS asset constants
  //    (index.html loads these from assets/ to keep the HTML small)
  const INLINEABLE_EXT = /\.(?:woff2|png|jpe?g|webp|svg)$/i;

  const inlineLocalAsset = (ref, label) => {
    const cleanRef = ref.replace(/[?#].*$/, '');
    const assetPath = path.resolve(inputDir, cleanRef);
    if (!fs.existsSync(assetPath)) {
      console.error(`[ABORTED] Missing required asset: ${ref}`);
      process.exit(1);
    }
    const mime = MIME_BY_EXT[path.extname(assetPath).toLowerCase()] || 'application/octet-stream';
    const b64 = fs.readFileSync(assetPath).toString('base64');
    console.log(`[INLINED ${label}] ${cleanRef} (${(b64.length / 1024).toFixed(1)} KB)`);
    return `data:${mime};base64,${b64}`;
  };

  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (styleFull, attrs, cssBody) => {
    const inlinedCss = cssBody.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (fullMatch, _quote, ref) => {
      const cleanRef = ref.replace(/[?#].*$/, '');
      if (isRemoteOrData(ref) || !INLINEABLE_EXT.test(cleanRef)) return fullMatch;
      return `url('${inlineLocalAsset(ref, 'FONT')}')`;
    });
    return `<style${attrs}>${inlinedCss}</style>`;
  });

  const inlinedFontCount = (html.match(/data:font\/woff2;base64,/g) || []).length;
  if (inlinedFontCount !== 8) {
    console.error(`[ABORTED] Expected 8 inlined @font-face payloads, found ${inlinedFontCount}.`);
    process.exit(1);
  }

  const srcConstDefs = [
    { name: 'DARK_LOGO_SRC', label: 'LOGO' },
    { name: 'LIGHT_LOGO_SRC', label: 'LOGO' },
    { name: 'AUTUMN_COVER_BG_SRC', label: 'COVER' },
  ];
  for (const { name, label } of srcConstDefs) {
    const pattern = new RegExp(`(const ${name} = ")([^"]+)(";)`);
    html = html.replace(pattern, (fullMatch, before, ref, after) => {
      if (isRemoteOrData(ref)) return fullMatch;
      return before + inlineLocalAsset(ref, label) + after;
    });
    if (!new RegExp(`const ${name} = "data:image\\/`).test(html)) {
      console.error(`[ABORTED] Could not inline local asset into ${name}.`);
      process.exit(1);
    }
  }

  // 3. Inline all local <script src="..."> tags (tailwindcss.js, supabase.min.js, etc.)
  const missingScripts = [];
  html = html.replace(
    /<script\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)>\s*<\/script>/gi,
    (fullMatch, before, _quote, src, after) => {
      if (isRemoteOrData(src)) return fullMatch;
      const assetPath = path.resolve(inputDir, src.replace(/[?#].*$/, ''));
      if (!fs.existsSync(assetPath)) {
        missingScripts.push(src);
        return fullMatch;
      }
      const code = escapeInlineScript(fs.readFileSync(assetPath, 'utf8'));
      const extraAttrs = `${before} ${after}`.replace(/\s+/g, ' ').trim();
      const attrStr = extraAttrs ? ` ${extraAttrs}` : '';
      console.log(`[INLINED JS] ${src} (${(Buffer.byteLength(code) / 1024).toFixed(1)} KB)`);
      return `<script${attrStr} data-inlined-src="${src}">\n${code}\n</script>`;
    }
  );

  if (missingScripts.length > 0) {
    console.error(`[ABORTED] Missing required JS asset(s): ${missingScripts.join(', ')}`);
    process.exit(1);
  }

  // 4. Apply mobile file:// / content:// compatibility hardening
  html = applyStandaloneHardening(html);

  // 5. Verify embedded app bundle syntax
  const bundleMatch = html.match(/<script id="custom-app-bundle">([\s\S]*?)<\/script>/);
  if (!bundleMatch) {
    console.error('[ABORTED] Could not locate <script id="custom-app-bundle">.');
    process.exit(1);
  }
  try {
    new Function(bundleMatch[1]);
  } catch (err) {
    console.error('[ABORTED] App bundle syntax check failed:', err.message);
    process.exit(1);
  }

  fs.writeFileSync(outputFile, html, 'utf8');
  const sizeKB = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`\n[SUCCESS] Built standalone HTML: ${outputFile} (${sizeKB} KB)`);
}

main();