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
    syncOfflineCacheIdSets(uid);
    studentsListCache = loadStudentsListCacheFromStorage(uid);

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
    const activeHasStashedOfflinePending = Boolean(savedActiveId && hasStudentOfflinePending(savedActiveId));
    pendingCloudSync = hadDirtyFlag || activeHasStashedOfflinePending;
    lastPersistedDirtyCloudKey = `${STORAGE_KEY_DIRTY_CLOUD_PREFIX}${uid}`;
    lastPersistedDirtyCloudVal = hadDirtyFlag;
    if (activeHasStashedOfflinePending && !hadDirtyFlag) {
      setCloudDirtyFlag(true);
    }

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
      if (activeStudentId && !getStudentSnapshotFromOfflineCache(activeStudentId, uid)) {
        const cachedMeta = studentsListCache.find(s => s.id === activeStudentId);
        saveStudentSnapshotToOfflineCache({
          ...(cachedMeta || {}),
          id: activeStudentId,
          counselor_id: activeStudentCounselorId || (cachedMeta && cachedMeta.counselor_id) || uid,
          full_name: getStudentFullName(appState.student) || activeStudentOriginalName || (cachedMeta && cachedMeta.full_name) || '',
          field_of_study: (appState.student && appState.student.fieldOfStudy) || '',
          weeks_passed: (appState.student && appState.student.weeksPassed) || '',
          school_name: (appState.student && appState.student.schoolName) || '',
          updated_at: activeStudentUpdatedAt || (cachedMeta && cachedMeta.updated_at) || null,
          plan_data: appState,
        }, uid);
      }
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

    if (!hadRealDraft && isEffectivelyOffline() && typeof hydrateOfflineVaultIds === 'function') {
      await hydrateOfflineVaultIds(uid);
      if (!currentAuthSession || currentAuthSession.user.id !== uid) return;
    }

    if (!isEffectivelyOffline() && lastStudentsFetchSucceeded && typeof scheduleBackgroundOfflineSnapshotSync === 'function') {
      scheduleBackgroundOfflineSnapshotSync(uid);
    }

    if (typeof initPushNotificationState === 'function') {
      initPushNotificationState().catch(() => {});
    }

    const pushTarget = typeof consumePendingPushNavigationParams === 'function'
      ? consumePendingPushNavigationParams()
      : null;

    if (hadRealDraft && pendingCloudSync && activeStudentId) {
      if (!isAppOffline()) {
        await flushCloudSync({ silent: true });
        await waitForInFlightCloudSync();
        if (currentAuthSession && currentAuthSession.user.id === uid && getOfflinePendingCount({ excludeStudentId: activeStudentId }) > 0) {
          drainOfflinePendingSyncQueue({ silent: true }).catch(() => {});
        }
      }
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

    if (!isAppOffline() && getOfflinePendingCount({ excludeStudentId: activeStudentId }) > 0) {
      drainOfflinePendingSyncQueue({ silent: true }).catch(() => {});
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
      const isOnline = !isEffectivelyOffline();
      const userEditedDuringStartup = localEditVersion !== startupEditVersion;
      const localDraftMatchesServerVersion = Boolean(
        hadRealDraft &&
        workspaceRendered &&
        activeStudentUpdatedAt &&
        activeRow.updated_at &&
        !hasRemoteTimestampChanged(activeRow.updated_at, activeStudentUpdatedAt)
      );
      if (!userEditedDuringStartup && !localDraftMatchesServerVersion && ((!hadRealDraft && (isOnline || hasStudentOfflineSnapshot(activeStudentId))) || (isOnline && !pendingCloudSync))) {
        const opened = await openStudentById(activeStudentId, {
          abortOnLocalEdit: true,
          skipRenderIfUnchanged: workspaceRendered,
          silent: true,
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
      const targetStudent = !isEffectivelyOffline()
        ? list[0]
        : list.find((s) => s && hasStudentOfflineSnapshot(s.id));
      if (targetStudent) {
        const opened = await openStudentById(targetStudent.id, { abortOnLocalEdit: true, silent: true });
        if (opened) {
          workspaceRendered = true;
        }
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

  function syncAuthOfflineNoticeUI() {
    if (typeof document === 'undefined') return;
    const notice = document.getElementById('auth-offline-notice');
    if (!notice) return;
    notice.classList.toggle('hidden', !isAppOffline());
  }

  function syncAuthColorScheme() {
    try {
      syncThemeSurfaceClasses(editorTheme);
      syncAuthOfflineNoticeUI();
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

    document.documentElement.classList.remove('auth-locked');
    document.body.classList.remove('auth-locked');
    document.body.classList.remove('auth-light');
    document.body.classList.remove('auth-comfort');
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
    document.documentElement.classList.add('auth-locked');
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

        if (isAppOffline()) {
          syncAuthOfflineNoticeUI();
          if (errAlert && errText) {
            errText.textContent = 'اتصال اینترنت برقرار نیست. برای ورود به حساب کاربری ابتدا به اینترنت متصل شوید.';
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
            if (isNetworkOrOfflineError(errObj)) {
              return 'OFFLINE_ERROR';
            }
            if (status >= 500) {
              return 'SERVER_ERROR';
            }
            return null;
          };

          let { data, error } = await withNetworkTimeout(
            sb.auth.signInWithPassword({ email, password: authPassword }),
            15000
          );
          const primaryErrKind = classifyAuthError(error);

          if (primaryErrKind) {
            error = { message: primaryErrKind };
          } else if (error && !usernameVal.includes('@')) {
            try {
              const legRes = await withNetworkTimeout(
                fetch(`${SUPABASE_URL}/functions/v1/legacy-login`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_PUBLISHABLE_KEY,
                  },
                  body: JSON.stringify({ username: usernameVal.toLowerCase(), password: passwordVal }),
                }),
                12000
              );
              if (legRes.ok) {
                const retry = await withNetworkTimeout(
                  sb.auth.signInWithPassword({ email, password: authPassword }),
                  15000
                );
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
              if (isNetworkOrOfflineError(legFetchErr)) {
                error = { message: 'OFFLINE_ERROR' };
              }
            }
          }

          if (loginSeq !== authTransitionSeq) return;

          if (!error && data && data.session) {
            if (persistMode === 'local') {
              try { localStorage.setItem(AUTH_PERSIST_MODE_KEY, 'local'); } catch (errStorage) {}
            }
            needsOnlineAuthVerification = false;
            if (errAlert) errAlert.classList.add('hidden');
            if (btnText) btnText.textContent = 'ورود موفقیت‌آمیز...';
            await applyAuthenticatedUI(data.session, loginSeq);
          } else {
            restoreTabPersistMode();
            if (errAlert && errText) {
              if (error && error.message === 'RATE_LIMITED') {
                errText.textContent = 'تلاش‌های ناموفق زیاد بوده است. لطفاً ۱۵ دقیقه دیگر تلاش کنید.';
              } else if (error && error.message === 'OFFLINE_ERROR') {
                errText.textContent = 'اتصال به اینترنت برقرار نیست یا سرور در دسترس نیست. لطفاً اتصال اینترنت خود را بررسی کرده و دوباره تلاش کنید.';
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
            errText.textContent = isNetworkOrOfflineError(err)
              ? 'اتصال به اینترنت برقرار نیست یا سرور در دسترس نیست. لطفاً اتصال اینترنت خود را بررسی کرده و دوباره تلاش کنید.'
              : 'خطا در برقراری ارتباط با سرور احراز هویت.';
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

    bindSystemThemeListeners();
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', handleThemeStorageEvent);
      window.addEventListener('online', () => {
        syncAuthOfflineNoticeUI();
        syncSupabaseAutoRefreshForConnectivity();
      });
      window.addEventListener('offline', () => {
        syncAuthOfflineNoticeUI();
        syncSupabaseAutoRefreshForConnectivity();
      });
    }
    syncEditorThemeUI(editorTheme);
    syncAuthOfflineNoticeUI();

    const sb = initSupabaseClient();
    syncSupabaseAutoRefreshForConnectivity(sb);
    if (sb && sb.auth) {
      sb.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          if (!currentAuthSession) return;
          if (!isIntentionalAuthSignOut && isEffectivelyOffline()) {
            console.warn('[Auth] Ignored unexpected SIGNED_OUT while offline to preserve local workspace.');
            needsOnlineAuthVerification = true;
            return;
          }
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
            markServerReachable();
          }
        }
      });
    }

    authReadyPromise = (async () => {
      const startupSeq = ++authTransitionSeq;
      const cachedPersistedSession = readPersistedAuthSession();

      if (!sb || !sb.auth) {
        if (cachedPersistedSession) {
          needsOnlineAuthVerification = true;
          return await applyAuthenticatedUI(cachedPersistedSession, startupSeq);
        }
        if (startupSeq === authTransitionSeq) applyLockedUI();
        return false;
      }

      try {
        let session = null;
        if (isAppOffline() && cachedPersistedSession && isAuthSessionTokenExpired(cachedPersistedSession, 10)) {
          // Offline with expired access token: avoid doomed network refresh that returns session: null
          session = cachedPersistedSession;
          needsOnlineAuthVerification = true;
        } else {
          try {
            const sessionRes = await withNetworkTimeout(
              sb.auth.getSession(),
              cachedPersistedSession ? 4500 : 10000
            );
            if (startupSeq !== authTransitionSeq) return false;
            session = sessionRes && sessionRes.data && sessionRes.data.session ? sessionRes.data.session : null;
            if (!session && cachedPersistedSession) {
              const sessionErr = sessionRes ? sessionRes.error : null;
              if (isAppOffline() || !sessionErr || !isDefinitiveAuthError(sessionErr)) {
                session = cachedPersistedSession;
                needsOnlineAuthVerification = true;
                if (sessionErr && isNetworkOrOfflineError(sessionErr)) {
                  markServerUnreachable();
                }
              }
            }
          } catch (sessionFetchErr) {
            if (startupSeq !== authTransitionSeq) return false;
            if (cachedPersistedSession && !isDefinitiveAuthError(sessionFetchErr)) {
              console.warn('[Auth] Session fetch timed out or failed offline; using cached session:', sessionFetchErr);
              session = cachedPersistedSession;
              needsOnlineAuthVerification = true;
              if (isNetworkOrOfflineError(sessionFetchErr)) {
                markServerUnreachable();
              }
            } else {
              throw sessionFetchErr;
            }
          }
        }

        if (startupSeq !== authTransitionSeq) return false;
        if (!session) {
          applyLockedUI();
          return false;
        }

        let prefetchedProfilePromise = null;
        let prefetchedStudentsPromise = null;
        if (!isAppOffline() && !needsOnlineAuthVerification) {
          // Prefetch profile & students in parallel with getUser() to eliminate sequential startup RTTs
          prefetchedProfilePromise = prefetchCurrentUserProfile(session.user);
          prefetchedStudentsPromise = prefetchStudentsList(session.user);
          let userCheck = null;
          let userErr = null;
          try {
            const res = await withNetworkTimeout(sb.auth.getUser(), cachedPersistedSession ? 3500 : 5000);
            userCheck = res && res.data ? res.data : null;
            userErr = res ? res.error : null;
          } catch (fetchErr) {
            userErr = fetchErr;
          }
          if (startupSeq !== authTransitionSeq) return false;

          if (userErr) {
            if (isDefinitiveAuthError(userErr)) {
              console.warn('[Auth] Definitive authentication error:', userErr);
              await performLocalAuthSignOut(sb, { timeoutMs: 4000 });
              if (startupSeq !== authTransitionSeq) return false;
              applyLockedUI();
              return false;
            } else {
              // Transient error or Lie-Fi timeout: keep cached session for offline access
              needsOnlineAuthVerification = true;
              if (isNetworkOrOfflineError(userErr)) {
                markServerUnreachable();
              }
              console.warn('[Auth] Transient network/server error verifying session. Keeping cached session for offline mode:', userErr);
            }
          } else if (!userCheck || !userCheck.user) {
            console.warn('[Auth] User object missing from server response. Signing out.');
            await performLocalAuthSignOut(sb, { timeoutMs: 4000 });
            if (startupSeq !== authTransitionSeq) return false;
            applyLockedUI();
            return false;
          } else {
            needsOnlineAuthVerification = false;
            markServerReachable();
          }
        } else {
          needsOnlineAuthVerification = true;
        }
        return await applyAuthenticatedUI(session, startupSeq, { prefetchedProfilePromise, prefetchedStudentsPromise });
      } catch (e) {
        if (startupSeq !== authTransitionSeq) return false;
        console.warn('[Auth] Unexpected error during authentication startup:', e);
        const fallbackSession = readPersistedAuthSession();
        if (fallbackSession && !isDefinitiveAuthError(e)) {
          needsOnlineAuthVerification = true;
          return await applyAuthenticatedUI(fallbackSession, startupSeq);
        }
        try {
          const { data } = await withNetworkTimeout(sb.auth.getSession(), 3000);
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
