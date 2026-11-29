// build-standalone.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const inputFile = path.join(rootDir, process.argv[2] || 'index.html');
const outputFile = path.join(rootDir, process.argv[3] || 'standalone.html');

function isLocalPath(url) {
  return Boolean(url && !/^(https?:|data:|blob:|\/\/)/i.test(url.trim()));
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
  };
  return types[ext] || 'application/octet-stream';
}

let html = await readFile(inputFile, 'utf8');

// 1. Inline all local <script src="..."> files (e.g., tailwindcss.js, supabase.min.js)
const scriptTagRegex = /<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)><\/script>/gi;
for (const match of [...html.matchAll(scriptTagRegex)]) {
  const [fullTag, beforeSrc, src, afterSrc] = match;
  if (!isLocalPath(src)) continue;

  const fullPath = path.join(rootDir, src);
  if (!existsSync(fullPath)) {
    console.warn(`⚠️  Missing script: ${src} (skipped)`);
    continue;
  }

  // Escape </script> inside JS strings so it never breaks the HTML parser
  const jsCode = (await readFile(fullPath, 'utf8')).replace(/<\/script>/gi, '<\\/script>');
  const attrs = `${beforeSrc} ${afterSrc}`.replace(/\s+/g, ' ').trim();
  const openTag = attrs ? `<script ${attrs}>` : '<script>';

  // Callback prevents `$` characters in minified JS from being treated as regex tokens
  html = html.replace(fullTag, () => `${openTag}\n${jsCode}\n</script>`);
  console.log(`✅ Inlined script: ${src}`);
}

// 2. Inline local stylesheets & icons, and remove PWA manifest link
const linkTagRegex = /<link\b[^>]*>/gi;
for (const match of [...html.matchAll(linkTagRegex)]) {
  const fullTag = match[0];
  const relMatch = fullTag.match(/\brel=["']([^"']+)["']/i);
  const hrefMatch = fullTag.match(/\bhref=["']([^"']+)["']/i);
  if (!relMatch) continue;

  const rel = relMatch[1].toLowerCase();
  const href = hrefMatch ? hrefMatch[1] : '';

  if (rel === 'manifest') {
    html = html.replace(fullTag, () => '');
    console.log('✅ Removed manifest link');
    continue;
  }

  if (!isLocalPath(href)) continue;
  const fullPath = path.join(rootDir, href);
  if (!existsSync(fullPath)) {
    console.warn(`⚠️  Missing asset: ${href} (skipped)`);
    continue;
  }

  if (rel === 'stylesheet') {
    const cssCode = (await readFile(fullPath, 'utf8')).replace(/<\/style>/gi, '<\\/style>');
    html = html.replace(fullTag, () => `<style>\n${cssCode}\n</style>`);
    console.log(`✅ Inlined stylesheet: ${href}`);
  } else if (rel.includes('icon')) {
    const base64 = (await readFile(fullPath)).toString('base64');
    const dataUri = `data:${getMimeType(fullPath)};base64,${base64}`;
    const updatedTag = fullTag.replace(href, () => dataUri);
    html = html.replace(fullTag, () => updatedTag);
    console.log(`✅ Inlined icon: ${href}`);
  }
}

await writeFile(outputFile, html, 'utf8');
console.log(`\n🎉 Generated up-to-date standalone file: ${path.basename(outputFile)}`);