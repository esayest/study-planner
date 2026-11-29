import fs from 'node:fs';
import vm from 'node:vm';

const find =
  '        <!-- دکمه نصب اپلیکیشن PWA -->\n' +
  '        <button type="button" id="btn-pwa-install" class="hidden p-1.5 sm:px-3 sm:py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold transition items-center justify-center gap-1.5 shadow-xs shrink-0" title="نصب اپلیکیشن روی دستگاه (PWA)" aria-label="نصب اپلیکیشن">\n' +
  '          <svg class="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>\n' +
  '          <span class="hidden sm:inline text-xs">نصب برنامه</span>\n' +
  '        </button>';

const replace =
  '        <!-- دکمه نصب اپلیکیشن PWA -->\n' +
  '        <button type="button" id="btn-pwa-install" class="hidden p-1.5 sm:px-3 sm:py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold transition items-center justify-center gap-1.5 shadow-xs shrink-0" title="نصب اپلیکیشن روی دستگاه (PWA)" aria-label="نصب اپلیکیشن">\n' +
  '          <svg class="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="2" stroke-width="2"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 7v7m-2.5-2.5L12 14l2.5-2.5M12 18.5h.01"/></svg>\n' +
  '          <span class="hidden sm:inline text-xs">نصب برنامه</span>\n' +
  '        </button>';

for (const filePath of ['index.html', 'index-mobile-standalone.html']) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const text = raw.replace(/\r\n/g, '\n');

  const parts = text.split(find);
  if (parts.length !== 2) {
    throw new Error(`${filePath}: expected 1 match, found ${parts.length - 1}`);
  }
  const next = parts.join(replace);

  if (filePath === 'index-mobile-standalone.html') {
    const m = next.match(/<script id="custom-app-bundle">([\s\S]*?)<\/script>/);
    if (!m) throw new Error('custom-app-bundle not found in index-mobile-standalone.html');
    new vm.Script(m[1]);
  }

  fs.writeFileSync(filePath, next.replace(/\n/g, eol), 'utf8');
}

console.log('Updated PWA install icon in both files and verified standalone bundle.');