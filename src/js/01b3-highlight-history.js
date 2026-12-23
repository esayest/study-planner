  let highlightToolbarEl = null;
  let isHighlightToolbarVisible = false;
  let highlightToolbarContext = null;
  let highlightSelectionTimer = null;
  let highlightSystemInitialized = false;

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

    const clearedBulk = kind === 'delete' && stripHighlightMarkup(nextRaw).length === 0 && stripHighlightMarkup(prevRaw).length > 1;
    const typedBoundary = kind === 'typing' && /\s/.test(dataStr) && /\S/.test(stripHighlightMarkup(prevRaw));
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
    // Must run after value transforms (e.g., digit conversion) to record final value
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

