
  function getPreviewPageCount(container) {
    if (!container) return 4;
    if (container.children && container.children.length > 0) {
      let count = 0;
      const kids = container.children;
      for (let i = 0; i < kids.length; i++) {
        const kid = kids[i];
        if (kid && kid.classList && kid.classList.contains('a4-page')) {
          count++;
        }
      }
      if (count > 0) return count;
    }
    if (typeof container.querySelectorAll === 'function') {
      return container.querySelectorAll('.a4-page').length || 4;
    }
    return 4;
  }

  let zoomTransitionRestoreRaf = null;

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

    // خواندن تمام ابعاد هندسی پیش از تغییر استایل (جلوگیری از Forced Synchronous Layout)
    const scRect = previewScroll.getBoundingClientRect();
    const pcRect = previewContainer.getBoundingClientRect();
    const cs = window.getComputedStyle(previewScroll);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const padT = parseFloat(cs.paddingTop) || 0;
    const padB = parseFloat(cs.paddingBottom) || 0;
    const availableW = Math.max(0, previewScroll.clientWidth - padL - padR);
    const availableH = Math.max(0, previewScroll.clientHeight - padT - padB);
    const pageCount = getPreviewPageCount(pagesWrapper);
    const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    const pageGap = isMobile ? 20 : 40;

    const focalViewportX = focalClientX - scRect.left;
    const focalViewportY = focalClientY - scRect.top;

    // مختصات نقطه روی سند مقیاس‌بندی‌نشده در لحظه قبل از تغییر مقیاس
    const unscaledX = currentZoom > 0 ? (focalClientX - pcRect.left) / currentZoom : 0;
    const unscaledY = currentZoom > 0 ? (focalClientY - pcRect.top) / currentZoom : 0;

    // اعمال یکجای تغییرات استایل و اسکرول
    pagesWrapper.style.transition = 'none';
    previewScroll.style.scrollBehavior = 'auto';

    setZoom(clampedZoom, pageCount);

    const totalWidth = Math.round(1122.5 * currentZoom);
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
    if (zoomTransitionRestoreRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(zoomTransitionRestoreRaf);
      zoomTransitionRestoreRaf = null;
    }
    if (typeof requestAnimationFrame === 'function') {
      zoomTransitionRestoreRaf = requestAnimationFrame(() => {
        zoomTransitionRestoreRaf = null;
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

  let lastZoomLabelPercent = -1;

  function setZoom(val, knownPageCount = null) {
    if (typeof document !== 'undefined' && document.body && document.body.classList.contains('is-printing')) {
      return;
    }
    currentZoom = Math.round(val * 10000) / 10000;
    const container = document.getElementById('pdf-pages-wrapper');
    const parent = document.getElementById('pdf-preview-container');
    const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    const pageCount = (typeof knownPageCount === 'number' && knownPageCount > 0)
      ? knownPageCount
      : getPreviewPageCount(container);
    const pageGap = isMobile ? 20 : 40;
    const unscaledHeight = pageCount * 794 + (pageCount - 1) * pageGap;

    if (container) {
      if (container.style.width !== '1122.5px') container.style.width = '1122.5px';
      if (container.style.position !== 'absolute') container.style.position = 'absolute';
      if (container.style.top !== '0px' && container.style.top !== '0') container.style.top = '0';
      if (container.style.left !== '0px' && container.style.left !== '0') container.style.left = '0';
      const nextTransform = `scale(${currentZoom})`;
      if (container.style.transform !== nextTransform) container.style.transform = nextTransform;
      if (container.style.transformOrigin !== 'top left' && container.style.transformOrigin !== '0px 0px') {
        container.style.transformOrigin = 'top left';
      }

      if (parent) {
        const nextParentW = `${Math.round(1122.5 * currentZoom)}px`;
        const nextParentH = `${Math.round(unscaledHeight * currentZoom)}px`;
        const nextMargin = isMobile ? '0 auto calc(7rem + env(safe-area-inset-bottom, 24px)) auto' : '0 auto 3rem auto';
        if (parent.style.width !== nextParentW) parent.style.width = nextParentW;
        if (parent.style.height !== nextParentH) parent.style.height = nextParentH;
        if (parent.style.position !== 'relative') parent.style.position = 'relative';
        if (parent.style.margin !== nextMargin) parent.style.margin = nextMargin;
        if (parent.style.flexShrink !== '0') parent.style.flexShrink = '0';
      }
    }
    const pct = Math.round(currentZoom * 100);
    if (pct !== lastZoomLabelPercent) {
      const zoomText = document.getElementById('zoom-percentage');
      if (zoomText) {
        zoomText.textContent = `${toPersianDigits(pct)}٪`;
        lastZoomLabelPercent = pct;
      }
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
    let pinchMetrics = null;
    let pinchRafId = null;
    let pendingPinchTargetZoom = 0;
    let pendingPinchMidX = 0;
    let pendingPinchMidY = 0;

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

    function applyPendingPinchFrame() {
      pinchRafId = null;
      if (!isPinching || !pinchMetrics) return;
      const m = pinchMetrics;

      setZoom(pendingPinchTargetZoom, m.pageCount);

      const focalViewportX = pendingPinchMidX - m.scLeft;
      const focalViewportY = pendingPinchMidY - m.scTop;
      const totalWidth = Math.round(1122.5 * currentZoom);
      const totalHeight = Math.round((m.pageCount * 794 + (m.pageCount - 1) * m.pageGap) * currentZoom);

      if (totalWidth > m.availableW) {
        previewScroll.scrollLeft = m.padL + (pinchUnscaledX * currentZoom) - focalViewportX;
      } else {
        previewScroll.scrollLeft = 0;
      }

      if (totalHeight > m.availableH) {
        previewScroll.scrollTop = m.padT + (pinchUnscaledY * currentZoom) - focalViewportY;
      } else {
        previewScroll.scrollTop = 0;
      }
    }

    function startPinch(e) {
      if (!e.touches || e.touches.length !== 2) return;
      isPinching = true;
      pinchStartDist = getDistance(e.touches);
      pinchStartZoom = currentZoom;

      // کش کردن یک‌باره ابعاد کانتینر در شروع ژست تا در هر فریم touchmove بازچیدمان اجباری رخ ندهد
      const mid = getMidpoint(e.touches);
      const pcRect = previewContainer.getBoundingClientRect();
      const scRect = previewScroll.getBoundingClientRect();
      const cs = window.getComputedStyle(previewScroll);
      const padL = parseFloat(cs.paddingLeft) || 0;
      const padR = parseFloat(cs.paddingRight) || 0;
      const padT = parseFloat(cs.paddingTop) || 0;
      const padB = parseFloat(cs.paddingBottom) || 0;
      const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
      pinchMetrics = {
        padL,
        padT,
        availableW: Math.max(0, previewScroll.clientWidth - padL - padR),
        availableH: Math.max(0, previewScroll.clientHeight - padT - padB),
        scLeft: scRect.left,
        scTop: scRect.top,
        pageCount: getPreviewPageCount(pagesWrapper),
        pageGap: isMobile ? 20 : 40,
      };
      pinchUnscaledX = currentZoom > 0 ? (mid.x - pcRect.left) / currentZoom : 0;
      pinchUnscaledY = currentZoom > 0 ? (mid.y - pcRect.top) / currentZoom : 0;

      if (pagesWrapper) {
        pagesWrapper.style.transition = 'none';
        pagesWrapper.style.willChange = 'transform';
      }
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
          pendingPinchTargetZoom = Math.min(1.4, Math.max(0.20, Math.round(pinchStartZoom * scale * 10000) / 10000));
          const mid = getMidpoint(e.touches);
          pendingPinchMidX = mid.x;
          pendingPinchMidY = mid.y;

          if (typeof requestAnimationFrame === 'function') {
            if (pinchRafId === null) {
              pinchRafId = requestAnimationFrame(applyPendingPinchFrame);
            }
          } else {
            applyPendingPinchFrame();
          }
        }
      } else if (isPinching && e.touches.length !== 2) {
        endPinch();
      }
    }, { passive: false });

    function endPinch() {
      if (isPinching) {
        if (pinchRafId !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(pinchRafId);
          pinchRafId = null;
        }
        isPinching = false;
        pinchStartDist = 0;
        pinchMetrics = null;
        if (pagesWrapper) {
          pagesWrapper.style.transition = '';
          pagesWrapper.style.willChange = '';
        }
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

    // پشتیبانی تکمیلی از زوم با ژست‌های حرکتی ترک‌پد (Touchpad gestures / Ctrl + Wheel) متمرکز بر مکان کرسر با کش هندسی (بدون reflow در هر فریم)
    let wheelZoomTimer = null;
    let wheelZoomRafId = null;
    let wheelDeltaAccum = 0;
    let wheelClientX = 0;
    let wheelClientY = 0;
    let wheelMetrics = null;
    let wheelUnscaledX = 0;
    let wheelUnscaledY = 0;
    let wheelLastFocalX = 0;
    let wheelLastFocalY = 0;

    const captureWheelMetrics = (clientX, clientY) => {
      const scRect = previewScroll.getBoundingClientRect();
      const pcRect = previewContainer.getBoundingClientRect();
      const cs = window.getComputedStyle(previewScroll);
      const padL = parseFloat(cs.paddingLeft) || 0;
      const padR = parseFloat(cs.paddingRight) || 0;
      const padT = parseFloat(cs.paddingTop) || 0;
      const padB = parseFloat(cs.paddingBottom) || 0;
      const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
      wheelMetrics = {
        padL,
        padT,
        availableW: Math.max(0, previewScroll.clientWidth - padL - padR),
        availableH: Math.max(0, previewScroll.clientHeight - padT - padB),
        scLeft: scRect.left,
        scTop: scRect.top,
        pageCount: getPreviewPageCount(pagesWrapper),
        pageGap: isMobile ? 20 : 40,
      };
      wheelUnscaledX = currentZoom > 0 ? (clientX - pcRect.left) / currentZoom : 0;
      wheelUnscaledY = currentZoom > 0 ? (clientY - pcRect.top) / currentZoom : 0;
      wheelLastFocalX = clientX;
      wheelLastFocalY = clientY;
      if (pagesWrapper) {
        pagesWrapper.style.transition = 'none';
        pagesWrapper.style.willChange = 'transform';
      }
      previewScroll.style.scrollBehavior = 'auto';
    };

    const applyWheelZoomFrame = () => {
      wheelZoomRafId = null;
      if (wheelDeltaAccum === 0) return;
      const rawTarget = currentZoom + wheelDeltaAccum;
      const nextZoom = Math.min(1.4, Math.max(0.20, Math.round(rawTarget * 10000) / 10000));
      wheelDeltaAccum = 0;
      if (Math.abs(nextZoom - currentZoom) < 0.0001) return;

      if (!wheelMetrics) {
        captureWheelMetrics(wheelClientX, wheelClientY);
      } else if (Math.abs(wheelClientX - wheelLastFocalX) > 2 || Math.abs(wheelClientY - wheelLastFocalY) > 2) {
        const pcRect = previewContainer.getBoundingClientRect();
        wheelUnscaledX = currentZoom > 0 ? (wheelClientX - pcRect.left) / currentZoom : 0;
        wheelUnscaledY = currentZoom > 0 ? (wheelClientY - pcRect.top) / currentZoom : 0;
        wheelLastFocalX = wheelClientX;
        wheelLastFocalY = wheelClientY;
      }

      const m = wheelMetrics;
      setZoom(nextZoom, m.pageCount);

      const focalViewportX = wheelClientX - m.scLeft;
      const focalViewportY = wheelClientY - m.scTop;
      const totalWidth = Math.round(1122.5 * currentZoom);
      const totalHeight = Math.round((m.pageCount * 794 + (m.pageCount - 1) * m.pageGap) * currentZoom);

      if (totalWidth > m.availableW) {
        previewScroll.scrollLeft = m.padL + (wheelUnscaledX * currentZoom) - focalViewportX;
      } else {
        previewScroll.scrollLeft = 0;
      }

      if (totalHeight > m.availableH) {
        previewScroll.scrollTop = m.padT + (wheelUnscaledY * currentZoom) - focalViewportY;
      } else {
        previewScroll.scrollTop = 0;
      }
    };
    previewScroll.addEventListener('wheel', (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        isZoomManuallyLocked = true;
        const normalizedDeltaY = e.deltaMode === 1 ? e.deltaY * 16 : (e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY);
        wheelDeltaAccum += -normalizedDeltaY * 0.0025;
        wheelClientX = e.clientX;
        wheelClientY = e.clientY;

        if (typeof requestAnimationFrame === 'function') {
          if (wheelZoomRafId === null) {
            wheelZoomRafId = requestAnimationFrame(applyWheelZoomFrame);
          }
        } else {
          applyWheelZoomFrame();
        }

        if (wheelZoomTimer) clearTimeout(wheelZoomTimer);
        wheelZoomTimer = setTimeout(() => {
          wheelDeltaAccum = 0;
          wheelMetrics = null;
          if (pagesWrapper) {
            pagesWrapper.style.transition = '';
            pagesWrapper.style.willChange = '';
          }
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

  const EDITOR_TAB_THEME_CLASSES = Object.freeze({
    cover: Object.freeze(['bg-blue-600', 'text-white', 'shadow-xs', 'font-bold']),
    planner: Object.freeze(['bg-purple-600', 'text-white', 'shadow-xs', 'font-bold']),
    student: Object.freeze(['bg-emerald-600', 'text-white', 'shadow-xs', 'font-bold']),
    report: Object.freeze(['bg-amber-500', 'text-slate-950', 'font-bold', 'shadow-xs']),
  });
  const EDITOR_TAB_ACTIVE_CLASSES = Object.freeze([
    'bg-blue-600', 'bg-purple-600', 'bg-emerald-600', 'bg-amber-500',
    'text-white', 'text-slate-950', 'shadow-xs', 'font-bold',
  ]);

  function updateEditorTabButtons(tabName) {
    const btns = document.querySelectorAll('.editor-tab-btn');
    for (let i = 0; i < btns.length; i++) {
      const btn = btns[i];
      const btnTab = btn.getAttribute('data-tab');
      const isCurrent = btnTab === tabName;
      btn.classList.remove(...EDITOR_TAB_ACTIVE_CLASSES);
      if (isCurrent) {
        const theme = EDITOR_TAB_THEME_CLASSES[btnTab] || EDITOR_TAB_THEME_CLASSES.cover;
        btn.classList.add(...theme);
        btn.classList.remove('text-slate-600', 'hover:bg-slate-200');
      } else {
        btn.classList.add('text-slate-600', 'hover:bg-slate-200');
      }
    }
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
    } else if (pendingPatchPages.size > 0 || pendingDirectPlannerDays.size > 0 || pendingDirectReportRows.size > 0 || pendingDirectStudentOverflowCheck || pendingStudentNotesDirectPatch) {
      flushScheduledPagePatches();
    } else {
      const previewContainer = document.getElementById('pdf-pages-wrapper');
      if (previewContainer && !previewContainer.querySelector('.a4-page')) {
        renderPreviewPages();
      } else if (tabName === 'planner' && !verifiedOverflowSections.planner) {
        if (checkAndFixPlannerDomOverflow(0, null, null, true)) setZoom(currentZoom);
      } else if (tabName === 'student' && !verifiedOverflowSections.student) {
        if (checkAndFixStudentDomOverflow(0, null, true)) setZoom(currentZoom);
      } else if (tabName === 'report' && !verifiedOverflowSections.report) {
        if (checkAndFixReportDomOverflow(0, true)) setZoom(currentZoom);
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

  function renderAll(options = {}) {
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
    renderPreviewPages();
    if (!options || !options.skipLocalSave) {
      saveCurrentToLocalStorage(appState);
    }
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

    const mayHaveNativeTextInputs =
      activeTab !== 'report' &&
      (activeTab !== 'planner' || isYaldaMessageEditorOpen || isRestMessageEditorOpen);
    if (mayHaveNativeTextInputs) {
      panel.querySelectorAll('input[type="text"], input[type="tel"], textarea').forEach(attachTextInputUndoHistory);
    }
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

