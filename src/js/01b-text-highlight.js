  // ==========================================
  // موتور هایلایت متنی (ماژیک متنی هماهنگ با تم)
  // ==========================================
  const HL_OPEN = '[[hl]]';
  const HL_CLOSE = '[[/hl]]';
  const HL_CLIPBOARD_MIME = 'application/x-study-planner-hl';

  function hasHighlightMarkup(str) {
    if (typeof str !== 'string') return false;
    return str.indexOf(HL_OPEN) !== -1 || str.indexOf(HL_CLOSE) !== -1;
  }

  function stripHighlightMarkup(str) {
    if (str === null || str === undefined) return '';
    const s = String(str);
    if (s.indexOf(HL_OPEN) === -1 && s.indexOf(HL_CLOSE) === -1) return s;
    return s.split(HL_OPEN).join('').split(HL_CLOSE).join('');
  }

  function getVisibleTextLength(str) {
    return stripHighlightMarkup(str).length;
  }

  function parseHighlightSegments(raw) {
    if (raw === null || raw === undefined) return [];
    const str = String(raw);
    if (!str) return [];
    if (str.indexOf(HL_OPEN) === -1 && str.indexOf(HL_CLOSE) === -1) {
      return [{ text: str, highlighted: false }];
    }

    const segments = [];
    const pushSegment = (text, highlighted) => {
      if (!text) return;
      const last = segments.length > 0 ? segments[segments.length - 1] : null;
      if (last && last.highlighted === highlighted) {
        last.text += text;
      } else {
        segments.push({ text, highlighted });
      }
    };

    let idx = 0;
    let isHighlighted = false;
    while (idx < str.length) {
      const nextOpen = str.indexOf(HL_OPEN, idx);
      const nextClose = str.indexOf(HL_CLOSE, idx);
      let nextPos = -1;
      let nextType = null;

      if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
        nextPos = nextOpen;
        nextType = 'open';
      } else if (nextClose !== -1) {
        nextPos = nextClose;
        nextType = 'close';
      }

      if (nextPos === -1) {
        pushSegment(str.slice(idx), isHighlighted);
        break;
      }

      if (nextPos > idx) {
        pushSegment(str.slice(idx, nextPos), isHighlighted);
      }

      if (nextType === 'open') {
        isHighlighted = true;
        idx = nextPos + HL_OPEN.length;
      } else {
        isHighlighted = false;
        idx = nextPos + HL_CLOSE.length;
      }
    }

    return segments;
  }

  function serializeHighlightSegments(segments) {
    if (!Array.isArray(segments) || segments.length === 0) return '';
    const merged = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || !seg.text) continue;
      const hl = Boolean(seg.highlighted);
      const last = merged.length > 0 ? merged[merged.length - 1] : null;
      if (last && last.highlighted === hl) {
        last.text += seg.text;
      } else {
        merged.push({ text: seg.text, highlighted: hl });
      }
    }

    let out = '';
    for (let i = 0; i < merged.length; i++) {
      const seg = merged[i];
      if (seg.highlighted) {
        out += HL_OPEN + seg.text + HL_CLOSE;
      } else {
        out += seg.text;
      }
    }
    return out;
  }

  function sliceHighlightedByVisibleRange(raw, startVis, endVis) {
    const segments = parseHighlightSegments(raw);
    if (segments.length === 0) return '';
    const s = Math.max(0, Number(startVis) || 0);
    const e = (endVis === undefined || endVis === null) ? Infinity : Math.max(s, Number(endVis) || 0);
    if (s >= e) return '';

    const out = [];
    let cursor = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const segStart = cursor;
      const segEnd = cursor + seg.text.length;
      cursor = segEnd;

      if (segEnd <= s) continue;
      if (segStart >= e) break;

      const localStart = Math.max(0, s - segStart);
      const localEnd = Math.min(seg.text.length, e - segStart);
      if (localEnd > localStart) {
        out.push({ text: seg.text.slice(localStart, localEnd), highlighted: seg.highlighted });
      }
    }
    return serializeHighlightSegments(out);
  }

  function trimHighlightedText(raw) {
    const plain = stripHighlightMarkup(raw);
    if (!plain) return '';
    const leadingMatch = plain.match(/^\s*/);
    const trailingMatch = plain.match(/\s*$/);
    const lead = leadingMatch ? leadingMatch[0].length : 0;
    const trail = trailingMatch ? trailingMatch[0].length : 0;
    const end = Math.max(lead, plain.length - trail);
    if (lead >= end) return '';
    if (lead === 0 && end === plain.length) return serializeHighlightSegments(parseHighlightSegments(raw));
    return sliceHighlightedByVisibleRange(raw, lead, end);
  }

  function splitHighlightedByLines(raw) {
    const segments = parseHighlightSegments(raw);
    if (segments.length === 0) return [];
    const lines = [[]];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const parts = seg.text.split(/\r?\n/);
      for (let p = 0; p < parts.length; p++) {
        if (p > 0) lines.push([]);
        if (parts[p]) {
          lines[lines.length - 1].push({ text: parts[p], highlighted: seg.highlighted });
        }
      }
    }
    return lines.map(segs => serializeHighlightSegments(segs));
  }

  function truncateHighlightedText(raw, maxLen) {
    if (raw === null || raw === undefined) return '';
    const str = String(raw);
    if (!Number.isFinite(maxLen) || maxLen <= 0) return str;
    if (!hasHighlightMarkup(str)) {
      return str.length > maxLen ? str.slice(0, maxLen) : str;
    }
    const plain = stripHighlightMarkup(str);
    if (plain.length <= maxLen) return str;
    return sliceHighlightedByVisibleRange(str, 0, maxLen);
  }

  function stripBulletPreservingHighlight(raw, rxBullet) {
    const plain = stripHighlightMarkup(raw);
    const match = plain.match(rxBullet);
    if (!match || !match[0]) return raw;
    const cut = match[0].length;
    const rest = trimHighlightedText(sliceHighlightedByVisibleRange(raw, cut, plain.length));
    return rest || raw;
  }

  function renderPreviewHighlightedHtml(raw, options = {}) {
    const preserveUrls = options.preserveUrls !== false;
    const convertNewlines = options.convertNewlines !== false;
    if (raw === null || raw === undefined) return '';
    const str = String(raw);
    if (!str) return '';

    const segments = parseHighlightSegments(str);
    let html = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const converted = toPersianDigits(seg.text, preserveUrls);
      if (!seg.highlighted) {
        const escaped = sanitizeHtml(converted);
        html += convertNewlines ? escaped.replace(/\r?\n/g, '<br>') : escaped;
      } else if (convertNewlines) {
        const lines = converted.split(/\r?\n/);
        html += lines.map(line => {
          if (!line) return '';
          return `<mark class="marker-hl">${sanitizeHtml(line)}</mark>`;
        }).join('<br>');
      } else {
        html += `<mark class="marker-hl">${sanitizeHtml(converted)}</mark>`;
      }
    }

    return html;
  }

  function renderEditorHighlightedHtml(raw, options = {}) {
    const singleLine = Boolean(options && options.singleLine);
    if (raw === null || raw === undefined) return '';
    let str = String(raw).replace(/\r\n?/g, '\n');
    if (singleLine) {
      str = str.replace(/\n+/g, ' ');
    }
    if (!str) return '';

    const segments = parseHighlightSegments(str);
    let html = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg.highlighted) {
        html += sanitizeHtml(seg.text);
      } else {
        const lines = seg.text.split('\n');
        html += lines.map(line => {
          if (!line) return '';
          return `<mark class="marker-hl">${sanitizeHtml(line)}</mark>`;
        }).join('\n');
      }
    }

    if (!singleLine && str.endsWith('\n')) {
      html += '<br data-hl-trailing="1">';
    }

    return html;
  }

  function serializeHighlightEditorElement(el) {
    if (!el) return '';
    const singleLine = el.getAttribute('data-single-line') === 'true';
    const segments = [];

    const pushText = (text, highlighted) => {
      if (!text) return;
      const clean = text.replace(/\r\n?/g, '\n').replace(/\u200B/g, '');
      if (!clean) return;
      const last = segments.length > 0 ? segments[segments.length - 1] : null;
      if (last && last.highlighted === highlighted) {
        last.text += clean;
      } else {
        segments.push({ text: clean, highlighted });
      }
    };

    const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE']);

    const walk = (node, inHighlight) => {
      if (!node) return;
      if (node.nodeType === 3) {
        pushText(node.nodeValue || '', inHighlight);
        return;
      }
      if (node.nodeType !== 1) return;

      const tag = node.tagName.toUpperCase();
      if (tag === 'BR') {
        if (node.getAttribute('data-hl-trailing') === '1') {
          return;
        }
        if (!singleLine) {
          pushText('\n', false);
        }
        return;
      }

      const nextHl = inHighlight || tag === 'MARK' || (node.classList && node.classList.contains('marker-hl'));
      const isBlock = BLOCK_TAGS.has(tag) && node !== el;

      if (isBlock && !singleLine && segments.length > 0) {
        const lastText = segments[segments.length - 1].text;
        if (lastText && !lastText.endsWith('\n')) {
          pushText('\n', false);
        }
      }

      const children = node.childNodes;
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.nodeType === 1 && child.tagName.toUpperCase() === 'BR' && child.getAttribute('data-hl-trailing') === '1') {
          continue;
        }
        // مرورگر در انتهای یک div خالی درون contenteditable یک <br> نمایشی می‌گذارد
        if (
          isBlock &&
          child.nodeType === 1 &&
          child.tagName.toUpperCase() === 'BR' &&
          i === children.length - 1 &&
          children.length === 1
        ) {
          continue;
        }
        walk(child, nextHl);
      }
    };

    const rootChildren = el.childNodes;
    for (let i = 0; i < rootChildren.length; i++) {
      const child = rootChildren[i];
      if (child.nodeType === 1 && child.tagName.toUpperCase() === 'BR' && child.getAttribute('data-hl-trailing') === '1') {
        continue;
      }
      // حذف <br> پایانی خودکار مرورگر وقتی تنها فرزند یا آخرین <br> پس از خط جدید است
      if (
        child.nodeType === 1 &&
        child.tagName.toUpperCase() === 'BR' &&
        i === rootChildren.length - 1
      ) {
        const prev = i > 0 ? rootChildren[i - 1] : null;
        if (!prev || (prev.nodeType === 3 && (prev.nodeValue || '').endsWith('\n')) || (prev.nodeType === 1 && prev.tagName.toUpperCase() === 'BR')) {
          continue;
        }
        if (rootChildren.length === 1) {
          continue;
        }
      }
      walk(child, false);
    }

    let serialized = serializeHighlightSegments(segments);
    if (singleLine) {
      serialized = serialized.replace(/\n+/g, ' ');
    }
    return serialized;
  }

  function isHighlightEditableElement(el) {
    return Boolean(el && el.nodeType === 1 && el.getAttribute('data-highlightable') === 'true');
  }

  function getEditableFieldValue(el) {
    if (!el) return '';
    if (isHighlightEditableElement(el)) {
      return serializeHighlightEditorElement(el);
    }
    return typeof el.value === 'string' ? el.value : '';
  }

  function setEditableFieldValue(el, rawValue) {
    if (!el) return;
    if (isHighlightEditableElement(el)) {
      const singleLine = el.getAttribute('data-single-line') === 'true';
      const nextHtml = renderEditorHighlightedHtml(rawValue || '', { singleLine });
      if (el.innerHTML !== nextHtml) {
        el.innerHTML = nextHtml;
      }
      return;
    }
    el.value = rawValue !== undefined && rawValue !== null ? String(rawValue) : '';
  }

  function cleanEmptyHighlightEditor(el) {
    if (!isHighlightEditableElement(el)) return;
    const raw = serializeHighlightEditorElement(el);
    if (!raw) {
      if (el.innerHTML !== '') {
        el.innerHTML = '';
      }
    }
  }

  // محاسبه دقیق آفست کاراکترهای متنی درون contenteditable برای ناوبری کیبورد و هایلایت
  function getEditableSelectionOffsets(el) {
    if (!el) return { start: 0, end: 0, length: 0, collapsed: true };
    if (!isHighlightEditableElement(el)) {
      const val = String(el.value || '');
      const s = typeof el.selectionStart === 'number' ? el.selectionStart : 0;
      const e = typeof el.selectionEnd === 'number' ? el.selectionEnd : s;
      return { start: Math.min(s, e), end: Math.max(s, e), length: val.length, collapsed: s === e };
    }

    const plainText = stripHighlightMarkup(serializeHighlightEditorElement(el));
    const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
    if (!sel || sel.rangeCount === 0) {
      return { start: 0, end: 0, length: plainText.length, collapsed: true };
    }

    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) {
      return { start: 0, end: 0, length: plainText.length, collapsed: true };
    }

    const measureOffset = (targetNode, targetOffset) => {
      try {
        const preRange = document.createRange();
        preRange.selectNodeContents(el);
        preRange.setEnd(targetNode, targetOffset);
        const frag = preRange.cloneContents();
        const temp = document.createElement('div');
        if (el.getAttribute('data-single-line') === 'true') {
          temp.setAttribute('data-single-line', 'true');
        }
        temp.appendChild(frag);
        return stripHighlightMarkup(serializeHighlightEditorElement(temp)).length;
      } catch (err) {
        return 0;
      }
    };

    const start = measureOffset(range.startContainer, range.startOffset);
    const end = range.collapsed ? start : measureOffset(range.endContainer, range.endOffset);
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    return {
      start: lo,
      end: hi,
      length: plainText.length,
      collapsed: lo === hi,
    };
  }

  function setEditableSelectionOffsets(el, startOffset, endOffset = startOffset, preferOutsideMark = false) {
    if (!el) return;
    if (!isHighlightEditableElement(el)) {
      if (typeof el.setSelectionRange === 'function') {
        try { el.setSelectionRange(startOffset, endOffset); } catch (e) {}
      }
      return;
    }

    const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
    if (!sel) return;

    const plainLen = stripHighlightMarkup(serializeHighlightEditorElement(el)).length;
    const clampedStart = Math.max(0, Math.min(plainLen, startOffset));
    const clampedEnd = Math.max(clampedStart, Math.min(plainLen, endOffset));

    const locatePoint = (targetPos, outsideMark) => {
      let current = 0;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
        acceptNode: (node) => {
          if (node.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
          if (node.nodeType === 1 && node.tagName.toUpperCase() === 'BR' && node.getAttribute('data-hl-trailing') !== '1') {
            return NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_SKIP;
        }
      });
      let lastTextNode = null;
      let node = walker.nextNode();
      while (node) {
        if (node.nodeType === 3) {
          const txt = (node.nodeValue || '').replace(/\u200B/g, '');
          const len = txt.length;
          if (targetPos < current + len || (targetPos === current + len && (!outsideMark || !node.parentElement || node.parentElement.tagName.toUpperCase() !== 'MARK'))) {
            return { node, offset: Math.max(0, targetPos - current) };
          }
          if (targetPos === current + len && outsideMark && node.parentElement && node.parentElement.tagName.toUpperCase() === 'MARK') {
            const markEl = node.parentElement;
            const parent = markEl.parentNode || el;
            const markIdx = Array.prototype.indexOf.call(parent.childNodes, markEl);
            if (markIdx !== -1) {
              return { node: parent, offset: markIdx + 1 };
            }
          }
          current += len;
          lastTextNode = node;
        } else if (node.nodeType === 1 && node.tagName.toUpperCase() === 'BR') {
          if (targetPos <= current) {
            const parent = node.parentNode || el;
            const childIndex = Array.prototype.indexOf.call(parent.childNodes, node);
            return { node: parent, offset: Math.max(0, childIndex) };
          }
          current += 1;
        }
        node = walker.nextNode();
      }
      if (lastTextNode) {
        if (outsideMark && lastTextNode.parentElement && lastTextNode.parentElement.tagName.toUpperCase() === 'MARK') {
          const markEl = lastTextNode.parentElement;
          const parent = markEl.parentNode || el;
          const markIdx = Array.prototype.indexOf.call(parent.childNodes, markEl);
          if (markIdx !== -1) {
            return { node: parent, offset: markIdx + 1 };
          }
        }
        return { node: lastTextNode, offset: (lastTextNode.nodeValue || '').length };
      }
      return { node: el, offset: el.childNodes.length };
    };

    try {
      const isCollapsed = clampedStart === clampedEnd;
      const startPt = locatePoint(clampedStart, isCollapsed && preferOutsideMark);
      const endPt = isCollapsed ? startPt : locatePoint(clampedEnd, false);
      const range = document.createRange();
      range.setStart(startPt.node, startPt.offset);
      range.setEnd(endPt.node, endPt.offset);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (e) {}
  }

  function selectAllEditableContent(el) {
    if (!el) return;
    if (!isHighlightEditableElement(el)) {
      if (typeof el.select === 'function') el.select();
      return;
    }
    const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
    if (!sel) return;
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (e) {}
  }

  function applyHighlightRangeOnText(rawText, startVis, endVis, mode = 'toggle') {
    const segments = parseHighlightSegments(rawText);
    if (segments.length === 0) return { nextText: rawText || '', changed: false, applied: false };

    const plainLen = stripHighlightMarkup(rawText).length;
    const s = Math.max(0, Math.min(plainLen, startVis));
    const e = Math.max(s, Math.min(plainLen, endVis));
    if (s >= e) return { nextText: rawText || '', changed: false, applied: false };

    // بررسی وضعیت فعلی بازه انتخابی (آیا تمام کاراکترهای غیرفاصله در بازه از قبل هایلایت شده‌اند؟)
    let hasHighlightedNonSpace = false;
    let hasUnhighlightedNonSpace = false;
    let cursor = 0;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const segStart = cursor;
      const segEnd = cursor + seg.text.length;
      cursor = segEnd;
      if (segEnd <= s || segStart >= e) continue;

      const localStart = Math.max(0, s - segStart);
      const localEnd = Math.min(seg.text.length, e - segStart);
      const slice = seg.text.slice(localStart, localEnd);
      if (/\S/.test(slice)) {
        if (seg.highlighted) hasHighlightedNonSpace = true;
        else hasUnhighlightedNonSpace = true;
      }
    }

    let targetState = true;
    if (mode === 'add') {
      targetState = true;
    } else if (mode === 'remove') {
      targetState = false;
    } else {
      targetState = hasUnhighlightedNonSpace || !hasHighlightedNonSpace;
    }

    const nextSegments = [];
    cursor = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const segStart = cursor;
      const segEnd = cursor + seg.text.length;
      cursor = segEnd;

      if (segEnd <= s || segStart >= e) {
        nextSegments.push(seg);
        continue;
      }

      const beforeLen = Math.max(0, s - segStart);
      const overlapStart = beforeLen;
      const overlapEnd = Math.min(seg.text.length, e - segStart);
      const afterStart = overlapEnd;

      if (beforeLen > 0) {
        nextSegments.push({ text: seg.text.slice(0, beforeLen), highlighted: seg.highlighted });
      }
      if (overlapEnd > overlapStart) {
        nextSegments.push({ text: seg.text.slice(overlapStart, overlapEnd), highlighted: targetState });
      }
      if (afterStart < seg.text.length) {
        nextSegments.push({ text: seg.text.slice(afterStart), highlighted: seg.highlighted });
      }
    }

    const nextText = serializeHighlightSegments(nextSegments);
    return {
      nextText,
      changed: nextText !== (rawText || ''),
      applied: targetState,
    };
  }

  function inspectSelectionHighlightState(rawText, startVis, endVis) {
    const segments = parseHighlightSegments(rawText);
    let hasHighlighted = false;
    let hasUnhighlighted = false;
    let cursor = 0;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const segStart = cursor;
      const segEnd = cursor + seg.text.length;
      cursor = segEnd;
      if (segEnd <= startVis || segStart >= endVis) continue;
      const localStart = Math.max(0, startVis - segStart);
      const localEnd = Math.min(seg.text.length, endVis - segStart);
      const slice = seg.text.slice(localStart, localEnd);
      if (/\S/.test(slice)) {
        if (seg.highlighted) hasHighlighted = true;
        else hasUnhighlighted = true;
      }
    }

    return {
      hasHighlighted,
      hasUnhighlighted,
      isFullyHighlighted: hasHighlighted && !hasUnhighlighted,
      isPartiallyHighlighted: hasHighlighted && hasUnhighlighted,
    };
  }

  // همگام‌سازی تم فعال روی بدنه و ویرایشگر جهت تطبیق زنده رنگ ماژیک با تم انتخابی
  function syncHighlightThemeAttribute(themeName) {
    if (typeof document === 'undefined') return;
    const normalized = normalizeThemeName(themeName);
    if (document.body) {
      document.body.setAttribute('data-theme', normalized);
    }
    const toolbar = document.getElementById('highlight-floating-toolbar');
    if (toolbar) {
      toolbar.setAttribute('data-theme', normalized);
    }
  }

  // ==========================================
  // نوار ابزار شناور ماژیک (Floating Marker Toolbar)
  // ==========================================
  let highlightToolbarEl = null;
  let highlightToolbarContext = null;
  let highlightSelectionTimer = null;
  let lastHighlightUndoRecord = null;
  let highlightSystemInitialized = false;

  function ensureHighlightToolbarElement() {
    if (typeof document === 'undefined') return null;
    if (highlightToolbarEl && document.body && document.body.contains(highlightToolbarEl)) {
      return highlightToolbarEl;
    }

    let existing = document.getElementById('highlight-floating-toolbar');
    if (existing) {
      highlightToolbarEl = existing;
      return existing;
    }

    const toolbar = document.createElement('div');
    toolbar.id = 'highlight-floating-toolbar';
    toolbar.className = 'hl-floating-toolbar no-print hidden';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', 'ابزار هایلایت متن');
    toolbar.setAttribute('dir', 'rtl');
    const themeName = normalizeThemeName(appState && appState.meta && appState.meta.theme);
    toolbar.setAttribute('data-theme', themeName);

    toolbar.innerHTML = `
      <button type="button" class="hl-toolbar-btn hl-toolbar-btn-mark" data-hl-action="add" title="هایلایت با ماژیک (Ctrl+Shift+H)">
        <span class="hl-marker-swatch" aria-hidden="true"></span>
        <span class="hl-btn-label">هایلایت</span>
      </button>
      <button type="button" class="hl-toolbar-btn hl-toolbar-btn-clear hidden" data-hl-action="remove" title="حذف هایلایت (Ctrl+Shift+H)">
        <svg class="hl-marker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-9 9m-4 0h12m-9.5-2.5L4 14l7.5-7.5a2.121 2.121 0 013 3L9 15"/>
        </svg>
        <span class="hl-btn-label">پاک کردن</span>
      </button>
    `;

    // جلوگیری از از دست رفتن انتخاب متن هنگام کلیک یا لمس دکمه‌های نوار ابزار
    const preventSelectionLoss = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    toolbar.addEventListener('mousedown', preventSelectionLoss);
    toolbar.addEventListener('touchstart', preventSelectionLoss, { passive: false });

    let lastToolbarActionAt = 0;
    const handleActionClick = (e) => {
      const btn = e.target && typeof e.target.closest === 'function'
        ? e.target.closest('[data-hl-action]')
        : null;
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - lastToolbarActionAt < 180) return;
      lastToolbarActionAt = now;
      const action = btn.getAttribute('data-hl-action') || 'toggle';
      applyHighlightFromCurrentSelection(action);
    };
    toolbar.addEventListener('click', handleActionClick);
    toolbar.addEventListener('touchend', handleActionClick);

    if (document.body) {
      document.body.appendChild(toolbar);
    }
    highlightToolbarEl = toolbar;
    return toolbar;
  }

  function hideHighlightToolbar() {
    highlightToolbarContext = null;
    if (highlightSelectionTimer) {
      clearTimeout(highlightSelectionTimer);
      highlightSelectionTimer = null;
    }
    const toolbar = highlightToolbarEl || (typeof document !== 'undefined' ? document.getElementById('highlight-floating-toolbar') : null);
    if (toolbar) {
      toolbar.classList.add('hidden');
      toolbar.classList.remove('hl-toolbar-visible');
    }
  }

  function findHighlightEditableForNode(node) {
    if (!node) return null;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || typeof el.closest !== 'function') return null;
    const editable = el.closest('[data-highlightable="true"]');
    if (!editable) return null;
    if (editable.getAttribute('contenteditable') !== 'true') return null;
    return editable;
  }

  function getVisibleSelectionRect(editable, rect) {
    if (!rect) return null;
    const vv = window.visualViewport;
    let left = rect.left;
    let right = rect.right;
    let top = rect.top;
    let bottom = rect.bottom;

    const vpLeft = (vv && vv.offsetLeft) || 0;
    const vpTop = (vv && vv.offsetTop) || 0;
    const vpRight = vpLeft + ((vv && vv.width) || window.innerWidth || 1024);
    const vpBottom = vpTop + ((vv && vv.height) || window.innerHeight || 768);

    left = Math.max(left, vpLeft);
    right = Math.min(right, vpRight);
    top = Math.max(top, vpTop);
    bottom = Math.min(bottom, vpBottom);
    if (right <= left || bottom <= top) return null;

    let parent = editable ? editable.parentElement : null;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const style = window.getComputedStyle ? window.getComputedStyle(parent) : null;
      if (style) {
        const ox = style.overflowX;
        const oy = style.overflowY;
        const clipsX = ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip';
        const clipsY = oy === 'auto' || oy === 'scroll' || oy === 'hidden' || oy === 'clip';
        if (clipsX || clipsY) {
          const pRect = parent.getBoundingClientRect();
          if (clipsX) {
            left = Math.max(left, pRect.left);
            right = Math.min(right, pRect.right);
          }
          if (clipsY) {
            top = Math.max(top, pRect.top);
            bottom = Math.min(bottom, pRect.bottom);
          }
          if (right <= left || bottom <= top) return null;
        }
      }
      parent = parent.parentElement;
    }

    return {
      left,
      right,
      top,
      bottom,
      width: right - left,
      height: bottom - top,
    };
  }

  function positionHighlightToolbar(rect) {
    const toolbar = ensureHighlightToolbarElement();
    if (!toolbar || !rect) return;

    const themeName = normalizeThemeName(appState && appState.meta && appState.meta.theme);
    toolbar.setAttribute('data-theme', themeName);
    toolbar.classList.remove('hidden');

    const tbRect = toolbar.getBoundingClientRect();
    const tbW = tbRect.width || 112;
    const tbH = tbRect.height || 36;
    const vw = (window.visualViewport && window.visualViewport.width) || window.innerWidth || 1024;
    const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 768;
    const vvTop = (window.visualViewport && window.visualViewport.offsetTop) || 0;
    const vvLeft = (window.visualViewport && window.visualViewport.offsetLeft) || 0;

    const centerX = rect.left + rect.width / 2;
    const margin = 10;
    let left = centerX - tbW / 2;
    left = Math.max(vvLeft + margin, Math.min(vvLeft + vw - tbW - margin, left));

    // در موبایل اگر بالای انتخاب فضا کم باشد یا برای پرهیز از تداخل با منوی کپی بومی سیستم، زیر یا بالای انتخاب بهینه می‌شود
    const isTouch = isMobileLayout();
    const gap = isTouch ? 12 : 10;
    const aboveTop = rect.top - tbH - gap;
    const belowTop = rect.bottom + gap;
    let top;
    let placement = 'above';

    if (isTouch) {
      if (belowTop + tbH <= vvTop + vh - margin) {
        top = belowTop;
        placement = 'below';
      } else {
        top = Math.max(vvTop + margin, aboveTop);
        placement = 'above';
      }
    } else {
      if (aboveTop >= vvTop + margin) {
        top = aboveTop;
        placement = 'above';
      } else {
        top = Math.min(vvTop + vh - tbH - margin, belowTop);
        placement = 'below';
      }
    }

    toolbar.style.left = Math.round(left) + 'px';
    toolbar.style.top = Math.round(top) + 'px';
    toolbar.setAttribute('data-placement', placement);
    toolbar.classList.add('hl-toolbar-visible');
  }

  function updateHighlightToolbarFromSelection() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (document.body && (document.body.classList.contains('is-printing') || document.body.classList.contains('auth-locked'))) {
      hideHighlightToolbar();
      return;
    }
    if (typeof isCopyMode !== 'undefined' && (isCopyMode || isMultiSelectMode)) {
      hideHighlightToolbar();
      return;
    }

    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      hideHighlightToolbar();
      return;
    }

    const range = sel.getRangeAt(0);
    const editable = findHighlightEditableForNode(range.commonAncestorContainer);
    if (!editable || !editable.contains(range.startContainer) || !editable.contains(range.endContainer)) {
      hideHighlightToolbar();
      return;
    }

    const offsets = getEditableSelectionOffsets(editable);
    if (offsets.collapsed || offsets.end <= offsets.start) {
      hideHighlightToolbar();
      return;
    }

    const rawText = serializeHighlightEditorElement(editable);
    const plain = stripHighlightMarkup(rawText);
    const selectedText = plain.slice(offsets.start, offsets.end);
    if (!selectedText || !/\S/.test(selectedText)) {
      hideHighlightToolbar();
      return;
    }

    let rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const rects = range.getClientRects();
      if (rects && rects.length > 0) {
        rect = rects[0];
      } else {
        rect = editable.getBoundingClientRect();
      }
    }

    const visibleRect = getVisibleSelectionRect(editable, rect);
    if (!visibleRect) {
      hideHighlightToolbar();
      return;
    }

    const state = inspectSelectionHighlightState(rawText, offsets.start, offsets.end);
    const toolbar = ensureHighlightToolbarElement();
    if (!toolbar) return;

    const btnMark = toolbar.querySelector('.hl-toolbar-btn-mark');
    const btnClear = toolbar.querySelector('.hl-toolbar-btn-clear');

    if (state.isFullyHighlighted) {
      if (btnMark) btnMark.classList.add('hidden');
      if (btnClear) btnClear.classList.remove('hidden');
    } else if (state.isPartiallyHighlighted) {
      if (btnMark) btnMark.classList.remove('hidden');
      if (btnClear) btnClear.classList.remove('hidden');
    } else {
      if (btnMark) btnMark.classList.remove('hidden');
      if (btnClear) btnClear.classList.add('hidden');
    }

    highlightToolbarContext = {
      el: editable,
      start: offsets.start,
      end: offsets.end,
    };

    positionHighlightToolbar(visibleRect);
  }

  function scheduleHighlightToolbarUpdate(delay = 30) {
    if (highlightSelectionTimer) {
      clearTimeout(highlightSelectionTimer);
    }
    highlightSelectionTimer = setTimeout(() => {
      highlightSelectionTimer = null;
      updateHighlightToolbarFromSelection();
    }, delay);
  }

  function applyHighlightFromCurrentSelection(mode = 'toggle') {
    let ctx = highlightToolbarContext;
    if (!ctx || !ctx.el || !document.body.contains(ctx.el)) {
      const sel = window.getSelection ? window.getSelection() : null;
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;
      const range = sel.getRangeAt(0);
      const editable = findHighlightEditableForNode(range.commonAncestorContainer);
      if (!editable) return false;
      const offsets = getEditableSelectionOffsets(editable);
      if (offsets.collapsed) return false;
      ctx = { el: editable, start: offsets.start, end: offsets.end };
    }

    const el = ctx.el;
    if (!el || el.getAttribute('contenteditable') !== 'true') return false;

    const currentRaw = serializeHighlightEditorElement(el);
    const result = applyHighlightRangeOnText(currentRaw, ctx.start, ctx.end, mode);
    if (!result.changed) {
      hideHighlightToolbar();
      return false;
    }

    // ذخیره وضعیت قبلی جهت بازگردانی سریع با Ctrl+Z
    lastHighlightUndoRecord = {
      el,
      prevRaw: currentRaw,
      start: ctx.start,
      end: ctx.end,
      timestamp: Date.now(),
    };

    const singleLine = el.getAttribute('data-single-line') === 'true';
    el.innerHTML = renderEditorHighlightedHtml(result.nextText, { singleLine });
    el.focus({ preventScroll: true });
    setEditableSelectionOffsets(el, ctx.end, ctx.end, true);
    hideHighlightToolbar();

    // ارسال رویداد input جهت همگام‌سازی فوری state، تغییر ارتفاع خودکار، پیش‌نمایش A4 و ذخیره
    try {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) {}

    return true;
  }

  function undoLastHighlightAction(activeEl) {
    if (!lastHighlightUndoRecord) return false;
    const rec = lastHighlightUndoRecord;
    if (!rec.el || rec.el !== activeEl || !document.body.contains(rec.el)) return false;
    if ((Date.now() - rec.timestamp) > 60000) {
      lastHighlightUndoRecord = null;
      return false;
    }

    lastHighlightUndoRecord = null;
    const singleLine = rec.el.getAttribute('data-single-line') === 'true';
    rec.el.innerHTML = renderEditorHighlightedHtml(rec.prevRaw, { singleLine });
    rec.el.focus({ preventScroll: true });
    setEditableSelectionOffsets(rec.el, rec.start, rec.end);
    try {
      rec.el.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) {}
    return true;
  }

  function insertPlainOrHighlightedTextAtSelection(el, textToInsert, isHighlightedPayload = false) {
    if (!el) return;
    const singleLine = el.getAttribute('data-single-line') === 'true';
    let cleanInsert = String(textToInsert || '').replace(/\r\n?/g, '\n');
    if (singleLine) {
      cleanInsert = cleanInsert.replace(/\n+/g, ' ');
    }

    const rawCurrent = serializeHighlightEditorElement(el);
    const offsets = getEditableSelectionOffsets(el);
    const plainCurrent = stripHighlightMarkup(rawCurrent);

    const maxLenInfo = getInputMaxLengthInfo(el);
    let insertVisibleLen = getVisibleTextLength(cleanInsert);
    if (maxLenInfo && Number.isFinite(maxLenInfo.maxLen)) {
      const selectedLen = Math.max(0, offsets.end - offsets.start);
      const remainingAllowance = Math.max(0, maxLenInfo.maxLen - (plainCurrent.length - selectedLen));
      if (insertVisibleLen > remainingAllowance) {
        showFieldLengthToast(maxLenInfo.label, maxLenInfo.maxLen, true, el);
        cleanInsert = isHighlightedPayload
          ? truncateHighlightedText(cleanInsert, remainingAllowance)
          : cleanInsert.slice(0, remainingAllowance);
        insertVisibleLen = getVisibleTextLength(cleanInsert);
      }
    }

    const beforeRaw = sliceHighlightedByVisibleRange(rawCurrent, 0, offsets.start);
    const afterRaw = sliceHighlightedByVisibleRange(rawCurrent, offsets.end, plainCurrent.length);
    const middleRaw = isHighlightedPayload ? cleanInsert : stripHighlightMarkup(cleanInsert);
    const combinedRaw = serializeHighlightSegments([
      ...parseHighlightSegments(beforeRaw),
      ...parseHighlightSegments(middleRaw),
      ...parseHighlightSegments(afterRaw),
    ]);

    const nextCaretPos = offsets.start + insertVisibleLen;
    el.innerHTML = renderEditorHighlightedHtml(combinedRaw, { singleLine });
    setEditableSelectionOffsets(el, nextCaretPos, nextCaretPos);
    lastHighlightUndoRecord = null;
    try {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) {}
  }

  function enforceHighlightEditableMaxLength(el) {
    if (!isHighlightEditableElement(el)) return;
    const info = getInputMaxLengthInfo(el);
    if (!info || !Number.isFinite(info.maxLen)) return;

    const raw = serializeHighlightEditorElement(el);
    const visibleLen = getVisibleTextLength(raw);
    if (visibleLen <= info.maxLen) return;

    const offsets = getEditableSelectionOffsets(el);
    const truncated = truncateHighlightedText(raw, info.maxLen);
    const singleLine = el.getAttribute('data-single-line') === 'true';
    el.innerHTML = renderEditorHighlightedHtml(truncated, { singleLine });
    const nextPos = Math.min(info.maxLen, offsets.start);
    setEditableSelectionOffsets(el, nextPos, nextPos);
    showFieldLengthToast(info.label, info.maxLen, false, el);
  }

  function initHighlightSystem() {
    if (highlightSystemInitialized || typeof document === 'undefined') return;
    highlightSystemInitialized = true;

    ensureHighlightToolbarElement();

    // رصد انتخاب متن برای نمایش/مخفی‌سازی نوار ابزار شناور ماژیک
    document.addEventListener('selectionchange', () => {
      scheduleHighlightToolbarUpdate(isMobileLayout() ? 140 : 25);
    });

    document.addEventListener('mouseup', (e) => {
      if (highlightToolbarEl && highlightToolbarEl.contains(e.target)) return;
      scheduleHighlightToolbarUpdate(15);
    });

    document.addEventListener('keyup', (e) => {
      const editable = findHighlightEditableForNode(document.activeElement);
      if (!editable) return;
      if (e.key === 'Shift' || e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || (e.ctrlKey && (e.key === 'a' || e.key === 'A'))) {
        scheduleHighlightToolbarUpdate(15);
      }
    });

    document.addEventListener('touchend', (e) => {
      if (highlightToolbarEl && highlightToolbarEl.contains(e.target)) return;
      scheduleHighlightToolbarUpdate(120);
    }, { passive: true });

    // همگام‌سازی موقعیت نوار ابزار هنگام اسکرول یا تغییر اندازه (بدون ناپدید شدن در سوایپ لمسی)
    let highlightScrollRaf = null;
    let highlightScrollSettleTimer = null;
    const syncToolbarOnScrollOrResize = () => {
      const sel = window.getSelection ? window.getSelection() : null;
      const hasSel = Boolean(sel && sel.rangeCount > 0 && !sel.isCollapsed);
      const isToolbarVisible = Boolean(highlightToolbarEl && !highlightToolbarEl.classList.contains('hidden'));
      if (!hasSel && !isToolbarVisible) return;

      if (highlightScrollRaf === null && typeof window.requestAnimationFrame === 'function') {
        highlightScrollRaf = window.requestAnimationFrame(() => {
          highlightScrollRaf = null;
          updateHighlightToolbarFromSelection();
        });
      } else if (typeof window.requestAnimationFrame !== 'function') {
        updateHighlightToolbarFromSelection();
      }
      if (highlightScrollSettleTimer) {
        clearTimeout(highlightScrollSettleTimer);
      }
      highlightScrollSettleTimer = setTimeout(() => {
        highlightScrollSettleTimer = null;
        updateHighlightToolbarFromSelection();
      }, 140);
    };
    window.addEventListener('scroll', syncToolbarOnScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', syncToolbarOnScrollOrResize, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('scroll', syncToolbarOnScrollOrResize, { passive: true });
      window.visualViewport.addEventListener('resize', syncToolbarOnScrollOrResize, { passive: true });
    }

    document.addEventListener('pointerdown', (e) => {
      if (highlightToolbarEl && highlightToolbarEl.contains(e.target)) return;
      // در لمس (سوایپ جدول/صفحه) انتخاب متن حفظ می‌شود؛ مخفی‌سازی را به selectionchange/focusout بسپار
      if (e.pointerType === 'touch') return;
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) {
        hideHighlightToolbar();
      }
    }, true);

    // رویدادهای اختصاصی ویرایشگرهای دارای هایلایت (Paste تمیز، Copy/Cut با حفظ هایلایت، تک‌خطی، Enter، Ctrl+Shift+H، Ctrl+Z)
    document.addEventListener('keydown', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;

      const isMod = e.ctrlKey || e.metaKey;

      // میانبر Ctrl+Shift+H برای هایلایت/حذف هایلایت متن انتخاب‌شده
      if (isMod && e.shiftKey && !e.altKey && (e.key === 'h' || e.key === 'H' || e.code === 'KeyH')) {
        e.preventDefault();
        applyHighlightFromCurrentSelection('toggle');
        return;
      }

      // بازگردانی آخرین هایلایت با Ctrl+Z
      if (isMod && !e.shiftKey && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ')) {
        if (undoLastHighlightAction(editable)) {
          e.preventDefault();
          return;
        }
      }

      // جلوگیری از Enter در فیلدهای تک‌خطی و درج خط جدید تمیز در فیلدهای چندخطی
      if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (editable.getAttribute('data-single-line') === 'true') {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        insertPlainOrHighlightedTextAtSelection(editable, '\n', false);
        return;
      }

      // مخفی‌سازی نوار ابزار هنگام تایپ عادی
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
        lastHighlightUndoRecord = null;
        hideHighlightToolbar();
      }

      if (e.key === 'Escape' && highlightToolbarEl && !highlightToolbarEl.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        hideHighlightToolbar();
      }
    });

    // کپی و برش با حفظ همزمان متن ساده و هایلایت داخلی برنامه
    const handleHighlightCopyOrCut = (e, isCut) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      const offsets = getEditableSelectionOffsets(editable);
      if (offsets.collapsed) return;
      const raw = serializeHighlightEditorElement(editable);
      const selectedRaw = sliceHighlightedByVisibleRange(raw, offsets.start, offsets.end);
      const selectedPlain = stripHighlightMarkup(selectedRaw);
      if (e.clipboardData && typeof e.clipboardData.setData === 'function') {
        e.preventDefault();
        e.clipboardData.setData('text/plain', selectedPlain);
        if (hasHighlightMarkup(selectedRaw)) {
          try {
            e.clipboardData.setData(HL_CLIPBOARD_MIME, selectedRaw);
          } catch (err) {}
        }
        if (isCut) {
          insertPlainOrHighlightedTextAtSelection(editable, '', false);
        }
      }
    };

    document.addEventListener('copy', (e) => handleHighlightCopyOrCut(e, false));
    document.addEventListener('cut', (e) => handleHighlightCopyOrCut(e, true));

    // جای‌گذاری تمیز (حفظ هایلایت داخلی برنامه و پاک‌سازی کامل HTML بیرونی)
    document.addEventListener('paste', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      e.preventDefault();
      e.stopPropagation();
      const dt = e.clipboardData;
      if (!dt || typeof dt.getData !== 'function') return;
      let internalHl = '';
      try {
        internalHl = dt.getData(HL_CLIPBOARD_MIME) || '';
      } catch (err) {}
      if (internalHl) {
        insertPlainOrHighlightedTextAtSelection(editable, internalHl, true);
        return;
      }
      const plain = dt.getData('text/plain') || dt.getData('text') || '';
      insertPlainOrHighlightedTextAtSelection(editable, plain, false);
    }, true);

    // پاک‌سازی حالت خالی و کنترل حداکثر طول پس از تایپ عادی
    document.addEventListener('input', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      cleanEmptyHighlightEditor(editable);
      enforceHighlightEditableMaxLength(editable);
    }, true);

    // پاک‌سازی نهایی هنگام خروج از فیلد
    document.addEventListener('focusout', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      cleanEmptyHighlightEditor(editable);
      setTimeout(() => {
        const active = document.activeElement;
        if (!findHighlightEditableForNode(active)) {
          hideHighlightToolbar();
        }
      }, 120);
    }, true);
  }
