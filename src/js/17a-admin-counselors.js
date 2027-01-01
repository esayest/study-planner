  async function callManageCounselors(bodyPayload) {
    if (isAppOffline()) {
      throw new Error('اتصال اینترنت برقرار نیست؛ مدیریت مشاوران نیازمند اتصال آنلاین است.');
    }
    const sb = initSupabaseClient();
    if (!sb || !currentAuthSession) throw new Error('نشست کاربری فعال نیست.');
    if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
      const refreshed = await ensureFreshAuthSessionIfOnline();
      if (!refreshed || !refreshed.ok) {
        if (refreshed && refreshed.authExpired) {
          throw new Error('نشست کاربری منقضی شده است؛ لطفاً مجدداً وارد شوید.');
        }
        throw new Error('اتصال به سرور برقرار نیست. لطفاً اتصال اینترنت خود را بررسی کنید.');
      }
    }
    const { data: sessionRes, error: sessionErr } = await sb.auth.getSession();
    const token = (sessionRes && sessionRes.session && sessionRes.session.access_token) || (currentAuthSession && currentAuthSession.access_token);
    if ((sessionErr && !token) || !token) {
      throw new Error('نشست کاربری منقضی شده است؛ لطفاً مجدداً وارد شوید.');
    }
    try {
      const res = await withNetworkTimeout(
        fetch(`${SUPABASE_URL}/functions/v1/manage-counselors`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_PUBLISHABLE_KEY,
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify(bodyPayload),
        }),
        15000
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      return json;
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        throw new Error('اتصال اینترنت برقرار نیست یا سرور در دسترس نیست. لطفاً اتصال اینترنت خود را بررسی کنید.');
      }
      throw err;
    }
  }

  function setAdminCreatePanelOpen(open, { skipFocus = false } = {}) {
    isAdminCreatePanelOpen = Boolean(open);
    const panel = document.getElementById('admin-create-counselor-panel');
    const toggleBtn = document.getElementById('btn-toggle-create-counselor');
    const labelEl = document.getElementById('label-toggle-create-counselor');

    if (panel) {
      panel.classList.toggle('hidden', !isAdminCreatePanelOpen);
    }
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', isAdminCreatePanelOpen ? 'true' : 'false');
      toggleBtn.className = isAdminCreatePanelOpen
        ? 'h-8 px-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer active:scale-95 shrink-0'
        : 'h-8 px-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 shadow-2xs cursor-pointer active:scale-95 shrink-0';
    }
    if (labelEl) {
      labelEl.textContent = isAdminCreatePanelOpen ? 'بستن فرم' : '+ مشاور جدید';
    }
    if (isAdminCreatePanelOpen && !skipFocus) {
      setTimeout(() => {
        document.getElementById('new-counselor-username')?.focus();
      }, 40);
    }
  }

  const counselorSearchMetaCache = new WeakMap();

  function getCounselorSearchHaystack(c) {
    const sig = `${c.username || ''}\0${c.role || ''}`;
    const cached = counselorSearchMetaCache.get(c);
    if (cached && cached.sig === sig) {
      return cached.haystack;
    }
    const roleText = c.role === 'admin' ? 'مدیر' : 'مشاور';
    const haystack = normalizePersianText([c.username, roleText].filter(Boolean).join(' ')).toLowerCase();
    counselorSearchMetaCache.set(c, { sig, haystack });
    return haystack;
  }

  function renderAdminCounselorsList() {
    const listEl = document.getElementById('admin-counselors-list');
    if (!listEl) return;

    const searchInput = document.getElementById('admin-counselors-search-input');
    const clearSearchBtn = document.getElementById('btn-clear-admin-search');
    const countBadge = document.getElementById('admin-counselors-count-badge');
    const rawQ = searchInput ? searchInput.value : '';
    const q = normalizePersianText(rawQ).toLowerCase();

    if (clearSearchBtn) {
      clearSearchBtn.classList.toggle('hidden', !rawQ);
    }

    const setListHtmlIfChanged = (html) => {
      if (listEl._lastRenderedHtml !== html || (listEl.childNodes ? listEl.childNodes.length === 0 : !listEl.innerHTML)) {
        listEl.innerHTML = html;
        listEl._lastRenderedHtml = html;
      }
    };

    if (adminCounselorsError && adminCounselorsCache.length === 0 && !isAdminCounselorsLoading) {
      if (countBadge) countBadge.classList.add('hidden');
      setListHtmlIfChanged(`
        <div class="text-center py-6 px-3 bg-white rounded-xl border border-rose-200 text-xs text-rose-600">
          خطا: ${sanitizeHtml(adminCounselorsError)}
        </div>
      `);
      return;
    }

    if (isAdminCounselorsLoading && adminCounselorsCache.length === 0) {
      if (countBadge) countBadge.classList.add('hidden');
      setListHtmlIfChanged(Array.from({ length: 3 }).map(() => `
        <div class="rounded-xl border border-slate-200 bg-white px-3 py-2.5 animate-pulse flex items-center justify-between gap-2">
          <div class="space-y-1.5 flex-1">
            <div class="h-3 bg-slate-200 rounded w-1/3"></div>
            <div class="h-2.5 bg-slate-100 rounded w-1/4"></div>
          </div>
          <div class="h-7 w-24 bg-slate-100 rounded-lg shrink-0"></div>
        </div>
      `).join(''));
      return;
    }

    const filtered = adminCounselorsCache.filter(c => {
      if (!q) return true;
      return getCounselorSearchHaystack(c).includes(q);
    });

    if (countBadge) {
      countBadge.textContent = q
        ? `${toPersianDigits(filtered.length)}/${toPersianDigits(adminCounselorsCache.length)}`
        : toPersianDigits(adminCounselorsCache.length);
      countBadge.classList.remove('hidden');
    }

    if (filtered.length === 0) {
      setListHtmlIfChanged(adminCounselorsCache.length === 0
        ? '<div class="text-center py-6 text-xs text-slate-500">مشاوری ثبت نشده است.</div>'
        : `
          <div class="text-center py-6 px-3 bg-white rounded-xl border border-dashed border-slate-300 space-y-2">
            <p class="text-xs text-slate-500">مشاوری یافت نشد.</p>
            <button type="button" id="btn-reset-admin-search" class="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-[11px] font-bold transition cursor-pointer">
              نمایش همه
            </button>
          </div>
        `);
      return;
    }

    setListHtmlIfChanged(filtered.map(c => {
      const isSelf = currentUserProfile && currentUserProfile.username === c.username;
      const isAdminRole = c.role === 'admin';
      const isActiveStatus = c.status === 'active';

      const cardClasses = isSelf
        ? 'border-purple-300 bg-purple-50/30'
        : 'border-slate-200/90 bg-white hover:border-purple-300';

      const roleBadge = isAdminRole
        ? '<span class="text-[9.5px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-bold shrink-0">مدیر</span>'
        : '<span class="text-[9.5px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200/70 font-bold shrink-0">مشاور</span>';

      const statusText = isActiveStatus ? 'فعال' : 'در انتظار';
      const statusDot = isActiveStatus ? 'bg-emerald-500' : 'bg-amber-400';

      return `
        <div class="rounded-xl border ${cardClasses} px-2.5 py-2 transition flex items-center justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-xs sm:text-[13px] font-mono font-normal text-slate-800 truncate" dir="ltr">@${sanitizeHtml(c.username)}</span>
              ${roleBadge}
            </div>
            <div class="flex items-center gap-2 text-[10px] text-slate-500 mt-0.5">
              <span class="inline-flex items-center gap-1">
                <span class="w-1.5 h-1.5 rounded-full ${statusDot}"></span>
                <span>${statusText}</span>
              </span>
              <span>•</span>
              <span>${toPersianDigits(c.student_count || 0)} دانش‌آموز</span>
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" data-admin-action="reset-pass" data-username="${sanitizeHtml(c.username)}" class="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 font-bold text-[11px] cursor-pointer transition active:scale-95">تغییر رمز</button>
            ${isSelf ? '' : `<button type="button" data-admin-action="delete-user" data-username="${sanitizeHtml(c.username)}" class="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 font-bold text-[11px] cursor-pointer transition active:scale-95">حذف</button>`}
          </div>
        </div>
      `;
    }).join(''));
  }

  async function refreshAdminCounselorsList() {
    const listEl = document.getElementById('admin-counselors-list');
    if (!listEl || !currentAuthSession || !currentAuthSession.user) return;

    const fetchSeq = ++adminCounselorsFetchSeq;
    const authUid = currentAuthSession.user.id;
    const isCurrentFetchValid = () => Boolean(
      fetchSeq === adminCounselorsFetchSeq &&
      currentAuthSession &&
      currentAuthSession.user &&
      currentAuthSession.user.id === authUid
    );

    const refreshBtn = document.getElementById('btn-refresh-counselors');
    const refreshIcon = refreshBtn ? refreshBtn.querySelector('svg') : null;
    isAdminCounselorsLoading = true;
    adminCounselorsError = '';
    if (refreshBtn) refreshBtn.disabled = true;
    if (refreshIcon) refreshIcon.classList.add('animate-spin');
    if (adminCounselorsCache.length === 0) {
      renderAdminCounselorsList();
    }

    try {
      const { counselors = [] } = await callManageCounselors({ action: 'list' });
      if (!isCurrentFetchValid()) return;
      adminCounselorsCache = Array.isArray(counselors) ? counselors : [];
    } catch (err) {
      if (!isCurrentFetchValid()) return;
      adminCounselorsError = err && err.message ? String(err.message) : String(err);
      if (adminCounselorsCache.length > 0) {
        showToast('خطا در به‌روزرسانی لیست مشاوران: ' + adminCounselorsError, 'error');
      }
    } finally {
      if (fetchSeq === adminCounselorsFetchSeq) {
        isAdminCounselorsLoading = false;
        if (refreshBtn) refreshBtn.disabled = false;
        if (refreshIcon) refreshIcon.classList.remove('animate-spin');
        if (currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === authUid) {
          renderAdminCounselorsList();
        }
      }
    }
  }

  function openAdminCounselorsModal() {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') return;
    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    const modal = document.getElementById('admin-counselors-modal');
    if (!modal) return;
    const searchInput = document.getElementById('admin-counselors-search-input');
    if (searchInput) searchInput.value = '';
    setAdminCreatePanelOpen(false, { skipFocus: true });
    modal.classList.remove('hidden');
    renderAdminCounselorsList();
    refreshAdminCounselorsList();
  }

  function closeAdminCounselorsModal() {
    const modal = document.getElementById('admin-counselors-modal');
    if (modal) modal.classList.add('hidden');
    setAdminCreatePanelOpen(false, { skipFocus: true });
  }

  function confirmDiscardUnsavedRenameIfNeeded(onProceed) {
    if (!(activeStudentId && hasActiveStudentNameChanged())) return false;
    const liveName = appState && appState.student ? getStudentFullName(appState.student).trim() : '';
    showConfirmModal({
      title: 'تغییر نام ذخیره‌نشده',
      message: [
        'نام دانش‌آموز به ',
        { strong: `«${liveName || 'دانش‌آموز بدون نام'}»` },
        ' تغییر کرده و هنوز به‌عنوان دانش‌آموز جدید در سایت ذخیره نشده است. اگر بدون ذخیره ادامه دهید، این تغییر نام کنار گذاشته می‌شود.',
      ],
      subMessage: 'پرونده اصلی در سرور بدون تغییر باقی می‌ماند.',
      subMessageType: 'warning',
      confirmText: 'ادامه بدون ذخیره',
      cancelText: 'انصراف',
      type: 'warning',
      icon: '⚠️',
      onConfirm: () => {
        if (typeof onProceed === 'function') onProceed();
      },
    });
    return true;
  }

  function saveCurrentPlanAsStudent() {
    if (isCreatingCloudStudent || isDeletingCloudStudent) return;
    if (isAppOffline()) {
      cancelPendingSave();
      saveCurrentToLocalStorage(appState);
      if (activeStudentId && !hasActiveStudentNameChanged()) {
        const clean = normalizeState(appState);
        stashStudentToOfflinePendingQueue({
          id: activeStudentId,
          counselorId: activeStudentCounselorId,
          originalName: activeStudentOriginalName,
          baseUpdatedAt: activeStudentUpdatedAt,
          planData: clean,
          isNewLocal: isOfflineLocalStudentId(activeStudentId),
        });
        setCloudDirtyFlag(true);
        updateActiveStudentBarUI();
        renderStudentsModalList();
        closeStudentsModal();
        showToast('تغییرات به‌صورت آفلاین در دستگاه ذخیره شد و پس از اتصال به سرور ارسال می‌شود.', 'success');
        return;
      }
      const liveName = appState && appState.student ? getStudentFullName(appState.student).trim() : '';
      if (!liveName) {
        showToast('لطفاً ابتدا نام و نام خانوادگی دانش‌آموز را وارد کنید.', 'warning');
        return;
      }
      const dupStudent = findDuplicateStudentByName(liveName, {
        excludeStudentId: activeStudentId,
        counselorId: currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : undefined,
      });
      if (dupStudent) {
        showConfirmModal({
          title: 'ذخیره آفلاین با نام تکراری',
          message: ['دانش‌آموزی با نام ', { strong: `«${liveName}»` }, ' از قبل در لیست شما وجود دارد. آیا نسخه آفلاین فعلی جایگزین پرونده او شود؟'],
          subMessage: 'تغییرات روی همین دستگاه ذخیره می‌شود و پس از اتصال به اینترنت با سرور همگام‌سازی خواهد شد.',
          subMessageType: 'warning',
          confirmText: 'بله، ذخیره آفلاین',
          cancelText: 'انصراف',
          type: 'warning',
          icon: '⚠️',
          onConfirm: async () => {
            await createNewCloudStudent({ fromCurrentState: true });
          },
        });
        return;
      }
      createNewCloudStudent({ fromCurrentState: true });
      return;
    }
    if (activeStudentId && !hasActiveStudentNameChanged()) {
      if (lastSyncedEditVersion >= localEditVersion) {
        localEditVersion++;
      }
      setCloudDirtyFlag(true);
      flushCloudSync({ silent: false }).then((res) => {
        if (res && res.ok) closeStudentsModal();
      });
      return;
    }
    const liveName = appState && appState.student ? getStudentFullName(appState.student).trim() : '';
    if (!liveName) {
      showToast('لطفاً ابتدا نام و نام خانوادگی دانش‌آموز را وارد کنید.', 'warning');
      return;
    }
    const dupStudent = findDuplicateStudentByName(liveName, {
      excludeStudentId: activeStudentId,
      counselorId: currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : undefined,
    });
    if (dupStudent) {
      showConfirmModal({
        title: 'ذخیره با نام تکراری',
        message: ['دانش‌آموزی با نام ', { strong: `«${liveName}»` }, ' از قبل در لیست شما وجود دارد. آیا برنامه فعلی جایگزین برنامه او شود؟'],
        subMessage: (activeStudentId && hasActiveStudentNameChanged())
          ? 'پرونده اصلی که باز کرده بودید بدون تغییر باقی می‌ماند.'
          : 'اطلاعات قبلی این دانش‌آموز در سایت با برنامه فعلی جایگزین خواهد شد.',
        subMessageType: 'warning',
        confirmText: 'جایگزینی برنامه',
        cancelText: 'انصراف',
        type: 'warning',
        icon: '⚠️',
        onConfirm: async () => {
          await createNewCloudStudent({ fromCurrentState: true });
        },
      });
      return;
    }
    createNewCloudStudent({ fromCurrentState: true });
  }

  function bindCloudAndModalEvents() {
    if (bindCloudAndModalEvents._bound) return;
    bindCloudAndModalEvents._bound = true;

    document.getElementById('btn-switch-student')?.addEventListener('click', openStudentsModal);
    document.getElementById('btn-close-students-modal')?.addEventListener('click', closeStudentsModal);
    document.getElementById('btn-students-modal-cancel-copy')?.addEventListener('click', () => {
      resetPlannerCopying();
      if (typeof updateStudentsModalCopyBanner === 'function') {
        updateStudentsModalCopyBanner();
      }
    });
    document.getElementById('btn-refresh-students')?.addEventListener('click', () => fetchStudentsList(null, { manual: true }));
    document.getElementById('btn-create-new-student')?.addEventListener('click', () => {
      if (confirmDiscardUnsavedRenameIfNeeded(() => createNewCloudStudent({ fromCurrentState: false }))) return;
      createNewCloudStudent({ fromCurrentState: false });
    });
    document.getElementById('btn-save-current-as-student')?.addEventListener('click', () => saveCurrentPlanAsStudent());
    document.getElementById('btn-save-student-cloud')?.addEventListener('click', () => saveCurrentPlanAsStudent());
    document.getElementById('btn-toggle-students-batch-mode')?.addEventListener('click', () => {
      if (typeof setStudentsBatchSelectMode === 'function') {
        setStudentsBatchSelectMode(!isStudentsBatchSelectMode, { clearSelection: true });
      }
    });
    document.getElementById('btn-students-batch-select-all')?.addEventListener('click', () => {
      if (typeof toggleSelectAllVisibleBatchStudents === 'function') {
        toggleSelectAllVisibleBatchStudents();
      }
    });
    document.getElementById('btn-students-batch-export')?.addEventListener('click', () => {
      if (typeof startBatchPdfExportFromSelection === 'function') {
        startBatchPdfExportFromSelection();
      }
    });
    document.getElementById('btn-students-batch-cancel')?.addEventListener('click', () => {
      if (typeof setStudentsBatchSelectMode === 'function') {
        setStudentsBatchSelectMode(false, { clearSelection: true });
      }
    });
    let studentsSearchRaf = null;
    document.getElementById('students-search-input')?.addEventListener('input', () => {
      if (typeof requestAnimationFrame === 'function') {
        if (studentsSearchRaf !== null) return;
        studentsSearchRaf = requestAnimationFrame(() => {
          studentsSearchRaf = null;
          renderStudentsModalList();
        });
      } else {
        renderStudentsModalList();
      }
    });
    document.getElementById('btn-clear-students-search')?.addEventListener('click', () => {
      const searchInput = document.getElementById('students-search-input');
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      renderStudentsModalList();
    });
    document.getElementById('students-counselor-filter')?.addEventListener('change', renderStudentsModalList);
    document.getElementById('students-manager-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'students-manager-modal') closeStudentsModal();
    });
    document.getElementById('students-modal-list')?.addEventListener('click', (e) => {
      const resetBtn = e.target && typeof e.target.closest === 'function' ? e.target.closest('#btn-reset-students-filters') : null;
      if (resetBtn) {
        const searchInput = document.getElementById('students-search-input');
        const filterSelect = document.getElementById('students-counselor-filter');
        if (searchInput) searchInput.value = '';
        if (filterSelect) filterSelect.value = '';
        renderStudentsModalList();
        return;
      }
      const btn = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-student-action]') : null;
      if (btn) {
        const action = btn.getAttribute('data-student-action');
        const sid = btn.getAttribute('data-student-id');
        if (action === 'open' || action === 'fix-invalid') {
          if (action === 'fix-invalid' && typeof setStudentsBatchSelectMode === 'function') {
            setStudentsBatchSelectMode(false, { clearSelection: true, skipRender: true });
          }
          if (confirmDiscardUnsavedRenameIfNeeded(() => openStudentById(sid))) return;
          openStudentById(sid);
        } else if (action === 'delete') deleteCloudStudent(sid);
        return;
      }
      const batchRow = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-student-batch-row]') : null;
      if (batchRow && typeof toggleBatchStudentSelection === 'function') {
        toggleBatchStudentSelection(batchRow.getAttribute('data-student-batch-row'));
      }
    });
    document.getElementById('students-modal-list')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const batchRow = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-student-batch-row]') : null;
      if (!batchRow || (e.target && e.target.closest && e.target.closest('button'))) return;
      e.preventDefault();
      if (typeof toggleBatchStudentSelection === 'function') {
        toggleBatchStudentSelection(batchRow.getAttribute('data-student-batch-row'));
      }
    });

    document.getElementById('btn-admin-counselors')?.addEventListener('click', openAdminCounselorsModal);
    document.getElementById('btn-close-admin-modal')?.addEventListener('click', closeAdminCounselorsModal);
    document.getElementById('btn-toggle-create-counselor')?.addEventListener('click', () => {
      setAdminCreatePanelOpen(!isAdminCreatePanelOpen);
    });
    document.getElementById('btn-refresh-counselors')?.addEventListener('click', () => refreshAdminCounselorsList());
    let adminSearchRaf = null;
    document.getElementById('admin-counselors-search-input')?.addEventListener('input', () => {
      if (typeof requestAnimationFrame === 'function') {
        if (adminSearchRaf !== null) return;
        adminSearchRaf = requestAnimationFrame(() => {
          adminSearchRaf = null;
          renderAdminCounselorsList();
        });
      } else {
        renderAdminCounselorsList();
      }
    });
    document.getElementById('btn-clear-admin-search')?.addEventListener('click', () => {
      const searchInput = document.getElementById('admin-counselors-search-input');
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      renderAdminCounselorsList();
    });
    document.getElementById('btn-toggle-new-counselor-pass')?.addEventListener('click', (e) => {
      const passInput = document.getElementById('new-counselor-password');
      if (!passInput) return;
      const isPass = passInput.type === 'password';
      passInput.type = isPass ? 'text' : 'password';
      const btn = e.currentTarget;
      btn.querySelector('.icon-eye-show')?.classList.toggle('hidden', isPass);
      btn.querySelector('.icon-eye-hide')?.classList.toggle('hidden', !isPass);
    });
    document.getElementById('admin-counselors-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'admin-counselors-modal') closeAdminCounselorsModal();
    });

    function showAdminPasswordResetModal(username) {
      document.querySelectorAll('#admin-reset-pass-modal-overlay').forEach((el) => {
        if (typeof el._closeModal === 'function') el._closeModal(true);
        else el.remove();
      });

      const overlay = document.createElement('div');
      overlay.id = 'admin-reset-pass-modal-overlay';
      overlay.className = 'no-print fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-[95] p-4';
      overlay.innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xs sm:max-w-sm w-full p-4 text-right space-y-3.5 animate-scale-up" dir="rtl">
          <div class="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
              <h3 class="text-xs font-bold text-slate-900 truncate">تغییر رمز <span id="reset-pass-username" class="font-mono font-normal text-purple-700" dir="ltr"></span></h3>
            </div>
            <button type="button" id="btn-reset-pass-close" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="بستن">&times;</button>
          </div>
          <form id="admin-reset-pass-form" class="space-y-3">
            <div>
              <label for="admin-reset-pass-input" class="block text-[11px] font-bold text-slate-700 mb-1">رمز عبور جدید (حداقل ۶ کاراکتر):</label>
              <div class="relative">
                <input type="password" id="admin-reset-pass-input" required minlength="6" autocomplete="new-password" dir="ltr" placeholder="حداقل ۶ کاراکتر" class="w-full h-9 pl-3 pr-9 rounded-xl border border-slate-300 text-xs text-left placeholder:text-right focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 focus:outline-none">
                <button type="button" id="btn-reset-pass-toggle" class="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer" title="نمایش/مخفی‌سازی رمز">
                  <svg class="icon-eye-show w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                  <svg class="icon-eye-hide w-4 h-4 hidden" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"/></svg>
                </button>
              </div>
              <p id="admin-reset-pass-err" class="hidden text-[11px] font-semibold text-rose-600 mt-1"></p>
            </div>
            <div class="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-200">
              <button type="button" id="btn-reset-pass-cancel" class="h-8 px-3 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer">انصراف</button>
              <button type="submit" id="btn-reset-pass-submit" class="h-8 px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition cursor-pointer">ذخیره رمز</button>
            </div>
          </form>
        </div>
      `;

      const userCode = overlay.querySelector('#reset-pass-username');
      if (userCode) userCode.textContent = '@' + username;
      document.body.appendChild(overlay);

      const inputEl = overlay.querySelector('#admin-reset-pass-input');
      const errEl = overlay.querySelector('#admin-reset-pass-err');
      const submitBtn = overlay.querySelector('#btn-reset-pass-submit');
      const cancelBtn = overlay.querySelector('#btn-reset-pass-cancel');
      const closeXBtn = overlay.querySelector('#btn-reset-pass-close');
      const toggleBtn = overlay.querySelector('#btn-reset-pass-toggle');
      const formEl = overlay.querySelector('#admin-reset-pass-form');

      let isSubmitting = false;
      let isClosed = false;
      const closeModal = (force = false) => {
        if (isClosed) return;
        if (isSubmitting && !force) return;
        isClosed = true;
        document.removeEventListener('keydown', onKeyDown);
        overlay._closeModal = null;
        overlay.remove();
      };
      overlay._closeModal = closeModal;
      const onKeyDown = (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          closeModal();
        }
      };
      document.addEventListener('keydown', onKeyDown);

      closeXBtn?.addEventListener('click', () => closeModal());
      cancelBtn?.addEventListener('click', () => closeModal());
      overlay.addEventListener('click', (ev) => {
        if (ev.target === overlay) closeModal();
      });
      toggleBtn?.addEventListener('click', () => {
        if (!inputEl) return;
        const isPass = inputEl.type === 'password';
        inputEl.type = isPass ? 'text' : 'password';
        toggleBtn.querySelector('.icon-eye-show')?.classList.toggle('hidden', isPass);
        toggleBtn.querySelector('.icon-eye-hide')?.classList.toggle('hidden', !isPass);
      });
      formEl?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (isSubmitting) return;
        const newPass = inputEl ? inputEl.value : '';
        if (newPass.length < 6) {
          if (errEl) {
            errEl.textContent = 'رمز عبور باید حداقل ۶ کاراکتر باشد.';
            errEl.classList.remove('hidden');
          }
          inputEl?.focus();
          return;
        }
        if (errEl) errEl.classList.add('hidden');
        isSubmitting = true;
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'در حال ثبت...';
        }
        try {
          await callManageCounselors({ action: 'reset_password', username, new_password: newPass });
          isSubmitting = false;
          closeModal();
          showToast(`رمز عبور ${username} با موفقیت تغییر یافت.`, 'success');
          refreshAdminCounselorsList();
        } catch (err) {
          isSubmitting = false;
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'ذخیره رمز';
          }
          if (errEl) {
            errEl.textContent = 'خطا در تغییر رمز عبور: ' + (err.message || err);
            errEl.classList.remove('hidden');
          }
        }
      });

      setTimeout(() => inputEl?.focus(), 40);
    }

    let isSubmittingNewCounselor = false;
    document.getElementById('admin-create-counselor-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isSubmittingNewCounselor) return;
      const username = (document.getElementById('new-counselor-username')?.value || '').trim().toLowerCase();
      const display_name = (document.getElementById('new-counselor-display')?.value || '').trim();
      const password = document.getElementById('new-counselor-password')?.value || '';
      const role = document.getElementById('new-counselor-role')?.value || 'counselor';

      if (!/^[a-z0-9._-]{2,40}$/.test(username)) {
        showToast('نام کاربری باید فقط شامل حروف انگلیسی، اعداد یا . _ - (۲ تا ۴۰ کاراکتر بدون فاصله) باشد.', 'warning');
        document.getElementById('new-counselor-username')?.focus();
        return;
      }
      if (!display_name) {
        showToast('لطفاً نام نمایشی مشاور را وارد کنید.', 'warning');
        document.getElementById('new-counselor-display')?.focus();
        return;
      }
      if (password.length < 6) {
        showToast('رمز عبور باید حداقل ۶ کاراکتر باشد.', 'warning');
        document.getElementById('new-counselor-password')?.focus();
        return;
      }

      const submitBtn = document.getElementById('btn-submit-new-counselor');
      isSubmittingNewCounselor = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('opacity-60');
        submitBtn.textContent = '...';
      }
      try {
        await callManageCounselors({ action: 'create', username, display_name, password, role });
        e.target.reset();
        const passInput = document.getElementById('new-counselor-password');
        if (passInput) passInput.type = 'password';
        const passToggleBtn = document.getElementById('btn-toggle-new-counselor-pass');
        passToggleBtn?.querySelector('.icon-eye-show')?.classList.remove('hidden');
        passToggleBtn?.querySelector('.icon-eye-hide')?.classList.add('hidden');
        setAdminCreatePanelOpen(false, { skipFocus: true });
        showToast(`حساب «${username}» ایجاد شد.`, 'success');
        refreshAdminCounselorsList();
      } catch (err) {
        showToast('خطا در ایجاد حساب: ' + (err.message || err), 'error');
      } finally {
        isSubmittingNewCounselor = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.classList.remove('opacity-60');
          submitBtn.textContent = 'ثبت';
        }
      }
    });
    document.getElementById('admin-counselors-list')?.addEventListener('click', async (e) => {
      const resetSearchBtn = e.target && typeof e.target.closest === 'function' ? e.target.closest('#btn-reset-admin-search') : null;
      if (resetSearchBtn) {
        const searchInput = document.getElementById('admin-counselors-search-input');
        if (searchInput) searchInput.value = '';
        renderAdminCounselorsList();
        return;
      }
      const btn = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-admin-action]') : null;
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute('data-admin-action');
      const username = btn.getAttribute('data-username');
      if (action === 'reset-pass') {
        showAdminPasswordResetModal(username);
      } else if (action === 'delete-user') {
        showConfirmModal({
          title: `حذف حساب «${username}»`,
          message: `آیا از حذف حساب کاربری «${username}» و کلیه دانش‌آموزان مرتبط با آن اطمینان دارید؟`,
          confirmText: 'بله، حذف شود',
          cancelText: 'انصراف',
          type: 'danger',
          onConfirm: async () => {
            btn.disabled = true;
            try {
              await callManageCounselors({ action: 'delete', username });
              showToast(`حساب ${username} حذف شد.`, 'info');
              refreshAdminCounselorsList();
              const updatedList = await fetchStudentsList();
              if (activeStudentId && lastStudentsFetchSucceeded && !updatedList.some(s => s.id === activeStudentId)) {
                cancelPendingSave();
                cloudSyncFailed = false;
                setActiveStudentTracking(null);
                updateActiveStudentBarUI();
                showToast('پرونده باز فعلی متعلق به مشاور حذف‌شده بود و از حالت اتصال به سرور خارج شد.', 'warning');
              }
            } catch (err) {
              btn.disabled = false;
              showToast('خطا در حذف حساب: ' + (err.message || err), 'error');
            }
          }
        });
      }
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      let reconnectRetryTimer = null;
      let reconnectRetryAttempt = 0;
      const clearReconnectRetry = () => {
        if (reconnectRetryTimer) {
          clearTimeout(reconnectRetryTimer);
          reconnectRetryTimer = null;
        }
      };

      const retryFailedOrPendingSync = async ({ fromOnlineEvent = false } = {}) => {
        clearReconnectRetry();
        if (fromOnlineEvent) {
          markServerReachable();
          reconnectRetryAttempt = 0;
          if (typeof clearFailedPdfInlineAssetCache === 'function') {
            clearFailedPdfInlineAssetCache();
          }
        }
        if (typeof syncAuthOfflineNoticeUI === 'function') {
          syncAuthOfflineNoticeUI();
        }
        if (typeof updateStudentsModalOfflineBanner === 'function') {
          updateStudentsModalOfflineBanner();
        }
        updateActiveStudentBarUI();

        if (!currentAuthSession || !currentAuthSession.user || isAppOffline()) {
          return;
        }

        const startUid = currentAuthSession.user.id;
        const startSeq = authTransitionSeq;
        const isStillSame = () => Boolean(
          authTransitionSeq === startSeq &&
          currentAuthSession &&
          currentAuthSession.user &&
          currentAuthSession.user.id === startUid
        );

        const scheduleReconnectRetryIfNeeded = () => {
          if (!isStillSame() || isAppOffline() || reconnectRetryAttempt >= 3) return;
          const delays = [4000, 10000, 20000];
          const delayMs = delays[Math.min(reconnectRetryAttempt, delays.length - 1)];
          reconnectRetryAttempt++;
          clearReconnectRetry();
          reconnectRetryTimer = setTimeout(() => {
            reconnectRetryTimer = null;
            if (!isStillSame() || isAppOffline()) return;
            const stillHasWork = Boolean(
              needsOnlineAuthVerification ||
              (activeStudentId && (pendingCloudSync || cloudSyncFailed || hasStudentOfflinePending(activeStudentId))) ||
              getOfflinePendingCount({ excludeStudentId: activeStudentId }) > 0
            );
            if (stillHasWork) {
              markServerReachable();
              retryFailedOrPendingSync({ fromOnlineEvent: false });
            }
          }, delayMs);
        };

        if (activeStudentId && hasStudentOfflinePending(activeStudentId) && !pendingCloudSync) {
          setCloudDirtyFlag(true);
        }

        if (isAuthSessionTokenExpired(currentAuthSession, 30) || needsOnlineAuthVerification) {
          const refreshRes = await ensureFreshAuthSessionIfOnline();
          if (!isStillSame() || (refreshRes && refreshRes.authExpired)) {
            return;
          }
          if (refreshRes && refreshRes.transient) {
            scheduleReconnectRetryIfNeeded();
            return;
          }
          if (needsOnlineAuthVerification) {
            const sb = initSupabaseClient();
            if (sb && sb.auth && typeof sb.auth.getUser === 'function') {
              try {
                const { data: userCheck, error: userErr } = await withNetworkTimeout(sb.auth.getUser(), 6000);
                if (!isStillSame()) return;
                if (userErr && isDefinitiveAuthError(userErr)) {
                  await performLocalAuthSignOut(sb, { timeoutMs: 4000 });
                  if (isStillSame()) {
                    resetWorkspaceOnSignOut();
                    showToast('نشست کاربری منقضی شده است؛ لطفاً مجدداً وارد شوید.', 'warning');
                  }
                  return;
                }
                if (userErr && isNetworkOrOfflineError(userErr)) {
                  markServerUnreachable();
                  scheduleReconnectRetryIfNeeded();
                  return;
                }
                if (!userErr && userCheck && userCheck.user) {
                  needsOnlineAuthVerification = false;
                  markServerReachable();
                }
              } catch (e) {
                if (isNetworkOrOfflineError(e)) {
                  markServerUnreachable();
                  scheduleReconnectRetryIfNeeded();
                  return;
                }
              }
            }
          }
        }

        if (!isStillSame() || isAppOffline()) return;

        const hasDeferredConflictForActive = Boolean(
          deferredSyncConflictKey && activeStudentId && deferredSyncConflictKey.startsWith(`${activeStudentId}|`)
        );
        const shouldFlushActive = Boolean(
          activeStudentId &&
          (pendingCloudSync || cloudSyncFailed) &&
          !isCloudSyncInFlight &&
          !isSyncConflictModalOpen &&
          !hasDeferredConflictForActive &&
          !hasActiveStudentNameChanged()
        );
        const queuedCount = getOfflinePendingCount({ excludeStudentId: activeStudentId });

        if (fromOnlineEvent && !document.body?.classList?.contains('auth-locked')) {
          if (shouldFlushActive || queuedCount > 0) {
            showToast('اتصال اینترنت برقرار شد؛ در حال همگام‌سازی تغییرات با سرور...', 'info');
          } else {
            showToast('اتصال اینترنت مجدداً برقرار شد.', 'success');
          }
        }

        let encounteredOfflineErr = false;
        if (shouldFlushActive) {
          cloudSyncRetryCount = 0;
          cloudSyncFailed = false;
          const flushRes = await flushCloudSync({ silent: true });
          if (flushRes && flushRes.offline) {
            encounteredOfflineErr = true;
          }
        }

        if (isStillSame() && !isAppOffline() && !encounteredOfflineErr && getOfflinePendingCount({ excludeStudentId: activeStudentId }) > 0) {
          await drainOfflinePendingSyncQueue({ silent: !fromOnlineEvent });
          if (isServerTemporarilyUnreachable()) {
            encounteredOfflineErr = true;
          }
        }

        if (encounteredOfflineErr) {
          scheduleReconnectRetryIfNeeded();
        } else {
          reconnectRetryAttempt = 0;
        }

        if (isStillSame() && !isEffectivelyOffline()) {
          const studentsModal = typeof document !== 'undefined' ? document.getElementById('students-manager-modal') : null;
          const isStudentsModalOpen = Boolean(studentsModal && !studentsModal.classList.contains('hidden'));
          if (!lastStudentsFetchSucceeded || isStudentsModalOpen) {
            await fetchStudentsList();
          }
          if (isStillSame() && lastStudentsFetchSucceeded && typeof scheduleBackgroundOfflineSnapshotSync === 'function') {
            scheduleBackgroundOfflineSnapshotSync(startUid, 1500);
          }
          if (isStudentsModalOpen) {
            renderStudentsModalList();
          }
        }
        updateActiveStudentBarUI();
      };

      window.addEventListener('online', () => {
        retryFailedOrPendingSync({ fromOnlineEvent: true });
      });
      window.addEventListener('focus', () => {
        const hasDeferredConflictForActive = Boolean(
          deferredSyncConflictKey && activeStudentId && deferredSyncConflictKey.startsWith(`${activeStudentId}|`)
        );
        const hasOfflineQueued = getOfflinePendingCount({ excludeStudentId: activeStudentId }) > 0;
        const activeHasStashed = Boolean(activeStudentId && hasStudentOfflinePending(activeStudentId));
        if (
          !isAppOffline() &&
          currentAuthSession &&
          (
            ((cloudSyncFailed || isServerTemporarilyUnreachable() || activeHasStashed) && activeStudentId && (pendingCloudSync || activeHasStashed) && !isCloudSyncInFlight && !isSyncConflictModalOpen && !hasDeferredConflictForActive) ||
            hasOfflineQueued
          )
        ) {
          markServerReachable();
          retryFailedOrPendingSync({ fromOnlineEvent: false });
        }
      });
      window.addEventListener('offline', () => {
        clearReconnectRetry();
        if (typeof cancelBackgroundOfflineSnapshotSync === 'function') {
          cancelBackgroundOfflineSnapshotSync();
        }
        if (cloudSaveTimeout) {
          clearTimeout(cloudSaveTimeout);
          cloudSaveTimeout = null;
        }
        if (typeof syncAuthOfflineNoticeUI === 'function') {
          syncAuthOfflineNoticeUI();
        }
        updateActiveStudentBarUI();
        if (typeof updateStudentsModalOfflineBanner === 'function') {
          updateStudentsModalOfflineBanner();
        }
        if (typeof renderStudentsModalList === 'function') {
          renderStudentsModalList();
        }
        if (currentAuthSession && !(typeof document !== 'undefined' && document.body && document.body.classList.contains('auth-locked'))) {
          showToast('اتصال اینترنت قطع شد؛ می‌توانید به کار ادامه دهید، تغییرات به‌صورت محلی ذخیره می‌شوند.', 'warning');
        }
      });
    }
  }
