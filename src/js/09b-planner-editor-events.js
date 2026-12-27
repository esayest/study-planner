  function bindPlannerEditorEvents() {
    requestAnimationFrame(() => {
      updateHorizontalScrollHints();
    });
    const tableContainer = document.getElementById('planner-editor-table-scroll');
    if (tableContainer) {
      tableContainer.addEventListener('click', (e) => {
        const toggleRestBtn = e.target.closest('.btn-toggle-rest-part');
        if (toggleRestBtn) {
          e.stopPropagation();
          const dayKey = toggleRestBtn.getAttribute('data-day');
          const partIdx = parseInt(toggleRestBtn.getAttribute('data-row'), 10);
          togglePlannerCellRest(dayKey, partIdx, Boolean(e.shiftKey));
          return;
        }

        const removeRestBtn = e.target.closest('.btn-remove-rest-part');
        if (removeRestBtn) {
          e.stopPropagation();
          const dayKey = removeRestBtn.getAttribute('data-day');
          const partIdx = parseInt(removeRestBtn.getAttribute('data-row'), 10);
          removeRestSinglePart(dayKey, partIdx);
          return;
        }

        const copyBtn = e.target.closest('.btn-copy-single-part');
        if (copyBtn) {
          e.stopPropagation();
          const dayKey = copyBtn.getAttribute('data-day');
          const partIdx = parseInt(copyBtn.getAttribute('data-row'), 10);
          startCopySinglePart(dayKey, partIdx);
          return;
        }

        const emptyUnitWarningBtn = e.target.closest('.btn-empty-unit-warning');
        if (emptyUnitWarningBtn) {
          e.stopPropagation();
          const warningMsg = emptyUnitWarningBtn.getAttribute('data-warning-message') || emptyUnitWarningBtn.getAttribute('title') || '';
          if (warningMsg) {
            showToast(warningMsg, 'warning');
          }
          return;
        }

        const clearPartBtn = e.target.closest('.btn-clear-single-part');
        if (clearPartBtn) {
          e.stopPropagation();
          const dayKey = clearPartBtn.getAttribute('data-day');
          const partIdx = parseInt(clearPartBtn.getAttribute('data-row'), 10);
          handleClearSinglePart(dayKey, partIdx);
          return;
        }

        const pasteBtn = e.target.closest('.btn-paste-part');
        if (pasteBtn) {
          e.stopPropagation();
          if (pasteBtn.hasAttribute('disabled') || (!isCrossStudentPasteMode() && selectedParts.size === 0)) {
            showToast('ابتدا حداقل یک پارت را برای کپی انتخاب کنید.', 'warning');
            return;
          }
          const dayKey = pasteBtn.getAttribute('data-day');
          const partIdx = parseInt(pasteBtn.getAttribute('data-row'), 10);
          pasteSelectedPartsAt(dayKey, partIdx);
          return;
        }

        const togglePartBtn = e.target.closest('.btn-toggle-part-tick, .btn-toggle-select-part');
        if (togglePartBtn) {
          e.stopPropagation();
          if (isCrossStudentPasteMode()) return;
          const dayKey = togglePartBtn.getAttribute('data-day');
          const partIdx = parseInt(togglePartBtn.getAttribute('data-row'), 10);
          togglePartSelection(dayKey, partIdx, Boolean(e.shiftKey));
          return;
        }

        const copyDayBtn = e.target.closest('.btn-copy-day-row, .btn-toggle-select-day');
        if (copyDayBtn) {
          e.stopPropagation();
          if (copyDayBtn.disabled || isCrossStudentPasteMode()) return;
          const dayKey = copyDayBtn.getAttribute('data-day');
          toggleDaySelection(dayKey);
          return;
        }

        const copyColBtn = e.target.closest('.btn-copy-part-col, .btn-toggle-part-col-copy');
        if (copyColBtn) {
          e.stopPropagation();
          if (copyColBtn.disabled || isCrossStudentPasteMode()) return;
          const partIdx = parseInt(copyColBtn.getAttribute('data-row'), 10);
          togglePartColumnSelection(partIdx);
          return;
        }

        const clearDayBtn = e.target.closest('.btn-clear-day');
        if (clearDayBtn) {
          e.stopPropagation();
          const dayKey = clearDayBtn.getAttribute('data-day');
          const dayLabel = clearDayBtn.getAttribute('data-day-label') || dayKey;
          handleClearDay(dayKey, dayLabel);
          return;
        }

        const toggleHideBtn = e.target.closest('.btn-toggle-hide-day');
        if (toggleHideBtn) {
          e.stopPropagation();
          const dayKey = toggleHideBtn.getAttribute('data-day');
          const dayLabel = toggleHideBtn.getAttribute('data-day-label') || dayKey;
          toggleDayVisibility(dayKey, dayLabel);
          return;
        }

        const clearColBtn = e.target.closest('.btn-clear-column');
        if (clearColBtn) {
          e.stopPropagation();
          const partIdx = parseInt(clearColBtn.getAttribute('data-row'), 10);
          const partTitle = clearColBtn.getAttribute('data-part-title') || ('پارت ' + toPersianDigits(partIdx + 1));
          handleClearPartColumn(partIdx, partTitle);
          return;
        }

        if (isRestMode) {
          const card = e.target.closest('.planner-editor-card');
          if (card) {
            e.preventDefault();
            e.stopPropagation();
            const dayKey = card.getAttribute('data-day');
            const partIdx = parseInt(card.getAttribute('data-row'), 10);
            togglePlannerCellRest(dayKey, partIdx, Boolean(e.shiftKey));
            return;
          }
        }

        if (isCopyMode) {
          if (isCrossStudentPasteMode()) {
            return;
          }
          const card = e.target.closest('.planner-editor-card');
          if (card) {
            e.preventDefault();
            e.stopPropagation();
            const dayKey = card.getAttribute('data-day');
            const partIdx = parseInt(card.getAttribute('data-row'), 10);
            togglePartSelection(dayKey, partIdx, Boolean(e.shiftKey));
            return;
          }
        }

        const activeCardInput = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.planner-input-topic, .planner-input-tests')
          : null;
        if (activeCardInput) {
          registerActiveInput(activeCardInput);
        }
      });

      // Delegate card input events on tableContainer instead of binding per cell
      tableContainer._hasDelegatedCardInputs = true;
      const handleDelegatedActivate = (e) => {
        const input = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.planner-input-topic, .planner-input-tests')
          : null;
        if (input) registerActiveInput(input);
      };
      tableContainer.addEventListener('focusin', handleDelegatedActivate);
      tableContainer.addEventListener('pointerdown', handleDelegatedActivate);
      tableContainer.addEventListener('input', (e) => {
        const input = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.planner-input-topic, .planner-input-tests')
          : null;
        if (!input) return;
        const field = input.classList.contains('planner-input-tests') ? 'tests' : 'topic';
        handlePlannerFieldInput(input, field);
      });

      tableContainer.addEventListener('mousedown', (e) => {
        if ((isCopyMode || isMultiSelectMode || isRestMode) && e.shiftKey && e.target.closest('.btn-toggle-select-part, .btn-toggle-part-tick, .btn-toggle-rest-part, .planner-editor-card')) {
          e.preventDefault();
        }
      });

      const focusPlannerCellInput = (targetEl, { selectAll = false } = {}) => {
        if (!targetEl) return false;
        targetEl.focus({ preventScroll: true });
        if (selectAll) {
          selectAllEditableContent(targetEl);
        } else {
          const endPos = stripHighlightMarkup(getEditableFieldValue(targetEl)).length;
          setEditableSelectionOffsets(targetEl, endPos, endPos);
        }
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        return true;
      };

      const findPlannerCellInput = (dayKey, rowIdx, field) => {
        const cls = field === 'tests' ? '.planner-input-tests' : '.planner-input-topic';
        return tableContainer.querySelector(cls + '[data-day="' + dayKey + '"][data-row="' + rowIdx + '"]');
      };

      const isPlaintextParagraphRtl = (text, offset) => {
        const str = String(text || '');
        const pos = Math.max(0, Math.min(offset || 0, str.length));
        const lineStart = str.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
        const nextNl = str.indexOf('\n', pos);
        const lineEnd = nextNl === -1 ? str.length : nextNl;
        const line = str.slice(lineStart, lineEnd);
        for (let i = 0; i < line.length; i++) {
          const code = line.charCodeAt(i);
          if (
            (code >= 0x0041 && code <= 0x005A) ||
            (code >= 0x0061 && code <= 0x007A) ||
            (code >= 0x00C0 && code <= 0x02B8)
          ) {
            return false;
          }
          if (
            (code >= 0x0590 && code <= 0x05FF) ||
            (code >= 0x0620 && code <= 0x064A) ||
            (code >= 0x066E && code <= 0x06D5 && code !== 0x0670) ||
            (code >= 0x06FA && code <= 0x06FF) ||
            (code >= 0x0750 && code <= 0x077F) ||
            (code >= 0x08A0 && code <= 0x08FF) ||
            (code >= 0xFB1D && code <= 0xFDFF) ||
            (code >= 0xFE70 && code <= 0xFEFF)
          ) {
            return true;
          }
        }
        return false;
      };

      tableContainer.addEventListener('keydown', (e) => {
        if (isCopyMode || isMultiSelectMode || isRestMode) return;
        const key = e.key;
        if (
          key !== 'Tab' &&
          key !== 'ArrowUp' &&
          key !== 'ArrowDown' &&
          key !== 'ArrowLeft' &&
          key !== 'ArrowRight' &&
          key !== 'Enter'
        ) {
          return;
        }
        const topicInput = e.target.closest('.planner-input-topic');
        const testsInput = topicInput ? null : e.target.closest('.planner-input-tests');
        const activeInput = topicInput || testsInput;
        if (!activeInput) return;

        const currentDay = activeInput.getAttribute('data-day');
        const currentRow = parseInt(activeInput.getAttribute('data-row'), 10);
        const currentField = topicInput ? 'topic' : 'tests';
        const rowCount = appState.planner.rowCount;
        const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
        const currentDayIdx = orderedDays.findIndex(d => d.key === currentDay);
        if (currentDayIdx === -1 || Number.isNaN(currentRow)) return;

        if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
          let nextDayIdx = currentDayIdx;
          let nextRow = currentRow;
          let nextField = currentField;

          if (!e.shiftKey) {
            if (currentField === 'topic') {
              nextField = 'tests';
            } else {
              nextField = 'topic';
              nextRow = currentRow + 1;
              if (nextRow >= rowCount) {
                nextRow = 0;
                nextDayIdx = currentDayIdx + 1;
              }
            }
          } else {
            if (currentField === 'tests') {
              nextField = 'topic';
            } else {
              nextField = 'tests';
              nextRow = currentRow - 1;
              if (nextRow < 0) {
                nextRow = rowCount - 1;
                nextDayIdx = currentDayIdx - 1;
              }
            }
          }

          let target = null;
          while (nextDayIdx >= 0 && nextDayIdx < orderedDays.length) {
            target = findPlannerCellInput(orderedDays[nextDayIdx].key, nextRow, nextField);
            if (target) break;
            if (!e.shiftKey) {
              if (nextField === 'topic') {
                nextField = 'tests';
              } else {
                nextField = 'topic';
                nextRow++;
                if (nextRow >= rowCount) {
                  nextRow = 0;
                  nextDayIdx++;
                }
              }
            } else {
              if (nextField === 'tests') {
                nextField = 'topic';
              } else {
                nextField = 'tests';
                nextRow--;
                if (nextRow < 0) {
                  nextRow = rowCount - 1;
                  nextDayIdx--;
                }
              }
            }
          }
          if (target) {
            e.preventDefault();
            focusPlannerCellInput(target, { selectAll: true });
          }
          return;
        }

        if (
          (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
          !e.ctrlKey && !e.metaKey && !e.shiftKey
        ) {
          const val = stripHighlightMarkup(getEditableFieldValue(activeInput));
          const selOffsets = getEditableSelectionOffsets(activeInput);
          const selStart = selOffsets.start;
          const selEnd = selOffsets.end;
          const hasSelection = selStart !== selEnd;
          const forceJump = Boolean(e.altKey);

          let shouldMove = false;
          if (forceJump) {
            shouldMove = true;
          } else if (!hasSelection) {
            if (e.key === 'ArrowUp') {
              shouldMove = selStart === 0 || val.indexOf('\n') === -1 || val.lastIndexOf('\n', selStart - 1) === -1;
            } else if (e.key === 'ArrowDown') {
              shouldMove = val.indexOf('\n') === -1 || val.indexOf('\n', selEnd) === -1;
            } else if (e.key === 'ArrowLeft') {
              // Under unicode-bidi: plaintext, visual left is end for RTL and start for LTR
              const isRtlLine = isPlaintextParagraphRtl(val, selStart);
              shouldMove = val.length === 0 || (isRtlLine ? selEnd === val.length : selStart === 0);
            } else if (e.key === 'ArrowRight') {
              // Under unicode-bidi: plaintext, visual right is start for RTL and end for LTR
              const isRtlLine = isPlaintextParagraphRtl(val, selStart);
              shouldMove = val.length === 0 || (isRtlLine ? selStart === 0 : selEnd === val.length);
            }
          }

          if (!shouldMove) return;

          let targetDayIdx = currentDayIdx;
          let targetRow = currentRow;
          let targetField = currentField;

          if (e.key === 'ArrowDown') {
            if (currentField === 'topic') {
              targetField = 'tests';
            } else if (currentDayIdx + 1 < orderedDays.length) {
              targetDayIdx = currentDayIdx + 1;
              targetField = 'topic';
            } else {
              return;
            }
          } else if (e.key === 'ArrowUp') {
            if (currentField === 'tests') {
              targetField = 'topic';
            } else if (currentDayIdx - 1 >= 0) {
              targetDayIdx = currentDayIdx - 1;
              targetField = 'tests';
            } else {
              return;
            }
          } else if (e.key === 'ArrowLeft') {
            if (currentRow + 1 < rowCount) {
              targetRow = currentRow + 1;
            } else {
              return;
            }
          } else if (e.key === 'ArrowRight') {
            if (currentRow - 1 >= 0) {
              targetRow = currentRow - 1;
            } else {
              return;
            }
          }

          let target = null;
          while (targetDayIdx >= 0 && targetDayIdx < orderedDays.length && targetRow >= 0 && targetRow < rowCount) {
            target = findPlannerCellInput(orderedDays[targetDayIdx].key, targetRow, targetField);
            if (target) break;
            if (e.key === 'ArrowDown') {
              if (targetField === 'topic') targetField = 'tests';
              else { targetDayIdx++; targetField = 'topic'; }
            } else if (e.key === 'ArrowUp') {
              if (targetField === 'tests') targetField = 'topic';
              else { targetDayIdx--; targetField = 'tests'; }
            } else if (e.key === 'ArrowLeft') {
              targetRow++;
            } else if (e.key === 'ArrowRight') {
              targetRow--;
            } else {
              break;
            }
          }
          if (target) {
            e.preventDefault();
            focusPlannerCellInput(target, { selectAll: false });
          }
          return;
        }

        if (e.key === 'Enter') {
          if (topicInput) {
            if (e.ctrlKey || e.altKey) {
              e.preventDefault();
              const targetTests = findPlannerCellInput(currentDay, currentRow, 'tests');
              focusPlannerCellInput(targetTests, { selectAll: true });
            }
            return;
          }

          if (testsInput) {
            if (e.ctrlKey || e.altKey) {
              e.preventDefault();
              if (e.shiftKey) {
                const targetTopic = findPlannerCellInput(currentDay, currentRow, 'topic');
                focusPlannerCellInput(targetTopic, { selectAll: true });
                return;
              }

              let nextDayIdx = currentDayIdx;
              let nextRow = currentRow + 1;
              let nextTopic = null;

              while (nextDayIdx < orderedDays.length) {
                if (nextRow >= rowCount) {
                  nextDayIdx++;
                  nextRow = 0;
                  continue;
                }
                nextTopic = findPlannerCellInput(orderedDays[nextDayIdx].key, nextRow, 'topic');
                if (nextTopic) break;
                nextRow++;
              }

              if (nextTopic) {
                focusPlannerCellInput(nextTopic, { selectAll: true });
              } else {
                testsInput.blur();
              }
            }
            return;
          }
        }
      });
    }

    const dayCountSelect = document.getElementById('planner-day-count-select');
    if (dayCountSelect) {
      dayCountSelect.addEventListener('change', (e) => {
        setPlannerDayCount(appState, parseInt(e.target.value, 10));
        renderEditorPanel();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const rowSelect = document.getElementById('planner-row-select');
    if (rowSelect) {
      rowSelect.addEventListener('change', (e) => {
        setPlannerRowCount(appState, parseInt(e.target.value, 10));
        renderEditorPanel();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const startDaySelect = document.getElementById('planner-start-day-select');
    if (startDaySelect) {
      startDaySelect.addEventListener('change', (e) => {
        setPlannerStartDay(appState, e.target.value);
        renderEditorPanel();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const nightRoutineToggle = document.getElementById('planner-night-routine-toggle');
    if (nightRoutineToggle) {
      nightRoutineToggle.addEventListener('change', (e) => {
        setPlannerNightRoutine(appState, e.target.checked);
        renderEditorPanel();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const desktopRestBtn = document.getElementById('btn-desktop-rest-mode');
    if (desktopRestBtn) {
      desktopRestBtn.addEventListener('click', () => {
        if (isRestMode) {
          exitRestMode();
        } else {
          enterRestMode();
        }
      });
    }

    const plannerAiBtn = document.getElementById('btn-planner-ai-next-week');
    if (plannerAiBtn) {
      plannerAiBtn.addEventListener('click', () => {
        if (typeof openPlannerAiModal === 'function') {
          openPlannerAiModal();
        }
      });
    }

    // Real browsers use delegated tableContainer listeners; bind directly only in headless test mocks
    if (!tableContainer || typeof tableContainer.querySelector !== 'function' || !tableContainer.querySelector('.planner-input-topic, .planner-input-tests')) {
      bindPlannerCardInputs(document);
    }

    bindClipboardBarEvents();
  }

