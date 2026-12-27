  let isAdjustingStudentDom = false;
  let defaultStudentFirstPageBudget = 430;
  let defaultStudentContinuationBudget = 580;
  let studentPageBudgets = {};
  let studentBudgetVersion = 0;

  function getStudentPageBudget(pageIndex) {
    if (studentPageBudgets[pageIndex] !== undefined) {
      return studentPageBudgets[pageIndex];
    }
    return pageIndex === 0 ? defaultStudentFirstPageBudget : defaultStudentContinuationBudget;
  }

  function setStudentPageBudget(pageIndex, value) {
    studentPageBudgets[pageIndex] = value;
    studentBudgetVersion++;
  }

  function resetStudentBudgets() {
    defaultStudentFirstPageBudget = 430;
    defaultStudentContinuationBudget = 580;
    studentPageBudgets = {};
    studentBudgetVersion++;
    verifiedOverflowSections.student = false;
  }

  function checkAndFixStudentDomOverflow(pass = 0, shrunkPages = null, skipZoom = false) {
    if (isAdjustingStudentDom) return false;
    if (typeof document === 'undefined') return false;
    const ov = activeOverflowRenderOverride;
    const targetState = (ov && ov.state) ? ov.state : appState;
    const container = (ov && ov.container) ? ov.container : document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;

    const studentPages = Array.from(container.querySelectorAll('.page-student'));
    if (!studentPages.length) return false;

    if (!ov) {
      const previewWrapper = document.getElementById('preview-panel-wrapper');
      if (previewWrapper && (previewWrapper.offsetParent === null || previewWrapper.style.display === 'none')) {
        return false;
      }
    }
    if (studentPages[0].offsetHeight === 0) return false;

    // Fast path: single non-overflowing student page needs no re-partition
    if (studentPages.length === 1 && studentPages[0].scrollHeight <= 797) {
      if (!ov) verifiedOverflowSections.student = true;
      return false;
    }

    const pages = partitionStudentNotes((targetState.student && targetState.student.extraNotes) || '', (pIdx) => getStudentPageBudget(pIdx));
    const shrunkSet = new Set(shrunkPages || []);
    let anyBudgetChanged = false;

    for (let i = 0; i < studentPages.length; i++) {
      const page = studentPages[i];
      const pageNotes = pages[i] || [];
      const canSplitOrMove = pageNotes.length > 1 || (pageNotes.length === 1 && getVisibleTextLength(pageNotes[0]) > 40);
      // 797px subpixel margin over 794px A4 height
      if (page.scrollHeight > 797 && canSplitOrMove) {
        const overflow = page.scrollHeight - 794;
        const currentBudget = getStudentPageBudget(i);
        const estHeight = estimatePageNotesHeight(pageNotes);
        const baseBudget = estHeight > 0 ? Math.min(currentBudget, estHeight) : currentBudget;
        const minBudget = 54;
        const nextBudget = Math.max(minBudget, baseBudget - Math.max(25, overflow + 15));
        if (nextBudget < currentBudget) {
          setStudentPageBudget(i, nextBudget);
          shrunkSet.add(i);
          anyBudgetChanged = true;
        }
      }
    }

    if (!anyBudgetChanged && studentPages.length > 1) {
      for (let i = 0; i < studentPages.length - 1; i++) {
        if (shrunkSet.has(i)) continue;
        const currentPageEl = studentPages[i];
        const nextPageEl = studentPages[i + 1];
        if (!currentPageEl || !nextPageEl || currentPageEl.scrollHeight > 794) continue;
        const nextNotes = pages[i + 1] || [];
        if (nextNotes.length === 0) continue;
        const candidateNote = nextNotes[0];
        const currentNotes = pages[i] || [];
        const combinedNotes = [...currentNotes, candidateNote];
        const combinedHeight = estimatePageNotesHeight(combinedNotes);
        const maxBudgetForPage = i === 0 ? defaultStudentFirstPageBudget : defaultStudentContinuationBudget;
        const currentBudget = getStudentPageBudget(i);

        const currentCards = Array.from(currentPageEl.querySelectorAll('.counselor-note-card'));
        const nextFirstCard = nextPageEl.querySelector('.counselor-note-card');
        const notesGrid = currentCards.length > 0 ? currentCards[0].parentElement : null;
        const notesViewport = notesGrid ? notesGrid.parentElement : null;
        if (notesViewport && notesGrid && nextFirstCard && notesViewport.clientHeight > 0) {
          const spareDomH = notesViewport.clientHeight - notesGrid.offsetHeight;
          const nextCardH = nextFirstCard.offsetHeight || 44;
          const lastCardH = currentCards.length > 0 ? (currentCards[currentCards.length - 1].offsetHeight || 0) : 0;
          const neededDomH = (currentCards.length % 2 === 1)
            ? Math.max(0, nextCardH - lastCardH)
            : (nextCardH + 10);
          if (spareDomH < neededDomH + 12) {
            continue;
          }
        }

        if (combinedHeight + 20 <= maxBudgetForPage && currentBudget < maxBudgetForPage) {
          const newBudget = Math.min(maxBudgetForPage, Math.max(currentBudget + 40, combinedHeight + 15));
          if (newBudget > currentBudget) {
            setStudentPageBudget(i, newBudget);
            anyBudgetChanged = true;
            break;
          }
        }
      }
    }

    if (anyBudgetChanged) {
      isAdjustingStudentDom = true;
      try {
        const existingPages = Array.from(container.querySelectorAll('.page-student'));
        if (existingPages.length > 0) {
          const newHtml = renderStudentPreviewPage(targetState);
          const temp = document.createElement('div');
          temp.innerHTML = newHtml;
          const newPages = Array.from(temp.children);
          if (newPages.length > 0) {
            const firstExisting = existingPages[0];
            newPages.forEach(newPage => {
              container.insertBefore(newPage, firstExisting);
            });
            existingPages.forEach(el => el.remove());
            if (!ov) invalidatePreviewDomCache('student');
          }
        }
      } finally {
        isAdjustingStudentDom = false;
      }

      if (pass < 8) {
        checkAndFixStudentDomOverflow(pass + 1, shrunkSet, true);
      }
      if (!ov) {
        verifiedOverflowSections.student = true;
        if (pass === 0 && !skipZoom) {
          setZoom(currentZoom);
        }
        updateDossierNotesCounter();
      }
      return true;
    }
    if (!ov) verifiedOverflowSections.student = true;
    return false;
  }

  let isAdjustingReportDom = false;
  let defaultHumanitiesPageBudget = 640;
  let defaultGeneralReportBodyBudget = 650;
  let humanitiesPageBudget = 640;
  let generalReportBodyBudget = 650;
  let humanitiesPageBudgets = {};
  let generalReportPageBudgets = {};

  function getHumanitiesPageBudget(pageIndex = 0) {
    if (humanitiesPageBudgets[pageIndex] !== undefined) {
      return humanitiesPageBudgets[pageIndex];
    }
    return pageIndex === 0 ? humanitiesPageBudget : defaultHumanitiesPageBudget;
  }

  function setHumanitiesPageBudget(pageIndex, value) {
    humanitiesPageBudgets[pageIndex] = value;
    if (pageIndex === 0) {
      humanitiesPageBudget = value;
    }
  }

  function getGeneralReportPageBudget(pageIndex = 0) {
    if (generalReportPageBudgets[pageIndex] !== undefined) {
      return generalReportPageBudgets[pageIndex];
    }
    return pageIndex === 0 ? generalReportBodyBudget : defaultGeneralReportBodyBudget;
  }

  function setGeneralReportPageBudget(pageIndex, value) {
    generalReportPageBudgets[pageIndex] = value;
    if (pageIndex === 0) {
      generalReportBodyBudget = value;
    }
  }

  function resetReportBudgets() {
    defaultHumanitiesPageBudget = 640;
    defaultGeneralReportBodyBudget = 650;
    humanitiesPageBudget = 640;
    generalReportBodyBudget = 650;
    humanitiesPageBudgets = {};
    generalReportPageBudgets = {};
    resetVideoClassesLayoutState();
    verifiedOverflowSections.report = false;
  }

  function getActiveStreamReportPages(state) {
    const streamCfg = getActiveStreamConfig(state);
    if (!streamCfg) return null;
    const includeFarhangian = isFarhangianEnabled(state);
    const enabledGradeKeys = getEnabledStreamGradeKeys(streamCfg.key, state);
    const progress = (state.report && state.report[streamCfg.progressKey]) || streamCfg.getInitialProgress();
    return partitionReportByStream(streamCfg.key, progress, humanitiesPageBudget, includeFarhangian, enabledGradeKeys);
  }

  function seedReportKnownRowHeights(reportPages) {
    if (!reportPages) return;
    for (let i = 0; i < reportPages.length; i++) {
      const page = reportPages[i];
      if (!page || typeof page.querySelectorAll !== 'function') continue;
      const rows = page.querySelectorAll('tbody tr');
      for (let r = 0; r < rows.length; r++) {
        const h = rows[r].offsetHeight || 0;
        if (h > 0) rows[r]._knownRowH = h;
      }
    }
  }

  function checkAndFixReportDomOverflow(pass = 0, skipZoom = false) {
    if (isAdjustingReportDom) return false;
    if (typeof document === 'undefined') return false;
    const ov = activeOverflowRenderOverride;
    const targetState = (ov && ov.state) ? ov.state : appState;
    const container = (ov && ov.container) ? ov.container : document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;

    const reportPages = Array.from(container.querySelectorAll('.page-report'));
    if (!reportPages.length) return false;

    if (!ov) {
      const previewWrapper = document.getElementById('preview-panel-wrapper');
      if (previewWrapper && (previewWrapper.offsetParent === null || previewWrapper.style.display === 'none')) {
        return false;
      }
    }
    if (reportPages[0].offsetHeight === 0) return false;

    // Fast path: no overflowing report page; seed row heights and exit
    let hasAnyOverflowingPage = false;
    for (let i = 0; i < reportPages.length; i++) {
      if (reportPages[i].scrollHeight > 797) {
        hasAnyOverflowingPage = true;
        break;
      }
    }
    if (!hasAnyOverflowingPage) {
      if (!ov) {
        seedReportKnownRowHeights(reportPages);
        verifiedOverflowSections.report = true;
      }
      return false;
    }

    const streamPages = getActiveStreamReportPages(targetState);
    const isHum = Boolean(streamPages);
    const renderedStreamPages = isHum ? buildStreamReportPagesWithVideoClasses(targetState, streamPages) : null;
    const generalPages = isHum ? null : partitionReportBooks((targetState.report && targetState.report.books) || [], generalReportBodyBudget);
    let anyBudgetChanged = false;
    let videoLayoutChanged = false;

    if (isVideoClassesEnabled(targetState)) {
      const initialVideoBudget = videoClassesPageBudget;
      let targetVideoBudget = initialVideoBudget;
      reportPages.forEach((page, pageIdx) => {
        if (page.scrollHeight <= 797) return;
        const videoTable = page.querySelector('.video-classes-table');
        if (!videoTable) return;
        const isAttached = videoTable.getAttribute('data-video-attached') === 'true';
        if (isAttached) {
          const videoBlock = page.querySelector('.video-classes-block');
          const videoBlockH = videoBlock ? (videoBlock.offsetHeight + 12) : 0;
          const pageMeta = isHum ? streamPages[pageIdx] : null;
          const blockCount = pageMeta ? (pageMeta.grades.length + (pageMeta.hasFarhangian ? 1 : 0)) : 0;
          // Let overflowing grade tables move to next page first so attached video table moves with them
          if (videoBlockH > 0 && (page.scrollHeight - videoBlockH) > 797 && blockCount > 1) {
            return;
          }
          const overflow = page.scrollHeight - 794;
          const renderedPageMeta = renderedStreamPages ? renderedStreamPages[pageIdx] : null;
          const attachedRows = (renderedPageMeta && Array.isArray(renderedPageMeta.videoRows)) ? renderedPageMeta.videoRows : [];
          const lastPageBudget = getHumanitiesPageBudget(pageIdx);
          const estGradesH = pageMeta ? (Number(pageMeta.estHeight) || 0) : 0;
          const rawAvailable = Math.max(0, lastPageBudget - estGradesH - 16);
          const currentAvailable = Math.max(0, rawAvailable - attachedVideoBudgetShrink);
          const estVideoH = attachedRows.length > 0 ? estimateVideoClassesTableHeight(attachedRows) : 0;
          const baseAvailable = estVideoH > 0 ? Math.min(currentAvailable, estVideoH) : currentAvailable;
          const targetAvailable = baseAvailable - Math.max(30, overflow + 16);
          if (targetAvailable > 0 && (rawAvailable - targetAvailable) <= 640 && !forceVideoClassesNewPage) {
            attachedVideoBudgetShrink = Math.max(attachedVideoBudgetShrink + 1, rawAvailable - targetAvailable);
            videoLayoutChanged = true;
          } else if (!forceVideoClassesNewPage) {
            forceVideoClassesNewPage = true;
            videoLayoutChanged = true;
          }
        } else {
          const pageRowCount = page.querySelectorAll('.video-classes-table tbody tr').length;
          if (pageRowCount <= 1) return;
          const overflow = page.scrollHeight - 794;
          const pageMeta = renderedStreamPages ? renderedStreamPages[pageIdx] : null;
          const estPageH = (pageMeta && Array.isArray(pageMeta.videoRows) && pageMeta.videoRows.length === pageRowCount)
            ? estimateVideoClassesTableHeight(pageMeta.videoRows)
            : (58 + pageRowCount * 28);
          const baseBudget = Math.min(initialVideoBudget, estPageH);
          const candidateBudget = Math.max(80, baseBudget - Math.max(40, overflow + 20));
          if (candidateBudget < targetVideoBudget) {
            targetVideoBudget = candidateBudget;
          }
        }
      });
      if (targetVideoBudget < videoClassesPageBudget) {
        videoClassesPageBudget = targetVideoBudget;
        videoLayoutChanged = true;
      }
    }
    if (videoLayoutChanged) {
      anyBudgetChanged = true;
    }

    for (let i = 0; i < reportPages.length; i++) {
      const page = reportPages[i];
      const tableRows = page.querySelectorAll('tbody tr');
      if (videoLayoutChanged && page.querySelector('.video-classes-table')) {
        continue;
      }
      if (isHum) {
        const pageMeta = streamPages[i];
        const blockCount = pageMeta ? (pageMeta.grades.length + (pageMeta.hasFarhangian ? 1 : 0)) : 0;
        const currentBudget = getHumanitiesPageBudget(i);
        if (page.scrollHeight > 797 && blockCount > 1) {
          const videoBlock = page.querySelector('.video-classes-block');
          const videoBlockH = (videoBlock && page.querySelector('.video-classes-table[data-video-attached="true"]'))
            ? (videoBlock.offsetHeight + 12)
            : 0;
          const effectiveScrollH = videoBlockH > 0 ? Math.max(798, page.scrollHeight - videoBlockH) : page.scrollHeight;
          const overflow = effectiveScrollH - 794;
          const baseBudget = Math.min(currentBudget, pageMeta.estHeight);
          const nextBudget = Math.max(100, baseBudget - Math.max(30, overflow + 20));
          if (nextBudget < currentBudget) {
            setHumanitiesPageBudget(i, nextBudget);
            attachedVideoBudgetShrink = 0;
            forceVideoClassesNewPage = false;
            anyBudgetChanged = true;
          }
        }
      } else if (page.scrollHeight > 797 && tableRows.length > 1) {
        const overflow = page.scrollHeight - 794;
        const pageBooks = (generalPages && generalPages[i]) || [];
        const currentBudget = getGeneralReportPageBudget(i);
        const estHeight = estimateGeneralReportPageHeight(pageBooks);
        const baseBudget = estHeight > 0 ? Math.min(currentBudget, estHeight) : currentBudget;
        const nextBudget = Math.max(40, baseBudget - Math.max(30, overflow + 20));
        if (nextBudget < currentBudget) {
          setGeneralReportPageBudget(i, nextBudget);
          anyBudgetChanged = true;
        }
      }
    }

    if (anyBudgetChanged) {
      isAdjustingReportDom = true;
      try {
        const existingPages = Array.from(container.querySelectorAll('.page-report'));
        if (existingPages.length > 0) {
          const newHtml = renderReportPreviewPage(targetState);
          const temp = document.createElement('div');
          temp.innerHTML = newHtml;
          const newPages = Array.from(temp.children);
          if (newPages.length > 0) {
            const firstExisting = existingPages[0];
            newPages.forEach(newPage => {
              container.insertBefore(newPage, firstExisting);
            });
            existingPages.forEach(el => el.remove());
            if (!ov) invalidatePreviewDomCache('report');
          }
        }
      } finally {
        isAdjustingReportDom = false;
      }

      if (pass < 6) {
        checkAndFixReportDomOverflow(pass + 1, true);
      } else if (!ov) {
        seedReportKnownRowHeights(Array.from(container.querySelectorAll('.page-report')));
      }
      if (!ov) {
        verifiedOverflowSections.report = true;
        if (pass === 0 && !skipZoom) {
          setZoom(currentZoom);
        }
      }
      return true;
    }
    if (!ov) {
      seedReportKnownRowHeights(reportPages);
      verifiedOverflowSections.report = true;
    }
    return false;
  }

  function checkAndFixAllDomOverflow(options = {}) {
    const onlyUnverified = Boolean(options && options.onlyUnverified);
    let changed = false;
    if ((!onlyUnverified || !verifiedOverflowSections.planner) && checkAndFixPlannerDomOverflow(0, null, null, true)) changed = true;
    if ((!onlyUnverified || !verifiedOverflowSections.student) && checkAndFixStudentDomOverflow(0, null, true)) changed = true;
    if ((!onlyUnverified || !verifiedOverflowSections.report) && checkAndFixReportDomOverflow(0, true)) changed = true;
    if (changed && !(options && options.skipZoom)) {
      setZoom(currentZoom);
    }
    return changed;
  }

