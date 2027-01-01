  // Client-side A4 landscape PDF generator (zero external dependencies; offline & standalone-safe)
  const PDF_A4_LANDSCAPE_PT_W = 841.89;
  const PDF_A4_LANDSCAPE_PT_H = 595.28;
  const PDF_DEFAULT_PAGE_CSS_W = 1123;
  const PDF_DEFAULT_PAGE_CSS_H = 794;
  const PDF_CAPTURE_SCALE = 1.85;
  const PDF_JPEG_QUALITY = 0.86;
  const PDF_XHTML_NS = 'http://www.w3.org/1999/xhtml';

  const pdfInlineAssetCache = new Map();
  let cachedPdfCaptureCssPromise = null;
  let pdfCaptureCssHadAssetFallback = false;
  let cachedPdfCaptureEncodedCssSource = '';
  let cachedPdfCaptureEncodedCss = '';
  const PDF_CSS_SLOT_TOKEN = '__SP_PDF_CAPTURE_CSS_SLOT__';

  function clearFailedPdfInlineAssetCache() {
    if (pdfCaptureCssHadAssetFallback) {
      cachedPdfCaptureCssPromise = null;
      pdfCaptureCssHadAssetFallback = false;
    }
  }

  function getEncodedPdfCaptureCss(inlineCss) {
    if (inlineCss === cachedPdfCaptureEncodedCssSource && cachedPdfCaptureEncodedCss) {
      return cachedPdfCaptureEncodedCss;
    }
    const xmlEscaped = String(inlineCss || '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    cachedPdfCaptureEncodedCssSource = inlineCss;
    cachedPdfCaptureEncodedCss = encodeURIComponent(xmlEscaped);
    return cachedPdfCaptureEncodedCss;
  }

  function isPdfWebKitEngine() {
    if (typeof isIosDevice === 'function' && isIosDevice()) return true;
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /AppleWebKit/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/i.test(ua);
  }

  function sanitizePdfFilenamePart(raw) {
    return String(raw || '')
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+|\.+$/g, '')
      .trim();
  }

  function createUniquePdfFilenames(entries) {
    if (!Array.isArray(entries)) return [];
    const usedKeys = new Set();
    return entries.map((entry) => {
      const baseFromState = entry && entry.state ? getSuggestedPdfTitleForState(entry.state) : '';
      const baseTitle = sanitizePdfFilenamePart(baseFromState || (entry && entry.fallbackName) || 'برنامه مطالعاتی') || 'برنامه مطالعاتی';
      const counselorSuffix = sanitizePdfFilenamePart(entry && entry.counselorLabel);

      let candidate = baseTitle;
      const toKey = (name) => name.toLocaleLowerCase('fa-IR');
      if (usedKeys.has(toKey(candidate)) && counselorSuffix) {
        const withCounselor = `${baseTitle} - ${counselorSuffix}`;
        if (!usedKeys.has(toKey(withCounselor))) {
          candidate = withCounselor;
        }
      }
      if (usedKeys.has(toKey(candidate))) {
        let idx = 2;
        while (usedKeys.has(toKey(`${candidate} (${idx})`))) {
          idx += 1;
        }
        candidate = `${candidate} (${idx})`;
      }
      usedKeys.add(toKey(candidate));
      return `${candidate}.pdf`;
    });
  }

  function asciiStringToBytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      out[i] = str.charCodeAt(i) & 0xff;
    }
    return out;
  }

  function uint8ArrayToBase64(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < arr.length; i += chunkSize) {
      const slice = arr.subarray(i, Math.min(i + chunkSize, arr.length));
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary);
  }

  function base64ToUint8Array(b64) {
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  /** Builds a standards-compliant PDF 1.4 binary containing landscape A4 pages backed by JPEG streams. */
  function buildA4LandscapePdfBytes(jpegPages) {
    if (!Array.isArray(jpegPages) || jpegPages.length === 0) {
      throw new Error('هیچ صفحه‌ای برای ساخت فایل PDF وجود ندارد.');
    }

    const pageCount = jpegPages.length;
    const totalObjects = 2 + pageCount * 3;
    const chunks = [];
    const offsets = new Array(totalObjects + 1).fill(0);
    let byteCursor = 0;

    const pushBytes = (u8) => {
      chunks.push(u8);
      byteCursor += u8.length;
    };
    const pushAscii = (str) => {
      pushBytes(asciiStringToBytes(str));
    };

    // Binary header comment ensures PDF consumers treat file as binary
    pushAscii('%PDF-1.4\n');
    pushBytes(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

    // 1: Catalog
    offsets[1] = byteCursor;
    pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // 2: Pages root
    const kidsRefs = [];
    for (let i = 0; i < pageCount; i++) {
      kidsRefs.push(`${3 + i * 3} 0 R`);
    }
    offsets[2] = byteCursor;
    pushAscii(`2 0 obj\n<< /Type /Pages /Kids [${kidsRefs.join(' ')}] /Count ${pageCount} >>\nendobj\n`);

    const ptW = PDF_A4_LANDSCAPE_PT_W.toFixed(2);
    const ptH = PDF_A4_LANDSCAPE_PT_H.toFixed(2);

    for (let i = 0; i < pageCount; i++) {
      const page = jpegPages[i];
      const rawBytes = page && page.bytes
        ? (ArrayBuffer.isView(page.bytes)
            ? new Uint8Array(page.bytes.buffer, page.bytes.byteOffset, page.bytes.byteLength)
            : (page.bytes instanceof ArrayBuffer ? new Uint8Array(page.bytes) : null))
        : null;
      if (!rawBytes || rawBytes.length === 0) {
        throw new Error(`داده تصویر صفحه ${i + 1} معتبر نیست.`);
      }
      const imgW = Math.max(1, Math.round(Number(page.width) || 0));
      const imgH = Math.max(1, Math.round(Number(page.height) || 0));
      const pageObjId = 3 + i * 3;
      const contentObjId = pageObjId + 1;
      const imageObjId = pageObjId + 2;

      offsets[pageObjId] = byteCursor;
      pushAscii(
        `${pageObjId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] ` +
        `/Resources << /ProcSet [/PDF /ImageC] /XObject << /Im0 ${imageObjId} 0 R >> >> ` +
        `/Contents ${contentObjId} 0 R >>\nendobj\n`
      );

      const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
      const contentBytes = asciiStringToBytes(contentStream);
      offsets[contentObjId] = byteCursor;
      pushAscii(`${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
      pushBytes(contentBytes);
      pushAscii('endstream\nendobj\n');

      offsets[imageObjId] = byteCursor;
      pushAscii(
        `${imageObjId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${rawBytes.length} >>\nstream\n`
      );
      pushBytes(rawBytes);
      pushAscii('\nendstream\nendobj\n');
    }

    const xrefOffset = byteCursor;
    pushAscii(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
    for (let objId = 1; objId <= totalObjects; objId++) {
      pushAscii(`${String(offsets[objId]).padStart(10, '0')} 00000 n \n`);
    }
    pushAscii(
      `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF\n`
    );

    const merged = new Uint8Array(byteCursor);
    let writePos = 0;
    for (let i = 0; i < chunks.length; i++) {
      merged.set(chunks[i], writePos);
      writePos += chunks[i].length;
    }
    return merged;
  }

  function guessAssetMimeFromUrl(url) {
    const clean = String(url || '').split(/[?#]/)[0].toLowerCase();
    if (clean.endsWith('.woff2')) return 'font/woff2';
    if (clean.endsWith('.woff')) return 'font/woff';
    if (clean.endsWith('.ttf')) return 'font/ttf';
    if (clean.endsWith('.otf')) return 'font/otf';
    if (clean.endsWith('.png')) return 'image/png';
    if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
    if (clean.endsWith('.webp')) return 'image/webp';
    if (clean.endsWith('.svg')) return 'image/svg+xml';
    return 'application/octet-stream';
  }

  function fetchUrlAsDataUri(rawUrl, fallbackMime = '') {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return Promise.resolve('');
    if (/^data:/i.test(trimmed)) return Promise.resolve(trimmed);

    const cacheKey = trimmed;
    if (pdfInlineAssetCache.has(cacheKey)) {
      return pdfInlineAssetCache.get(cacheKey);
    }

    const promise = (async () => {
      if (typeof fetch !== 'function') {
        pdfInlineAssetCache.delete(cacheKey);
        return trimmed;
      }
      try {
        const res = await withNetworkTimeout(fetch(trimmed, { cache: 'force-cache' }), 5000);
        if (!res || !res.ok) {
          pdfInlineAssetCache.delete(cacheKey);
          return trimmed;
        }
        const buf = await res.arrayBuffer();
        const headerType = (res.headers && typeof res.headers.get === 'function')
          ? String(res.headers.get('content-type') || '').split(';')[0].trim()
          : '';
        const mime = headerType && headerType !== 'application/octet-stream'
          ? headerType
          : (fallbackMime || guessAssetMimeFromUrl(trimmed));
        const b64 = uint8ArrayToBase64(new Uint8Array(buf));
        return `data:${mime};base64,${b64}`;
      } catch (err) {
        pdfInlineAssetCache.delete(cacheKey);
        return trimmed;
      }
    })();

    pdfInlineAssetCache.set(cacheKey, promise);
    return promise;
  }

  function readDocumentAppStylesText() {
    if (typeof document === 'undefined') return '';
    const styleEl = document.getElementById('custom-app-styles');
    if (styleEl && styleEl.textContent) {
      return styleEl.textContent;
    }
    const parts = [];
    try {
      const sheets = Array.from(document.styleSheets || []);
      for (const sheet of sheets) {
        try {
          const rules = Array.from(sheet.cssRules || []);
          for (const rule of rules) {
            parts.push(rule.cssText);
          }
        } catch (e) {}
      }
    } catch (e) {}
    return parts.join('\n');
  }

  async function buildPdfCaptureInlineCss() {
    const rawCss = readDocumentAppStylesText();
    const urlPattern = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi;
    const refsToInline = new Set();
    let match;
    while ((match = urlPattern.exec(rawCss)) !== null) {
      const ref = String(match[2] || '').trim();
      if (!ref || /^(?:data:|blob:|#|https?:|\/\/)/i.test(ref)) continue;
      if (/\.(?:woff2?|ttf|otf|png|jpe?g|webp|svg)(?:[?#].*)?$/i.test(ref)) {
        refsToInline.add(ref);
      }
    }

    const resolvedMap = new Map();
    let hadFallback = false;
    if (refsToInline.size > 0) {
      await Promise.all(Array.from(refsToInline).map(async (ref) => {
        const dataUri = await fetchUrlAsDataUri(ref, guessAssetMimeFromUrl(ref));
        if (dataUri && /^data:/i.test(dataUri)) {
          resolvedMap.set(ref, dataUri);
        } else {
          hadFallback = true;
        }
      }));
    }
    pdfCaptureCssHadAssetFallback = hadFallback;

    const inlinedCss = rawCss
      .replace(urlPattern, (full, _q, rawRef) => {
        const ref = String(rawRef || '').trim();
        const mapped = resolvedMap.get(ref);
        return mapped ? `url("${mapped}")` : full;
      })
      .replace(/font-display\s*:\s*swap/gi, 'font-display:block');

    const captureOverrides = `
.pdf-capture-root {
  --primary-navy: #0f172a;
  --secondary-navy: #1e3a8a;
  --brand-blue: #1e70bf;
  --accent-gold: #d97706;
  --accent-gold-light: #f59e0b;
  --bg-slate: #f8fafc;
  --border-slate: #e2e8f0;
  display: block !important;
  position: static !important;
  margin: 0 !important;
  padding: 0 !important;
  overflow: hidden !important;
  background: #ffffff !important;
  color: #1e293b !important;
  font-family: 'Dana', 'Peyda', -apple-system, BlinkMacSystemFont, 'Segoe UI', Tahoma, Arial, sans-serif !important;
  font-size: 16px !important;
  -webkit-text-size-adjust: 100% !important;
  text-size-adjust: 100% !important;
  direction: rtl !important;
  text-align: right !important;
  font-feature-settings: "ss01" on, "tnum" on !important;
  -webkit-font-smoothing: antialiased !important;
  -moz-osx-font-smoothing: grayscale !important;
}
.pdf-capture-root > .a4-page {
  margin: 0 !important;
  box-shadow: none !important;
  contain: none !important;
  transform: none !important;
}
.pdf-capture-root * {
  animation: none !important;
  transition: none !important;
}
`;
    return `${inlinedCss}\n${captureOverrides}`;
  }

  function getPdfCaptureInlineCss() {
    if (!cachedPdfCaptureCssPromise) {
      cachedPdfCaptureCssPromise = buildPdfCaptureInlineCss().catch((err) => {
        cachedPdfCaptureCssPromise = null;
        throw err;
      });
    }
    return cachedPdfCaptureCssPromise;
  }

  function drawLoadedImageToDataUriFallback(liveImg) {
    if (!liveImg || !liveImg.complete || !liveImg.naturalWidth || !liveImg.naturalHeight) return '';
    try {
      const c = document.createElement('canvas');
      c.width = liveImg.naturalWidth;
      c.height = liveImg.naturalHeight;
      const ctx = c.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(liveImg, 0, 0);
      const dataUrl = c.toDataURL('image/png');
      c.width = 0;
      c.height = 0;
      return dataUrl;
    } catch (e) {
      return '';
    }
  }

  async function inlineCloneImagesForSvg(cloneEl, liveEl) {
    const cloneImgs = Array.from(cloneEl.querySelectorAll('img'));
    if (cloneImgs.length === 0) return;
    const liveImgs = Array.from(liveEl.querySelectorAll('img'));

    await Promise.all(cloneImgs.map(async (cloneImg, idx) => {
      cloneImg.removeAttribute('loading');
      cloneImg.setAttribute('decoding', 'sync');
      const rawSrc = (cloneImg.getAttribute('src') || '').trim();
      if (!rawSrc || /^data:/i.test(rawSrc)) return;

      let dataUri = await fetchUrlAsDataUri(rawSrc, guessAssetMimeFromUrl(rawSrc));
      if (!/^data:/i.test(dataUri)) {
        const fallbackUri = drawLoadedImageToDataUriFallback(liveImgs[idx]);
        if (fallbackUri) dataUri = fallbackUri;
      }
      if (dataUri) {
        cloneImg.setAttribute('src', dataUri);
      }
    }));
  }

  function waitForContainerAssetsReady(containerEl, timeoutMs = 4000) {
    const tasks = [];
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      tasks.push(document.fonts.ready.catch(() => {}));
    }
    if (containerEl && typeof containerEl.querySelectorAll === 'function') {
      const imgs = Array.from(containerEl.querySelectorAll('img'));
      imgs.forEach((img) => {
        if (!img) return;
        if (img.complete) {
          if (typeof img.decode === 'function') {
            tasks.push(img.decode().catch(() => {}));
          }
          return;
        }
        tasks.push(new Promise((resolve) => {
          const done = () => {
            if (typeof img.decode === 'function') {
              img.decode().catch(() => {}).then(resolve);
            } else {
              resolve();
            }
          };
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        }));
      });
    }
    const allDone = tasks.length > 0 ? Promise.all(tasks) : Promise.resolve();
    return new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      allDone.then(finish, finish);
    }).then(() => waitForNextAnimationFrame()).then(() => waitForNextAnimationFrame());
  }

  function loadSvgDataUriAsImage(svgDataUri) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'sync';
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().catch(() => {}).then(() => resolve(img));
        } else {
          resolve(img);
        }
      };
      img.onerror = () => reject(new Error('خطا در رندر صفحه برای ساخت PDF.'));
      img.src = svgDataUri;
    });
  }

  function delayMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function canvasToJpegBytes(canvas, quality) {
    if (typeof canvas.toBlob === 'function') {
      const blob = await new Promise((resolve) => {
        try {
          canvas.toBlob((b) => resolve(b || null), 'image/jpeg', quality);
        } catch (e) {
          resolve(null);
        }
      });
      if (blob) {
        if (typeof blob.arrayBuffer === 'function') {
          const buf = await blob.arrayBuffer();
          return new Uint8Array(buf);
        }
        if (typeof FileReader !== 'undefined') {
          const buf = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('خطا در خواندن خروجی تصویر صفحه.'));
            reader.readAsArrayBuffer(blob);
          });
          return new Uint8Array(buf);
        }
      }
    }
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) {
      throw new Error('تبدیل صفحه به تصویر PDF ناموفق بود.');
    }
    return base64ToUint8Array(dataUrl.slice(commaIdx + 1));
  }

  async function captureA4PageToJpeg(pageEl, themeName, sharedCanvas, captureCtx) {
    const inlineCss = await getPdfCaptureInlineCss();
    const encodedInlineCss = getEncodedPdfCaptureCss(inlineCss);
    const pageW = Math.round(pageEl.offsetWidth) || PDF_DEFAULT_PAGE_CSS_W;
    const pageH = Math.round(pageEl.offsetHeight) || PDF_DEFAULT_PAGE_CSS_H;

    const clone = pageEl.cloneNode(true);
    await inlineCloneImagesForSvg(clone, pageEl);

    const xhtmlBody = document.createElementNS(PDF_XHTML_NS, 'body');
    xhtmlBody.setAttribute('dir', 'rtl');
    xhtmlBody.setAttribute('lang', 'fa');
    xhtmlBody.setAttribute('data-theme', themeName);
    xhtmlBody.setAttribute('class', `pdf-capture-root theme-${themeName}`);

    const styleNode = document.createElementNS(PDF_XHTML_NS, 'style');
    styleNode.textContent = `${PDF_CSS_SLOT_TOKEN}\n.pdf-capture-root, .pdf-capture-root > .a4-page { width: ${pageW}px !important; height: ${pageH}px !important; min-height: ${pageH}px !important; max-height: ${pageH}px !important; }`;
    xhtmlBody.appendChild(styleNode);
    xhtmlBody.appendChild(clone);

    const serializer = new XMLSerializer();
    // Serialize & encode only the lightweight page clone, then splice pre-encoded static CSS + fonts
    const serializedBody = serializer
      .serializeToString(xhtmlBody)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
    const svgMarkupShell =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${pageW}" height="${pageH}" viewBox="0 0 ${pageW} ${pageH}" style="font-size:16px">` +
      `<foreignObject x="0" y="0" width="${pageW}" height="${pageH}">${serializedBody}</foreignObject>` +
      `</svg>`;
    const svgDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkupShell).replace(PDF_CSS_SLOT_TOKEN, () => encodedInlineCss)}`;

    const targetW = Math.round(pageW * PDF_CAPTURE_SCALE);
    const targetH = Math.round(pageH * PDF_CAPTURE_SCALE);
    if (sharedCanvas.width !== targetW || sharedCanvas.height !== targetH) {
      sharedCanvas.width = targetW;
      sharedCanvas.height = targetH;
    }
    const ctx = sharedCanvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('مرورگر امکان رندر گرافیکی برای ساخت PDF را ندارد.');
    }

    const img = await loadSvgDataUriAsImage(svgDataUri);
    try {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // WebKit/iOS Safari decodes embedded @font-face & data-URI images inside each foreignObject lazily after first draw
      if (isPdfWebKitEngine()) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        await waitForNextAnimationFrame();
        if (!captureCtx.webkitWarmedUp) {
          await delayMs(90);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          await waitForNextAnimationFrame();
          await delayMs(55);
          captureCtx.webkitWarmedUp = true;
        } else {
          await delayMs(30);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          await waitForNextAnimationFrame();
        }
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const bytes = await canvasToJpegBytes(sharedCanvas, PDF_JPEG_QUALITY);
      return { bytes, width: targetW, height: targetH };
    } finally {
      try { img.src = ''; } catch (e) {}
    }
  }

  function snapshotIsolatedPreviewLayoutState() {
    return {
      cachedMeasuredHeights,
      measuredPlannerBodyBudget,
      lastMeasuredPlannerHeaderH,
      defaultStudentFirstPageBudget,
      defaultStudentContinuationBudget,
      studentPageBudgets: { ...studentPageBudgets },
      studentBudgetVersion,
      lastStudentNotesPartitionStats,
      defaultHumanitiesPageBudget,
      defaultGeneralReportBodyBudget,
      humanitiesPageBudget,
      generalReportBodyBudget,
      humanitiesPageBudgets: { ...humanitiesPageBudgets },
      generalReportPageBudgets: { ...generalReportPageBudgets },
      videoClassesPageBudget,
      forceVideoClassesNewPage,
      attachedVideoBudgetShrink,
      verifiedOverflowSections: { ...verifiedOverflowSections },
    };
  }

  function restoreIsolatedPreviewLayoutState(snap) {
    if (!snap) return;
    cachedMeasuredHeights = snap.cachedMeasuredHeights;
    measuredPlannerBodyBudget = snap.measuredPlannerBodyBudget;
    lastMeasuredPlannerHeaderH = snap.lastMeasuredPlannerHeaderH;
    defaultStudentFirstPageBudget = snap.defaultStudentFirstPageBudget;
    defaultStudentContinuationBudget = snap.defaultStudentContinuationBudget;
    studentPageBudgets = snap.studentPageBudgets;
    studentBudgetVersion = snap.studentBudgetVersion;
    lastStudentNotesPartitionStats = snap.lastStudentNotesPartitionStats;
    defaultHumanitiesPageBudget = snap.defaultHumanitiesPageBudget;
    defaultGeneralReportBodyBudget = snap.defaultGeneralReportBodyBudget;
    humanitiesPageBudget = snap.humanitiesPageBudget;
    generalReportBodyBudget = snap.generalReportBodyBudget;
    humanitiesPageBudgets = snap.humanitiesPageBudgets;
    generalReportPageBudgets = snap.generalReportPageBudgets;
    videoClassesPageBudget = snap.videoClassesPageBudget;
    forceVideoClassesNewPage = snap.forceVideoClassesNewPage;
    attachedVideoBudgetShrink = snap.attachedVideoBudgetShrink;
    verifiedOverflowSections.planner = snap.verifiedOverflowSections.planner;
    verifiedOverflowSections.student = snap.verifiedOverflowSections.student;
    verifiedOverflowSections.report = snap.verifiedOverflowSections.report;
  }

  function createPdfFileFromBytes(pdfBytes, fileName) {
    const safeName = fileName && fileName.endsWith('.pdf') ? fileName : `${fileName || 'plan'}.pdf`;
    if (typeof File === 'function') {
      try {
        return new File([pdfBytes], safeName, {
          type: 'application/pdf',
          lastModified: Date.now(),
        });
      } catch (e) {}
    }
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    blob.name = safeName;
    return blob;
  }

  async function renderPlanStateToPdfFile(planState, fileName, { sharedCanvas = null, captureCtx = null, shouldCancel = null, onPageRendered = null } = {}) {
    const cleanState = normalizeState(planState);
    const themeName = normalizeThemeName(cleanState.meta && cleanState.meta.theme);
    const ownCanvas = !sharedCanvas;
    const canvas = sharedCanvas || document.createElement('canvas');
    const ctxState = captureCtx || { webkitWarmedUp: false };

    const stage = document.createElement('div');
    stage.id = 'batch-pdf-render-stage';
    stage.className = `no-print theme-${themeName}`;
    stage.setAttribute('data-theme', themeName);
    stage.setAttribute('dir', 'rtl');
    stage.setAttribute('aria-hidden', 'true');
    stage.style.position = 'fixed';
    stage.style.top = '0';
    stage.style.left = '-20000px';
    stage.style.width = '297mm';
    stage.style.opacity = '0';
    stage.style.pointerEvents = 'none';
    stage.style.zIndex = '-1';
    stage.style.overflow = 'visible';

    const layoutSnapshot = snapshotIsolatedPreviewLayoutState();
    try {
      cachedMeasuredHeights = {};
      measuredPlannerBodyBudget = 684;
      lastMeasuredPlannerHeaderH = 0;
      defaultStudentFirstPageBudget = 430;
      defaultStudentContinuationBudget = 580;
      studentPageBudgets = {};
      studentBudgetVersion = 0;
      lastStudentNotesPartitionStats = null;
      defaultHumanitiesPageBudget = 640;
      defaultGeneralReportBodyBudget = 650;
      humanitiesPageBudget = 640;
      generalReportBodyBudget = 650;
      humanitiesPageBudgets = {};
      generalReportPageBudgets = {};
      resetVideoClassesLayoutState();

      activeOverflowRenderOverride = {
        container: stage,
        state: cleanState,
        skipPersist: true,
      };

      stage.innerHTML = `
        ${renderCoverPreviewPage(cleanState)}
        ${renderPlannerPreviewPage(cleanState)}
        ${renderStudentPreviewPage(cleanState)}
        ${renderReportPreviewPage(cleanState)}
      `;
      document.body.appendChild(stage);

      await waitForContainerAssetsReady(stage, 4000);
      if (typeof shouldCancel === 'function' && shouldCancel()) {
        return null;
      }

      const overflowAdjusted = checkAndFixAllDomOverflow({ skipZoom: true });
      if (overflowAdjusted) {
        await waitForNextAnimationFrame();
      }

      const pageNodes = Array.from(stage.querySelectorAll('.a4-page'));
      if (pageNodes.length === 0) {
        throw new Error('صفحه‌ای برای صدور PDF یافت نشد.');
      }

      const jpegPages = [];
      for (let i = 0; i < pageNodes.length; i++) {
        if (typeof shouldCancel === 'function' && shouldCancel()) {
          return null;
        }
        const pageData = await captureA4PageToJpeg(pageNodes[i], themeName, canvas, ctxState);
        jpegPages.push(pageData);
        if (typeof onPageRendered === 'function') {
          onPageRendered(i + 1, pageNodes.length);
        }
        await waitForNextAnimationFrame();
      }

      if (typeof shouldCancel === 'function' && shouldCancel()) {
        return null;
      }

      const pdfBytes = buildA4LandscapePdfBytes(jpegPages);
      const file = createPdfFileFromBytes(pdfBytes, fileName);
      return {
        file,
        fileName: file.name || fileName,
        pageCount: jpegPages.length,
        sizeBytes: pdfBytes.length,
      };
    } finally {
      activeOverflowRenderOverride = null;
      restoreIsolatedPreviewLayoutState(layoutSnapshot);
      try { stage.remove(); } catch (e) {}
      if (ownCanvas) {
        try {
          canvas.width = 0;
          canvas.height = 0;
        } catch (e) {}
      }
    }
  }
