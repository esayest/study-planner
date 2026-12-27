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

  function formatPdfSizePersian(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '۰ کیلوبایت';
    if (n >= 1024 * 1024) {
      const mb = (n / (1024 * 1024)).toFixed(1).replace(/\.0$/, '');
      return `${toPersianDigits(mb)} مگابایت`;
    }
    const kb = Math.max(1, Math.round(n / 1024));
    return `${toPersianDigits(kb)} کیلوبایت`;
  }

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

  function updateStudentsBatchSelectionUI() {
    if (typeof document === 'undefined') return;
    const toggleBtn = document.getElementById('btn-toggle-students-batch-mode');
    const toggleLabel = document.getElementById('label-toggle-students-batch-mode');
    const toolbar = document.getElementById('students-batch-toolbar');
    const footer = document.getElementById('students-batch-footer');
    const selectAllBtn = document.getElementById('btn-students-batch-select-all');
    const clearBtn = document.getElementById('btn-students-batch-clear');
    const selectedLabel = document.getElementById('students-batch-selected-label');
    const limitHint = document.getElementById('students-batch-limit-hint');
    const exportBtn = document.getElementById('btn-students-batch-export');
    const exportLabel = document.getElementById('label-students-batch-export');

    const count = selectedBatchStudentIds.size;
    const visibleItems = getFilteredStudentsForModal();
    const allVisibleSelected = visibleItems.length > 0 && visibleItems.every((item) => selectedBatchStudentIds.has(item.id));

    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', isStudentsBatchSelectMode ? 'true' : 'false');
      toggleBtn.className = isStudentsBatchSelectMode
        ? 'h-8 px-2 sm:px-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-60 text-slate-950 border border-amber-500 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 shadow-2xs cursor-pointer active:scale-95 shrink-0 whitespace-nowrap'
        : 'h-8 px-2 sm:px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-amber-900 border border-amber-300/80 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 shadow-2xs cursor-pointer active:scale-95 shrink-0 whitespace-nowrap';
    }
    if (toggleLabel) {
      toggleLabel.textContent = isStudentsBatchSelectMode ? 'خروج از انتخاب' : 'ارسال PDF';
    }
    if (toolbar) toolbar.classList.toggle('hidden', !isStudentsBatchSelectMode);
    if (footer) footer.classList.toggle('hidden', !isStudentsBatchSelectMode);

    if (selectAllBtn) {
      selectAllBtn.disabled = visibleItems.length === 0 || isBatchPdfGenerating;
      selectAllBtn.textContent = allVisibleSelected ? 'لغو انتخاب لیست' : 'انتخاب همه';
    }
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', count === 0);
      clearBtn.disabled = isBatchPdfGenerating;
    }
    if (selectedLabel) {
      selectedLabel.textContent = `${toPersianDigits(count)} برنامه انتخاب شده`;
    }
    if (limitHint) {
      limitHint.classList.toggle('hidden', count < BATCH_PDF_SOFT_LIMIT);
    }
    if (exportBtn) {
      exportBtn.disabled = count === 0 || isBatchPdfGenerating;
    }
    if (exportLabel) {
      exportLabel.textContent = count > 0
        ? `ساخت و ارسال ${toPersianDigits(count)} فایل PDF`
        : 'ساخت و ارسال PDF';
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
    if (selectedBatchStudentIds.has(studentId)) {
      selectedBatchStudentIds.delete(studentId);
      batchInvalidStudentErrors.delete(studentId);
    } else {
      selectedBatchStudentIds.add(studentId);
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
    const allVisibleSelected = visibleItems.every((item) => selectedBatchStudentIds.has(item.id));
    if (allVisibleSelected) {
      visibleItems.forEach((item) => {
        selectedBatchStudentIds.delete(item.id);
        batchInvalidStudentErrors.delete(item.id);
      });
    } else {
      visibleItems.forEach((item) => {
        selectedBatchStudentIds.add(item.id);
      });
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
          <span class="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
          <h3 class="text-xs sm:text-sm font-bold text-slate-900 truncate">${sanitizeHtml(title || 'در حال آماده‌سازی فایل‌های PDF')}</h3>
        </div>
        ${counterText ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200/90 shrink-0">${counterText}</span>` : ''}
      </div>
      <div class="p-4 sm:p-5 space-y-4">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-bold text-slate-700 truncate">${sanitizeHtml(subtitle || 'لطفاً چند لحظه صبر کنید...')}</span>
            <span class="font-bold text-indigo-700 shrink-0">${toPersianDigits(clampedPct)}٪</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div class="h-full rounded-full bg-gradient-to-l from-amber-400 via-amber-500 to-indigo-600 transition-all duration-200" style="width: ${clampedPct}%"></div>
          </div>
          <p class="text-[11px] text-slate-500 leading-relaxed">
            صفحات هر برنامه با کیفیت چاپ استاندارد A4 رندر شده و به‌صورت فایل‌های PDF مجزا آماده ارسال می‌شوند.
          </p>
        </div>
        ${canCancel ? `
          <div class="flex justify-end pt-1">
            <button type="button" id="btn-batch-pdf-cancel-job" class="h-8 px-3.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-300 text-xs font-bold transition cursor-pointer active:scale-95">
              لغو عملیات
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
          <span class="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0"></span>
          <h3 class="text-xs sm:text-sm font-bold text-rose-950 truncate">برخی برنامه‌های انتخابی ناقص هستند</h3>
        </div>
        <button type="button" id="btn-batch-pdf-close-x" class="w-7 h-7 rounded-lg bg-rose-100/80 hover:bg-rose-200/80 text-rose-700 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="بستن">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="p-3.5 sm:p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
        <p class="text-xs text-slate-700 leading-relaxed">
          مطابق قوانین چاپ، پیش از ساخت PDF باید خطاهای زیر اصلاح شوند یا تیک پرونده‌های ناقص از انتخاب برداشته شود:
        </p>
        <div class="space-y-2">
          ${invalidList.map((entry) => `
            <div class="rounded-xl border border-rose-200/90 bg-rose-50/50 p-2.5 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <strong class="text-xs font-bold text-slate-900 truncate">${sanitizeHtml(entry.name || 'دانش‌آموز بدون نام')}</strong>
                <button type="button" data-batch-fix-id="${sanitizeHtml(entry.id)}" class="px-2 py-0.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold transition cursor-pointer shrink-0 active:scale-95">باز کردن و اصلاح</button>
              </div>
              <ul class="text-[11px] text-rose-800 space-y-0.5 pr-3 list-disc">
                ${entry.errors.map((errMsg) => `<li>${sanitizeHtml(errMsg)}</li>`).join('')}
              </ul>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="px-4 py-3 border-t border-slate-200/90 bg-slate-50/80 flex items-center justify-end gap-2 shrink-0">
        <button type="button" id="btn-batch-pdf-validation-back" class="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer active:scale-95">
          بازگشت به لیست انتخاب
        </button>
      </div>
    `;
    card.querySelector('#btn-batch-pdf-close-x')?.addEventListener('click', () => closeBatchPdfModal());
    card.querySelector('#btn-batch-pdf-validation-back')?.addEventListener('click', () => closeBatchPdfModal());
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
      }, 2500);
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

  async function shareGeneratedBatchPdfs(items = activeBatchPdfResults) {
    if (!Array.isArray(items) || items.length === 0) return { ok: false, reason: 'empty' };
    const files = items.map((it) => it.file).filter(Boolean);
    if (!canSharePdfFiles(files)) {
      return { ok: false, reason: 'unsupported' };
    }
    try {
      // Pass ONLY files for maximum messaging-app compatibility (Telegram, WhatsApp, Eitaa, Bale)
      await navigator.share({ files });
      showToast('فایل‌های PDF برای ارسال به پیام‌رسان تحویل داده شدند.', 'success');
      return { ok: true };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { ok: false, reason: 'aborted' };
      }
      console.warn('[Batch PDF Share]', err);
      showToast('اشتراک‌گذاری مستقیم این دسته در مرورگر انجام نشد؛ از دکمه «دانلود جداگانه فایل‌ها» استفاده کنید.', 'warning', 4800);
      return { ok: false, reason: 'error', error: err };
    }
  }

  function renderBatchPdfReadyView(results) {
    const overlay = ensureBatchPdfModalOverlay();
    const card = overlay.querySelector('#batch-pdf-modal-card');
    if (!card) return;
    const files = results.map((r) => r.file);
    const supportsNativeShare = canSharePdfFiles(files);
    const totalBytes = results.reduce((sum, r) => sum + (r.sizeBytes || 0), 0);
    const countFa = toPersianDigits(results.length);

    card.innerHTML = `
      <div class="px-4 py-3 border-b border-emerald-200/90 bg-emerald-50/80 flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
          <h3 class="text-xs sm:text-sm font-bold text-emerald-950 truncate">${countFa} فایل PDF آماده ارسال شد</h3>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-white text-emerald-800 border border-emerald-200/90">${formatPdfSizePersian(totalBytes)}</span>
          <button type="button" id="btn-batch-pdf-close-x" class="w-7 h-7 rounded-lg bg-emerald-100/80 hover:bg-emerald-200/80 text-emerald-800 flex items-center justify-center transition cursor-pointer" aria-label="بستن">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-3.5 sm:p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
        <p class="text-[11.5px] text-slate-600 leading-relaxed">
          ${supportsNativeShare
            ? 'برای ارسال هم‌زمان تمام فایل‌ها در تلگرام، ایتا، بله، واتساپ یا سایر پیام‌رسان‌ها، دکمه اشتراک‌گذاری زیر را بزنید.'
            : 'در این مرورگر اشتراک‌گذاری مستقیم فایل پشتیبانی نمی‌شود؛ با زدن دکمه زیر، فایل‌ها به‌صورت جداگانه در پوشه Downloads ذخیره می‌شوند تا یکجا به پیام‌رسان ارسال کنید.'}
        </p>
        <div class="space-y-1.5">
          ${results.map((item, idx) => `
            <div class="batch-pdf-file-row rounded-xl border border-slate-200/90 bg-slate-50/70 px-2.5 py-2 flex items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-bold text-slate-900 truncate" title="${sanitizeHtml(item.fileName)}">${sanitizeHtml(item.fileName)}</div>
                <div class="text-[10px] text-slate-500 mt-0.5">${toPersianDigits(item.pageCount)} صفحه • ${formatPdfSizePersian(item.sizeBytes)}</div>
              </div>
              <button type="button" data-batch-download-idx="${idx}" class="h-7 px-2.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-slate-200 hover:border-indigo-300 text-[10.5px] font-bold transition cursor-pointer shrink-0 active:scale-95" title="دانلود این فایل PDF">دانلود</button>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="px-3.5 sm:px-4 py-3 border-t border-slate-200/90 bg-white space-y-2 shrink-0">
        ${supportsNativeShare ? `
          <button type="button" id="btn-batch-pdf-native-share" class="w-full h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs sm:text-[13px] font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer active:scale-[0.99]">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/></svg>
            <span>اشتراک‌گذاری ${countFa} فایل PDF در پیام‌رسان</span>
          </button>
          <div class="flex items-center gap-2">
            <button type="button" id="btn-batch-pdf-download-all" class="flex-1 h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold transition cursor-pointer active:scale-95">
              دانلود جداگانه فایل‌ها
            </button>
            <button type="button" id="btn-batch-pdf-done" class="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold transition cursor-pointer shrink-0 active:scale-95">
              بستن
            </button>
          </div>
        ` : `
          <div class="flex items-center gap-2">
            <button type="button" id="btn-batch-pdf-download-all" class="flex-1 h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.99]">
              <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              <span>دانلود جداگانه ${countFa} فایل PDF</span>
            </button>
            <button type="button" id="btn-batch-pdf-done" class="h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold transition cursor-pointer shrink-0 active:scale-95">
              بستن
            </button>
          </div>
        `}
      </div>
    `;

    card.querySelector('#btn-batch-pdf-close-x')?.addEventListener('click', () => closeBatchPdfModal());
    card.querySelector('#btn-batch-pdf-done')?.addEventListener('click', () => closeBatchPdfModal());
    card.querySelector('#btn-batch-pdf-native-share')?.addEventListener('click', async () => {
      await shareGeneratedBatchPdfs(activeBatchPdfResults);
    });
    const downloadAllBtn = card.querySelector('#btn-batch-pdf-download-all');
    if (downloadAllBtn) {
      downloadAllBtn.addEventListener('click', async () => {
        await downloadGeneratedBatchPdfsSeparately(activeBatchPdfResults, { statusButton: downloadAllBtn });
      });
    }
    card.querySelectorAll('[data-batch-download-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-batch-download-idx'));
        const item = activeBatchPdfResults[idx];
        if (item && triggerSinglePdfDownload(item)) {
          showToast(`فایل «${item.fileName}» دانلود شد.`, 'success');
        }
      });
    });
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
    if (idsToFetch.length > 0) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('اتصال اینترنت برقرار نیست؛ برای دریافت پرونده سایر دانش‌آموزان باید آنلاین باشید.');
      }
      const sb = initSupabaseClient();
      if (!sb || !currentAuthSession || !currentAuthSession.user) {
        throw new Error('نشست کاربری فعال نیست؛ لطفاً مجدداً وارد شوید.');
      }
      const { data, error } = await sb
        .from('students')
        .select('id, counselor_id, full_name, weeks_passed, plan_data, counselor:profiles(display_name)')
        .in('id', idsToFetch);
      if (error) {
        throw new Error(error.message || 'خطا در دریافت پرونده دانش‌آموزان از سرور.');
      }
      (Array.isArray(data) ? data : []).forEach((row) => {
        if (row && row.id) fetchedById.set(row.id, row);
      });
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
