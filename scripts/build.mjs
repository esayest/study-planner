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
const DARK_STYLES_MARKER = '/* @INJECT_DARK_STYLES */';
const COMFORT_STYLES_MARKER = '/* @INJECT_COMFORT_STYLES */';
const SCRIPT_MARKER = '/* @INJECT_APP_SCRIPT */';

const STATIC_ROOT_FILES = ['manifest.json', 'sw.js'];
const STATIC_ROOT_DIRS = ['js', 'assets'];
const EXCLUDED_ASSET_FILES = new Set([
  'Study Planner App Icon.png',
  'academy-logo.png',
  'academy-logo-dark.png',
]);
const USED_FONT_FILES = new Set([
  'dana-regular.woff2',
  'dana-medium.woff2',
  'dana-demibold.woff2',
  'dana-bold.woff2',
  'PeydaWeb-Regular.woff2',
  'PeydaWeb-Medium.woff2',
  'PeydaWeb-SemiBold.woff2',
  'PeydaWeb-Bold.woff2',
]);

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

const HTML_TPL_BLOCK_TAG_RE = /^(?:div|table|thead|tbody|tfoot|colgroup|col|tr|th|td|section|header|footer|ul|ol|li|nav|main|article|form|p|h[1-6]|option|select|optgroup|svg|defs|g|path|circle|rect|line|polygon|symbol|use|hr|br)\b/i;

function isSafeHtmlTemplateBody(staticParts) {
  let hasTag = false;
  for (let i = 0; i < staticParts.length; i++) {
    const p = staticParts[i];
    if (/<(?:pre|textarea|style|script)\b/i.test(p)) return false;
    if (!hasTag && /<[a-zA-Z][\w:-]*[\s/>]/.test(p)) hasTag = true;
  }
  return hasTag;
}

/** Compacts HTML markup inside a JS template literal chunk without altering inline text spacing or interpolated expressions. */
function compactHtmlTemplateChunk(chunk) {
  if (!chunk || (chunk.indexOf('\n') === -1 && chunk.indexOf('<!--') === -1)) return chunk;
  let s = chunk.replace(/<!--[\s\S]*?-->/g, '');
  // Collapse multiline whitespace & indentation between tags; strip space completely when either side is a block/table/SVG tag
  s = s.replace(/>[ \t]*\n[ \t]*</g, (match, offset, full) => {
    const before = full.slice(Math.max(0, offset - 32), offset);
    const after = full.slice(offset + match.length, offset + match.length + 24);
    const prevCloseMatch = before.match(/<\/([a-zA-Z][\w:-]*)\s*$/);
    const nextOpenMatch = after.match(/^\/?([a-zA-Z][\w:-]*)/);
    if (
      (prevCloseMatch && HTML_TPL_BLOCK_TAG_RE.test(prevCloseMatch[1])) ||
      (nextOpenMatch && HTML_TPL_BLOCK_TAG_RE.test(nextOpenMatch[1]))
    ) {
      return '><';
    }
    return '> <';
  });
  // Collapse leading/trailing newlines+indentation right next to template boundaries or tag edges
  s = s.replace(/^[ \t]*\n[ \t]+(?=<)/, '');
  s = s.replace(/>[ \t]*\n[ \t]+$/g, '>');
  s = s.replace(/^[ \t]*\n[ \t]+/g, '\n');
  // Collapse multiline attribute indentation inside opening tags (<tag\n  attr="x"\n>)
  s = s.replace(/<[a-zA-Z][\w:-]*\b[^>]*\n[^>]*>/g, (tag) =>
    tag.replace(/[ \t]*\n[ \t]*/g, ' ').replace(/\s+>/g, '>').replace(/\s+\/>/g, '/>')
  );
  // Collapse remaining line-leading indentation on multiline HTML text lines to a single space
  s = s.replace(/[ \t]*\n[ \t]+/g, ' ');
  s = s.replace(/[ \t]+\n/g, ' ');
  return s;
}

/** Safe JS compactor: strips comments, blank lines, and redundant horizontal whitespace outside literals while preserving newlines (ASI safety) and all identifiers. */
export function compactJs(code, { compactHtmlTemplates = false } = {}) {
  const REGEX_PRECEDING_KEYWORDS = new Set([
    'return', 'throw', 'case', 'delete', 'void', 'typeof', 'yield', 'await', 'in', 'instanceof', 'new', 'do', 'else', 'of',
  ]);
  const CONTROL_HEADER_KEYWORDS = new Set(['if', 'while', 'for', 'with']);
  const len = code.length;
  const parts = [];
  let lastChar = '';
  let prevChar = '';
  let i = 0;
  let lastTokenType = 'start';
  let lastWord = '';
  let afterDot = false;
  const parenStack = [];
  const tplBraceStack = [];
  const tplHtmlModeStack = [];
  let pendingSpace = false;
  let pendingNewline = false;

  // Peek static chunks of a template literal starting at backtick index `startTick`
  function peekTemplateIsSafeHtml(startTick) {
    if (!compactHtmlTemplates) return false;
    const staticParts = [];
    let p = startTick + 1;
    let chunkStart = p;
    let braceDepth = 0;
    let inExpr = false;
    while (p < len) {
      const c = code[p];
      if (!inExpr) {
        if (c === '\\') { p += 2; continue; }
        if (c === '`') {
          staticParts.push(code.slice(chunkStart, p));
          return isSafeHtmlTemplateBody(staticParts);
        }
        if (c === '$' && code[p + 1] === '{') {
          staticParts.push(code.slice(chunkStart, p));
          p += 2;
          inExpr = true;
          braceDepth = 1;
          continue;
        }
        p++;
      } else {
        if (c === '"' || c === "'") {
          const q = c;
          p++;
          while (p < len) {
            if (code[p] === '\\') { p += 2; continue; }
            if (code[p] === q) { p++; break; }
            p++;
          }
          continue;
        }
        if (c === '`') {
          // Skip nested template literal cleanly
          let nestedDepth = 0;
          p++;
          while (p < len) {
            if (code[p] === '\\') { p += 2; continue; }
            if (nestedDepth === 0 && code[p] === '`') { p++; break; }
            if (nestedDepth === 0 && code[p] === '$' && code[p + 1] === '{') { nestedDepth = 1; p += 2; continue; }
            if (nestedDepth > 0) {
              if (code[p] === '{') nestedDepth++;
              else if (code[p] === '}') nestedDepth--;
            }
            p++;
          }
          continue;
        }
        if (c === '/' && code[p + 1] === '/') {
          p += 2;
          while (p < len && code[p] !== '\n') p++;
          continue;
        }
        if (c === '/' && code[p + 1] === '*') {
          p += 2;
          while (p < len && !(code[p] === '*' && code[p + 1] === '/')) p++;
          p = Math.min(len, p + 2);
          continue;
        }
        if (c === '{') braceDepth++;
        else if (c === '}') {
          braceDepth--;
          if (braceDepth === 0) {
            p++;
            inExpr = false;
            chunkStart = p;
            continue;
          }
        }
        p++;
      }
    }
    return false;
  }

  const isWordChar = (c) => (
    (c >= 'a' && c <= 'z') ||
    (c >= 'A' && c <= 'Z') ||
    (c >= '0' && c <= '9') ||
    c === '_' ||
    c === '$' ||
    c.charCodeAt(0) >= 128
  );

  function pushRaw(s) {
    if (!s) return;
    parts.push(s);
    if (s.length >= 2) {
      prevChar = s[s.length - 2];
      lastChar = s[s.length - 1];
    } else {
      prevChar = lastChar;
      lastChar = s[0];
    }
  }

  const NO_ASI_AFTER_CHARS = new Set([';', '{', ',', '(', '[', '?', ':', '=', '&', '|', '^', '*', '%', '<', '>']);

  function emitToken(tok) {
    if (pendingNewline) {
      if (lastChar && lastChar !== '\n') {
        if (NO_ASI_AFTER_CHARS.has(lastChar)) {
          pendingSpace = true;
        } else {
          pushRaw('\n');
          pendingSpace = false;
        }
      }
      pendingNewline = false;
    }
    if (pendingSpace) {
      const prev = lastChar;
      const next = tok[0] || '';
      if (
        (prev && next && isWordChar(prev) && isWordChar(next)) ||
        (prev === '+' && next === '+') ||
        (prev === '-' && next === '-') ||
        (prev === '/' && (next === '/' || next === '*')) ||
        (prev === '<' && next === '!') ||
        (prev === '>' && next === '>') ||
        (prev === '=' && next === '=') ||
        (prev === '!' && next === '=') ||
        (prev >= '0' && prev <= '9' && next === '.')
      ) {
        pushRaw(' ');
      }
      pendingSpace = false;
    }
    pushRaw(tok);
  }

  function canStartRegex() {
    return !(
      lastTokenType === 'ident' ||
      lastTokenType === 'number' ||
      lastTokenType === 'string' ||
      lastTokenType === 'punct-expr-end' ||
      lastTokenType === 'rparen-expr'
    );
  }

  while (i < len) {
    const ch = code[i];
    const next = i + 1 < len ? code[i + 1] : '';

    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      pendingSpace = true;
      i++;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      pendingNewline = true;
      i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i++;
      pendingNewline = true;
      continue;
    }

    if (ch === '/' && next === '*') {
      let hasNl = false;
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') hasNl = true;
        i++;
      }
      i = Math.min(len, i + 2);
      if (hasNl) pendingNewline = true;
      else pendingSpace = true;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const start = i;
      const q = ch;
      i++;
      while (i < len) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === q) { i++; break; }
        i++;
      }
      emitToken(code.slice(start, i));
      lastTokenType = 'string';
      lastWord = '';
      afterDot = false;
      continue;
    }

    if (ch === '`') {
      const start = i;
      const isHtmlTpl = peekTemplateIsSafeHtml(start);
      i++;
      let hasExpr = false;
      while (i < len) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === '`') { i++; break; }
        if (code[i] === '$' && code[i + 1] === '{') {
          i += 2;
          tplBraceStack.push(0);
          tplHtmlModeStack.push(isHtmlTpl);
          hasExpr = true;
          break;
        }
        i++;
      }
      let seg = code.slice(start, i);
      if (isHtmlTpl) {
        const inner = hasExpr ? seg.slice(1, -2) : seg.slice(1, -1);
        seg = '`' + compactHtmlTemplateChunk(inner) + (hasExpr ? '${' : '`');
      }
      emitToken(seg);
      lastTokenType = hasExpr ? 'punct-other' : 'string';
      lastWord = '';
      afterDot = false;
      continue;
    }

    if (ch === '}' && tplBraceStack.length > 0 && tplBraceStack[tplBraceStack.length - 1] === 0) {
      tplBraceStack.pop();
      const isHtmlTpl = tplHtmlModeStack.pop() || false;
      const start = i;
      i++;
      let hasExpr = false;
      while (i < len) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === '`') { i++; break; }
        if (code[i] === '$' && code[i + 1] === '{') {
          i += 2;
          tplBraceStack.push(0);
          tplHtmlModeStack.push(isHtmlTpl);
          hasExpr = true;
          break;
        }
        i++;
      }
      let seg = code.slice(start, i);
      if (isHtmlTpl) {
        const inner = hasExpr ? seg.slice(1, -2) : seg.slice(1, -1);
        seg = '}' + compactHtmlTemplateChunk(inner) + (hasExpr ? '${' : '`');
      }
      pendingSpace = false;
      pendingNewline = false;
      pushRaw(seg);
      lastTokenType = hasExpr ? 'punct-other' : 'string';
      lastWord = '';
      afterDot = false;
      continue;
    }

    if (ch === '/' && canStartRegex()) {
      const start = i;
      i++;
      let inClass = false;
      while (i < len) {
        const c = code[i];
        if (c === '\\') { i += 2; continue; }
        if (c === '[') { inClass = true; i++; continue; }
        if (c === ']') { inClass = false; i++; continue; }
        if (c === '/' && !inClass) { i++; break; }
        i++;
      }
      while (i < len && ((code[i] >= 'a' && code[i] <= 'z') || (code[i] >= 'A' && code[i] <= 'Z'))) i++;
      emitToken(code.slice(start, i));
      lastTokenType = 'string';
      lastWord = '';
      afterDot = false;
      continue;
    }

    if (
      (ch >= 'a' && ch <= 'z') ||
      (ch >= 'A' && ch <= 'Z') ||
      ch === '_' ||
      ch === '$' ||
      ch.charCodeAt(0) >= 128
    ) {
      const start = i;
      i++;
      while (i < len && isWordChar(code[i])) i++;
      const word = code.slice(start, i);
      emitToken(word);
      lastWord = afterDot ? '' : word;
      lastTokenType = (!afterDot && REGEX_PRECEDING_KEYWORDS.has(word)) ? 'keyword-expr' : 'ident';
      afterDot = false;
      continue;
    }

    if (ch >= '0' && ch <= '9') {
      const start = i;
      i++;
      while (i < len && (isWordChar(code[i]) || code[i] === '.')) {
        if ((code[i] === 'e' || code[i] === 'E') && (code[i + 1] === '+' || code[i + 1] === '-')) {
          i += 2;
          continue;
        }
        i++;
      }
      emitToken(code.slice(start, i));
      lastTokenType = 'number';
      lastWord = '';
      afterDot = false;
      continue;
    }

    if ((ch === '+' && next === '+') || (ch === '-' && next === '-')) {
      emitToken(ch + next);
      i += 2;
      lastTokenType = 'punct-expr-end';
      lastWord = '';
      afterDot = false;
      continue;
    }

    if (ch === '{' && tplBraceStack.length > 0) {
      tplBraceStack[tplBraceStack.length - 1]++;
    } else if (ch === '}' && tplBraceStack.length > 0) {
      tplBraceStack[tplBraceStack.length - 1]--;
    }

    if (ch === '(') {
      parenStack.push(CONTROL_HEADER_KEYWORDS.has(lastWord));
      emitToken('(');
      lastTokenType = 'punct-other';
      lastWord = '';
      afterDot = false;
      i++;
      continue;
    }
    if (ch === ')') {
      const isCtrl = parenStack.pop() || false;
      emitToken(')');
      lastTokenType = isCtrl ? 'rparen-ctrl' : 'rparen-expr';
      lastWord = '';
      afterDot = false;
      i++;
      continue;
    }
    if (ch === ']') {
      emitToken(']');
      lastTokenType = 'punct-expr-end';
      lastWord = '';
      afterDot = false;
      i++;
      continue;
    }
    if (ch === '}') {
      emitToken('}');
      lastTokenType = 'rbrace';
      lastWord = '';
      afterDot = false;
      i++;
      continue;
    }

    const isSingleDot = ch === '.' && prevChar !== '.' && next !== '.';
    emitToken(ch);
    lastTokenType = 'punct-other';
    lastWord = '';
    afterDot = isSingleDot;
    i++;
  }

  return parts.join('');
}

/** Strips HTML comments and leading/trailing line indentation from template markup while preserving style/script/pre/textarea blocks verbatim. */
export function compactHtmlTemplate(template) {
  const preserved = [];
  let work = template.replace(/<(style|script|pre|textarea)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => {
    const idx = preserved.push(m) - 1;
    return `__PRESERVED_BLOCK_${idx}__`;
  });
  work = work.replace(/<!--[\s\S]*?-->/g, '');
  work = work
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');
  return work.replace(/__PRESERVED_BLOCK_(\d+)__/g, (_m, idx) => preserved[Number(idx)]);
}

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
        if (last && last !== '{' && last !== '}' && last !== ';' && last !== ',' && last !== ':') {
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

    if (ch === '{' || ch === '}' || ch === ';' || ch === ',' || ch === '>' || ch === '~') {
      if (ch === '}' && out.endsWith(';')) {
        out = out.slice(0, -1);
      }
      pendingSpace = false;
      out += ch;
      continue;
    }

    if (ch === '!' && css.slice(i, i + 10).toLowerCase() === '!important') {
      pendingSpace = false;
      out += '!important';
      i += 9;
      continue;
    }

    if (ch === ')') {
      pendingSpace = false;
      out += ')';
      continue;
    }

    if (pendingSpace) {
      const last = out.length > 0 ? out[out.length - 1] : '';
      if (
        last &&
        last !== '{' && last !== '}' && last !== ';' && last !== ',' &&
        last !== ':' && last !== '>' && last !== '~' && last !== '('
      ) {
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
  if (!template.includes(DARK_STYLES_MARKER)) {
    throw new Error(`Missing ${DARK_STYLES_MARKER} marker in src/template.html`);
  }
  if (!template.includes(COMFORT_STYLES_MARKER)) {
    throw new Error(`Missing ${COMFORT_STYLES_MARKER} marker in src/template.html`);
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
  const mainStyleFiles = styleFiles.filter(
    (file) => file !== '06-editor-dark-mode.css' && file !== '07-editor-comfort-mode.css'
  );
  const darkStyleFiles = styleFiles.filter((file) => file === '06-editor-dark-mode.css');
  const comfortStyleFiles = styleFiles.filter((file) => file === '07-editor-comfort-mode.css');
  const readCssFiles = (files) => files
    .map((file) => fs.readFileSync(path.join(STYLES_DIR, file), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, ''))
    .join('\n');
  const customCssBundle = minifyCss(readCssFiles(mainStyleFiles));
  const cssBundle = escapeInlineStyle(`${tailwindCss}\n${customCssBundle}`);
  const darkCssBundle = escapeInlineStyle(minifyCss(readCssFiles(darkStyleFiles)));
  const comfortCssBundle = escapeInlineStyle(minifyCss(readCssFiles(comfortStyleFiles)));

  const jsBundleRaw = jsFiles
    .map((file) => fs.readFileSync(path.join(JS_DIR, file), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, ''))
    .join('\n');
  const jsBundle = escapeInlineScript(compactJs(jsBundleRaw, { compactHtmlTemplates: true }));

  const compactedTemplate = compactHtmlTemplate(template);
  const html = compactedTemplate
    .replace(STYLES_MARKER, () => cssBundle)
    .replace(DARK_STYLES_MARKER, () => darkCssBundle)
    .replace(COMFORT_STYLES_MARKER, () => comfortCssBundle)
    .replace(SCRIPT_MARKER, () => jsBundle);

  return { html, styleFiles, jsFiles, tailwindSizeKB: (Buffer.byteLength(tailwindCss, 'utf8') / 1024).toFixed(1) };
}

function copyDirRecursive(srcDir, destDir, excludedNames = null, allowedSubdirFiles = null) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (excludedNames && excludedNames.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      const childAllowSet = allowedSubdirFiles && allowedSubdirFiles[entry.name] ? allowedSubdirFiles[entry.name] : null;
      copyDirRecursive(srcPath, destPath, excludedNames, childAllowSet ? { __files: childAllowSet } : null);
    } else if (entry.isFile()) {
      if (allowedSubdirFiles && allowedSubdirFiles.__files && !allowedSubdirFiles.__files.has(entry.name)) {
        continue;
      }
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
      copyDirRecursive(
        srcPath,
        destPath,
        dir === 'assets' ? EXCLUDED_ASSET_FILES : null,
        dir === 'assets' ? { fonts: USED_FONT_FILES } : null
      );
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
    const pattern = new RegExp(`(const ${name}\\s*=\\s*")([^"]+)(";)`);
    html = html.replace(pattern, (m, before, ref, after) =>
      isRemoteOrData(ref) ? m : before + inlineLocalAsset(ref) + after
    );
    if (!new RegExp(`const ${name}\\s*=\\s*"data:image\\/`).test(html)) {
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
  if (!/function createSwitchableAuthStorage\(\)\s*\{\s*const memoryFallback\s*=\s*new Map\(\);/.test(html)) {
    throw new Error('Missing in-memory fallback in createSwitchableAuthStorage().');
  }
  if (!/sessionStorage\.getItem\(STORAGE_KEY_MOBILE_VIEW\)\)\s*\|\|\s*'editor';\s*\}\s*catch\s*\(e\)/.test(html)) {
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
