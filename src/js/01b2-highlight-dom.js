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

    // Fast path: single plain text node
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
        // Ignore placeholder <br> inside empty contenteditable block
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
      // Strip browser trailing <br> when sole child or after newline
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

  // Compute visible character selection offsets without cloneContents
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

    // O(1) fast path for single plain text node
    if (rootChildren && rootChildren.length === 1 && rootChildren[0].nodeType === 3) {
      const textNode = rootChildren[0];
      const rawVal = textNode.nodeValue || '';
      if (
        rawVal.indexOf('\r') === -1 &&
        rawVal.indexOf('\u200B') === -1 &&
        (rawVal.indexOf('[[') === -1 || (rawVal.indexOf(HL_OPEN) === -1 && rawVal.indexOf(HL_CLOSE) === -1)) &&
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
        // In single-line mode, collapse consecutive newlines across adjacent nodes to one space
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

    // Fallback for non-standard caret containers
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

