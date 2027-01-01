  function getSuggestedPdfTitleForState(state) {
    const student = (state && state.student) || {};
    const studentName = getStudentFullName(student) || 'برنامه مطالعاتی';
    const rawWeek = (student.weeksPassed || '').trim();
    const latinWeek = toLatinDigits(rawWeek).replace(/[^0-9]/g, '').trim();
    const weekSuffix = latinWeek || rawWeek;
    const rawTitle = weekSuffix ? `${studentName} ${weekSuffix}` : studentName;
    return rawTitle.replace(/[\\/:*?"<>|]/g, '').trim() || 'برنامه مطالعاتی';
  }

  function getSuggestedPdfTitle() {
    return getSuggestedPdfTitleForState(appState);
  }

  function enterPrintLayoutState() {
    const pagesWrapper = document.getElementById('pdf-pages-wrapper');
    const previewWrapper = document.getElementById('preview-panel-wrapper');
    const editorWrapper = document.getElementById('editor-panel-wrapper');
    const parentContainer = document.getElementById('pdf-preview-container');
    const snapshot = {
      prevZoom: currentZoom,
      prevMobileView: mobileView,
      prevPreviewDisplay: previewWrapper ? previewWrapper.style.display : '',
      prevEditorDisplay: editorWrapper ? editorWrapper.style.display : '',
      prevPagesTransition: pagesWrapper ? pagesWrapper.style.transition : '',
      originalTitle: document.title,
    };

    const pdfName = getSuggestedPdfTitle();
    if (pdfName) {
      document.title = pdfName;
    }

    document.documentElement.classList.add('is-printing');
    document.body.classList.add('is-printing');
    if (pagesWrapper) {
      // Disable transform transition before resetting scale so WebKit cannot snapshot mid-transition
      pagesWrapper.style.transition = 'none';
      pagesWrapper.style.transform = 'none';
      pagesWrapper.style.position = '';
      pagesWrapper.style.top = '';
      pagesWrapper.style.left = '';
      pagesWrapper.style.transformOrigin = '';
      pagesWrapper.style.width = '';
      pagesWrapper.style.height = '';
      void pagesWrapper.offsetHeight;
    }
    if (parentContainer) {
      parentContainer.style.width = '';
      parentContainer.style.height = '';
      parentContainer.style.position = '';
      parentContainer.style.margin = '';
    }
    if (previewWrapper) {
      previewWrapper.style.display = 'block';
    }
    return snapshot;
  }

  function restorePrintLayoutState(snapshot) {
    if (!snapshot) return;
    const previewWrapper = document.getElementById('preview-panel-wrapper');
    const editorWrapper = document.getElementById('editor-panel-wrapper');
    const pagesWrapper = document.getElementById('pdf-pages-wrapper');

    document.documentElement.classList.remove('is-printing');
    document.body.classList.remove('is-printing');
    document.title = snapshot.originalTitle;

    const isMobileNow = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    if (isMobileNow) {
      if (previewWrapper) {
        previewWrapper.style.display = snapshot.prevPreviewDisplay || (snapshot.prevMobileView === 'editor' ? 'none' : 'flex');
      }
      if (editorWrapper) {
        editorWrapper.style.display = snapshot.prevEditorDisplay || (snapshot.prevMobileView === 'editor' ? 'flex' : 'none');
      }
    } else {
      if (previewWrapper) {
        previewWrapper.style.display = '';
      }
      if (editorWrapper) {
        editorWrapper.style.display = '';
      }
    }
    if (pagesWrapper) {
      pagesWrapper.style.transition = 'none';
    }
    setZoom(snapshot.prevZoom);
    if (pagesWrapper) {
      const restoreTransition = () => {
        if (!document.body || !document.body.classList.contains('is-printing')) {
          pagesWrapper.style.transition = snapshot.prevPagesTransition || '';
        }
      };
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(restoreTransition);
      } else {
        restoreTransition();
      }
    }
  }

  let activePrintCleanup = null;
  let activePrintDelayTimer = null;
  let activePrintSessionSeq = 0;

  function cancelActivePrintSession() {
    activePrintSessionSeq++;
    if (activePrintDelayTimer) {
      clearTimeout(activePrintDelayTimer);
      activePrintDelayTimer = null;
    }
    if (typeof activePrintCleanup === 'function') {
      const fn = activePrintCleanup;
      activePrintCleanup = null;
      fn();
    }
  }

  function waitForNextAnimationFrame() {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 16);
      }
    });
  }

  function waitForPrintAssetsReady(timeoutMs = 2500) {
    const tasks = [];

    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      tasks.push(document.fonts.ready.catch(() => {}));
    }

    if (typeof document !== 'undefined') {
      const wrapper = document.getElementById('pdf-pages-wrapper');
      const imgs = wrapper && typeof wrapper.querySelectorAll === 'function'
        ? Array.from(wrapper.querySelectorAll('img'))
        : [];
      imgs.forEach((img) => {
        if (!img) return;
        if (img.complete) {
          if (typeof img.decode === 'function') {
            tasks.push(img.decode().catch(() => {}));
          }
          return;
        }
        tasks.push(new Promise((resolve) => {
          const onLoad = () => {
            if (typeof img.decode === 'function') {
              img.decode().catch(() => {}).then(() => resolve());
            } else {
              resolve();
            }
          };
          img.addEventListener('load', onLoad, { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        }));
      });
    }

    const waitAll = tasks.length > 0 ? Promise.all(tasks) : Promise.resolve();
    const boundedWait = new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      waitAll.then(finish, finish);
    });

    return boundedWait.then(() => waitForNextAnimationFrame()).then(() => waitForNextAnimationFrame());
  }

  function attachPrintCleanupHandlers(printSnapshot, { armDelayMs = 500, fallbackDelayMs = 60000, removePrintToast = false, deferArming = false } = {}) {
    const isIos = typeof isIosDevice === 'function' && isIosDevice();
    const effectiveArmDelayMs = isIos ? Math.max(armDelayMs, 1500) : armDelayMs;
    const attachedAt = Date.now();
    let cleanedUp = false;
    let fallbackTimer = null;
    let armInteractionTimer = null;
    let printMql = null;
    let interactionArmed = false;
    let sawPrematureIosAfterPrint = false;

    const isPrintDialogLikelyActive = () => {
      if (printMql && printMql.matches) return true;
      if (typeof document !== 'undefined') {
        if (document.visibilityState === 'hidden') return true;
        if (typeof document.hasFocus === 'function' && !document.hasFocus()) return true;
      }
      return false;
    };

    const handlePrintDoneSignal = () => {
      if (cleanedUp) return;
      // iOS WebKit often fires afterprint/matchMedia immediately before the Print Options sheet closes
      if (isIos && (Date.now() - attachedAt) < 400) {
        sawPrematureIosAfterPrint = true;
        armPostPrintFallbacks();
        return;
      }
      cleanup();
    };

    const onPrintMediaChange = (e) => {
      if (!e.matches) {
        handlePrintDoneSignal();
      }
    };

    const onWindowReturn = () => {
      if (!sawPrematureIosAfterPrint || !interactionArmed) return;
      if (isPrintDialogLikelyActive()) return;
      cleanup();
    };

    const onUserInteraction = () => {
      if (!interactionArmed) return;
      if (isPrintDialogLikelyActive()) return;
      cleanup();
    };

    const scheduleFallbackCleanup = (delayMs) => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        if (cleanedUp) return;
        if (isPrintDialogLikelyActive()) {
          scheduleFallbackCleanup(5000);
          return;
        }
        cleanup();
      }, delayMs);
    };

    const armPostPrintFallbacks = () => {
      if (cleanedUp) return;
      if (armInteractionTimer) clearTimeout(armInteractionTimer);
      armInteractionTimer = setTimeout(() => {
        armInteractionTimer = null;
        interactionArmed = true;
      }, effectiveArmDelayMs);
      scheduleFallbackCleanup(fallbackDelayMs);
    };

    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (activePrintCleanup === cleanup) {
        activePrintCleanup = null;
      }
      if (activePrintDelayTimer) {
        clearTimeout(activePrintDelayTimer);
        activePrintDelayTimer = null;
      }
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (armInteractionTimer) {
        clearTimeout(armInteractionTimer);
        armInteractionTimer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('afterprint', handlePrintDoneSignal);
        window.removeEventListener('focus', onWindowReturn);
        if (printMql) {
          if (typeof printMql.removeEventListener === 'function') {
            printMql.removeEventListener('change', onPrintMediaChange);
          } else if (typeof printMql.removeListener === 'function') {
            printMql.removeListener(onPrintMediaChange);
          }
        }
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('pointerdown', onUserInteraction, true);
        document.removeEventListener('keydown', onUserInteraction, true);
        document.removeEventListener('visibilitychange', onWindowReturn);
        if (removePrintToast) {
          const toastContainer = document.getElementById('toast-container');
          if (toastContainer) {
            toastContainer.querySelectorAll('.toast').forEach((t) => {
              if ((t.textContent || '').includes('پنجره چاپ و ذخیره PDF')) {
                t.remove();
              }
            });
          }
        }
      }

      restorePrintLayoutState(printSnapshot);
    };

    cleanup.armPostPrintFallbacks = armPostPrintFallbacks;
    activePrintCleanup = cleanup;

    if (typeof window !== 'undefined') {
      window.addEventListener('afterprint', handlePrintDoneSignal, { once: true });
      window.addEventListener('focus', onWindowReturn);
      if (typeof window.matchMedia === 'function') {
        try {
          printMql = window.matchMedia('print');
          if (printMql) {
            if (typeof printMql.addEventListener === 'function') {
              printMql.addEventListener('change', onPrintMediaChange);
            } else if (typeof printMql.addListener === 'function') {
              printMql.addListener(onPrintMediaChange);
            }
          }
        } catch (e) {}
      }
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('pointerdown', onUserInteraction, true);
      document.addEventListener('keydown', onUserInteraction, true);
      document.addEventListener('visibilitychange', onWindowReturn);
    }

    // Fallback cleanup when browser lacks reliable afterprint support
    if (!deferArming) {
      armPostPrintFallbacks();
    }

    return cleanup;
  }

  function shouldUseClientPdfExporterForPrint() {
    return Boolean(typeof isIosDevice === 'function' && isIosDevice());
  }

  function handlePrintPdf() {
    if (document.body.classList.contains('is-printing')) {
      return;
    }
    if (typeof isBatchPdfGenerating !== 'undefined' && isBatchPdfGenerating) {
      return;
    }
    if (typeof setMobileHeaderMenuOpen === 'function') {
      setMobileHeaderMenuOpen(false);
    }
    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    flushPendingSave();
    const val = validateState(appState);
    if (!val.isValid) {
      showToast('خطا در اعتبارسنجی: ' + val.errors[0], 'error');
      return;
    }
    if (Array.isArray(val.warnings) && val.warnings.length > 0) {
      showToast(val.warnings[0], 'warning');
    }

    if (shouldUseClientPdfExporterForPrint() && typeof exportCurrentPlanAsPdf === 'function') {
      return exportCurrentPlanAsPdf();
    }

    const sessionSeq = ++activePrintSessionSeq;

    const printSnapshot = enterPrintLayoutState();
    const cleanup = attachPrintCleanupHandlers(printSnapshot, {
      armDelayMs: 850,
      fallbackDelayMs: 60000,
      removePrintToast: true,
      deferArming: true,
    });

    try {
      renderPreviewPages();
    } catch (err) {
      console.error('Error rendering preview for print:', err);
      cleanup();
      showToast('خطا در آماده‌سازی چاپ. لطفاً دوباره تلاش کنید.', 'error');
      return;
    }

    waitForPrintAssetsReady(2500).then(() => {
      if (sessionSeq !== activePrintSessionSeq || activePrintCleanup !== cleanup) return;

      try {
        checkAndFixAllDomOverflow();
      } catch (err) {
        console.error('Error checking DOM overflow before print:', err);
        cleanup();
        showToast('خطا در تنظیم صفحه‌بندی چاپ. لطفاً دوباره تلاش کنید.', 'error');
        return;
      }

      try {
        window.print();
        if (activePrintCleanup === cleanup && typeof cleanup.armPostPrintFallbacks === 'function') {
          cleanup.armPostPrintFallbacks();
        }
      } catch (err) {
        console.error('Error during window.print:', err);
        cleanup();
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.StudyPlannerApp = {
      name: 'Dr. Forootan Kia Study Planner',
      version: APP_VERSION,
      author: 'Mohammad Shakiba',
      getState: () => appState,
      setState: (s) => {
        cachedMeasuredHeights = {};
        resetPlannerBudgets();
        resetStudentBudgets();
        resetReportBudgets();
        try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
        appState = normalizeState(s);
        resetPlannerCopying();
        renderAll();
      },
      renderAll: () => renderAll(),
      validateState: function (s) { return validateState(arguments.length > 0 ? s : appState); },
      normalizeState: (s, t) => normalizeState(s, t),
      fieldMaxLengths: FIELD_MAX_LENGTHS,
      sanitizeObjectKeys: (o, m) => sanitizeObjectKeys(o, m),
      patchPreviewPage: (p) => patchPreviewPage(p),
      switchTab: (t) => switchTab(t),
      flushPendingSave: () => flushPendingSave(),
      cancelPendingSave: () => cancelPendingSave(),
      getActiveStudentOriginalName: () => getActiveStudentOriginalName(),
      hasActiveStudentNameChanged: () => hasActiveStudentNameChanged(),
      getCorruptBackupInfo: () => (corruptStorageBackupInfo ? { ...corruptStorageBackupInfo } : null),
      saveCurrentToLocalStorage: (s) => saveCurrentToLocalStorage(s || appState),
      pruneStorageBackups: (keep) => pruneStorageBackups(keep),
      get officialLogo() { return getOfficialLogoUri(); },
      darkLogo: DARK_LOGO_SRC,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      migrateState: (s) => migrateState(s),
      showToast: (m, t, d) => showToast(m, t, d),
      checkAndFixPlannerDomOverflow: (pass) => checkAndFixPlannerDomOverflow(pass),
      checkAndFixStudentDomOverflow: (pass) => checkAndFixStudentDomOverflow(pass),
      checkAndFixReportDomOverflow: (pass) => checkAndFixReportDomOverflow(pass),
      checkAndFixAllDomOverflow: () => checkAndFixAllDomOverflow(),
      updateDossierNotesCounter: () => updateDossierNotesCounter(),
      updateCounselorPrivateNotesCounter: () => updateCounselorPrivateNotesCounter(),
      resetPlannerBudgets: () => resetPlannerBudgets(),
      resetStudentBudgets: () => resetStudentBudgets(),
      resetReportBudgets: () => resetReportBudgets(),
      getStudentBudgets: () => ({
        firstPage: getStudentPageBudget(0),
        continuation: getStudentPageBudget(1),
        pageBudgets: { ...studentPageBudgets }
      }),
      getStudentPageBudget: (pIdx) => getStudentPageBudget(pIdx),
      setStudentPageBudget: (pIdx, v) => setStudentPageBudget(pIdx, v),
      getReportBudgets: () => ({ humanities: humanitiesPageBudget, general: generalReportBodyBudget }),
      setBudgetsForTest: (s, r) => {
        if (s) {
          if (s.firstPage !== undefined) {
            defaultStudentFirstPageBudget = s.firstPage;
            setStudentPageBudget(0, s.firstPage);
          }
          if (s.continuation !== undefined) {
            defaultStudentContinuationBudget = s.continuation;
            setStudentPageBudget(1, s.continuation);
          }
        }
        if (r) {
          if (r.humanities !== undefined) {
            humanitiesPageBudget = r.humanities;
            defaultHumanitiesPageBudget = r.humanities;
            humanitiesPageBudgets = {};
          }
          if (r.general !== undefined) {
            generalReportBodyBudget = r.general;
            defaultGeneralReportBodyBudget = r.general;
            generalReportPageBudgets = {};
          }
        }
      },
      partitionStudentNotes: (t, m1, m2) => partitionStudentNotes(t, m1, m2),
      estimateNoteItemHeight: (t, c, u) => estimateNoteItemHeight(t, c, u),
      isFarhangianEnabled: () => isFarhangianEnabled(appState),
      isReportGradeEnabled: (g) => isReportGradeEnabled(appState, g),
      getEnabledStreamGradeKeys: (k) => getEnabledStreamGradeKeys(k || getActiveStreamKey(appState), appState),
      partitionHumanitiesReport: (p, b = 640, f = true, g = null) => partitionReportByStream('humanities', p, b, f, g),
      shouldSplitHumanitiesReport: (p, f = true, g = null) => partitionReportByStream('humanities', p, humanitiesPageBudget, f, g).length > 1,
      estimateHumanitiesGradeHeight: (p, g) => estimateStreamReportGradeHeight('humanities', p, g),
      estimateFarhangianHeight: (p) => estimateFarhangianHeight(p),
      toPersianDigits: (i, p) => toPersianDigits(i, p),
      toLatinDigits: (i) => toLatinDigits(i),
      parseTimeframeEndDate: (t, o) => parseTimeframeEndDate(t, o),
      jalaliToIsoDate: (y, m, d) => jalaliToIsoDate(y, m, d),
      gregorianToJalali: (y, m, d) => gregorianToJalali(y, m, d),
      sanitizeHtml: (s) => sanitizeHtml(s),
      generateUniqueBookId: () => generateUniqueBookId(),
      addBookToReport: (s) => addBookToReport(s),
      isZoomManuallyLocked: () => isZoomManuallyLocked,
      setZoomManuallyLocked: (val) => { isZoomManuallyLocked = Boolean(val); },
      getAutoFitZoom: () => getAutoFitZoom(),
      zoomCenter: (d, a) => zoomCenter(d, a),
      zoomAtPoint: (x, y, z) => zoomAtPoint(x, y, z),
      setZoom: (z) => setZoom(z),
      showConfirmModal: (opts) => showConfirmModal(opts),
      renderModalBody: (c, m, s, st) => renderModalBody(c, m, s, st),
      getSampleState: () => getSampleState(),
      getInitialState: () => getInitialState(),
      partitionPlannerDays: (d, p, r, s) => partitionPlannerDays(d, p, r, s),
      getCachedMeasuredHeights: () => cachedMeasuredHeights,
      copySinglePart: (d, r) => copySinglePart(d, r),
      pasteClipboardAt: (d, r) => pasteClipboardAt(d, r),
      togglePartSelection: (d, r, s) => togglePartSelection(d, r, s),
      toggleDaySelection: (d) => toggleDaySelection(d),
      togglePartColumnSelection: (r) => togglePartColumnSelection(r),
      toggleDayCopy: (d) => toggleDaySelection(d),
      togglePartColCopy: (r) => togglePartColumnSelection(r),
      copySelectedParts: (keys) => copySelectedParts(keys),
      pasteSinglePartToSelected: (d, r) => pasteSinglePartToSelected(d, r),
      pasteToSelectedParts: (d, r) => pasteToSelectedParts(d, r),
      getDayLabel: (k) => getDayLabel(k),
      getPartClipboard: () => (isCrossStudentPasteMode()
        ? {
            count: partClipboard.items.length,
            items: getCrossStudentClipboardPayload(),
            crossStudent: true,
            sourceStudentId: partClipboard.sourceStudentId || null
          }
        : { count: selectedParts.size, items: getSelectedPartsPayload(), crossStudent: false }),
      isCrossStudentPasteMode: () => isCrossStudentPasteMode(),
      getCrossStudentClipboard: () => (isCrossStudentPasteMode()
        ? { ...partClipboard, items: getCrossStudentClipboardPayload() }
        : null),
      snapshotSelectionForCrossStudentPaste: () => snapshotSelectionToCrossStudentClipboard(),
      clearCrossStudentClipboard: () => clearCrossStudentClipboard(),
      isCopyMode: () => isCopyMode,
      hasPushedCopyHistory: () => hasPushedCopyHistory,
      resetPlannerCopying: () => resetPlannerCopying(),
      updateClipboardBar: () => updateClipboardBar(),
      undoPastedContent: () => undoPastedContent(),
      getLastPastedUndoAction: () => (lastPlannerUndoAction?.type === 'paste' ? { ...lastPlannerUndoAction } : null),
      undoPlannerAction: () => undoPlannerAction(),
      getLastPlannerUndoAction: () => (lastPlannerUndoAction ? { ...lastPlannerUndoAction } : null),
      getSelectedParts: () => Array.from(selectedParts),
      isMultiSelectMode: () => isMultiSelectMode,
      setMultiSelectMode: (v) => {
        const next = Boolean(v);
        if (!next) {
          resetPlannerCopying();
          return;
        }
        isMultiSelectMode = true;
        selectedParts.clear();
        lastSelectedCoord = null;
        updatePlannerInteractionModeVisuals();
      },
      clearDay: (dayKey, dayLabel) => handleClearDay(dayKey, dayLabel),
      toggleDayVisibility: (dayKey, dayLabel) => toggleDayVisibility(dayKey, dayLabel),
      isDayHidden: (dayKey) => Array.isArray(appState.planner && appState.planner.hiddenDays) && appState.planner.hiddenDays.includes(dayKey),
      clearPartColumn: (r, title) => handleClearPartColumn(r, title),
      clearSinglePart: (dayKey, r) => handleClearSinglePart(dayKey, r),
      isRestMode: () => isRestMode,
      enterRestMode: () => enterRestMode(),
      exitRestMode: () => exitRestMode(),
      setRestMessageEditorOpen: (open) => setRestMessageEditorOpen(open),
      togglePlannerCellRest: (dayKey, r, isShift) => togglePlannerCellRest(dayKey, r, isShift),
      removeRestSinglePart: (dayKey, r) => removeRestSinglePart(dayKey, r),
      setPlannerRestMessage: (opts) => applyPlannerRestMessage(opts),
      getPlannerRestMessage: (planner) => getPlannerRestMessage(planner || (appState && appState.planner)),
      getPlannerDaySegments: (dayKey, planner, rowCount) => getPlannerDaySegments(dayKey, planner || (appState && appState.planner), rowCount),
      isPlannerCellRest: (cell) => isPlannerCellRest(cell),
      getPlannerCellSpecialType: (cell) => getPlannerCellSpecialType(cell),
      REST_MESSAGE_PRESETS,
      SPECIAL_PLANNER_PARTS,
      detectEmptyPlannerUnits: (topic, tests) => detectEmptyPlannerUnits(topic, tests),
      getPlannerCellEmptyUnitWarning: (item) => getPlannerCellEmptyUnitWarning(item),
      incrementWeeksPassed: (raw) => incrementWeeksPassed(raw),
      advanceJalaliTimeframe: (tf, days, opts) => advanceJalaliTimeframe(tf, days, opts),
      isPlannerAiEnabled: (state) => isPlannerAiEnabled(state),
      getAiModalPlaceholders: () => getAiModalPlaceholders(),
      buildAiNextPlanPayload: (state, opts) => buildAiNextPlanPayload(state, opts),
      buildAiRefinePlanPayload: (state, draft, instr, opts) => buildAiRefinePlanPayload(state, draft, instr, opts),
      computeAiDraftRefinementDiff: (prevDraft, nextDraft) => computeAiDraftRefinementDiff(prevDraft, nextDraft),
      normalizeAiPlanDraft: (raw, state, opts) => normalizeAiPlanDraft(raw, state, opts),
      applyAiNextPlanDraft: (draft, opts) => applyAiNextPlanDraft(draft, opts),
      requestAiNextPlan: (payload, opts) => requestAiNextPlan(payload, opts),
      openPlannerAiModal: () => openPlannerAiModal(),
      closePlannerAiModal: () => closePlannerAiModal(),
      isPcEditorFullscreen: () => isPcEditorFullscreen(),
      setPcEditorFullscreen: (v) => setPcEditorFullscreen(v),
      isEditorDarkMode: () => isEditorDarkMode(),
      isEditorComfortMode: () => isEditorComfortMode(),
      getEditorTheme: () => getEditorTheme(),
      setEditorTheme: (v, opts) => setEditorTheme(v, opts),
      setEditorDarkMode: (v, opts) => setEditorDarkMode(v, opts),
      toggleEditorDarkMode: () => toggleEditorDarkMode(),
      getLastActivePlannerInput: () => lastActivePlannerInput,
      getLastActiveInputInfo: () => ({ ...lastActiveInputInfo }),
      getAuthReadyPromise: () => authReadyPromise,
      getCurrentUserProfile: () => (currentUserProfile ? { ...currentUserProfile } : null),
      getActiveStudentId: () => activeStudentId,
      getStudentsList: () => studentsListCache.slice(),
      openStudentsModal: () => openStudentsModal(),
      createNewStudent: (opts) => createNewCloudStudent(opts),
      openStudentById: (id, opts) => openStudentById(id, opts),
      flushCloudSync: (opts) => flushCloudSync(opts),
      syncImportedJsonWithServer: (s, opts) => syncImportedJsonWithServer(s, opts),
      getSuggestedPdfTitleForState: (s) => getSuggestedPdfTitleForState(s),
      isIosDevice: () => isIosDevice(),
      shouldUseClientPdfExporterForPrint: () => shouldUseClientPdfExporterForPrint(),
      handlePrintPdf: () => handlePrintPdf(),
      exportCurrentPlanAsPdf: () => exportCurrentPlanAsPdf(),
      buildPdfCaptureInlineCss: () => buildPdfCaptureInlineCss(),
      createUniquePdfFilenames: (entries) => createUniquePdfFilenames(entries),
      buildA4LandscapePdfBytes: (pages) => buildA4LandscapePdfBytes(pages),
      renderPlanStateToPdfFile: (s, name, opts) => renderPlanStateToPdfFile(s, name, opts),
      isStudentsBatchSelectMode: () => isStudentsBatchSelectMode,
      setStudentsBatchSelectMode: (v, opts) => setStudentsBatchSelectMode(v, opts),
      getSelectedBatchStudentIds: () => Array.from(selectedBatchStudentIds),
      toggleBatchStudentSelection: (id) => toggleBatchStudentSelection(id),
      toggleSelectAllVisibleBatchStudents: () => toggleSelectAllVisibleBatchStudents(),
      clearBatchStudentSelection: () => clearBatchStudentSelection(),
      collectAndValidateBatchPlans: (ids) => collectAndValidateBatchPlans(ids),
      canSharePdfFiles: (files) => canSharePdfFiles(files),
      shareGeneratedBatchPdfs: (items) => shareGeneratedBatchPdfs(items),
      downloadGeneratedBatchPdfsSeparately: (items, opts) => downloadGeneratedBatchPdfsSeparately(items, opts),
      startBatchPdfExportFromSelection: () => startBatchPdfExportFromSelection(),
      closeBatchPdfModal: (opts) => closeBatchPdfModal(opts),
      resetStudentsBatchShareState: () => resetStudentsBatchShareState(),
      isOfflineLocalStudentId: (id) => isOfflineLocalStudentId(id),
      getOfflineReadinessStats: (list) => getOfflineReadinessStats(list),
      syncStudentsSnapshotsForOffline: (opts) => syncStudentsSnapshotsForOffline(opts),
      warmServiceWorkerOfflineCache: (ms) => warmServiceWorkerOfflineCache(ms),
    };
  }

  async function requestPersistentOfflineStorage() {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.storage &&
        typeof navigator.storage.persisted === 'function' &&
        typeof navigator.storage.persist === 'function'
      ) {
        const already = await navigator.storage.persisted();
        if (already) return true;
        return Boolean(await navigator.storage.persist());
      }
    } catch (e) {}
    return false;
  }

  async function warmServiceWorkerOfflineCache(timeoutMs = 12000) {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || typeof MessageChannel === 'undefined') {
      return { ok: false, unsupported: true };
    }
    try {
      let worker = navigator.serviceWorker.controller || null;
      if (!worker) {
        const reg = await navigator.serviceWorker.getRegistration('./').catch(() => null)
          || await navigator.serviceWorker.getRegistration().catch(() => null);
        worker = (reg && (reg.active || reg.waiting || reg.installing)) || null;
      }
      if (!worker || typeof worker.postMessage !== 'function') {
        return { ok: false, noWorker: true };
      }
      return await new Promise((resolve) => {
        let settled = false;
        const channel = new MessageChannel();
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          resolve({ ok: false, timedOut: true });
        }, timeoutMs);
        channel.port1.onmessage = (ev) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve((ev && ev.data) || { ok: false });
        };
        try {
          worker.postMessage({ type: 'WARM_OFFLINE_CACHE' }, [channel.port2]);
        } catch (err) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ ok: false, error: err });
        }
      });
    } catch (err) {
      return { ok: false, error: err };
    }
  }

  function initPWA() {
    if (initPWA._initialized) return;
    initPWA._initialized = true;

    requestPersistentOfflineStorage().catch(() => {});

    if ('serviceWorker' in navigator && typeof window !== 'undefined' && window.location) {
      const hostname = window.location.hostname || '';
      const isLocalhost = Boolean(
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '[::1]' ||
        hostname.endsWith('.localhost')
      );
      const isHttps = window.location.protocol === 'https:';

      if (isHttps || isLocalhost) {
        const hadExistingController = Boolean(navigator.serviceWorker.controller);
        let updateToastShown = false;
        const notifySwUpdateReady = () => {
          if (updateToastShown) return;
          updateToastShown = true;
          if (typeof showToast === 'function') {
            showToast('نسخه جدید سامانه آماده شد؛ برای اعمال تغییرات صفحه را تازه‌سازی کنید.', 'info');
          }
        };

        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (hadExistingController) {
            notifySwUpdateReady();
          }
        });

        const registerSW = () => {
          navigator.serviceWorker.register('./sw.js')
            .then((reg) => {
              console.log('[PWA] Service Worker registered with scope:', reg.scope);
              if (reg.waiting && navigator.serviceWorker.controller) {
                notifySwUpdateReady();
              }
              reg.addEventListener('updatefound', () => {
                const newWorker = reg.installing;
                if (!newWorker) return;
                newWorker.addEventListener('statechange', () => {
                  if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    notifySwUpdateReady();
                  }
                });
              });
            })
            .catch((err) => {
              console.warn('[PWA] Service Worker registration failed:', err);
            });
        };

        if (document.readyState === 'complete') {
          registerSW();
        } else {
          window.addEventListener('load', registerSW);
        }
      }
    }

    let deferredPrompt = null;
    const pwaInstallBtn = document.getElementById('btn-pwa-install');
    const mobilePwaInstallBtn = document.getElementById('mobile-menu-pwa-install');
    const mobilePwaDot = document.getElementById('mobile-menu-pwa-dot');
    const setPwaInstallVisible = (visible) => {
      if (pwaInstallBtn) {
        pwaInstallBtn.classList.toggle('hidden', !visible);
        pwaInstallBtn.classList.toggle('flex', Boolean(visible));
      }
      if (mobilePwaInstallBtn) {
        mobilePwaInstallBtn.classList.toggle('hidden', !visible);
        mobilePwaInstallBtn.classList.toggle('flex', Boolean(visible));
      }
      if (mobilePwaDot) {
        mobilePwaDot.classList.toggle('hidden', !visible);
      }
    };

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      setPwaInstallVisible(true);
    });

    if (pwaInstallBtn) {
      pwaInstallBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        const promptEvent = deferredPrompt;
        try {
          await promptEvent.prompt();
          const choiceResult = await promptEvent.userChoice;
          if (choiceResult && choiceResult.outcome === 'accepted') {
            console.log('[PWA] User accepted the install prompt');
          } else {
            console.log('[PWA] User dismissed the install prompt');
          }
        } catch (err) {
          console.warn('[PWA] Install prompt failed:', err);
        } finally {
          deferredPrompt = null;
          setPwaInstallVisible(false);
        }
      });
    }

    window.addEventListener('appinstalled', () => {
      console.log('[PWA] Study Planner installed successfully');
      deferredPrompt = null;
      setPwaInstallVisible(false);
    });
  }

