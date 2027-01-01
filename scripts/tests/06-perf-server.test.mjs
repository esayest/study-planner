import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { compactHtmlTemplate, compactJs, listOrderedFiles, minifyCss } from '../build.mjs';
import { resolveSafeFilePath } from '../serve.mjs';
import { ROOT_DIR, createAppTestContext } from './harness.mjs';

export const tests = [
  ['build minifiers, isolated dark stylesheet, zero :has(), and serve.mjs path traversal guards stay safe', (html) => {
    // 1. serve.mjs blocks backslash, encoded backslash, and parent traversal
    const distDir = path.join(ROOT_DIR, 'dist');
    assert.deepEqual(resolveSafeFilePath('/\\assets', distDir), { errorStatus: 400, filePath: null });
    assert.deepEqual(resolveSafeFilePath('/%5Cassets', distDir), { errorStatus: 400, filePath: null });
    assert.deepEqual(resolveSafeFilePath('/../package.json', distDir), { errorStatus: 403, filePath: null });

    // 2. compactJs ASI, regex/division, operator separation & HTML template compaction
    for (const sample of [
      'function f(a, b) { if (a) /foo\\/bar/.test(b); return (a + b) / 2; }',
      'const x = obj.return / 2; const y = 1 .toString(); const z = a + +b - -c;',
      'const s = `hello ${a ? `nested ${b / 2}` : /re\\/x/.source} // not a comment`;',
      'function g() { const r = /[/*]+/g; /* block\ncomment */ return\n42; }',
    ]) {
      new vm.Script(compactJs(sample));
    }
    assert.equal(vm.runInNewContext(`(${compactJs('function g() { /* multi\nline */ return\n42; }')})()`), undefined);
    assert.ok(compactJs('const s = `a // b /* c */`;').includes('a // b /* c */'));
    assert.ok(compactJs('const y = 1 .toString();').includes('1 .toString()'));
    assert.ok(compactJs('const z = a + +b - -c;').includes('+ +'));

    const compactedAsi = compactJs('function calc(a, b) { const re =\n /abc/g; let x = 1; x++\n const y = (a > 0 && re.test(b) ? 1 : 2) + x; return y; }');
    assert.equal(vm.runInNewContext(`(${compactedAsi})(1, 'abc')`), 3);
    assert.ok(compactedAsi.includes('x++\nconst y'));
    const tokenSep = compactJs('const a = x <\n!y; const b = z =\n= 1;');
    assert.ok(tokenSep.includes('< !y') && tokenSep.includes('= =1'));

    const compactedHtml = compactJs('const h = `\n  <!-- comment -->\n  <div\n    id="x"\n  >\n    <span>سلام</span>\n    <span>دنیا</span>\n  </div>\n`;', { compactHtmlTemplates: true });
    new vm.Script(compactedHtml);
    assert.ok(!compactedHtml.includes('comment') && compactedHtml.includes('<div id="x">') && compactedHtml.includes('<span>سلام</span> <span>دنیا</span>'));
    assert.ok(compactJs('const t = `<textarea>\n  keep\n</textarea>`;', { compactHtmlTemplates: true }).includes('\n  keep\n'));

    // 3. minifyCss & compactHtmlTemplate
    const minCss = minifyCss('@media (max-width: 1023px) and (hover: hover) { .a > .b :not(.d) { width: calc(100% - 2px) !important; content: "a > b"; } }');
    assert.ok(minCss.includes('@media (max-width:1023px) and (hover:hover)'));
    assert.ok(minCss.includes('.a>.b :not(.d)') && minCss.includes('width:calc(100% - 2px)!important') && minCss.includes('content:"a > b"'));
    const compactedTpl = compactHtmlTemplate('<!-- strip -->\n  <div>ok</div>\n  <pre>\n    keep\n  </pre>');
    assert.ok(!compactedTpl.includes('strip') && compactedTpl.includes('\n    keep\n'));

    // 4. Isolated dark & comfort stylesheets and zero :has() selectors across all CSS
    const mainCss = html.match(/<style\s+id="custom-app-styles"[^>]*>([\s\S]*?)<\/style>/)?.[1] || '';
    const darkCss = html.match(/<style\s+id="editor-dark-mode-styles"\s+media="screen"[^>]*>([\s\S]*?)<\/style>/)?.[1] || '';
    const comfortCss = html.match(/<style\s+id="editor-comfort-mode-styles"\s+media="screen"[^>]*>([\s\S]*?)<\/style>/)?.[1] || '';
    assert.ok(mainCss && darkCss && !mainCss.includes('body.editor-dark:not(.is-printing)') && darkCss.includes('body.editor-dark:not(.is-printing)'));
    assert.ok(comfortCss && !mainCss.includes('body.editor-comfort:not(.is-printing)') && comfortCss.includes('body.editor-comfort:not(.is-printing)'));
    for (const cssFile of listOrderedFiles(path.join(ROOT_DIR, 'src', 'styles'), '.css')) {
      assert.equal(fs.readFileSync(path.join(ROOT_DIR, 'src', 'styles', cssFile), 'utf8').includes(':has('), false, `${cssFile} must not use :has()`);
    }
  }],

  ['hidden mobile preview flushes on switch, duplicate name cache invalidates on rename, PDF CSS escapes XML, and students prefetch falls back on error', async (html) => {
    // 1. Mobile hidden-preview deferral flushes latest edits when switching to preview
    const mobCtx = createAppTestContext({ html, innerWidth: 390, innerHeight: 844, exposeCloudSyncForTest: true });
    const mobSync = mobCtx.sandbox.cloudSyncTest;
    mobCtx.ensureElement('editor-panel-wrapper');
    const mobPreview = mobCtx.ensureElement('preview-panel-wrapper');
    mobCtx.app.setState(mobCtx.app.getInitialState());
    mobSync.setMobileView('editor');
    assert.equal(mobPreview.style.display, 'none');
    const htmlBefore = mobCtx.getPreviewHtml();
    const updated = structuredClone(mobCtx.app.getState());
    updated.student.fullName = 'دانش‌آموز مخفی موبایل';
    mobCtx.app.setState(updated);
    assert.equal(mobSync.getPreviewIsDirty(), true);
    assert.equal(mobCtx.getPreviewHtml(), htmlBefore);
    mobSync.setMobileView('preview');
    assert.equal(mobSync.getPreviewIsDirty(), false);
    assert.ok(mobCtx.getPreviewHtml().includes('دانش‌آموز مخفی موبایل'));

    // 2. Duplicate student name lookup invalidates after in-place rename
    const cachedStu = { id: 'stu-1', counselor_id: 'c1', full_name: 'علي رضايي' };
    mobSync.setStudentsListCache([cachedStu]);
    assert.equal(mobSync.findDuplicateStudentByName('علی رضایی', { counselorId: 'c1' })?.id, 'stu-1');
    cachedStu.full_name = 'سارا کریمی';
    assert.equal(mobSync.findDuplicateStudentByName('علی رضایی', { counselorId: 'c1' }), null);
    assert.equal(mobSync.findDuplicateStudentByName('سارا كريمي', { counselorId: 'c1' })?.id, 'stu-1');

    // 3. PDF capture CSS encoding escapes XML characters safely
    const enc = mobSync.getEncodedPdfCaptureCss('body > .a { content: "x&y"; }');
    assert.equal(decodeURIComponent(enc), 'body &gt; .a { content: "x&amp;y"; }');

    // 4. fetchStudentsList reuses successful prefetch & falls back on prefetch error
    let selectCalls = 0;
    const rows = [{ id: 'stu-pf', counselor_id: 'u1', full_name: 'تست', updated_at: '2026-12-15T10:00:00.000Z' }];
    mobSync.setMockClient({ from: () => ({ select: () => ({ order: async () => { selectCalls++; return { data: rows, error: null }; } }) }) });
    mobSync.setAuthSession({ access_token: 'tok', user: { id: 'u1' } });
    assert.equal((await mobSync.fetchStudentsList(Promise.resolve({ data: rows, error: null }))).length, 1);
    assert.equal(selectCalls, 0);
    assert.equal((await mobSync.fetchStudentsList(Promise.resolve({ data: null, error: new Error('expired') }))).length, 1);
    assert.equal(selectCalls, 1);
  }],
];
