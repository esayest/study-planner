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
    if (!Number.isFinite(maxLen)) return str;
    if (maxLen <= 0) return '';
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

    if (str.indexOf(HL_OPEN) === -1 && str.indexOf(HL_CLOSE) === -1) {
      const escaped = sanitizeHtml(toPersianDigits(str, preserveUrls));
      return convertNewlines ? escaped.replace(/\r?\n/g, '<br>') : escaped;
    }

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
    let str = String(raw);
    if (str.indexOf('\r') !== -1) {
      str = str.replace(/\r\n?/g, '\n');
    }
    if (singleLine && str.indexOf('\n') !== -1) {
      str = str.replace(/\n+/g, ' ');
    }
    if (!str) return '';

    if (str.indexOf(HL_OPEN) === -1 && str.indexOf(HL_CLOSE) === -1) {
      const html = sanitizeHtml(str);
      return (!singleLine && str.endsWith('\n')) ? (html + '<br data-hl-trailing="1">') : html;
    }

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

  const HIGHLIGHT_BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE']);
  let activeInputSerializedEl = null;
  let activeInputSerializedRaw = null;
  let activeInputSerializedToken = 0;

  function clearActiveInputSerializedCache(el = null) {
    if (!el || activeInputSerializedEl === el) {
      activeInputSerializedEl = null;
      activeInputSerializedRaw = null;
    }
  }

  function serializeHighlightEditorElement(el) {
    if (!el) return '';
    const singleLine = el.getAttribute('data-single-line') === 'true';
    const rootChildren = el.childNodes;
    if (!rootChildren || rootChildren.length === 0) return '';

    // مسیر سریع برای حالت بسیار رایج یک گره متنی ساده بدون تگ‌های هایلایت یا سطر جدید
    if (rootChildren.length === 1 && rootChildren[0].nodeType === 3) {
      let txt = rootChildren[0].nodeValue || '';
      if (txt.indexOf('\r') !== -1) txt = txt.replace(/\r\n?/g, '\n');
      if (txt.indexOf('\u200B') !== -1) txt = txt.replace(/\u200B/g, '');
      if (singleLine && txt.indexOf('\n') !== -1) txt = txt.replace(/\n+/g, ' ');
      return txt;
    }

    const segments = [];

    const pushText = (text, highlighted) => {
      if (!text) return;
      let clean = text;
      if (clean.indexOf('\r') !== -1) clean = clean.replace(/\r\n?/g, '\n');
      if (clean.indexOf('\u200B') !== -1) clean = clean.replace(/\u200B/g, '');
      if (!clean) return;
      const last = segments.length > 0 ? segments[segments.length - 1] : null;
      if (last && last.highlighted === highlighted) {
        last.text += clean;
      } else {
        segments.push({ text: clean, highlighted });
      }
    };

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
      const isBlock = HIGHLIGHT_BLOCK_TAGS.has(tag) && node !== el;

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
    if (singleLine && serialized.indexOf('\n') !== -1) {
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
      if (activeInputSerializedEl === el && activeInputSerializedRaw !== null) {
        return activeInputSerializedRaw;
      }
      return serializeHighlightEditorElement(el);
    }
    return typeof el.value === 'string' ? el.value : '';
  }

  function setEditableFieldValue(el, rawValue, options = {}) {
    if (!el) return;
    if (isHighlightEditableElement(el)) {
      clearActiveInputSerializedCache(el);
      const singleLine = el.getAttribute('data-single-line') === 'true';
      const nextRaw = rawValue !== undefined && rawValue !== null ? String(rawValue) : '';
      const nextHtml = renderEditorHighlightedHtml(nextRaw, { singleLine });
      if (el.innerHTML !== nextHtml) {
        if (options && options.recordUndo) {
          const prevRaw = serializeHighlightEditorElement(el);
          const prevPlainLen = stripHighlightMarkup(prevRaw).length;
          pushHighlightHistoryCheckpoint(el, { raw: prevRaw, start: prevPlainLen, end: prevPlainLen });
        }
        el.innerHTML = nextHtml;
      }
      const nextPlainLen = stripHighlightMarkup(nextRaw).length;
      syncHighlightHistoryCurrent(el, { raw: nextRaw, start: nextPlainLen, end: nextPlainLen });
      return;
    }
    el.value = rawValue !== undefined && rawValue !== null ? String(rawValue) : '';
  }

  function cleanEmptyHighlightEditor(el, preSerializedRaw) {
    if (!isHighlightEditableElement(el)) return '';
    const raw = preSerializedRaw !== undefined ? preSerializedRaw : serializeHighlightEditorElement(el);
    if (!raw) {
      if (el.innerHTML !== '') {
        clearActiveInputSerializedCache(el);
        el.innerHTML = '';
      }
    }
    return raw;
  }

  // محاسبه دقیق آفست کاراکترهای متنی درون contenteditable برای ناوبری کیبورد و هایلایت (پیمایش مستقیم بدون cloneContents)
  function getEditableSelectionOffsets(el, preSerializedRaw) {
    if (!el) return { start: 0, end: 0, length: 0, collapsed: true };
    if (!isHighlightEditableElement(el)) {
      const val = String(el.value || '');
      const s = typeof el.selectionStart === 'number' ? el.selectionStart : 0;
      const e = typeof el.selectionEnd === 'number' ? el.selectionEnd : s;
      return { start: Math.min(s, e), end: Math.max(s, e), length: val.length, collapsed: s === e };
    }

    const singleLine = el.getAttribute('data-single-line') === 'true';
    const rootChildren = el.childNodes;
    const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;

    // مسیر فوق‌سریع O(1) برای فیلدهای متنی ساده (یک گره متنی بدون کاراکترهای کنترلی)
    if (rootChildren && rootChildren.length === 1 && rootChildren[0].nodeType === 3) {
      const textNode = rootChildren[0];
      const rawVal = textNode.nodeValue || '';
      if (
        rawVal.indexOf('\r') === -1 &&
        rawVal.indexOf('\u200B') === -1 &&
        rawVal.indexOf(HL_OPEN) === -1 &&
        rawVal.indexOf(HL_CLOSE) === -1 &&
        (!singleLine || rawVal.indexOf('\n') === -1)
      ) {
        const len = rawVal.length;
        if (!sel || sel.rangeCount === 0) {
          return { start: 0, end: 0, length: len, collapsed: true };
        }
        const range = sel.getRangeAt(0);
        if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) {
          return { start: 0, end: 0, length: len, collapsed: true };
        }
        const resolveSimple = (node, off) => {
          if (node === textNode) return Math.max(0, Math.min(len, off));
          if (node === el) return off <= 0 ? 0 : len;
          return -1;
        };
        const s = resolveSimple(range.startContainer, range.startOffset);
        const e = range.collapsed ? s : resolveSimple(range.endContainer, range.endOffset);
        if (s !== -1 && e !== -1) {
          const lo = Math.min(s, e);
          const hi = Math.max(s, e);
          return { start: lo, end: hi, length: len, collapsed: lo === hi };
        }
      }
    }

    const plainLen = preSerializedRaw !== undefined
      ? stripHighlightMarkup(preSerializedRaw).length
      : stripHighlightMarkup(serializeHighlightEditorElement(el)).length;

    if (!sel || sel.rangeCount === 0) {
      return { start: 0, end: 0, length: plainLen, collapsed: true };
    }

    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) {
      return { start: 0, end: 0, length: plainLen, collapsed: true };
    }

    // پیمایش مستقیم درخت DOM برای یافتن هم‌زمان آفست شروع و پایان بدون ایجاد Range و cloneContents
    let count = 0;
    let lastCharWasNewline = false;
    let startFound = -1;
    let endFound = -1;
    const targetStartNode = range.startContainer;
    const targetStartOffset = range.startOffset;
    const targetEndNode = range.endContainer;
    const targetEndOffset = range.endOffset;
    const rangeCollapsed = Boolean(range.collapsed);

    const recordBoundary = (container, childIndex) => {
      if (startFound === -1 && container === targetStartNode && childIndex === targetStartOffset) {
        startFound = count;
        if (rangeCollapsed) endFound = count;
      }
      if (!rangeCollapsed && endFound === -1 && container === targetEndNode && childIndex === targetEndOffset) {
        endFound = count;
      }
    };

    const countCleanText = (str) => {
      if (!str) return 0;
      let clean = str;
      if (clean.indexOf('\r') !== -1) clean = clean.replace(/\r\n?/g, '\n');
      if (clean.indexOf('\u200B') !== -1) clean = clean.replace(/\u200B/g, '');
      if (!clean) return 0;
      if (singleLine && clean.indexOf('\n') !== -1) {
        // در حالت تک‌خطی هر دنباله \n+ به یک فاصله تبدیل می‌شود (حتی بین دو گره مجاور)
        let added = 0;
        let prevNl = lastCharWasNewline;
        for (let k = 0; k < clean.length; k++) {
          if (clean.charCodeAt(k) === 10) {
            if (!prevNl) {
              added++;
              prevNl = true;
            }
          } else {
            added++;
            prevNl = false;
          }
        }
        lastCharWasNewline = prevNl;
        return added;
      }
      lastCharWasNewline = clean.charCodeAt(clean.length - 1) === 10;
      return clean.length;
    };

    const walkMeasure = (node) => {
      if (!node || (startFound !== -1 && endFound !== -1)) return;
      if (node.nodeType === 3) {
        const val = node.nodeValue || '';
        const isStartNode = startFound === -1 && node === targetStartNode;
        const isEndNode = !rangeCollapsed && endFound === -1 && node === targetEndNode;
        if (isStartNode || isEndNode) {
          const sOff = isStartNode ? Math.max(0, Math.min(val.length, targetStartOffset)) : -1;
          const eOff = isEndNode ? Math.max(0, Math.min(val.length, targetEndOffset)) : -1;
          const savedCount = count;
          const savedPrevNl = lastCharWasNewline;
          if (isStartNode) {
            lastCharWasNewline = savedPrevNl;
            startFound = savedCount + countCleanText(val.slice(0, sOff));
            if (rangeCollapsed) endFound = startFound;
          }
          if (isEndNode) {
            lastCharWasNewline = savedPrevNl;
            endFound = savedCount + countCleanText(val.slice(0, eOff));
          }
          if (startFound !== -1 && endFound !== -1) return;
          lastCharWasNewline = savedPrevNl;
        }
        count += countCleanText(val);
        return;
      }
      if (node.nodeType !== 1) return;

      const tag = node.tagName.toUpperCase();
      if (tag === 'BR') {
        if (node.getAttribute('data-hl-trailing') === '1') return;
        if (!singleLine) {
          count += 1;
          lastCharWasNewline = true;
        }
        return;
      }

      const isBlock = HIGHLIGHT_BLOCK_TAGS.has(tag) && node !== el;
      if (isBlock && !singleLine && count > 0 && !lastCharWasNewline) {
        count += 1;
        lastCharWasNewline = true;
      }

      const children = node.childNodes;
      const len = children ? children.length : 0;
      for (let i = 0; i < len; i++) {
        recordBoundary(node, i);
        if (startFound !== -1 && endFound !== -1) return;
        const child = children[i];
        if (child.nodeType === 1 && child.tagName.toUpperCase() === 'BR' && child.getAttribute('data-hl-trailing') === '1') {
          continue;
        }
        if (
          isBlock &&
          child.nodeType === 1 &&
          child.tagName.toUpperCase() === 'BR' &&
          i === len - 1 &&
          len === 1
        ) {
          continue;
        }
        walkMeasure(child);
        if (startFound !== -1 && endFound !== -1) return;
      }
      recordBoundary(node, len);
    };

    const rootLen = rootChildren ? rootChildren.length : 0;
    for (let i = 0; i < rootLen; i++) {
      recordBoundary(el, i);
      if (startFound !== -1 && endFound !== -1) break;
      const child = rootChildren[i];
      if (child.nodeType === 1 && child.tagName.toUpperCase() === 'BR' && child.getAttribute('data-hl-trailing') === '1') {
        continue;
      }
      if (
        child.nodeType === 1 &&
        child.tagName.toUpperCase() === 'BR' &&
        i === rootLen - 1
      ) {
        const prev = i > 0 ? rootChildren[i - 1] : null;
        if (!prev || (prev.nodeType === 3 && (prev.nodeValue || '').endsWith('\n')) || (prev.nodeType === 1 && prev.tagName.toUpperCase() === 'BR')) {
          continue;
        }
        if (rootLen === 1) {
          continue;
        }
      }
      walkMeasure(child);
      if (startFound !== -1 && endFound !== -1) break;
    }
    if (startFound === -1 || endFound === -1) {
      recordBoundary(el, rootLen);
    }

    if (startFound !== -1 && endFound !== -1) {
      const lo = Math.min(startFound, endFound);
      const hi = Math.max(startFound, endFound);
      return {
        start: lo,
        end: hi,
        length: plainLen,
        collapsed: lo === hi,
      };
    }

    // مسیر پشتیبان در صورت قرارگیری نشانگر در گره غیرمعمول
    const measureOffsetFallback = (targetNode, targetOffset) => {
      try {
        const preRange = document.createRange();
        preRange.selectNodeContents(el);
        preRange.setEnd(targetNode, targetOffset);
        const frag = preRange.cloneContents();
        const temp = document.createElement('div');
        if (singleLine) {
          temp.setAttribute('data-single-line', 'true');
        }
        temp.appendChild(frag);
        return stripHighlightMarkup(serializeHighlightEditorElement(temp)).length;
      } catch (err) {
        return 0;
      }
    };

    const start = startFound !== -1 ? startFound : measureOffsetFallback(range.startContainer, range.startOffset);
    const end = rangeCollapsed ? start : (endFound !== -1 ? endFound : measureOffsetFallback(range.endContainer, range.endOffset));
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    return {
      start: lo,
      end: hi,
      length: plainLen,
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
  let isHighlightToolbarVisible = false;
  let highlightToolbarContext = null;
  let highlightSelectionTimer = null;
  let highlightSystemInitialized = false;

  // ==========================================
  // تاریخچه بازگردانی و تکرار (Undo / Redo) اختصاصی فیلدهای هایلایت‌پذیر و ورودی‌های متنی
  // ==========================================
  const FIELD_UNDO_MAX_STEPS = 100;
  const FIELD_UNDO_COALESCE_MS = 700;
  const highlightFieldHistory = new WeakMap();
  const textInputHistory = new WeakMap();

  function isUndoShortcutEvent(e) {
    const isMod = Boolean(e && (e.ctrlKey || e.metaKey));
    return isMod && !e.altKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ');
  }

  function isRedoShortcutEvent(e) {
    const isMod = Boolean(e && (e.ctrlKey || e.metaKey));
    if (!isMod || e.altKey) return false;
    if (e.shiftKey && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ')) return true;
    if (!e.shiftKey && (e.key === 'y' || e.key === 'Y' || e.code === 'KeyY')) return true;
    return false;
  }

  function ensureHighlightFieldHistory(el) {
    if (!el) return null;
    let state = highlightFieldHistory.get(el);
    if (!state) {
      const raw = serializeHighlightEditorElement(el);
      const offsets = getEditableSelectionOffsets(el);
      state = {
        undoStack: [],
        redoStack: [],
        current: { raw, start: offsets.start, end: offsets.end },
        preEditSelection: null,
        lastInputAt: 0,
        lastInputKind: '',
        isComposing: false,
        isApplyingHistory: false,
      };
      highlightFieldHistory.set(el, state);
    }
    return state;
  }

  function pushHighlightHistoryCheckpoint(el, snapshot) {
    const state = ensureHighlightFieldHistory(el);
    if (!state || !snapshot) return;
    const last = state.undoStack.length > 0 ? state.undoStack[state.undoStack.length - 1] : null;
    if (!last || last.raw !== snapshot.raw) {
      state.undoStack.push({
        raw: snapshot.raw,
        start: snapshot.start,
        end: snapshot.end,
      });
      if (state.undoStack.length > FIELD_UNDO_MAX_STEPS) {
        state.undoStack.shift();
      }
    }
    state.redoStack = [];
    state.lastInputKind = 'discrete';
    state.lastInputAt = 0;
    updateMobileUndoButton(el);
  }

  function syncHighlightHistoryCurrent(el, snapshot) {
    if (!el || !snapshot) return;
    const state = highlightFieldHistory.get(el);
    if (!state) return;
    state.current = {
      raw: snapshot.raw,
      start: snapshot.start,
      end: snapshot.end,
    };
    state.preEditSelection = null;
  }

  function recordHighlightHistoryAfterInput(el, inputEvent, preSerializedRaw) {
    const state = ensureHighlightFieldHistory(el);
    if (!state || state.isApplyingHistory) return;
    if (state.isComposing || (inputEvent && inputEvent.isComposing)) return;

    const nextRaw = preSerializedRaw !== undefined ? preSerializedRaw : serializeHighlightEditorElement(el);
    const nextOffsets = getEditableSelectionOffsets(el, nextRaw);
    const prevRaw = state.current ? state.current.raw : '';

    if (nextRaw === prevRaw) {
      state.current = { raw: nextRaw, start: nextOffsets.start, end: nextOffsets.end };
      state.preEditSelection = null;
      return;
    }

    const now = Date.now();
    const inputType = (inputEvent && typeof inputEvent.inputType === 'string') ? inputEvent.inputType : '';
    const dataStr = (inputEvent && typeof inputEvent.data === 'string') ? inputEvent.data : '';
    let kind = 'discrete';
    if (inputType.startsWith('delete')) {
      kind = 'delete';
    } else if (inputType === 'insertText' || inputType === 'insertCompositionText') {
      kind = 'typing';
    }

    const prevPlain = stripHighlightMarkup(prevRaw);
    const nextPlain = stripHighlightMarkup(nextRaw);
    const clearedBulk = kind === 'delete' && nextPlain.length === 0 && prevPlain.length > 1;
    const typedBoundary = kind === 'typing' && /\s/.test(dataStr) && /\S/.test(prevPlain);
    const canCoalesce =
      state.undoStack.length > 0 &&
      (kind === 'typing' || kind === 'delete') &&
      kind === state.lastInputKind &&
      (now - state.lastInputAt) < FIELD_UNDO_COALESCE_MS &&
      !clearedBulk &&
      !typedBoundary;

    if (!canCoalesce) {
      const sel = state.preEditSelection || state.current || { start: 0, end: 0 };
      const last = state.undoStack.length > 0 ? state.undoStack[state.undoStack.length - 1] : null;
      if (!last || last.raw !== prevRaw) {
        state.undoStack.push({
          raw: prevRaw,
          start: sel.start,
          end: sel.end,
        });
        if (state.undoStack.length > FIELD_UNDO_MAX_STEPS) {
          state.undoStack.shift();
        }
      }
      state.redoStack = [];
    }

    state.current = { raw: nextRaw, start: nextOffsets.start, end: nextOffsets.end };
    state.preEditSelection = null;
    state.lastInputAt = now;
    state.lastInputKind = (clearedBulk || typedBoundary) ? 'discrete' : kind;
    updateMobileUndoButton(el);
    if (inputEvent) inputEvent._mobileUndoSynced = true;
  }

  function applyHighlightHistorySnapshot(el, state, snapshot, { focus = true } = {}) {
    if (!el || !state || !snapshot) return false;
    clearActiveInputSerializedCache(el);
    const singleLine = el.getAttribute('data-single-line') === 'true';
    state.isApplyingHistory = true;
    try {
      el.innerHTML = renderEditorHighlightedHtml(snapshot.raw, { singleLine });
      if (focus) {
        el.focus({ preventScroll: true });
        setEditableSelectionOffsets(el, snapshot.start, snapshot.end);
      }
      state.current = { raw: snapshot.raw, start: snapshot.start, end: snapshot.end };
      state.preEditSelection = null;
      state.lastInputKind = 'discrete';
      state.lastInputAt = 0;
      hideHighlightToolbar();
      try {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (e) {}
    } finally {
      state.isApplyingHistory = false;
    }
    updateMobileUndoButton(el);
    return true;
  }

  function undoHighlightEditable(el, options = {}) {
    if (!isHighlightEditableElement(el)) return false;
    const state = ensureHighlightFieldHistory(el);
    if (!state || state.undoStack.length === 0) return false;

    const currentRaw = serializeHighlightEditorElement(el);
    const currentOffsets = getEditableSelectionOffsets(el);
    const prev = state.undoStack.pop();
    state.redoStack.push({
      raw: currentRaw,
      start: currentOffsets.start,
      end: currentOffsets.end,
    });
    if (state.redoStack.length > FIELD_UNDO_MAX_STEPS) {
      state.redoStack.shift();
    }
    return applyHighlightHistorySnapshot(el, state, prev, options);
  }

  function redoHighlightEditable(el) {
    if (!isHighlightEditableElement(el)) return false;
    const state = ensureHighlightFieldHistory(el);
    if (!state || state.redoStack.length === 0) return false;

    const currentRaw = serializeHighlightEditorElement(el);
    const currentOffsets = getEditableSelectionOffsets(el);
    const next = state.redoStack.pop();
    state.undoStack.push({
      raw: currentRaw,
      start: currentOffsets.start,
      end: currentOffsets.end,
    });
    if (state.undoStack.length > FIELD_UNDO_MAX_STEPS) {
      state.undoStack.shift();
    }
    return applyHighlightHistorySnapshot(el, state, next);
  }

  function getTextInputSnapshot(el) {
    const value = typeof el.value === 'string' ? el.value : '';
    const start = typeof el.selectionStart === 'number' ? el.selectionStart : value.length;
    const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : start;
    return { value, start, end };
  }

  function attachTextInputUndoHistory(el) {
    if (!el || textInputHistory.has(el)) return;
    const state = {
      undoStack: [],
      redoStack: [],
      current: getTextInputSnapshot(el),
      preEditSelection: null,
      lastInputAt: 0,
      lastInputKind: '',
      isComposing: false,
      isApplyingHistory: false,
    };
    textInputHistory.set(el, state);

    const recordAfterInput = (inputEvent) => {
      if (state.isApplyingHistory || state.isComposing || (inputEvent && inputEvent.isComposing)) return;
      const nextSnap = getTextInputSnapshot(el);
      const prevVal = state.current ? state.current.value : '';
      if (nextSnap.value === prevVal) {
        state.current = nextSnap;
        state.preEditSelection = null;
        return;
      }

      const now = Date.now();
      const inputType = (inputEvent && typeof inputEvent.inputType === 'string') ? inputEvent.inputType : '';
      const dataStr = (inputEvent && typeof inputEvent.data === 'string') ? inputEvent.data : '';
      let kind = 'discrete';
      if (inputType.startsWith('delete')) {
        kind = 'delete';
      } else if (inputType === 'insertText' || inputType === 'insertCompositionText') {
        kind = 'typing';
      }

      const clearedBulk = kind === 'delete' && nextSnap.value.length === 0 && prevVal.length > 1;
      const typedBoundary = kind === 'typing' && /\s/.test(dataStr) && /\S/.test(prevVal);
      const canCoalesce =
        state.undoStack.length > 0 &&
        (kind === 'typing' || kind === 'delete') &&
        kind === state.lastInputKind &&
        (now - state.lastInputAt) < FIELD_UNDO_COALESCE_MS &&
        !clearedBulk &&
        !typedBoundary;

      if (!canCoalesce) {
        const sel = state.preEditSelection || state.current || { start: prevVal.length, end: prevVal.length };
        const last = state.undoStack.length > 0 ? state.undoStack[state.undoStack.length - 1] : null;
        if (!last || last.value !== prevVal) {
          state.undoStack.push({ value: prevVal, start: sel.start, end: sel.end });
          if (state.undoStack.length > FIELD_UNDO_MAX_STEPS) {
            state.undoStack.shift();
          }
        }
        state.redoStack = [];
      }

      state.current = nextSnap;
      state.preEditSelection = null;
      state.lastInputAt = now;
      state.lastInputKind = (clearedBulk || typedBoundary) ? 'discrete' : kind;
      updateMobileUndoButton(el);
      if (inputEvent) inputEvent._mobileUndoSynced = true;
    };

    const applySnapshot = (snapshot, { focus = true } = {}) => {
      state.isApplyingHistory = true;
      try {
        el.value = snapshot.value;
        if (focus) el.focus({ preventScroll: true });
        if (focus && typeof el.setSelectionRange === 'function') {
          try {
            const maxPos = snapshot.value.length;
            el.setSelectionRange(Math.min(maxPos, snapshot.start), Math.min(maxPos, snapshot.end));
          } catch (err) {}
        }
        state.current = { value: snapshot.value, start: snapshot.start, end: snapshot.end };
        state.preEditSelection = null;
        state.lastInputKind = 'discrete';
        state.lastInputAt = 0;
        try {
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } catch (err) {}
      } finally {
        state.isApplyingHistory = false;
      }
      updateMobileUndoButton(el);
      return true;
    };

    const doUndo = (options = {}) => {
      if (state.undoStack.length === 0) return false;
      const cur = getTextInputSnapshot(el);
      const prev = state.undoStack.pop();
      state.redoStack.push(cur);
      if (state.redoStack.length > FIELD_UNDO_MAX_STEPS) {
        state.redoStack.shift();
      }
      return applySnapshot(prev, options);
    };

    const doRedo = () => {
      if (state.redoStack.length === 0) return false;
      const cur = getTextInputSnapshot(el);
      const next = state.redoStack.pop();
      state.undoStack.push(cur);
      if (state.undoStack.length > FIELD_UNDO_MAX_STEPS) {
        state.undoStack.shift();
      }
      return applySnapshot(next);
    };
    state.undo = doUndo;

    el.addEventListener('compositionstart', () => {
      state.isComposing = true;
    });
    el.addEventListener('compositionend', () => {
      state.isComposing = false;
      recordAfterInput({ inputType: 'insertCompositionText', data: '' });
    });
    el.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'historyUndo') {
        e.preventDefault();
        doUndo();
        return;
      }
      if (e.inputType === 'historyRedo') {
        e.preventDefault();
        doRedo();
        return;
      }
      state.preEditSelection = getTextInputSnapshot(el);
    });
    el.addEventListener('keydown', (e) => {
      if (isUndoShortcutEvent(e)) {
        e.preventDefault();
        doUndo();
        return;
      }
      if (isRedoShortcutEvent(e)) {
        e.preventDefault();
        doRedo();
      }
    });
    // این شنونده باید پس از هر تبدیل مقدار (مثل تبدیل اعداد فارسی) مقدار نهایی را ثبت کند
    el.addEventListener('input', (e) => {
      recordAfterInput(e);
    });
  }

  function recordTextInputUndoCheckpoint(el) {
    if (!el) return;
    const state = textInputHistory.get(el);
    if (!state) return;
    const snap = getTextInputSnapshot(el);
    const last = state.undoStack.length > 0 ? state.undoStack[state.undoStack.length - 1] : null;
    if (!last || last.value !== snap.value) {
      state.undoStack.push(snap);
      if (state.undoStack.length > FIELD_UNDO_MAX_STEPS) {
        state.undoStack.shift();
      }
    }
    state.redoStack = [];
    state.lastInputKind = 'discrete';
    state.lastInputAt = 0;
    updateMobileUndoButton(el);
  }

  function syncTextInputUndoCurrent(el) {
    if (!el) return;
    const state = textInputHistory.get(el);
    if (!state) return;
    state.current = getTextInputSnapshot(el);
    state.preEditSelection = null;
  }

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
    const hadContext = highlightToolbarContext !== null;
    highlightToolbarContext = null;
    if (highlightSelectionTimer) {
      clearTimeout(highlightSelectionTimer);
      highlightSelectionTimer = null;
    }
    if (!isHighlightToolbarVisible && !hadContext) {
      if (!highlightToolbarEl || highlightToolbarEl.classList.contains('hidden')) {
        return;
      }
    }
    isHighlightToolbarVisible = false;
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
    isHighlightToolbarVisible = true;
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
    let ctx = null;
    const sel = window.getSelection ? window.getSelection() : null;
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      const editable = findHighlightEditableForNode(range.commonAncestorContainer);
      if (editable) {
        const offsets = getEditableSelectionOffsets(editable);
        if (!offsets.collapsed) {
          ctx = { el: editable, start: offsets.start, end: offsets.end };
        }
      }
    }
    if (!ctx && highlightToolbarContext && highlightToolbarContext.el && document.body.contains(highlightToolbarContext.el)) {
      ctx = highlightToolbarContext;
    }
    if (!ctx) return false;

    const el = ctx.el;
    if (!el || el.getAttribute('contenteditable') !== 'true') return false;

    const currentRaw = serializeHighlightEditorElement(el);
    const result = applyHighlightRangeOnText(currentRaw, ctx.start, ctx.end, mode);
    if (!result.changed) {
      hideHighlightToolbar();
      return false;
    }

    // ذخیره وضعیت قبلی در تاریخچه Undo اختصاصی فیلد
    const historyState = ensureHighlightFieldHistory(el);
    pushHighlightHistoryCheckpoint(el, {
      raw: currentRaw,
      start: ctx.start,
      end: ctx.end,
    });

    const singleLine = el.getAttribute('data-single-line') === 'true';
    clearActiveInputSerializedCache(el);
    if (historyState) historyState.isApplyingHistory = true;
    try {
      el.innerHTML = renderEditorHighlightedHtml(result.nextText, { singleLine });
      el.focus({ preventScroll: true });
      setEditableSelectionOffsets(el, ctx.end, ctx.end, true);
      syncHighlightHistoryCurrent(el, { raw: result.nextText, start: ctx.end, end: ctx.end });
      hideHighlightToolbar();

      // ارسال رویداد input جهت همگام‌سازی فوری state، تغییر ارتفاع خودکار، پیش‌نمایش A4 و ذخیره
      try {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (e) {}
    } finally {
      if (historyState) historyState.isApplyingHistory = false;
    }

    return true;
  }

  function undoLastHighlightAction(activeEl) {
    return undoHighlightEditable(activeEl);
  }

  function insertPlainOrHighlightedTextAtSelection(el, textToInsert, isHighlightedPayload = false) {
    if (!el) return;
    const singleLine = el.getAttribute('data-single-line') === 'true';
    let cleanInsert = String(textToInsert || '').replace(/\r\n?/g, '\n');
    if (singleLine) {
      cleanInsert = cleanInsert.replace(/\n+/g, ' ');
    }
    if (!isHighlightedPayload) {
      cleanInsert = stripHighlightMarkup(cleanInsert);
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
    const middleRaw = cleanInsert;
    const combinedRaw = serializeHighlightSegments([
      ...parseHighlightSegments(beforeRaw),
      ...parseHighlightSegments(middleRaw),
      ...parseHighlightSegments(afterRaw),
    ]);

    const historyState = ensureHighlightFieldHistory(el);
    if (combinedRaw !== rawCurrent) {
      pushHighlightHistoryCheckpoint(el, {
        raw: rawCurrent,
        start: offsets.start,
        end: offsets.end,
      });
    }

    const nextCaretPos = offsets.start + insertVisibleLen;
    clearActiveInputSerializedCache(el);
    if (historyState) historyState.isApplyingHistory = true;
    try {
      el.innerHTML = renderEditorHighlightedHtml(combinedRaw, { singleLine });
      setEditableSelectionOffsets(el, nextCaretPos, nextCaretPos);
      syncHighlightHistoryCurrent(el, { raw: combinedRaw, start: nextCaretPos, end: nextCaretPos });
      try {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (e) {}
    } finally {
      if (historyState) historyState.isApplyingHistory = false;
    }
  }

  function enforceHighlightEditableMaxLength(el, preSerializedRaw) {
    if (!isHighlightEditableElement(el)) return preSerializedRaw !== undefined ? preSerializedRaw : '';
    const raw = preSerializedRaw !== undefined ? preSerializedRaw : serializeHighlightEditorElement(el);
    const info = getInputMaxLengthInfo(el);
    if (!info || !Number.isFinite(info.maxLen)) return raw;
    if (raw.length <= info.maxLen) return raw;

    const visibleLen = getVisibleTextLength(raw);
    if (visibleLen <= info.maxLen) return raw;

    const offsets = getEditableSelectionOffsets(el, raw);
    const truncated = truncateHighlightedText(raw, info.maxLen);
    const singleLine = el.getAttribute('data-single-line') === 'true';
    clearActiveInputSerializedCache(el);
    el.innerHTML = renderEditorHighlightedHtml(truncated, { singleLine });
    const nextPos = Math.min(info.maxLen, offsets.start);
    setEditableSelectionOffsets(el, nextPos, nextPos);
    showFieldLengthToast(info.label, info.maxLen, false, el);
    return truncated;
  }

  function initHighlightSystem() {
    if (highlightSystemInitialized || typeof document === 'undefined') return;
    highlightSystemInitialized = true;

    ensureHighlightToolbarElement();

    // رصد انتخاب متن برای نمایش/مخفی‌سازی نوار ابزار شناور ماژیک (خروج سریع هنگام تایپ بدون انتخاب)
    document.addEventListener('selectionchange', () => {
      const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        const isToolbarVisible = Boolean(highlightToolbarEl && !highlightToolbarEl.classList.contains('hidden'));
        if (isToolbarVisible || highlightToolbarContext || highlightSelectionTimer) {
          hideHighlightToolbar();
        }
        return;
      }
      scheduleHighlightToolbarUpdate(isMobileLayout() ? 140 : 25);
    });

    document.addEventListener('mouseup', (e) => {
      if (highlightToolbarEl && highlightToolbarEl.contains(e.target)) return;
      const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        const isToolbarVisible = Boolean(highlightToolbarEl && !highlightToolbarEl.classList.contains('hidden'));
        if (isToolbarVisible || highlightToolbarContext || highlightSelectionTimer) {
          hideHighlightToolbar();
        }
        return;
      }
      scheduleHighlightToolbarUpdate(15);
    });

    document.addEventListener('keyup', (e) => {
      const editable = findHighlightEditableForNode(document.activeElement);
      if (!editable) return;
      if (e.key === 'Shift' || e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || (e.ctrlKey && (e.key === 'a' || e.key === 'A'))) {
        const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
          const isToolbarVisible = Boolean(highlightToolbarEl && !highlightToolbarEl.classList.contains('hidden'));
          if (isToolbarVisible || highlightToolbarContext || highlightSelectionTimer) {
            hideHighlightToolbar();
          }
          return;
        }
        scheduleHighlightToolbarUpdate(15);
      }
    });

    document.addEventListener('touchend', (e) => {
      if (highlightToolbarEl && highlightToolbarEl.contains(e.target)) return;
      const isToolbarVisible = Boolean(highlightToolbarEl && !highlightToolbarEl.classList.contains('hidden'));
      const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
      const hasSel = Boolean(sel && sel.rangeCount > 0 && !sel.isCollapsed);
      if (
        !isToolbarVisible &&
        !hasSel &&
        !highlightToolbarContext &&
        !findHighlightEditableForNode(e.target) &&
        !findHighlightEditableForNode(document.activeElement)
      ) {
        return;
      }
      scheduleHighlightToolbarUpdate(120);
    }, { passive: true });

    // همگام‌سازی موقعیت نوار ابزار هنگام اسکرول یا تغییر اندازه (بدون ناپدید شدن در سوایپ لمسی)
    let highlightScrollRaf = null;
    let highlightScrollSettleTimer = null;
    const syncToolbarOnScrollOrResize = () => {
      if (!isHighlightToolbarVisible && !highlightToolbarContext && !highlightSelectionTimer) {
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
        if (!activeEl || !findHighlightEditableForNode(activeEl)) return;
      }
      const sel = window.getSelection ? window.getSelection() : null;
      const hasSel = Boolean(sel && sel.rangeCount > 0 && !sel.isCollapsed);
      if (!hasSel && !isHighlightToolbarVisible) return;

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
      if (!editable || (highlightToolbarContext && highlightToolbarContext.el !== editable)) {
        hideHighlightToolbar();
      }
    }, true);

    // مقداردهی اولیه تاریخچه Undo/Redo هنگام فوکوس روی فیلدهای هایلایت‌پذیر و مدیریت IME
    document.addEventListener('focusin', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      ensureHighlightFieldHistory(editable);
    }, true);

    document.addEventListener('compositionstart', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      const state = ensureHighlightFieldHistory(editable);
      if (state) {
        state.isComposing = true;
        state.preEditSelection = getEditableSelectionOffsets(editable);
      }
    }, true);

    document.addEventListener('compositionend', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      const state = ensureHighlightFieldHistory(editable);
      if (state) {
        state.isComposing = false;
        recordHighlightHistoryAfterInput(editable, { inputType: 'insertCompositionText', data: e.data || '' });
      }
    }, true);

    document.addEventListener('beforeinput', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      clearActiveInputSerializedCache(editable);
      if (e.inputType === 'historyUndo') {
        e.preventDefault();
        undoHighlightEditable(editable);
        return;
      }
      if (e.inputType === 'historyRedo') {
        e.preventDefault();
        redoHighlightEditable(editable);
        return;
      }
      const state = ensureHighlightFieldHistory(editable);
      if (state && !state.isApplyingHistory) {
        const isCoalescedTyping =
          e.inputType === 'insertText' &&
          typeof e.data === 'string' &&
          e.data.length === 1 &&
          !/\s/.test(e.data) &&
          state.undoStack.length > 0 &&
          state.lastInputKind === 'typing' &&
          (Date.now() - state.lastInputAt) < (FIELD_UNDO_COALESCE_MS - 50);
        if (!isCoalescedTyping) {
          state.preEditSelection = getEditableSelectionOffsets(editable);
        }
      }
    }, true);

    // رویدادهای اختصاصی ویرایشگرهای دارای هایلایت (Paste تمیز، Copy/Cut با حفظ هایلایت، تک‌خطی، Enter، Ctrl+Shift+H، Ctrl+Z / Ctrl+Y)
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

      // بازگردانی (Undo) با Ctrl+Z / Cmd+Z
      if (isUndoShortcutEvent(e)) {
        e.preventDefault();
        undoHighlightEditable(editable);
        return;
      }

      // تکرار (Redo) با Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y / Cmd+Y
      if (isRedoShortcutEvent(e)) {
        e.preventDefault();
        redoHighlightEditable(editable);
        return;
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

      // مخفی‌سازی نوار ابزار هنگام تایپ یا حذف عادی
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete')) {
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

    // جلوگیری از تزریق HTML/تصویر بیرونی هنگام Drag & Drop داخل فیلدهای contenteditable
    document.addEventListener('drop', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      e.preventDefault();
      e.stopPropagation();
      const dt = e.dataTransfer;
      if (!dt || typeof dt.getData !== 'function') return;
      if (typeof editable.focus === 'function') {
        editable.focus({ preventScroll: true });
      }
      try {
        let dropRange = null;
        if (typeof document.caretRangeFromPoint === 'function') {
          dropRange = document.caretRangeFromPoint(e.clientX, e.clientY);
        } else if (typeof document.caretPositionFromPoint === 'function') {
          const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
          if (pos && pos.offsetNode && typeof document.createRange === 'function') {
            dropRange = document.createRange();
            dropRange.setStart(pos.offsetNode, pos.offset);
            dropRange.collapse(true);
          }
        }
        if (dropRange && editable.contains(dropRange.startContainer) && window.getSelection) {
          const sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(dropRange);
          }
        }
      } catch (err) {}
      let internalHl = '';
      try {
        internalHl = dt.getData(HL_CLIPBOARD_MIME) || '';
      } catch (err) {}
      if (internalHl) {
        insertPlainOrHighlightedTextAtSelection(editable, internalHl, true);
        return;
      }
      const plain = dt.getData('text/plain') || dt.getData('text') || '';
      if (plain) {
        insertPlainOrHighlightedTextAtSelection(editable, plain, false);
      }
    }, true);

    // پاک‌سازی حالت خالی، کنترل حداکثر طول و ثبت تاریخچه Undo پس از تایپ عادی (یک بار سریال‌سازی در هر چرخه input)
    document.addEventListener('input', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      const historyState = highlightFieldHistory.get(editable);
      if (historyState && historyState.isApplyingHistory) return;
      let raw = serializeHighlightEditorElement(editable);
      raw = cleanEmptyHighlightEditor(editable, raw);
      raw = enforceHighlightEditableMaxLength(editable, raw);
      recordHighlightHistoryAfterInput(editable, e, raw);
      const token = ++activeInputSerializedToken;
      activeInputSerializedEl = editable;
      activeInputSerializedRaw = raw;
      if (typeof queueMicrotask === 'function') {
        queueMicrotask(() => {
          if (activeInputSerializedToken === token) clearActiveInputSerializedCache();
        });
      } else if (typeof Promise === 'function') {
        Promise.resolve().then(() => {
          if (activeInputSerializedToken === token) clearActiveInputSerializedCache();
        });
      }
    }, true);

    document.addEventListener('input', (e) => {
      if (activeInputSerializedEl !== null) {
        clearActiveInputSerializedCache();
      }
    }, false);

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
