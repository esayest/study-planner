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

    // Keep text selection intact when pressing toolbar buttons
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

    // On mobile, avoid colliding with native OS selection menu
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

      // Dispatch input to sync state, preview, and autosave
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
    const rawMax = el.getAttribute('data-maxlength') || el.getAttribute('maxlength');
    if (!rawMax) return raw;
    const maxLen = parseInt(rawMax, 10);
    if (!Number.isFinite(maxLen) || maxLen <= 0 || raw.length <= maxLen) return raw;

    const visibleLen = getVisibleTextLength(raw);
    if (visibleLen <= maxLen) return raw;

    const label = el.getAttribute('data-maxlength-label') || el.getAttribute('aria-label') || 'این فیلد';
    const offsets = getEditableSelectionOffsets(el, raw);
    const truncated = truncateHighlightedText(raw, maxLen);
    const singleLine = el.getAttribute('data-single-line') === 'true';
    clearActiveInputSerializedCache(el);
    el.innerHTML = renderEditorHighlightedHtml(truncated, { singleLine });
    const nextPos = Math.min(maxLen, offsets.start);
    setEditableSelectionOffsets(el, nextPos, nextPos);
    showFieldLengthToast(label, maxLen, false, el);
    return truncated;
  }

  function initHighlightSystem() {
    if (highlightSystemInitialized || typeof document === 'undefined') return;
    highlightSystemInitialized = true;

    ensureHighlightToolbarElement();
    let hasNonCollapsedHighlightSelection = false;

    document.addEventListener('selectionchange', () => {
      const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        hasNonCollapsedHighlightSelection = false;
        const isToolbarVisible = Boolean(highlightToolbarEl && !highlightToolbarEl.classList.contains('hidden'));
        if (isToolbarVisible || highlightToolbarContext || highlightSelectionTimer) {
          hideHighlightToolbar();
        }
        return;
      }
      hasNonCollapsedHighlightSelection = Boolean(
        findHighlightEditableForNode(sel.anchorNode) || findHighlightEditableForNode(sel.focusNode)
      );
      if (!hasNonCollapsedHighlightSelection) return;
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

    let highlightScrollRaf = null;
    let highlightScrollSettleTimer = null;
    const syncToolbarOnScrollOrResize = () => {
      if (!isHighlightToolbarVisible && !highlightToolbarContext && !highlightSelectionTimer && !hasNonCollapsedHighlightSelection) {
        return;
      }
      const sel = window.getSelection ? window.getSelection() : null;
      const hasSel = Boolean(sel && sel.rangeCount > 0 && !sel.isCollapsed);
      if (!hasSel) {
        hasNonCollapsedHighlightSelection = false;
        if (!isHighlightToolbarVisible) return;
      }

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
      // Preserve touch selection while scrolling; let selectionchange/focusout hide toolbar
      if (e.pointerType === 'touch') return;
      const editable = findHighlightEditableForNode(e.target);
      if (!editable || (highlightToolbarContext && highlightToolbarContext.el !== editable)) {
        hideHighlightToolbar();
      }
    }, true);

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

    document.addEventListener('keydown', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;

      const isMod = e.ctrlKey || e.metaKey;

      if (isMod && e.shiftKey && !e.altKey && (e.key === 'h' || e.key === 'H' || e.code === 'KeyH')) {
        e.preventDefault();
        applyHighlightFromCurrentSelection('toggle');
        return;
      }

      if (isUndoShortcutEvent(e)) {
        e.preventDefault();
        undoHighlightEditable(editable);
        return;
      }

      if (isRedoShortcutEvent(e)) {
        e.preventDefault();
        redoHighlightEditable(editable);
        return;
      }

      if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (editable.getAttribute('data-single-line') === 'true') {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        insertPlainOrHighlightedTextAtSelection(editable, '\n', false);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete')) {
        hideHighlightToolbar();
      }

      if (e.key === 'Escape' && highlightToolbarEl && !highlightToolbarEl.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        hideHighlightToolbar();
      }
    });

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

    // Clean paste: keep internal highlight MIME, strip external HTML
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

    // Prevent external HTML/image injection via drag-and-drop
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

    // Single serialization pass per input event (cached for bubble listeners)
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

    document.addEventListener('focusout', (e) => {
      const editable = findHighlightEditableForNode(e.target);
      if (!editable) return;
      cleanEmptyHighlightEditor(editable);
      setTimeout(() => {
        const active = document.activeElement;
        if (!findHighlightEditableForNode(active)) {
          hasNonCollapsedHighlightSelection = false;
          hideHighlightToolbar();
        }
      }, 120);
    }, true);
  }
