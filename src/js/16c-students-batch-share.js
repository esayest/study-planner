  // Multi-plan batch PDF selection, validation, generation, native Share Sheet & separate-file download
  const BATCH_PDF_SOFT_LIMIT = 20;
  const BATCH_PDF_DOWNLOAD_STAGGER_MS = 260;

  let isStudentsBatchSelectMode = false;
  const selectedBatchStudentIds = new Set();
  const batchInvalidStudentErrors = new Map();
  let isBatchPdfGenerating = false;
  let isBatchPdfDownloading = false;
  let batchPdfJobSeq = 0;
  let activeBatchPdfCancelRequested = false;
  let activeBatchPdfResults = [];

  function getFilteredStudentsForModal() {
    const searchInput = typeof document !== 'undefined' ? document.getElementById('students-search-input') : null;
    const counselorSelect = typeof document !== 'undefined' ? document.getElementById('students-counselor-filter') : null;
    const rawQ = searchInput ? searchInput.value : '';
    const q = toLatinDigits(normalizePersianText(rawQ)).toLowerCase();
    const isAdmin = Boolean(currentUserProfile && currentUserProfile.role === 'admin');
    const filterCounselorId = (isAdmin && counselorSelect && !counselorSelect.classList.contains('hidden'))
      ? (counselorSelect.value || '')
      : '';

    return studentsListCache.filter((item) => {
      if (filterCounselorId && item.counselor_id !== filterCounselorId) return false;
      if (!q) return true;
      return getStudentSearchMeta(item).haystack.includes(q);
    });
  }

  function pruneDeletedBatchSelections() {
    if (selectedBatchStudentIds.size === 0 && batchInvalidStudentErrors.size === 0) return;
    const validIds = new Set(studentsListCache.map((s) => s.id));
    let changed = false;
    for (const id of Array.from(selectedBatchStudentIds)) {
      if (!validIds.has(id)) {
        selectedBatchStudentIds.delete(id);
        changed = true;
      }
    }
    for (const id of Array.from(batchInvalidStudentErrors.keys())) {
      if (!validIds.has(id)) {
        batchInvalidStudentErrors.delete(id);
        changed = true;
      }
    }
    if (changed) {
      updateStudentsBatchSelectionUI();
    }
  }

  function updateStudentsBatchSelectionUI(preFilteredItems = null) {
    if (typeof document === 'undefined') return;
    const normalRow = document.getElementById('students-normal-actions-row');
    const toggleBtn = document.getElementById('btn-toggle-students-batch-mode');
    const toolbar = document.getElementById('students-batch-toolbar');
    const footer = document.getElementById('students-batch-footer');
    const selectAllBtn = document.getElementById('btn-students-batch-select-all');
    const cancelBtn = document.getElementById('btn-students-batch-cancel');
    const selectedLabel = document.getElementById('students-batch-selected-label');
    const exportBtn = document.getElementById('btn-students-batch-export');
    const exportLabel = document.getElementById('label-students-batch-export');

    const count = selectedBatchStudentIds.size;
    const visibleItems = Array.isArray(preFilteredItems) ? preFilteredItems : getFilteredStudentsForModal();
    const allVisibleSelected = visibleItems.length > 0 && visibleItems.every((item) => selectedBatchStudentIds.has(item.id));

    if (normalRow) normalRow.classList.toggle('hidden', isStudentsBatchSelectMode);
    if (toggleBtn) toggleBtn.setAttribute('aria-pressed', isStudentsBatchSelectMode ? 'true' : 'false');
    if (toolbar) toolbar.classList.toggle('hidden', !isStudentsBatchSelectMode);
    if (footer) footer.classList.toggle('hidden', !isStudentsBatchSelectMode);

    if (selectAllBtn) {
      selectAllBtn.disabled = visibleItems.length === 0 || isBatchPdfGenerating;
      selectAllBtn.textContent = allVisibleSelected ? 'لغو انتخاب همه' : 'انتخاب همه';
    }
    if (cancelBtn) {
      cancelBtn.disabled = isBatchPdfGenerating;
    }
    if (selectedLabel) {
      selectedLabel.textContent = `${toPersianDigits(count)} انتخاب‌شده`;
    }
    if (exportBtn) {
      exportBtn.disabled = count === 0 || isBatchPdfGenerating;
    }
    if (exportLabel) {
      exportLabel.textContent = count > 0
        ? `ارسال ${toPersianDigits(count)} فایل PDF`
        : 'ارسال PDF';
    }
  }

  function setStudentsBatchSelectMode(enabled, { clearSelection = true, skipRender = false } = {}) {
    const next = Boolean(enabled);
    if (isBatchPdfGenerating && !next) return;
    isStudentsBatchSelectMode = next;
    if (!next || clearSelection) {
      selectedBatchStudentIds.clear();
      batchInvalidStudentErrors.clear();
    }
    updateStudentsBatchSelectionUI();
    if (!skipRender) {
      renderStudentsModalList();
    }
  }

  function toggleBatchStudentSelection(studentId) {
    if (!studentId || !isStudentsBatchSelectMode || isBatchPdfGenerating) return;
    const hadInvalid = batchInvalidStudentErrors.has(studentId);
    let isNowSelected = false;
    if (selectedBatchStudentIds.has(studentId)) {
      selectedBatchStudentIds.delete(studentId);
      batchInvalidStudentErrors.delete(studentId);
    } else {
      selectedBatchStudentIds.add(studentId);
      isNowSelected = true;
    }
    const listEl = typeof document !== 'undefined' ? document.getElementById('students-modal-list') : null;
    const escapedId = String(studentId).replace(/["\\]/g, '\\$&');
    const rowEl = (!hadInvalid && listEl && typeof listEl.querySelector === 'function')
      ? listEl.querySelector(`[data-student-batch-row="${escapedId}"]`)
      : null;
    if (rowEl) {
      rowEl.setAttribute('aria-checked', isNowSelected ? 'true' : 'false');
      rowEl.className = `students-batch-row rounded-xl border ${isNowSelected ? 'border-amber-400 bg-amber-50/50 ring-1 ring-amber-400/30' : 'border-slate-200/90 bg-white hover:border-amber-300'} px-2.5 py-2 transition cursor-pointer select-none space-y-1.5`;
      const cbEl = typeof rowEl.querySelector === 'function' ? rowEl.querySelector('.students-batch-checkbox') : null;
      if (cbEl) {
        cbEl.className = `students-batch-checkbox w-[18px] h-[18px] rounded-md border ${isNowSelected ? 'bg-amber-500 border-amber-600 text-white' : 'bg-white border-slate-300 text-transparent'} flex items-center justify-center shrink-0 transition`;
      }
      listEl._lastRenderedHtml = null;
      updateStudentsBatchSelectionUI();
      return;
    }
    updateStudentsBatchSelectionUI();
    renderStudentsModalList();
  }

  function clearBatchStudentSelection() {
    if (isBatchPdfGenerating) return;
    selectedBatchStudentIds.clear();
    batchInvalidStudentErrors.clear();
    updateStudentsBatchSelectionUI();
    renderStudentsModalList();
  }

  function toggleSelectAllVisibleBatchStudents() {
    if (!isStudentsBatchSelectMode || isBatchPdfGenerating) return;
    const visibleItems = getFilteredStudentsForModal();
    if (visibleItems.length === 0) return;
    const offlineNow = isEffectivelyOffline();
    const isItemOfflineReady = (item) => Boolean(
      item && (
        item.id === activeStudentId ||
        hasStudentOfflinePending(item.id) ||
        hasStudentOfflineSnapshot(item.id)
      )
    );
    const offlineReadyItems = offlineNow ? visibleItems.filter(isItemOfflineReady) : visibleItems;
    const targetItems = (offlineNow && offlineReadyItems.length > 0) ? offlineReadyItems : visibleItems;
    const allTargetSelected = targetItems.every((item) => selectedBatchStudentIds.has(item.id));
    if (allTargetSelected) {
      visibleItems.forEach((item) => {
        selectedBatchStudentIds.delete(item.id);
        batchInvalidStudentErrors.delete(item.id);
      });
    } else {
      targetItems.forEach((item) => {
        selectedBatchStudentIds.add(item.id);
      });
      if (offlineNow && offlineReadyItems.length > 0 && offlineReadyItems.length < visibleItems.length) {
        const skipped = visibleItems.length - offlineReadyItems.length;
        showToast(`${toPersianDigits(offlineReadyItems.length)} پرونده آماده آفلاین انتخاب شد (${toPersianDigits(skipped)} مورد بدون نسخه آفلاین انتخاب نشد).`, 'info');
      }
    }
    updateStudentsBatchSelectionUI();
    renderStudentsModalList();
  }

  function canSharePdfFiles(files) {
    if (!Array.isArray(files) || files.length === 0) return false;
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      return false;
    }
    try {
      return Boolean(navigator.canShare({ files }));
    } catch (e) {
      return false;
    }
  }

  function closeBatchPdfModal({ force = false } = {}) {
    if (isBatchPdfGenerating && !force) {
      activeBatchPdfCancelRequested = true;
      return;
    }
    isBatchPdfDownloading = false;
    activeBatchPdfResults = [];
    if (typeof document !== 'undefined') {
      document.querySelectorAll('#batch-pdf-modal-overlay').forEach((el) => el.remove());
    }
  }

  function resetStudentsBatchShareState() {
    batchPdfJobSeq++;
    activeBatchPdfCancelRequested = true;
    isBatchPdfGenerating = false;
    isBatchPdfDownloading = false;
    activeBatchPdfResults = [];
    isStudentsBatchSelectMode = false;
    selectedBatchStudentIds.clear();
    batchInvalidStudentErrors.clear();
    closeBatchPdfModal({ force: true });
    updateStudentsBatchSelectionUI();
  }

  function ensureBatchPdfModalOverlay() {
    let overlay = document.getElementById('batch-pdf-modal-overlay');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'batch-pdf-modal-overlay';
    overlay.className = 'no-print fixed inset-0 z-[92] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden overscroll-contain';
    overlay.setAttribute('dir', 'rtl');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `<div id="batch-pdf-modal-card" class="batch-pdf-modal-card bg-white rounded-2xl border border-slate-200/90 shadow-2xl w-full flex flex-col overflow-hidden text-right"></div>`;
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && !isBatchPdfGenerating) {
        closeBatchPdfModal();
      }
    });
    document.body.appendChild(overlay);
    return overlay;
  }

  function renderBatchPdfProgressView({ title, subtitle, percent, currentIdx, totalCount, canCancel = true }) {
    const overlay = ensureBatchPdfModalOverlay();
    const card = overlay.querySelector('#batch-pdf-modal-card');
    if (!card) return;
    const clampedPct = Math.max(0, Math.min(100, Math.round(percent || 0)));
    const counterText = totalCount > 0
      ? `${toPersianDigits(currentIdx)} از ${toPersianDigits(totalCount)}`
      : '';
    card.innerHTML = `
      <div class="px-4 py-3 border-b border-slate-200/90 bg-slate-50/90 flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
          <h3 class="text-xs sm:text-sm font-bold text-slate-900 truncate">${sanitizeHtml(title || 'آماده‌سازی فایل‌های PDF')}</h3>
        </div>
        ${counterText ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200/90 shrink-0">${counterText}</span>` : ''}
      </div>
      <div class="p-4 space-y-3.5">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-bold text-slate-700 truncate">${sanitizeHtml(subtitle || 'لطفاً صبر کنید...')}</span>
            <span class="font-bold text-indigo-700 shrink-0">${toPersianDigits(clampedPct)}٪</span>
          </div>
          <div class="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
            <div class="h-full rounded-full bg-gradient-to-l from-amber-400 via-amber-500 to-indigo-600 transition-[width] duration-200" style="width: ${clampedPct}%"></div>
          </div>
        </div>
        ${canCancel ? `
          <div class="flex justify-end">
            <button type="button" id="btn-batch-pdf-cancel-job" class="h-8 px-3 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-300 text-xs font-bold transition cursor-pointer active:scale-95">
              لغو
            </button>
          </div>
        ` : ''}
      </div>
    `;
    const cancelBtn = card.querySelector('#btn-batch-pdf-cancel-job');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        activeBatchPdfCancelRequested = true;
        cancelBtn.disabled = true;
        cancelBtn.textContent = 'در حال لغو...';
      });
    }
  }

  function renderBatchPdfValidationBlockedView(invalidList) {
    const overlay = ensureBatchPdfModalOverlay();
    const card = overlay.querySelector('#batch-pdf-modal-card');
    if (!card) return;
    card.innerHTML = `
      <div class="px-4 py-3 border-b border-rose-200/90 bg-rose-50/80 flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-2 h-2 rounded-full bg-rose-600 shrink-0"></span>
          <h3 class="text-xs sm:text-sm font-bold text-rose-950 truncate">برنامه‌های ناقص</h3>
        </div>
        <button type="button" id="btn-batch-pdf-close-x" class="w-7 h-7 rounded-lg bg-rose-100/80 hover:bg-rose-200/80 text-rose-700 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="بستن">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="p-3 space-y-2 overflow-y-auto flex-1 min-h-0">
        ${invalidList.map((entry) => `
          <div class="rounded-xl border border-rose-200/90 bg-rose-50/50 p-2.5 space-y-1">
            <div class="flex items-center justify-between gap-2">
              <strong class="text-xs font-bold text-slate-900 truncate">${sanitizeHtml(entry.name || 'دانش‌آموز بدون نام')}</strong>
              <button type="button" data-batch-fix-id="${sanitizeHtml(entry.id)}" class="px-2 py-0.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold transition cursor-pointer shrink-0 active:scale-95">اصلاح</button>
            </div>
            <ul class="text-[11px] text-rose-800 space-y-0.5 pr-3 list-disc">
              ${entry.errors.map((errMsg) => `<li>${sanitizeHtml(errMsg)}</li>`).join('')}
            </ul>
          </div>
        `).join('')}
      </div>
    `;
    card.querySelector('#btn-batch-pdf-close-x')?.addEventListener('click', () => closeBatchPdfModal());
    card.querySelectorAll('[data-batch-fix-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-batch-fix-id');
        if (!sid) return;
        closeBatchPdfModal();
        setStudentsBatchSelectMode(false, { clearSelection: true, skipRender: true });
        if (confirmDiscardUnsavedRenameIfNeeded(() => openStudentById(sid))) return;
        openStudentById(sid);
      });
    });
  }

  function triggerSinglePdfDownload(item) {
    if (!item || !item.file) return false;
    try {
      const url = URL.createObjectURL(item.file);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.fileName || item.file.name || 'study-plan.pdf';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch (e) {}
      }, 60000);
      return true;
    } catch (err) {
      console.error('[Batch PDF Download]', err);
      return false;
    }
  }

  async function downloadGeneratedBatchPdfsSeparately(items = activeBatchPdfResults, { statusButton = null } = {}) {
    if (!Array.isArray(items) || items.length === 0 || isBatchPdfDownloading) return 0;
    isBatchPdfDownloading = true;
    const origLabel = statusButton ? statusButton.textContent : '';
    if (statusButton) statusButton.disabled = true;
    let downloadedCount = 0;
    try {
      for (let i = 0; i < items.length; i++) {
        if (statusButton) {
          statusButton.textContent = `در حال دانلود ${toPersianDigits(i + 1)} از ${toPersianDigits(items.length)}...`;
        }
        if (triggerSinglePdfDownload(items[i])) {
          downloadedCount++;
        }
        if (i < items.length - 1) {
          await delayMs(BATCH_PDF_DOWNLOAD_STAGGER_MS);
        }
      }
      if (downloadedCount > 0) {
        showToast(
          downloadedCount === 1
            ? `فایل «${items[0].fileName}» دانلود شد.`
            : `${toPersianDigits(downloadedCount)} فایل PDF به‌صورت جداگانه دانلود شدند.`,
          'success'
        );
      } else {
        showToast('خطا در دانلود فایل‌های PDF.', 'error');
      }
      return downloadedCount;
    } finally {
      isBatchPdfDownloading = false;
      if (statusButton) {
        statusButton.disabled = false;
        statusButton.textContent = origLabel;
      }
    }
  }

  async function shareGeneratedBatchPdfs(items = activeBatchPdfResults, { fallbackToDownloadOnError = false } = {}) {
    if (!Array.isArray(items) || items.length === 0) return { ok: false, reason: 'empty' };
    const files = items.map((it) => it.file).filter(Boolean);
    if (!canSharePdfFiles(files)) {
      return { ok: false, reason: 'unsupported' };
    }
    try {
      // Pass ONLY files for maximum messaging-app compatibility (Telegram, WhatsApp, Eitaa, Bale)
      await navigator.share({ files });
      showToast('فایل‌های PDF برای ارسال تحویل داده شدند.', 'success');
      return { ok: true };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { ok: false, reason: 'aborted' };
      }
      console.warn('[Batch PDF Share]', err);
      if (fallbackToDownloadOnError) {
        showToast('اشتراک‌گذاری مستقیم انجام نشد؛ فایل‌ها به‌صورت جداگانه دانلود می‌شوند.', 'warning');
        await downloadGeneratedBatchPdfsSeparately(items);
      } else {
        showToast('اشتراک‌گذاری مستقیم این دسته در مرورگر انجام نشد.', 'warning');
      }
      return { ok: false, reason: 'error', error: err };
    }
  }

  function renderBatchPdfReadyView(results, { mode = 'batch' } = {}) {
    const overlay = ensureBatchPdfModalOverlay();
    const card = overlay.querySelector('#batch-pdf-modal-card');
    if (!card) return;
    const files = results.map((r) => r.file);
    const supportsNativeShare = canSharePdfFiles(files);
    const countFa = toPersianDigits(results.length);
    const isSingle = results.length === 1;
    const isSinglePrintExport = mode === 'single' && isSingle;
    const headerTitle = isSingle ? 'فایل PDF آماده شد' : `${countFa} فایل PDF آماده شد`;
    const primaryShareLabel = isSinglePrintExport
      ? 'ذخیره / چاپ / اشتراک‌گذاری PDF'
      : `اشتراک‌گذاری ${countFa} فایل PDF`;
    const primaryDownloadLabel = isSingle ? 'ذخیره فایل PDF' : `ذخیره ${countFa} فایل PDF`;

    card.innerHTML = `
      <div class="px-4 py-3 border-b border-emerald-200/90 bg-emerald-50/80 flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
          <h3 class="text-xs sm:text-sm font-bold text-emerald-950 truncate">${headerTitle}</h3>
        </div>
        <button type="button" id="btn-batch-pdf-close-x" class="w-7 h-7 rounded-lg bg-emerald-100/80 hover:bg-emerald-200/80 text-emerald-800 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="بستن">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="p-3 space-y-1.5 overflow-y-auto flex-1 min-h-0">
        ${results.map((item) => `
          <div class="batch-pdf-file-row rounded-xl border border-slate-200/90 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-slate-900 truncate" title="${sanitizeHtml(item.fileName)}">${sanitizeHtml(item.fileName)}</span>
            <span class="text-[10.5px] font-medium text-slate-500 shrink-0">${toPersianDigits(item.pageCount)} صفحه</span>
          </div>
        `).join('')}
      </div>
      <div class="p-3 border-t border-slate-200/90 bg-white shrink-0 space-y-2">
        ${supportsNativeShare ? `
          <button type="button" id="btn-batch-pdf-native-share" class="w-full h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs sm:text-[13px] font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer active:scale-[0.99]">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/></svg>
            <span>${primaryShareLabel}</span>
          </button>
          ${isSinglePrintExport ? `
            <button type="button" id="btn-batch-pdf-download-all" class="batch-pdf-secondary-btn w-full h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/90 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.99]">
              <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              <span>دانلود مستقیم فایل PDF</span>
            </button>
          ` : ''}
        ` : `
          <button type="button" id="btn-batch-pdf-download-all" class="w-full h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs sm:text-[13px] font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.99]">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
            <span>${primaryDownloadLabel}</span>
          </button>
        `}
      </div>
    `;

    card.querySelector('#btn-batch-pdf-close-x')?.addEventListener('click', () => closeBatchPdfModal());
    card.querySelector('#btn-batch-pdf-native-share')?.addEventListener('click', async () => {
      await shareGeneratedBatchPdfs(activeBatchPdfResults, { fallbackToDownloadOnError: true });
    });
    const downloadAllBtn = card.querySelector('#btn-batch-pdf-download-all');
    if (downloadAllBtn) {
      downloadAllBtn.addEventListener('click', async () => {
        await downloadGeneratedBatchPdfsSeparately(activeBatchPdfResults, { statusButton: downloadAllBtn });
      });
    }
  }

  async function collectAndValidateBatchPlans(orderedIds) {
    const selectedOrder = Array.isArray(orderedIds) ? orderedIds.filter(Boolean) : [];
    if (selectedOrder.length === 0) {
      return { ok: false, reason: 'empty', invalidList: [] };
    }

    const useLiveActiveStudent = Boolean(
      activeStudentId &&
      selectedOrder.includes(activeStudentId) &&
      !hasActiveStudentNameChanged() &&
      appState &&
      appState.student
    );

    if (useLiveActiveStudent && (saveStorageTimeout || pendingCloudSync)) {
      try { saveCurrentToLocalStorage(appState); } catch (e) {}
    }

    const idsToFetch = useLiveActiveStudent
      ? selectedOrder.filter((id) => id !== activeStudentId)
      : selectedOrder.slice();

    const fetchedById = new Map();
    const remoteNeededIds = [];
    for (const id of idsToFetch) {
      const pendingLocal = typeof getOfflinePendingStudent === 'function' ? getOfflinePendingStudent(id) : null;
      if (pendingLocal && pendingLocal.plan_data) {
        fetchedById.set(id, {
          id,
          counselor_id: pendingLocal.counselor_id || null,
          full_name: pendingLocal.originalName || '',
          plan_data: pendingLocal.plan_data,
        });
      } else {
        remoteNeededIds.push(id);
      }
    }

    if (remoteNeededIds.length > 0) {
      const formatMissingOfflineError = (missingIds) => {
        const cacheMap = new Map(studentsListCache.map((s) => [s.id, s]));
        const names = missingIds
          .map((id) => (cacheMap.get(id) && cacheMap.get(id).full_name) || '')
          .filter(Boolean);
        if (names.length === 0) {
          return 'اتصال اینترنت برقرار نیست و نسخه آفلاین برخی پرونده‌های انتخابی در دستگاه ذخیره نشده است.';
        }
        const preview = names.slice(0, 3).map((n) => `«${n}»`).join('، ');
        const extra = names.length > 3 ? ` و ${toPersianDigits(names.length - 3)} مورد دیگر` : '';
        return `اتصال اینترنت برقرار نیست و نسخه آفلاین پرونده ${preview}${extra} در دستگاه ذخیره نشده است.`;
      };

      const resolveMissingFromOfflineSnapshots = async () => {
        const stillMissing = [];
        for (const id of remoteNeededIds) {
          if (fetchedById.has(id)) continue;
          const snap = typeof getStudentSnapshotFromOfflineCacheAsync === 'function'
            ? await getStudentSnapshotFromOfflineCacheAsync(id)
            : (typeof getStudentSnapshotFromOfflineCache === 'function' ? getStudentSnapshotFromOfflineCache(id) : null);
          if (snap && snap.plan_data) {
            fetchedById.set(id, snap);
          } else {
            stillMissing.push(id);
          }
        }
        return stillMissing;
      };

      if (isEffectivelyOffline()) {
        const missingOffline = await resolveMissingFromOfflineSnapshots();
        if (missingOffline.length > 0 && isAppOffline()) {
          throw new Error(formatMissingOfflineError(missingOffline));
        }
      }

      const stillUnfetchedIds = remoteNeededIds.filter((id) => !fetchedById.has(id));
      if (stillUnfetchedIds.length > 0) {
        const sb = initSupabaseClient();
        if (!sb || !currentAuthSession || !currentAuthSession.user) {
          const missingOffline = await resolveMissingFromOfflineSnapshots();
          if (missingOffline.length > 0) {
            throw new Error('نشست کاربری فعال نیست؛ لطفاً مجدداً وارد شوید.');
          }
        } else {
          try {
            if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
              const refreshRes = await ensureFreshAuthSessionIfOnline();
              if (refreshRes && refreshRes.authExpired) {
                throw new Error('نشست کاربری منقضی شده است؛ لطفاً مجدداً وارد شوید.');
              }
            }
            const { data, error } = await withNetworkTimeout(
              sb
                .from('students')
                .select('id, counselor_id, full_name, weeks_passed, plan_data, updated_at, counselor:profiles(display_name)')
                .in('id', stillUnfetchedIds),
              15000
            );
            if (error) {
              throw error;
            }
            markServerReachable();
            (Array.isArray(data) ? data : []).forEach((row) => {
              if (row && row.id) {
                fetchedById.set(row.id, row);
                if (row.plan_data && typeof saveStudentSnapshotToOfflineCache === 'function') {
                  saveStudentSnapshotToOfflineCache(row);
                }
              }
            });
          } catch (fetchErr) {
            if (isNetworkOrOfflineError(fetchErr)) {
              markServerUnreachable();
              const missingOffline = await resolveMissingFromOfflineSnapshots();
              if (missingOffline.length > 0) {
                throw new Error(formatMissingOfflineError(missingOffline));
              }
            } else {
              throw new Error((fetchErr && fetchErr.message) || 'خطا در دریافت پرونده دانش‌آموزان از سرور.');
            }
          }
        }
      }
    }

    const cacheById = new Map(studentsListCache.map((s) => [s.id, s]));
    const resolvedItems = [];
    const invalidList = [];

    for (const id of selectedOrder) {
      const cachedMeta = cacheById.get(id) || null;
      const counselorLabel = (cachedMeta && cachedMeta.counselor && cachedMeta.counselor.display_name) || '';
      if (useLiveActiveStudent && id === activeStudentId) {
        const cleanState = normalizeState(appState);
        const val = validateState(cleanState);
        const displayName = getStudentFullName(cleanState.student) || (cachedMeta && cachedMeta.full_name) || 'دانش‌آموز بدون نام';
        if (!val.isValid) {
          invalidList.push({ id, name: displayName, errors: val.errors.slice() });
        } else {
          resolvedItems.push({
            id,
            name: displayName,
            state: cleanState,
            counselorLabel,
            warnings: Array.isArray(val.warnings) ? val.warnings : [],
          });
        }
        continue;
      }

      const row = fetchedById.get(id);
      if (!row || !row.plan_data) {
        const missingName = (cachedMeta && cachedMeta.full_name) || 'دانش‌آموز انتخابی';
        invalidList.push({
          id,
          name: missingName,
          errors: ['پرونده این دانش‌آموز در سرور یافت نشد (ممکن است حذف شده باشد).'],
        });
        continue;
      }

      const cleanState = normalizeState(row.plan_data);
      const val = validateState(cleanState);
      const displayName = getStudentFullName(cleanState.student) || row.full_name || (cachedMeta && cachedMeta.full_name) || 'دانش‌آموز بدون نام';
      const rowCounselorLabel = (row.counselor && row.counselor.display_name) || counselorLabel;
      if (!val.isValid) {
        invalidList.push({ id, name: displayName, errors: val.errors.slice() });
      } else {
        resolvedItems.push({
          id,
          name: displayName,
          state: cleanState,
          counselorLabel: rowCounselorLabel,
          warnings: Array.isArray(val.warnings) ? val.warnings : [],
        });
      }
    }

    batchInvalidStudentErrors.clear();
    if (invalidList.length > 0) {
      invalidList.forEach((entry) => {
        batchInvalidStudentErrors.set(entry.id, entry);
      });
      return { ok: false, reason: 'invalid', invalidList };
    }

    const fileNames = createUniquePdfFilenames(
      resolvedItems.map((item) => ({
        state: item.state,
        fallbackName: item.name,
        counselorLabel: item.counselorLabel,
      }))
    );
    const plans = resolvedItems.map((item, idx) => ({
      ...item,
      fileName: fileNames[idx],
    }));

    return { ok: true, plans, invalidList: [] };
  }

  async function executeBatchPdfGeneration(orderedIds) {
    if (isBatchPdfGenerating) return;
    if (document.body && document.body.classList.contains('is-printing')) return;
    if (isCreatingCloudStudent || isDeletingCloudStudent || isOpeningCloudStudent || isImportingJson || isResettingPlan) {
      showToast('لطفاً تا پایان عملیات فعلی صبر کنید.', 'warning');
      return;
    }

    const jobSeq = ++batchPdfJobSeq;
    const authSeq = authTransitionSeq;
    const authUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null;
    activeBatchPdfCancelRequested = false;
    activeBatchPdfResults = [];
    isBatchPdfGenerating = true;
    updateStudentsBatchSelectionUI();

    const isJobStillActive = () => Boolean(
      jobSeq === batchPdfJobSeq &&
      authTransitionSeq === authSeq &&
      !activeBatchPdfCancelRequested &&
      (!authUid || (currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === authUid))
    );

    const sharedCanvas = document.createElement('canvas');
    const captureCtx = { webkitWarmedUp: false };

    try {
      renderBatchPdfProgressView({
        title: 'در حال بررسی برنامه‌های انتخابی',
        subtitle: `دریافت و اعتبارسنجی ${toPersianDigits(orderedIds.length)} پرونده...`,
        percent: 4,
        currentIdx: 0,
        totalCount: orderedIds.length,
        canCancel: true,
      });

      const collected = await collectAndValidateBatchPlans(orderedIds);
      if (!isJobStillActive()) {
        closeBatchPdfModal({ force: true });
        if (activeBatchPdfCancelRequested) {
          showToast('عملیات ساخت PDF لغو شد.', 'info');
        }
        return;
      }

      if (!collected.ok) {
        isBatchPdfGenerating = false;
        updateStudentsBatchSelectionUI();
        renderStudentsModalList();
        if (collected.invalidList && collected.invalidList.length > 0) {
          renderBatchPdfValidationBlockedView(collected.invalidList);
        } else {
          closeBatchPdfModal({ force: true });
        }
        return;
      }

      // Clear any previous inline validation flags once batch passes validation
      renderStudentsModalList();

      const plans = collected.plans;
      const total = plans.length;
      const results = [];

      renderBatchPdfProgressView({
        title: 'در حال ساخت فایل‌های PDF',
        subtitle: 'آماده‌سازی فونت‌ها و استایل‌های چاپ...',
        percent: 8,
        currentIdx: 0,
        totalCount: total,
        canCancel: true,
      });
      await getPdfCaptureInlineCss();
      if (!isJobStillActive()) {
        closeBatchPdfModal({ force: true });
        if (activeBatchPdfCancelRequested) {
          showToast('عملیات ساخت PDF لغو شد.', 'info');
        }
        return;
      }

      for (let i = 0; i < total; i++) {
        if (!isJobStillActive()) break;
        const plan = plans[i];
        const basePct = 10 + (i / total) * 88;
        renderBatchPdfProgressView({
          title: 'در حال ساخت فایل‌های PDF',
          subtitle: `${plan.name} — آماده‌سازی صفحات...`,
          percent: basePct,
          currentIdx: i + 1,
          totalCount: total,
          canCancel: true,
        });
        await waitForNextAnimationFrame();

        const generated = await renderPlanStateToPdfFile(plan.state, plan.fileName, {
          sharedCanvas,
          captureCtx,
          shouldCancel: () => !isJobStillActive(),
          onPageRendered: (pageNum, pageTotal) => {
            if (!isJobStillActive()) return;
            const itemSpan = 88 / total;
            const subPct = basePct + (pageNum / Math.max(1, pageTotal)) * itemSpan;
            renderBatchPdfProgressView({
              title: 'در حال ساخت فایل‌های PDF',
              subtitle: `${plan.name} (صفحه ${toPersianDigits(pageNum)} از ${toPersianDigits(pageTotal)})`,
              percent: subPct,
              currentIdx: i + 1,
              totalCount: total,
              canCancel: true,
            });
          },
        });

        if (!isJobStillActive() || !generated) break;
        results.push({
          studentId: plan.id,
          studentName: plan.name,
          file: generated.file,
          fileName: generated.fileName,
          pageCount: generated.pageCount,
          sizeBytes: generated.sizeBytes,
        });
      }

      if (!isJobStillActive()) {
        closeBatchPdfModal({ force: true });
        if (activeBatchPdfCancelRequested) {
          showToast('عملیات ساخت PDF لغو شد.', 'info');
        }
        return;
      }

      activeBatchPdfResults = results;
      isBatchPdfGenerating = false;
      updateStudentsBatchSelectionUI();
      renderBatchPdfReadyView(results);
    } catch (err) {
      if (jobSeq === batchPdfJobSeq) {
        isBatchPdfGenerating = false;
        closeBatchPdfModal({ force: true });
        updateStudentsBatchSelectionUI();
        console.error('[Batch PDF Error]', err);
        showToast('خطا در ساخت فایل‌های PDF: ' + (err && err.message ? err.message : err), 'error', 4800);
      }
    } finally {
      try {
        sharedCanvas.width = 0;
        sharedCanvas.height = 0;
      } catch (e) {}
      if (jobSeq === batchPdfJobSeq && isBatchPdfGenerating) {
        isBatchPdfGenerating = false;
        updateStudentsBatchSelectionUI();
      }
    }
  }

  function startBatchPdfExportFromSelection() {
    if (!isStudentsBatchSelectMode || isBatchPdfGenerating) return;
    const orderedIds = studentsListCache
      .filter((item) => selectedBatchStudentIds.has(item.id))
      .map((item) => item.id);
    if (orderedIds.length === 0) {
      showToast('لطفاً حداقل یک دانش‌آموز را انتخاب کنید.', 'warning');
      return;
    }

    if (orderedIds.length >= BATCH_PDF_SOFT_LIMIT) {
      showConfirmModal({
        title: `ساخت ${toPersianDigits(orderedIds.length)} فایل PDF`,
        message: [
          'شما ',
          { strong: `${toPersianDigits(orderedIds.length)} برنامه` },
          ' را هم‌زمان انتخاب کرده‌اید. ساخت تعداد زیاد PDF روی گوشی ممکن است زمان بیشتری ببرد یا برخی پیام‌رسان‌ها محدودیت تعداد فایل داشته باشند.',
        ],
        subMessage: 'آیا مایل به ادامه ساخت همه فایل‌های انتخابی هستید؟',
        subMessageType: 'warning',
        confirmText: 'بله، ادامه و ساخت',
        cancelText: 'بازگشت و کاهش تعداد',
        type: 'warning',
        icon: '⚠️',
        onConfirm: () => {
          executeBatchPdfGeneration(orderedIds);
        },
      });
      return;
    }

    executeBatchPdfGeneration(orderedIds);
  }

  /** Exports the active study plan directly to a borderless A4 landscape PDF (used on iOS where Safari ignores @page landscape/zero-margin). */
  async function exportCurrentPlanAsPdf() {
    if (isBatchPdfGenerating) return null;
    if (document.body && document.body.classList.contains('is-printing')) return null;

    const cleanState = normalizeState(appState);
    const displayName = getStudentFullName(cleanState.student) || 'برنامه مطالعاتی';
    const [fileName] = createUniquePdfFilenames([{ state: cleanState, fallbackName: displayName }]);

    const jobSeq = ++batchPdfJobSeq;
    const authSeq = authTransitionSeq;
    const authUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null;
    activeBatchPdfCancelRequested = false;
    activeBatchPdfResults = [];
    isBatchPdfGenerating = true;
    updateStudentsBatchSelectionUI();

    const isJobStillActive = () => Boolean(
      jobSeq === batchPdfJobSeq &&
      authTransitionSeq === authSeq &&
      !activeBatchPdfCancelRequested &&
      (!authUid || (currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === authUid))
    );

    const sharedCanvas = document.createElement('canvas');
    const captureCtx = { webkitWarmedUp: false };

    try {
      renderBatchPdfProgressView({
        title: 'در حال ساخت فایل PDF',
        subtitle: 'آماده‌سازی فونت‌ها و استایل‌های چاپ...',
        percent: 10,
        currentIdx: 0,
        totalCount: 0,
        canCancel: true,
      });

      await getPdfCaptureInlineCss();
      if (!isJobStillActive()) {
        closeBatchPdfModal({ force: true });
        if (activeBatchPdfCancelRequested) {
          showToast('عملیات ساخت PDF لغو شد.', 'info');
        }
        return null;
      }

      renderBatchPdfProgressView({
        title: 'در حال ساخت فایل PDF',
        subtitle: `${displayName} — آماده‌سازی صفحات...`,
        percent: 18,
        currentIdx: 0,
        totalCount: 0,
        canCancel: true,
      });
      await waitForNextAnimationFrame();

      const generated = await renderPlanStateToPdfFile(cleanState, fileName, {
        sharedCanvas,
        captureCtx,
        shouldCancel: () => !isJobStillActive(),
        onPageRendered: (pageNum, pageTotal) => {
          if (!isJobStillActive()) return;
          const subPct = 18 + (pageNum / Math.max(1, pageTotal)) * 80;
          renderBatchPdfProgressView({
            title: 'در حال ساخت فایل PDF',
            subtitle: `${displayName} (صفحه ${toPersianDigits(pageNum)} از ${toPersianDigits(pageTotal)})`,
            percent: subPct,
            currentIdx: pageNum,
            totalCount: pageTotal,
            canCancel: true,
          });
        },
      });

      if (!isJobStillActive() || !generated) {
        closeBatchPdfModal({ force: true });
        if (activeBatchPdfCancelRequested) {
          showToast('عملیات ساخت PDF لغو شد.', 'info');
        }
        return null;
      }

      const result = {
        studentId: activeStudentId || null,
        studentName: displayName,
        file: generated.file,
        fileName: generated.fileName,
        pageCount: generated.pageCount,
        sizeBytes: generated.sizeBytes,
      };
      activeBatchPdfResults = [result];
      isBatchPdfGenerating = false;
      updateStudentsBatchSelectionUI();
      renderBatchPdfReadyView(activeBatchPdfResults, { mode: 'single' });
      return result;
    } catch (err) {
      if (jobSeq === batchPdfJobSeq) {
        isBatchPdfGenerating = false;
        closeBatchPdfModal({ force: true });
        updateStudentsBatchSelectionUI();
        console.error('[Single PDF Export Error]', err);
        showToast('خطا در ساخت فایل PDF: ' + (err && err.message ? err.message : err), 'error', 4800);
      }
      return null;
    } finally {
      try {
        sharedCanvas.width = 0;
        sharedCanvas.height = 0;
      } catch (e) {}
      if (jobSeq === batchPdfJobSeq && isBatchPdfGenerating) {
        isBatchPdfGenerating = false;
        updateStudentsBatchSelectionUI();
      }
    }
  }
