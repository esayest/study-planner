  let isAppStarted = false;
  function startApplication({ deferInitialRender = false } = {}) {
    if (!isAppStarted) {
      isAppStarted = true;
      initApp({ deferInitialRender });
      bindCloudAndModalEvents();
      initPWA();
    }
  }

  async function loadWorkspaceForCurrentUser(preexistingLocalDraft = undefined, { prefetchedStudentsPromise = null } = {}) {
    if (!currentAuthSession || !currentAuthSession.user) return;
    const uid = currentAuthSession.user.id;

    cancelPendingSave();
    cachedMeasuredHeights = {};
    resetPlannerBudgets();
    resetStudentBudgets();
    resetReportBudgets();
    if (typeof exitRestMode === 'function') {
      exitRestMode({ skipVisualUpdate: true });
    }
    resetPlannerCopying(false, { preserveCrossStudent: true });
    const restoredCrossClipboard = typeof restoreCrossStudentClipboardFromSession === 'function'
      ? restoreCrossStudentClipboardFromSession()
      : null;
    if (restoredCrossClipboard && activeTab !== 'planner') {
      activeTab = 'planner';
      updateEditorTabButtons('planner');
    }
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

    if (!hadRealDraft && pendingCloudSync) {
      setCloudDirtyFlag(false);
    }
    // Overlap students fetch with initial local draft render
    const studentsListPromise = fetchStudentsList(prefetchedStudentsPromise);

    if (hadRealDraft && savedDraft) {
      const draftSchemaVersion = savedDraft.meta && savedDraft.meta.schemaVersion;
      appState = normalizeState(savedDraft);
      renderAll({
        skipLocalSave: draftSchemaVersion === CURRENT_SCHEMA_VERSION,
        preserveCrossStudentClipboard: isCrossStudentPasteMode(),
      });
      workspaceRendered = true;
    }
    updateActiveStudentBarUI();
    if (typeof showCorruptLocalBackupModalIfNeeded === 'function') {
      showCorruptLocalBackupModalIfNeeded();
    }

    const list = await studentsListPromise;
    if (!currentAuthSession || currentAuthSession.user.id !== uid) return;

    if (typeof initPushNotificationState === 'function') {
      initPushNotificationState().catch(() => {});
    }

    const pushTarget = typeof consumePendingPushNavigationParams === 'function'
      ? consumePendingPushNavigationParams()
      : null;

    if (hadRealDraft && pendingCloudSync && activeStudentId) {
      await flushCloudSync({ silent: true });
      await waitForInFlightCloudSync();
      if (pushTarget && currentAuthSession && currentAuthSession.user.id === uid) {
        if (pushTarget.studentId && list.some(s => s.id === pushTarget.studentId)) {
          if (
            activeStudentId &&
            activeStudentId !== pushTarget.studentId &&
            typeof confirmDiscardUnsavedRenameIfNeeded === 'function' &&
            confirmDiscardUnsavedRenameIfNeeded(() => { openStudentById(pushTarget.studentId); })
          ) {
            return;
          }
          await openStudentById(pushTarget.studentId);
        } else if (pushTarget.openStudents) {
          openStudentsModal();
        }
      }
      return;
    }

    if (pushTarget) {
      if (pushTarget.studentId && list.some(s => s.id === pushTarget.studentId)) {
        if (
          activeStudentId &&
          activeStudentId !== pushTarget.studentId &&
          typeof confirmDiscardUnsavedRenameIfNeeded === 'function' &&
          confirmDiscardUnsavedRenameIfNeeded(() => { openStudentById(pushTarget.studentId); })
        ) {
          return;
        }
        const openedTarget = await openStudentById(pushTarget.studentId);
        if (openedTarget) return;
      } else if (pushTarget.openStudents) {
        if (!workspaceRendered) {
          if (activeStudentId && !hadRealDraft) {
            setActiveStudentTracking(null);
          }
          appState = getInitialState();
          if (currentUserProfile && currentUserProfile.role === 'counselor' && appState.student) {
            appState.student.counselorName = currentUserProfile.display_name || '';
          }
          renderAll({ preserveCrossStudentClipboard: isCrossStudentPasteMode() });
          updateActiveStudentBarUI();
        }
        openStudentsModal();
        return;
      }
    }

    const activeRow = activeStudentId ? list.find(s => s.id === activeStudentId) : null;
    if (activeRow) {
      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      const userEditedDuringStartup = localEditVersion !== startupEditVersion;
      const localDraftMatchesServerVersion = Boolean(
        hadRealDraft &&
        workspaceRendered &&
        activeStudentUpdatedAt &&
        activeRow.updated_at &&
        !hasRemoteTimestampChanged(activeRow.updated_at, activeStudentUpdatedAt)
      );
      if (!userEditedDuringStartup && !localDraftMatchesServerVersion && (!hadRealDraft || (isOnline && !pendingCloudSync))) {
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
          if (activeStudentId && !hadRealDraft) {
            setActiveStudentTracking(null);
          }
          appState = getInitialState();
          if (currentUserProfile && currentUserProfile.role === 'counselor' && appState.student) {
            appState.student.counselorName = currentUserProfile.display_name || '';
          }
        }
        renderAll({ preserveCrossStudentClipboard: isCrossStudentPasteMode() });
        updateActiveStudentBarUI();
      }
    }
  }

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

  async function applyAuthenticatedUI(session, expectedSeq = null, { prefetchedProfilePromise = null, prefetchedStudentsPromise = null } = {}) {
    const mySeq = expectedSeq === null ? ++authTransitionSeq : expectedSeq;
    const nextSession = session || currentAuthSession;
    const targetUid = nextSession && nextSession.user ? nextSession.user.id : null;
    if (!targetUid) return false;

    currentAuthSession = nextSession;
    const preexistingLocalDraft = loadCurrentFromLocalStorage() || false;
    const studentsPrefetch = prefetchedStudentsPromise || prefetchStudentsList(currentAuthSession.user);
    await loadCurrentUserProfile(currentAuthSession.user, prefetchedProfilePromise);

    // Re-check auth transition sequence after await before unlocking UI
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
    await loadWorkspaceForCurrentUser(preexistingLocalDraft, { prefetchedStudentsPromise: studentsPrefetch });
    return mySeq === authTransitionSeq;
  }

  function applyLockedUI() {
    setMobileHeaderMenuOpen(false);
    if (pcEditorFullscreen) {
      setPcEditorFullscreen(false, { silent: true });
    }
    closeStudentsModal();
    closeAdminCounselorsModal();
    if (typeof closePushOptInPopup === 'function') {
      closePushOptInPopup();
    }
    if (typeof closeSyncConflictModal === 'function') {
      closeSyncConflictModal(true);
    }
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
    if (typeof bindPushSwMessageListener === 'function') {
      bindPushSwMessageListener();
    }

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
          if (!currentAuthSession) return;
          resetWorkspaceOnSignOut();
        } else if (event === 'SIGNED_IN' && session && session.user) {
          if (isManualLoginInFlight) return;
          if (!currentAuthSession) {
            applyAuthenticatedUI(session);
          } else if (currentAuthSession.user && currentAuthSession.user.id === session.user.id) {
            currentAuthSession = session;
          } else {
            resetWorkspaceOnSignOut();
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
        let prefetchedProfilePromise = null;
        let prefetchedStudentsPromise = null;
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          // Prefetch profile & students in parallel with getUser() to eliminate sequential startup RTTs
          prefetchedProfilePromise = prefetchCurrentUserProfile(session.user);
          prefetchedStudentsPromise = prefetchStudentsList(session.user);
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
            // Distinguish definitive 401/403 auth errors from transient network/5xx errors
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
              // Transient error: keep cached session for offline access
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
        return await applyAuthenticatedUI(session, startupSeq, { prefetchedProfilePromise, prefetchedStudentsPromise });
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initPWA();
      initAuthSystem();
    });
  } else {
    initPWA();
    initAuthSystem();
  }
