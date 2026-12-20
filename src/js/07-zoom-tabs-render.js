
  function zoomAtPoint(focalClientX, focalClientY, newZoom) {
    const previewScroll = document.getElementById('pdf-preview-scroll');
    const previewContainer = document.getElementById('pdf-preview-container');
    const pagesWrapper = document.getElementById('pdf-pages-wrapper');
    if (!previewScroll || !previewContainer || !pagesWrapper) {
      setZoom(newZoom);
      return;
    }

    const clampedZoom = Math.min(1.4, Math.max(0.20, Math.round(newZoom * 10000) / 10000));
    if (Math.abs(clampedZoom - currentZoom) < 0.0001) return;

    // موقعیت نقطه کانونی نسبت به کانتینر اسکرول و برگه
    const scRect = previewScroll.getBoundingClientRect();
    const pcRect = previewContainer.getBoundingClientRect();
    const focalViewportX = focalClientX - scRect.left;
    const focalViewportY = focalClientY - scRect.top;

    // مختصات نقطه روی سند مقیاس‌بندی‌نشده در لحظه قبل از تغییر مقیاس
    const unscaledX = currentZoom > 0 ? (focalClientX - pcRect.left) / currentZoom : 0;
    const unscaledY = currentZoom > 0 ? (focalClientY - pcRect.top) / currentZoom : 0;

    // غیرفعال‌سازی موقت انیمیشن و ترنزیشن
    pagesWrapper.style.transition = 'none';
    previewScroll.style.scrollBehavior = 'auto';

    // اعمال مقیاس جدید
    setZoom(clampedZoom);

    // محاسبه دقیق موقعیت اسکرول با احتساب پدینگ محفظه اسکرول
    const cs = window.getComputedStyle(previewScroll);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const padT = parseFloat(cs.paddingTop) || 0;
    const padB = parseFloat(cs.paddingBottom) || 0;
    const availableW = Math.max(0, previewScroll.clientWidth - padL - padR);
    const availableH = Math.max(0, previewScroll.clientHeight - padT - padB);

    const totalWidth = Math.round(1122.5 * currentZoom);
    const pageCount = (pagesWrapper && pagesWrapper.querySelectorAll && pagesWrapper.querySelectorAll('.a4-page').length) || 4;
    const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    const pageGap = isMobile ? 20 : 40;
    const totalHeight = Math.round((pageCount * 794 + (pageCount - 1) * pageGap) * currentZoom);

    if (totalWidth > availableW) {
      previewScroll.scrollLeft = padL + (unscaledX * currentZoom) - focalViewportX;
    } else {
      previewScroll.scrollLeft = 0;
    }

    if (totalHeight > availableH) {
      previewScroll.scrollTop = padT + (unscaledY * currentZoom) - focalViewportY;
    } else {
      previewScroll.scrollTop = 0;
    }

    // بازگردانی ترنزیشن در فریم بعدی جهت جلوگیری از غیرفعال ماندن دائمی انیمیشن
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        pagesWrapper.style.transition = '';
        previewScroll.style.scrollBehavior = '';
      });
    } else {
      pagesWrapper.style.transition = '';
      previewScroll.style.scrollBehavior = '';
    }
  }

  function zoomCenter(deltaOrTarget, isAbsolute = false) {
    const previewScroll = document.getElementById('pdf-preview-scroll');
    const targetZoom = isAbsolute ? deltaOrTarget : currentZoom + deltaOrTarget;
    if (!previewScroll) {
      setZoom(targetZoom);
      return;
    }
    const rect = previewScroll.getBoundingClientRect();
    zoomAtPoint(rect.left + rect.width / 2, rect.top + rect.height / 2, targetZoom);
  }

  function updateZoom(delta) {
    isZoomManuallyLocked = true;
    zoomCenter(delta, false);
  }

  function setZoom(val) {
    if (typeof document !== 'undefined' && document.body && document.body.classList.contains('is-printing')) {
      return;
    }
    currentZoom = Math.round(val * 10000) / 10000;
    const container = document.getElementById('pdf-pages-wrapper');
    const parent = document.getElementById('pdf-preview-container');
    const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    const pageCount = (container && typeof container.querySelectorAll === 'function' && container.querySelectorAll('.a4-page').length) || 4;
    const pageGap = isMobile ? 20 : 40;
    const unscaledHeight = pageCount * 794 + (pageCount - 1) * pageGap;

    if (container) {
      container.style.width = '1122.5px';
      container.style.position = 'absolute';
      container.style.top = '0';
      container.style.left = '0';
      container.style.transform = `scale(${currentZoom})`;
      container.style.transformOrigin = 'top left';

      if (parent) {
        parent.style.width = `${Math.round(1122.5 * currentZoom)}px`;
        parent.style.height = `${Math.round(unscaledHeight * currentZoom)}px`;
        parent.style.position = 'relative';
        parent.style.margin = isMobile ? '0 auto calc(7rem + env(safe-area-inset-bottom, 24px)) auto' : '0 auto 3rem auto';
        parent.style.flexShrink = '0';
      }
    }
    const zoomText = document.getElementById('zoom-percentage');
    if (zoomText) {
      zoomText.textContent = `${toPersianDigits(Math.round(currentZoom * 100))}٪`;
    }
  }

  function setupPinchZoom() {
    const previewScroll = document.getElementById('pdf-preview-scroll');
    const previewContainer = document.getElementById('pdf-preview-container');
    const pagesWrapper = document.getElementById('pdf-pages-wrapper');
    if (!previewScroll || !previewContainer) return;

    let isPinching = false;
    let pinchStartDist = 0;
    let pinchStartZoom = currentZoom;
    let pinchUnscaledX = 0;
    let pinchUnscaledY = 0;

    function getDistance(touches) {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.hypot(dx, dy);
    }

    function getMidpoint(touches) {
      return {
        x: (touches[0].clientX + touches[1].clientX) / 2,
        y: (touches[0].clientY + touches[1].clientY) / 2
      };
    }

    function startPinch(e) {
      if (!e.touches || e.touches.length !== 2) return;
      isPinching = true;
      pinchStartDist = getDistance(e.touches);
      pinchStartZoom = currentZoom;

      const mid = getMidpoint(e.touches);
      const pcRect = previewContainer.getBoundingClientRect();
      pinchUnscaledX = currentZoom > 0 ? (mid.x - pcRect.left) / currentZoom : 0;
      pinchUnscaledY = currentZoom > 0 ? (mid.y - pcRect.top) / currentZoom : 0;

      if (pagesWrapper) pagesWrapper.style.transition = 'none';
      previewScroll.style.scrollBehavior = 'auto';
      if (e.cancelable) e.preventDefault();
    }

    previewScroll.addEventListener('touchstart', startPinch, { passive: false });

    previewScroll.addEventListener('touchmove', (e) => {
      if (!e.touches) return;
      if (!isPinching && e.touches.length === 2) {
        startPinch(e);
      }
      if (isPinching && e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        const curDist = getDistance(e.touches);
        if (pinchStartDist > 10) {
          isZoomManuallyLocked = true;
          const scale = curDist / pinchStartDist;
          const targetZoom = Math.min(1.4, Math.max(0.20, Math.round(pinchStartZoom * scale * 10000) / 10000));
          const mid = getMidpoint(e.touches);

          // اعمال مقیاس جدید و حفظ دقیق نقطه اولیه زیر مکان انگشتان (Zoom + Pan همزمان بدون لغزش)
          if (pagesWrapper) pagesWrapper.style.transition = 'none';
          previewScroll.style.scrollBehavior = 'auto';
          setZoom(targetZoom);

          const cs = window.getComputedStyle(previewScroll);
          const padL = parseFloat(cs.paddingLeft) || 0;
          const padR = parseFloat(cs.paddingRight) || 0;
          const padT = parseFloat(cs.paddingTop) || 0;
          const padB = parseFloat(cs.paddingBottom) || 0;
          const availableW = Math.max(0, previewScroll.clientWidth - padL - padR);
          const availableH = Math.max(0, previewScroll.clientHeight - padT - padB);

          const scRect = previewScroll.getBoundingClientRect();
          const focalViewportX = mid.x - scRect.left;
          const focalViewportY = mid.y - scRect.top;

          const totalWidth = Math.round(1122.5 * currentZoom);
          const pageCount = (pagesWrapper && pagesWrapper.querySelectorAll && pagesWrapper.querySelectorAll('.a4-page').length) || 4;
          const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
          const pageGap = isMobile ? 20 : 40;
          const totalHeight = Math.round((pageCount * 794 + (pageCount - 1) * pageGap) * currentZoom);

          if (totalWidth > availableW) {
            previewScroll.scrollLeft = padL + (pinchUnscaledX * currentZoom) - focalViewportX;
          } else {
            previewScroll.scrollLeft = 0;
          }

          if (totalHeight > availableH) {
            previewScroll.scrollTop = padT + (pinchUnscaledY * currentZoom) - focalViewportY;
          } else {
            previewScroll.scrollTop = 0;
          }
        }
      } else if (isPinching && e.touches.length !== 2) {
        endPinch();
      }
    }, { passive: false });

    function endPinch() {
      if (isPinching) {
        isPinching = false;
        pinchStartDist = 0;
        if (pagesWrapper) pagesWrapper.style.transition = '';
        previewScroll.style.scrollBehavior = '';
      }
    }

    previewScroll.addEventListener('touchend', (e) => {
      if (e.touches && e.touches.length < 2) endPinch();
    });
    previewScroll.addEventListener('touchcancel', endPinch);

    if (typeof window !== 'undefined') {
      window.addEventListener('touchend', (e) => {
        if (isPinching && e.touches && e.touches.length < 2) endPinch();
      });
      window.addEventListener('touchcancel', () => {
        if (isPinching) endPinch();
      });
    }

    // پشتیبانی تکمیلی از زوم با ژست‌های حرکتی ترک‌پد (Touchpad gestures / Ctrl + Wheel) متمرکز بر مکان کرسر
    let wheelZoomTimer = null;
    let wheelDeltaAccum = 0;
    previewScroll.addEventListener('wheel', (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        isZoomManuallyLocked = true;
        const normalizedDeltaY = e.deltaMode === 1 ? e.deltaY * 16 : (e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY);
        wheelDeltaAccum += -normalizedDeltaY * 0.0025;
        const rawTarget = currentZoom + wheelDeltaAccum;
        const nextZoom = Math.min(1.4, Math.max(0.20, Math.round(rawTarget * 10000) / 10000));

        if (rawTarget <= 0.20 || rawTarget >= 1.4) {
          wheelDeltaAccum = 0;
        }
        if (Math.abs(nextZoom - currentZoom) >= 0.0001) {
          wheelDeltaAccum = 0;
          zoomAtPoint(e.clientX, e.clientY, nextZoom);
        }

        if (wheelZoomTimer) clearTimeout(wheelZoomTimer);
        wheelZoomTimer = setTimeout(() => {
          wheelDeltaAccum = 0;
          if (pagesWrapper) pagesWrapper.style.transition = '';
          previewScroll.style.scrollBehavior = '';
        }, 150);
      }
    }, { passive: false });

    // مهار رویدادهای ناسازگار ژست در سافاری iOS جهت استفاده از ژست استاندارد لمسی
    previewScroll.addEventListener('gesturestart', (e) => {
      e.preventDefault();
    }, { passive: false });
    previewScroll.addEventListener('gesturechange', (e) => {
      e.preventDefault();
    }, { passive: false });
    previewScroll.addEventListener('gestureend', (e) => {
      e.preventDefault();
    }, { passive: false });
  }

  function updateEditorTabButtons(tabName) {
    const tabThemeClasses = {
      cover: ['bg-blue-600', 'text-white', 'shadow-xs', 'font-bold'],
      planner: ['bg-purple-600', 'text-white', 'shadow-xs', 'font-bold'],
      student: ['bg-emerald-600', 'text-white', 'shadow-xs', 'font-bold'],
      report: ['bg-amber-500', 'text-slate-950', 'font-bold', 'shadow-xs'],
    };

    const allActiveClasses = [
      'bg-blue-600', 'bg-purple-600', 'bg-emerald-600', 'bg-amber-500',
      'bg-indigo-700', 'bg-gradient-to-r', 'from-blue-600', 'to-indigo-600',
      'from-purple-600', 'to-violet-600', 'from-emerald-600', 'to-teal-600',
      'from-amber-500', 'to-orange-500', 'text-white', 'text-slate-950', 'shadow-sm', 'shadow-xs', 'font-bold'
    ];

    document.querySelectorAll('.editor-tab-btn').forEach(btn => {
      const btnTab = btn.getAttribute('data-tab');
      const isCurrent = btnTab === tabName;
      btn.classList.remove(...allActiveClasses);
      if (isCurrent) {
        const theme = tabThemeClasses[btnTab] || tabThemeClasses.cover;
        btn.classList.add(...theme);
        btn.classList.remove('text-slate-600', 'hover:bg-slate-200');
      } else {
        btn.classList.add('text-slate-600', 'hover:bg-slate-200');
      }
    });
  }

  function switchTab(tabName) {
    flushPendingSave();
    hideHighlightToolbar();
    activeTab = tabName;
    updateEditorTabButtons(tabName);
    if (tabName !== 'planner' && isYaldaMode && typeof exitYaldaMode === 'function') {
      exitYaldaMode({ skipVisualUpdate: true });
    }
    if (tabName !== 'planner' && isRestMode && typeof exitRestMode === 'function') {
      exitRestMode({ skipVisualUpdate: true });
    }
    if (tabName !== 'planner' && (isCopyMode || isMultiSelectMode)) {
      resetPlannerCopying();
    }
    renderEditorPanel();
    if (typeof updateMobileYaldaControls === 'function') {
      updateMobileYaldaControls();
    }
    if (typeof updateMobileRestControls === 'function') {
      updateMobileRestControls();
    }

    const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    if ((isMobile && mobileView === 'editor') || isPcEditorFullscreen()) {
      if (isPcEditorFullscreen()) {
        pendingFullscreenPreviewTab = tabName;
      }
      return;
    }

    if (previewIsDirty) {
      renderPreviewPages();
      previewIsDirty = false;
      pendingPatchPages.clear();
    } else if (pendingPatchPages.size > 0 || pendingDirectPlannerDays.size > 0 || pendingDirectReportRows.size > 0) {
      flushScheduledPagePatches();
    } else {
      const previewContainer = document.getElementById('pdf-pages-wrapper');
      if (previewContainer && !previewContainer.querySelector('.a4-page')) {
        renderPreviewPages();
      } else if (tabName === 'planner') {
        if (checkAndFixPlannerDomOverflow()) setZoom(currentZoom);
      } else if (tabName === 'student') {
        if (checkAndFixStudentDomOverflow()) setZoom(currentZoom);
      } else if (tabName === 'report') {
        if (checkAndFixReportDomOverflow()) setZoom(currentZoom);
      }
    }

    // اسکرول نرم پیش‌نمایش به صفحه مرتبط با تب انتخابی
    const tabToPage = {
      cover: 'pdf-page-1',
      planner: 'pdf-page-2',
      student: 'pdf-page-3',
      report: 'pdf-page-4'
    };
    if (tabToPage[tabName]) {
      if (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth >= 1024) {
        jumpToPreviewPage(tabToPage[tabName]);
      }
    }
  }

  function jumpToPreviewPage(targetId) {
    if (!targetId) return;

    if (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024) {
      setMobileView('preview');
    }

    const executeJump = () => {
      const scrollContainer = document.getElementById('pdf-preview-scroll');
      if (!scrollContainer) return;

      if (targetId === 'all' || targetId === 'pdf-page-1') {
        try {
          scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (e) {
          scrollContainer.scrollTop = 0;
        }
        return;
      }

      const pageElem = document.getElementById(targetId);
      if (!pageElem) return;

      if (typeof pageElem.getBoundingClientRect === 'function' && typeof scrollContainer.getBoundingClientRect === 'function') {
        const containerRect = scrollContainer.getBoundingClientRect();
        const pageRect = pageElem.getBoundingClientRect();
        const targetTop = Math.max(0, Math.round(pageRect.top - containerRect.top + (scrollContainer.scrollTop || 0) - 8));

        try {
          scrollContainer.scrollTo({ top: targetTop, behavior: 'smooth' });
        } catch (e) {
          scrollContainer.scrollTop = targetTop;
        }
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(executeJump, 25));
    } else {
      setTimeout(executeJump, 25);
    }
  }

  function renderAll() {
    resetPlannerBudgets();
    resetStudentBudgets();
    resetReportBudgets();
    if (typeof exitYaldaMode === 'function') {
      exitYaldaMode({ skipVisualUpdate: true });
    }
    if (typeof exitRestMode === 'function') {
      exitRestMode({ skipVisualUpdate: true });
    }
    resetPlannerCopying();
    renderEditorPanel();
    if (typeof updateMobileYaldaControls === 'function') {
      updateMobileYaldaControls();
    }
    if (typeof updateMobileRestControls === 'function') {
      updateMobileRestControls();
    }
    renderPreviewPages();
    saveCurrentToLocalStorage(appState);
    updateActiveStudentBarUI();
  }

  let renderedTab = null;

  function renderEditorPanel(preserveScroll = true) {
    const panel = document.getElementById('editor-content-panel');
    if (!panel) return;
    hideHighlightToolbar();
    syncHighlightThemeAttribute(appState && appState.meta && appState.meta.theme);
    const scrollTarget = (isMobileLayout() && document.getElementById('editor-scroll-body')) || panel;

    // ثبت دقیق موقعیت اسکرول‌های عمودی و افقی پنل و کانتینرهای درونی جدول پیش از بازسازی DOM
    const sameTab = (renderedTab === activeTab);
    const shouldPreserve = preserveScroll && sameTab;

    let prevPanelScrollTop = 0;
    let prevPanelScrollLeft = 0;
    const innerScrolls = [];

    if (shouldPreserve) {
      prevPanelScrollTop = scrollTarget.scrollTop;
      prevPanelScrollLeft = scrollTarget.scrollLeft;

      const scrollables = panel.querySelectorAll('.overflow-x-auto, .overflow-y-auto, .overflow-auto');
      scrollables.forEach((el, idx) => {
        if (el.scrollLeft !== 0 || el.scrollTop !== 0) {
          innerScrolls.push({
            index: idx,
            scrollLeft: el.scrollLeft,
            scrollTop: el.scrollTop
          });
        }
      });
    }

    renderedTab = activeTab;

    switch (activeTab) {
      case 'cover':
        panel.innerHTML = renderCoverEditorHtml();
        bindCoverEditorEvents();
        break;
      case 'planner':
        panel.innerHTML = renderPlannerEditorHtml();
        bindPlannerEditorEvents();
        break;
      case 'student':
        panel.innerHTML = renderStudentEditorHtml();
        bindStudentEditorEvents();
        break;
      case 'report':
        panel.innerHTML = renderReportEditorHtml();
        bindReportEditorEvents();
        break;
      default:
        panel.innerHTML = renderCoverEditorHtml();
    }

    panel.querySelectorAll('input[type="text"], input[type="tel"], textarea').forEach(attachTextInputUndoHistory);
    mobileUndoFields.clear();
    updateMobileUndoButton();
    if (typeof updateMobileYaldaControls === 'function') {
      updateMobileYaldaControls();
    }
    if (typeof updateMobileRestControls === 'function') {
      updateMobileRestControls();
    }

    // بازگردانی بی‌درنگ موقعیت اسکرول‌ها پس از درج HTML جدید
    if (shouldPreserve) {
      scrollTarget.scrollTop = prevPanelScrollTop;
      scrollTarget.scrollLeft = prevPanelScrollLeft;

      const restoreInner = () => {
        if (innerScrolls.length > 0) {
          const newScrollables = panel.querySelectorAll('.overflow-x-auto, .overflow-y-auto, .overflow-auto');
          innerScrolls.forEach(item => {
            if (newScrollables[item.index]) {
              newScrollables[item.index].scrollLeft = item.scrollLeft;
              newScrollables[item.index].scrollTop = item.scrollTop;
            }
          });
        }
      };

      restoreInner();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          scrollTarget.scrollTop = prevPanelScrollTop;
          scrollTarget.scrollLeft = prevPanelScrollLeft;
          restoreInner();
        });
      }
    } else if (scrollTarget !== panel) {
      scrollTarget.scrollTop = 0;
      scrollTarget.scrollLeft = 0;
    }
  }

