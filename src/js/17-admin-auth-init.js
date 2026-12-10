  async function callManageCounselors(bodyPayload) {
    const sb = initSupabaseClient();
    if (!sb || !currentAuthSession) throw new Error('نشست کاربری فعال نیست.');
    const { data: sessionRes, error: sessionErr } = await sb.auth.getSession();
    const token = sessionRes && sessionRes.session && sessionRes.session.access_token;
    if (sessionErr || !token) {
      throw new Error('نشست کاربری منقضی شده است؛ لطفاً مجدداً وارد شوید.');
    }
    const res = await fetch(`${SUPABASE_URL}/functions/v1/manage-counselors`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_PUBLISHABLE_KEY,
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify(bodyPayload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    return json;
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

    if (adminCounselorsError && adminCounselorsCache.length === 0 && !isAdminCounselorsLoading) {
      if (countBadge) countBadge.classList.add('hidden');
      listEl.innerHTML = `
        <div class="text-center py-6 px-3 bg-white rounded-xl border border-rose-200 text-xs text-rose-600">
          خطا: ${sanitizeHtml(adminCounselorsError)}
        </div>
      `;
      return;
    }

    if (isAdminCounselorsLoading && adminCounselorsCache.length === 0) {
      if (countBadge) countBadge.classList.add('hidden');
      listEl.innerHTML = Array.from({ length: 3 }).map(() => `
        <div class="rounded-xl border border-slate-200 bg-white px-3 py-2.5 animate-pulse flex items-center justify-between gap-2">
          <div class="space-y-1.5 flex-1">
            <div class="h-3 bg-slate-200 rounded w-1/3"></div>
            <div class="h-2.5 bg-slate-100 rounded w-1/4"></div>
          </div>
          <div class="h-7 w-24 bg-slate-100 rounded-lg shrink-0"></div>
        </div>
      `).join('');
      return;
    }

    const filtered = adminCounselorsCache.filter(c => {
      if (!q) return true;
      const roleText = c.role === 'admin' ? 'مدیر' : 'مشاور';
      const haystack = normalizePersianText([c.username, roleText].filter(Boolean).join(' ')).toLowerCase();
      return haystack.includes(q);
    });

    if (countBadge) {
      countBadge.textContent = q
        ? `${toPersianDigits(filtered.length)}/${toPersianDigits(adminCounselorsCache.length)}`
        : toPersianDigits(adminCounselorsCache.length);
      countBadge.classList.remove('hidden');
    }

    if (filtered.length === 0) {
      listEl.innerHTML = adminCounselorsCache.length === 0
        ? '<div class="text-center py-6 text-xs text-slate-500">مشاوری ثبت نشده است.</div>'
        : `
          <div class="text-center py-6 px-3 bg-white rounded-xl border border-dashed border-slate-300 space-y-2">
            <p class="text-xs text-slate-500">مشاوری یافت نشد.</p>
            <button type="button" id="btn-reset-admin-search" class="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-[11px] font-bold transition cursor-pointer">
              نمایش همه
            </button>
          </div>
        `;
      return;
    }

    listEl.innerHTML = filtered.map(c => {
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
    }).join('');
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
    if (activeStudentId && !hasActiveStudentNameChanged()) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        showToast('اتصال اینترنت برقرار نیست؛ تغییرات به‌صورت محلی ذخیره شدند و پس از اتصال ارسال می‌شوند.', 'warning');
        return;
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
    document.getElementById('btn-refresh-students')?.addEventListener('click', () => fetchStudentsList());
    document.getElementById('btn-create-new-student')?.addEventListener('click', () => {
      if (confirmDiscardUnsavedRenameIfNeeded(() => createNewCloudStudent({ fromCurrentState: false }))) return;
      createNewCloudStudent({ fromCurrentState: false });
    });
    document.getElementById('btn-save-current-as-student')?.addEventListener('click', () => saveCurrentPlanAsStudent());
    document.getElementById('btn-save-student-cloud')?.addEventListener('click', () => saveCurrentPlanAsStudent());
    document.getElementById('students-search-input')?.addEventListener('input', renderStudentsModalList);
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
      if (!btn) return;
      const action = btn.getAttribute('data-student-action');
      const sid = btn.getAttribute('data-student-id');
      if (action === 'open') {
        if (confirmDiscardUnsavedRenameIfNeeded(() => openStudentById(sid))) return;
        openStudentById(sid);
      } else if (action === 'delete') deleteCloudStudent(sid);
    });

    document.getElementById('btn-admin-counselors')?.addEventListener('click', openAdminCounselorsModal);
    document.getElementById('btn-close-admin-modal')?.addEventListener('click', closeAdminCounselorsModal);
    document.getElementById('btn-toggle-create-counselor')?.addEventListener('click', () => {
      setAdminCreatePanelOpen(!isAdminCreatePanelOpen);
    });
    document.getElementById('btn-refresh-counselors')?.addEventListener('click', () => refreshAdminCounselorsList());
    document.getElementById('admin-counselors-search-input')?.addEventListener('input', renderAdminCounselorsList);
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
      overlay.className = 'fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-[95] p-4';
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
      const retryFailedOrPendingSync = () => {
        if (currentAuthSession && activeStudentId && (pendingCloudSync || cloudSyncFailed) && !isCloudSyncInFlight) {
          cloudSyncRetryCount = 0;
          cloudSyncFailed = false;
          flushCloudSync({ silent: true });
        }
        updateActiveStudentBarUI();
      };
      window.addEventListener('online', retryFailedOrPendingSync);
      window.addEventListener('focus', () => {
        if (cloudSyncFailed && currentAuthSession && activeStudentId && pendingCloudSync && !isCloudSyncInFlight) {
          retryFailedOrPendingSync();
        }
      });
      window.addEventListener('offline', () => {
        updateActiveStudentBarUI();
      });
    }
  }

  let isAppStarted = false;
  function startApplication({ deferInitialRender = false } = {}) {
    if (!isAppStarted) {
      isAppStarted = true;
      initApp({ deferInitialRender });
      bindCloudAndModalEvents();
      initPWA();
    }
  }

  async function loadWorkspaceForCurrentUser(preexistingLocalDraft = undefined) {
    if (!currentAuthSession || !currentAuthSession.user) return;
    const uid = currentAuthSession.user.id;

    cancelPendingSave();
    cachedMeasuredHeights = {};
    resetPlannerBudgets();
    resetStudentBudgets();
    resetReportBudgets();
    resetPlannerCopying();
    studentsListCache = [];

    updateHeaderAccountUI();

    const savedActiveId = (() => {
      try { return localStorage.getItem(`${STORAGE_KEY_ACTIVE_STUDENT_PREFIX}${uid}`) || null; } catch (e) { return null; }
    })();
    const savedActiveName = (() => {
      try { return localStorage.getItem(`${STORAGE_KEY_ACTIVE_STUDENT_NAME_PREFIX}${uid}`) || null; } catch (e) { return null; }
    })();
    const savedActiveCounselorId = (() => {
      try { return localStorage.getItem(`${STORAGE_KEY_ACTIVE_STUDENT_COUNSELOR_PREFIX}${uid}`) || null; } catch (e) { return null; }
    })();
    const savedActiveUpdatedAt = (() => {
      try { return localStorage.getItem(`${STORAGE_KEY_ACTIVE_STUDENT_UPDATED_AT_PREFIX}${uid}`) || null; } catch (e) { return null; }
    })();
    const hadDirtyFlag = (() => {
      try { return localStorage.getItem(`${STORAGE_KEY_DIRTY_CLOUD_PREFIX}${uid}`) === '1'; } catch (e) { return false; }
    })();

    activeStudentId = savedActiveId;
    activeStudentCounselorId = savedActiveId
      ? (savedActiveCounselorId || (currentUserProfile ? currentUserProfile.id : null))
      : null;
    activeStudentOriginalName = savedActiveId ? savedActiveName : null;
    activeStudentUpdatedAt = savedActiveId ? savedActiveUpdatedAt : null;
    pendingCloudSync = hadDirtyFlag;
    lastPersistedDirtyCloudKey = `${STORAGE_KEY_DIRTY_CLOUD_PREFIX}${uid}`;
    lastPersistedDirtyCloudVal = hadDirtyFlag;

    const preloadedDraft = (preexistingLocalDraft && typeof preexistingLocalDraft === 'object') ? preexistingLocalDraft : null;
    const savedDraft = preloadedDraft || (preexistingLocalDraft === false ? null : loadCurrentFromLocalStorage());
    const hadRealDraft = preloadedDraft
      ? true
      : ((preexistingLocalDraft !== null && preexistingLocalDraft !== undefined)
          ? Boolean(preexistingLocalDraft)
          : Boolean(savedDraft));
    let workspaceRendered = false;
    const startupEditVersion = localEditVersion;

    if (hadRealDraft && savedDraft) {
      appState = normalizeState(savedDraft);
      renderAll();
      workspaceRendered = true;
    } else if (!hadRealDraft && pendingCloudSync) {
      setCloudDirtyFlag(false);
    }
    updateActiveStudentBarUI();

    const list = await fetchStudentsList();
    if (!currentAuthSession || currentAuthSession.user.id !== uid) return;

    if (hadRealDraft && pendingCloudSync && activeStudentId) {
      await flushCloudSync({ silent: true });
      await waitForInFlightCloudSync();
      return;
    }

    if (activeStudentId && list.some(s => s.id === activeStudentId)) {
      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      const userEditedDuringStartup = localEditVersion !== startupEditVersion;
      if (!userEditedDuringStartup && (!hadRealDraft || (isOnline && !pendingCloudSync))) {
        const opened = await openStudentById(activeStudentId, {
          abortOnLocalEdit: true,
          skipRenderIfUnchanged: workspaceRendered,
        });
        if (opened) {
          workspaceRendered = true;
        }
      }
      if (workspaceRendered) return;
    }

    if (activeStudentId && lastStudentsFetchSucceeded && !list.some(s => s.id === activeStudentId)) {
      setActiveStudentTracking(null);
    }

    if (!activeStudentId && !hadRealDraft && localEditVersion === startupEditVersion && list.length > 0) {
      const opened = await openStudentById(list[0].id, { abortOnLocalEdit: true });
      if (opened) {
        workspaceRendered = true;
      }
    }

    if (!workspaceRendered) {
      const userEditedDuringStartup = localEditVersion !== startupEditVersion;
      if (userEditedDuringStartup && appState && appState.student) {
        updateActiveStudentBarUI();
      } else {
        if (!appState || !appState.student || !hadRealDraft) {
          appState = getInitialState();
          if (currentUserProfile && currentUserProfile.role === 'counselor' && appState.student) {
            appState.student.counselorName = currentUserProfile.display_name || '';
          }
        }
        renderAll();
        updateActiveStudentBarUI();
      }
    }
  }

  // هماهنگی خودکار حالت روشن صفحه ورود بر اساس تنظیمات کلاینت کاربر
  function syncAuthColorScheme() {
    try {
      const isClientLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      const overlay = document.getElementById('auth-login-overlay');
      const metaThemeColor = document.querySelector('meta[name="theme-color"]');
      const isLocked = document.body.classList.contains('auth-locked');

      if (overlay) {
        overlay.classList.toggle('auth-light', !!isClientLight);
      }
      if (isLocked) {
        document.body.classList.toggle('auth-light', !!isClientLight);
      } else {
        document.body.classList.remove('auth-light');
      }
      if (document.documentElement) {
        document.documentElement.classList.toggle('auth-locked-light', isLocked && !!isClientLight);
      }

      if (metaThemeColor) {
        metaThemeColor.setAttribute('content', (isLocked && isClientLight) ? '#f1f5f9' : '#0f172a');
      }
    } catch (e) {
      console.warn('[Auth Theme]', e);
    }
  }

  async function applyAuthenticatedUI(session, expectedSeq = null) {
    const mySeq = expectedSeq === null ? ++authTransitionSeq : expectedSeq;
    const nextSession = session || currentAuthSession;
    const targetUid = nextSession && nextSession.user ? nextSession.user.id : null;
    if (!targetUid) return false;

    currentAuthSession = nextSession;
    const preexistingLocalDraft = loadCurrentFromLocalStorage() || false;
    await loadCurrentUserProfile(currentAuthSession.user);

    // بررسی مجدد پس از await تا در صورت خروج یا ورود جدید در میانه کار، رابط کاربری باز نشود
    if (
      mySeq !== authTransitionSeq ||
      !currentAuthSession ||
      !currentAuthSession.user ||
      currentAuthSession.user.id !== targetUid
    ) {
      return false;
    }

    document.body.classList.remove('auth-locked');
    document.body.classList.remove('auth-light');
    const overlay = document.getElementById('auth-login-overlay');
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.style.setProperty('display', 'none', 'important');
    }
    syncAuthColorScheme();
    syncMobileKeyboardState();

    startApplication({ deferInitialRender: true });
    await loadWorkspaceForCurrentUser(preexistingLocalDraft);
    return mySeq === authTransitionSeq;
  }

  function applyLockedUI() {
    setMobileHeaderMenuOpen(false);
    if (pcEditorFullscreen) {
      setPcEditorFullscreen(false, { silent: true });
    }
    closeStudentsModal();
    closeAdminCounselorsModal();
    document.querySelectorAll('#admin-reset-pass-modal-overlay').forEach((el) => {
      if (typeof el._closeModal === 'function') el._closeModal(true);
      else el.remove();
    });
    document.querySelectorAll('#app-confirm-modal-overlay').forEach((el) => {
      if (typeof el._closeModal === 'function') el._closeModal(true);
      else el.remove();
    });
    document.body.classList.add('auth-locked');
    document.body.classList.remove('mobile-view-editor', 'mobile-view-preview');
    const overlay = document.getElementById('auth-login-overlay');
    if (overlay) {
      overlay.classList.remove('hidden');
      overlay.style.removeProperty('display');
      overlay.scrollTop = 0;
    }
    syncAuthColorScheme();
    syncMobileKeyboardState();
    updateHeaderAccountUI();

    const passInput = document.getElementById('auth-password');
    if (passInput) passInput.value = '';
    const errAlert = document.getElementById('auth-error-alert');
    if (errAlert) errAlert.classList.add('hidden');
  }

  function initAuthSystem() {
    if (initAuthSystem._initialized) return;
    initAuthSystem._initialized = true;

    const loginForm = document.getElementById('auth-login-form');
    const userInput = document.getElementById('auth-username');
    const passInput = document.getElementById('auth-password');
    const rememberMe = document.getElementById('auth-remember-me');
    const errAlert = document.getElementById('auth-error-alert');
    const errText = document.getElementById('auth-error-text');
    const authCard = document.getElementById('auth-card');
    const btnSubmit = document.getElementById('btn-submit-login');
    const btnText = document.getElementById('btn-login-text');
    const btnSpinner = document.getElementById('btn-login-spinner');
    const btnTogglePass = document.getElementById('btn-toggle-password');
    const iconEyeShow = document.getElementById('icon-eye-show');
    const iconEyeHide = document.getElementById('icon-eye-hide');

    // کلیک روی دکمه چشم برای نمایش/مخفی‌سازی رمز عبور
    if (btnTogglePass && passInput) {
      btnTogglePass.addEventListener('click', () => {
        const isPass = passInput.getAttribute('type') === 'password';
        passInput.setAttribute('type', isPass ? 'text' : 'password');
        if (iconEyeShow && iconEyeHide) {
          iconEyeShow.classList.toggle('hidden', isPass);
          iconEyeHide.classList.toggle('hidden', !isPass);
        }
      });
    }

    // ارسال فرم ورود (احراز هویت سرورمحور Supabase)
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const usernameVal = (userInput ? userInput.value : '').trim();
        const passwordVal = passInput ? passInput.value : '';

        if (!usernameVal || !passwordVal) {
          if (errAlert && errText) {
            errText.textContent = 'لطفاً نام کاربری و رمز عبور را وارد فرمایید.';
            errAlert.classList.remove('hidden');
          }
          return;
        }

        const sb = initSupabaseClient();
        if (!sb) {
          if (errAlert && errText) {
            errText.textContent = 'سرویس احراز هویت در دسترس نیست.';
            errAlert.classList.remove('hidden');
          }
          return;
        }

        if (btnText && btnSpinner) {
          btnText.textContent = 'در حال بررسی...';
          btnSpinner.classList.remove('hidden');
        }
        if (btnSubmit) btnSubmit.disabled = true;

        const loginSeq = ++authTransitionSeq;
        isManualLoginInFlight = true;
        let prevTabPersistMode = null;
        let tabPersistModeUpdated = false;
        const restoreTabPersistMode = () => {
          if (!tabPersistModeUpdated) return;
          try {
            if (prevTabPersistMode === null) {
              sessionStorage.removeItem(AUTH_PERSIST_MODE_KEY);
            } else {
              sessionStorage.setItem(AUTH_PERSIST_MODE_KEY, prevTabPersistMode);
            }
          } catch (errStorage) {}
        };

        try {
          const persistMode = (rememberMe && !rememberMe.checked) ? 'session' : 'local';
          try {
            prevTabPersistMode = sessionStorage.getItem(AUTH_PERSIST_MODE_KEY);
            sessionStorage.setItem(AUTH_PERSIST_MODE_KEY, persistMode);
            tabPersistModeUpdated = true;
          } catch (errStorage) {}

          const email = resolveUserLoginEmail(usernameVal);
          const authPassword = await deriveSupabasePassword(passwordVal);
          const classifyAuthError = (errObj) => {
            if (!errObj) return null;
            const status = Number(errObj.status) || 0;
            const msg = String(errObj.message || '');
            if (status === 429 || /rate limit|too many/i.test(msg)) {
              return 'RATE_LIMITED';
            }
            if (
              status >= 500 ||
              errObj.name === 'AuthRetryableFetchError' ||
              (status === 0 && /fetch|network|timeout|abort/i.test(msg))
            ) {
              return 'SERVER_ERROR';
            }
            return null;
          };

          let { data, error } = await sb.auth.signInWithPassword({ email, password: authPassword });
          const primaryErrKind = classifyAuthError(error);

          if (primaryErrKind) {
            error = { message: primaryErrKind };
          } else if (error && !usernameVal.includes('@')) {
            try {
              const legRes = await fetch(`${SUPABASE_URL}/functions/v1/legacy-login`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'apikey': SUPABASE_PUBLISHABLE_KEY,
                },
                body: JSON.stringify({ username: usernameVal.toLowerCase(), password: passwordVal }),
              });
              if (legRes.ok) {
                const retry = await sb.auth.signInWithPassword({ email, password: authPassword });
                data = retry.data;
                const retryErrKind = classifyAuthError(retry.error);
                error = retryErrKind ? { message: retryErrKind } : retry.error;
              } else if (legRes.status === 429) {
                error = { message: 'RATE_LIMITED' };
              } else if (legRes.status >= 500) {
                error = { message: 'SERVER_ERROR' };
              }
            } catch (legFetchErr) {
              console.warn('[Auth] Legacy login fallback failed:', legFetchErr);
            }
          }

          if (loginSeq !== authTransitionSeq) return;

          if (!error && data && data.session) {
            if (persistMode === 'local') {
              try { localStorage.setItem(AUTH_PERSIST_MODE_KEY, 'local'); } catch (errStorage) {}
            }
            if (errAlert) errAlert.classList.add('hidden');
            if (btnText) btnText.textContent = 'ورود موفقیت‌آمیز...';
            await applyAuthenticatedUI(data.session, loginSeq);
          } else {
            restoreTabPersistMode();
            if (errAlert && errText) {
              if (error && error.message === 'RATE_LIMITED') {
                errText.textContent = 'تلاش‌های ناموفق زیاد بوده است. لطفاً ۱۵ دقیقه دیگر تلاش کنید.';
              } else if (error && error.message === 'SERVER_ERROR') {
                errText.textContent = 'خطا در سرور احراز هویت رخ داد. لطفاً چند لحظه دیگر مجدداً تلاش کنید.';
              } else {
                errText.textContent = 'نام کاربری یا رمز عبور اشتباه است.';
              }
              errAlert.classList.remove('hidden');
            }
            if (authCard) {
              authCard.classList.remove('auth-shake');
              void authCard.offsetWidth;
              authCard.classList.add('auth-shake');
            }
            if (passInput) {
              passInput.focus();
              passInput.select();
            }
          }
        } catch (err) {
          restoreTabPersistMode();
          console.error('[Auth Error]', err);
          if (errAlert && errText) {
            errText.textContent = 'خطا در برقراری ارتباط با سرور احراز هویت.';
            errAlert.classList.remove('hidden');
          }
        } finally {
          isManualLoginInFlight = false;
          if (btnText) btnText.textContent = 'ورود به سامانه';
          if (btnSpinner) btnSpinner.classList.add('hidden');
          if (btnSubmit) btnSubmit.disabled = false;
        }
      });
    }

    // هماهنگی خودکار رویداد تغییر حالت تاریک/روشن سیستم کاربر
    try {
      if (window.matchMedia) {
        const schemeQuery = window.matchMedia('(prefers-color-scheme: light)');
        if (schemeQuery.addEventListener) {
          schemeQuery.addEventListener('change', syncAuthColorScheme);
        } else if (schemeQuery.addListener) {
          schemeQuery.addListener(syncAuthColorScheme);
        }
      }
    } catch (e) {}
    syncAuthColorScheme();

    const sb = initSupabaseClient();
    if (sb && sb.auth) {
      sb.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          // فقط در صورتی که کاربری واقعاً در حال حاضر نشست معتبر داشته باشد عملیات خروج انجام شود
          if (!currentAuthSession) return;
          resetWorkspaceOnSignOut();
        } else if (event === 'SIGNED_IN' && session && session.user) {
          // همگام‌سازی ورود از تب دیگر زمانی که این تب روی صفحه ورود مانده است
          if (!currentAuthSession && !isManualLoginInFlight) {
            applyAuthenticatedUI(session);
          }
        } else if (event === 'TOKEN_REFRESHED' && session) {
          if (currentAuthSession && currentAuthSession.user && session.user && currentAuthSession.user.id === session.user.id) {
            currentAuthSession = session;
          }
        }
      });
    }

    authReadyPromise = (async () => {
      const startupSeq = ++authTransitionSeq;
      if (!sb || !sb.auth) {
        if (startupSeq === authTransitionSeq) applyLockedUI();
        return false;
      }
      try {
        const { data } = await sb.auth.getSession();
        if (startupSeq !== authTransitionSeq) return false;
        const session = data && data.session ? data.session : null;
        if (!session) {
          applyLockedUI();
          return false;
        }
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          let userCheck = null;
          let userErr = null;
          try {
            const res = await sb.auth.getUser();
            userCheck = res.data;
            userErr = res.error;
          } catch (fetchErr) {
            userErr = fetchErr;
          }
          if (startupSeq !== authTransitionSeq) return false;

          if (userErr) {
            // تفکیک خطاهای قطعی احراز هویت (۴۰۱ / ۴۰۳) از خطاهای گذرا، شبکه، سرور ۵xx یا خطاهای تلاش مجدد Supabase
            const isRetryable = Boolean(
              (typeof window !== 'undefined' && window.supabase && typeof window.supabase.isAuthRetryableFetchError === 'function' && window.supabase.isAuthRetryableFetchError(userErr)) ||
              userErr.name === 'AuthRetryableFetchError'
            );
            const status = Number(userErr.status) || 0;
            const isServer5xx = status >= 500 && status < 600;
            const isNetworkError = status === 0 || !userErr.status || (() => {
              const msg = String(userErr.message || '').toLowerCase();
              const name = String(userErr.name || '').toLowerCase();
              return msg.includes('fetch') || msg.includes('network') || msg.includes('abort') || msg.includes('timeout') || name.includes('abort') || name.includes('typeerror');
            })();

            const isDefinitiveAuth = !isRetryable && !isServer5xx && !isNetworkError && (
              status === 401 ||
              status === 403 ||
              (status === 400 && (() => {
                const code = String(userErr.code || userErr.error_description || userErr.message || '').toLowerCase();
                return code.includes('invalid') || code.includes('expired') || code.includes('not_found') || code.includes('token') || code.includes('jwt') || code.includes('grant');
              })())
            );

            if (isDefinitiveAuth) {
              console.warn('[Auth] Definitive authentication error:', userErr);
              try { await sb.auth.signOut(); } catch (e) {}
              if (startupSeq !== authTransitionSeq) return false;
              applyLockedUI();
              return false;
            } else {
              // خطای گذرای شبکه، پورتال کپتیو یا سرور ۵xx: نشست معتبر محلی حفظ شده و برنامه در حالت آفلاین باز می‌شود
              console.warn('[Auth] Transient network/server error verifying session. Keeping cached session for offline mode:', userErr);
            }
          } else if (!userCheck || !userCheck.user) {
            console.warn('[Auth] User object missing from server response. Signing out.');
            try { await sb.auth.signOut(); } catch (e) {}
            if (startupSeq !== authTransitionSeq) return false;
            applyLockedUI();
            return false;
          }
        }
        return await applyAuthenticatedUI(session, startupSeq);
      } catch (e) {
        if (startupSeq !== authTransitionSeq) return false;
        console.warn('[Auth] Unexpected error during authentication startup:', e);
        try {
          const { data } = await sb.auth.getSession();
          if (startupSeq !== authTransitionSeq) return false;
          if (data && data.session) {
            return await applyAuthenticatedUI(data.session, startupSeq);
          }
        } catch (innerErr) {}
        if (startupSeq === authTransitionSeq) applyLockedUI();
        return false;
      }
    })();
  }

  // ==================== راه‌اندازی (Init) ====================
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initPWA();
      initAuthSystem();
    });
  } else {
    initPWA();
    initAuthSystem();
  }
