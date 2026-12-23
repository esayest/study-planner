import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { ROOT_DIR, createAppTestContext, createFakeElement } from './harness.mjs';

export const tests = [
  ['cloud sync serializes flushCloudSync & keepalive without overwriting newer edits or returning arrays', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'student-race-1';
    const initialUpdatedAt = '2026-12-15T10:00:00.000Z';

    const state = app.getInitialState();
    state.student.fullName = 'علی رضایی';
    state.student.schoolName = 'مدرسه ۱';
    app.setState(state);
    app.cancelPendingSave();

    let serverRow = {
      id: studentId,
      counselor_id: 'counselor-1',
      full_name: 'علی رضایی',
      field_of_study: state.student.fieldOfStudy,
      weeks_passed: state.student.weeksPassed,
      school_name: 'مدرسه ۱',
      plan_data: structuredClone(state),
      updated_at: initialUpdatedAt,
    };

    let releaseUpdateV1 = null;
    let updateV1Started = null;
    const updateV1StartedPromise = new Promise((resolve) => { updateV1Started = resolve; });
    const updateFiltersSeen = [];

    const mockSupabase = {
      from(table) {
        assert.equal(table, 'students');
        const filters = {};
        let op = 'select';
        let pendingPayload = null;
        const builder = {
          select() { return builder; },
          update(payload) { op = 'update'; pendingPayload = payload; return builder; },
          eq(col, val) { filters[col] = val; return builder; },
          async maybeSingle() {
            if (op === 'select') {
              if (!serverRow || filters.id !== serverRow.id) return { data: null, error: null };
              return { data: { id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at }, error: null };
            }
            updateFiltersSeen.push({ ...filters });
            updateV1Started();
            await new Promise((resolve) => { releaseUpdateV1 = resolve; });
            if (!serverRow || filters.id !== serverRow.id) return { data: null, error: null };
            if (filters.updated_at && filters.updated_at !== serverRow.updated_at) {
              return { data: null, error: null };
            }
            serverRow = { ...serverRow, ...pendingPayload };
            return { data: { ...serverRow }, error: null };
          },
        };
        return builder;
      },
    };

    const keepaliveCalls = [];
    sandbox.fetch = async (url, init) => {
      const parsedUrl = new URL(url);
      const expectedUpdatedAt = parsedUrl.searchParams.get('updated_at');
      const body = JSON.parse(init.body);
      keepaliveCalls.push({ url, expectedUpdatedAt, schoolName: body.school_name, updatedAt: body.updated_at });
      if (expectedUpdatedAt && expectedUpdatedAt !== `eq.${serverRow.updated_at}`) {
        return { ok: true, json: async () => [] };
      }
      serverRow = { ...serverRow, ...body };
      return {
        ok: true,
        json: async () => [{ id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at }],
      };
    };

    sync.setMockClient(mockSupabase);
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'counselor-1' } });
    sync.setActiveStudentTracking(studentId, 'counselor-1', 'علی رضایی', initialUpdatedAt);

    // Edit v1 -> start flushCloudSync and pause mid-UPDATE
    app.getState().student.schoolName = 'مدرسه ۲ (v1)';
    sync.markLocalEditDirty();
    const v1Promise = sync.flushCloudSync({ silent: true });
    await updateV1StartedPromise;

    // Edit v2 while v1 is in-flight, then hide tab and trigger keepalive flush
    app.getState().student.schoolName = 'مدرسه ۳ (v2)';
    sync.markLocalEditDirty();
    sandbox.document.visibilityState = 'hidden';
    const keepaliveAttempt = sync.flushPendingSave({ forUnload: true });
    assert.deepEqual({ ...keepaliveAttempt }, { sent: false, reason: 'inFlight' });
    assert.equal(keepaliveCalls.length, 0, 'Must not dispatch concurrent keepalive PATCH while flushCloudSync is in flight');

    // Release v1 -> should commit v1 with updated_at lock, then chain keepalive for v2 with T1
    releaseUpdateV1();
    const v1Result = await v1Promise;
    assert.equal(v1Result.ok, true);
    assert.equal(updateFiltersSeen[0].updated_at, initialUpdatedAt, 'flushCloudSync UPDATE must include optimistic lock');

    // Await chained keepalive promise and verify it resolves to an object (not an array)
    const chainedPromise = sync.getStatus().cloudSyncInFlightPromise;
    assert.ok(chainedPromise, 'Chained keepalive sync should start for newer v2 edits when tab is hidden');
    const chainedResult = await chainedPromise;
    assert.equal(Array.isArray(chainedResult), false, 'cloudSyncInFlightPromise must not resolve to an array');
    assert.equal(chainedResult.ok, true);
    assert.equal(keepaliveCalls.length, 1);
    assert.equal(keepaliveCalls[0].schoolName, 'مدرسه ۳ (v2)');
    assert.equal(serverRow.school_name, 'مدرسه ۳ (v2)', 'Server must hold v2, never overwritten by stale v1');
    assert.equal(sync.getStatus().pendingCloudSync, false);
    assert.equal(sync.getStatus().activeStudentUpdatedAt, serverRow.updated_at);
    app.cancelPendingSave();
  }],
  ['flushCloudSync detects remote conflict between SELECT and UPDATE without clobbering or clearing tracking', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'student-conflict-1';
    const initialUpdatedAt = '2026-12-15T10:00:00.000Z';
    const remoteUpdatedAt = '2026-12-15T10:05:00.000Z';

    const state = app.getInitialState();
    state.student.fullName = 'سارا محمدی';
    state.student.schoolName = 'نسخه محلی';
    app.setState(state);
    app.cancelPendingSave();

    let serverRow = {
      id: studentId,
      counselor_id: 'counselor-1',
      full_name: 'سارا محمدی',
      school_name: 'نسخه اولیه',
      updated_at: initialUpdatedAt,
    };
    let selectCount = 0;

    const mockSupabase = {
      from() {
        const filters = {};
        let op = 'select';
        let pendingPayload = null;
        const builder = {
          select() { return builder; },
          update(payload) { op = 'update'; pendingPayload = payload; return builder; },
          eq(col, val) { filters[col] = val; return builder; },
          async maybeSingle() {
            if (op === 'select') {
              selectCount += 1;
              const snapshot = { id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at };
              // Simulate another device updating the row right after initial SELECT passes
              if (selectCount === 1) {
                serverRow = { ...serverRow, school_name: 'نسخه دستگاه دیگر', updated_at: remoteUpdatedAt };
              }
              return { data: snapshot, error: null };
            }
            if (filters.updated_at && filters.updated_at !== serverRow.updated_at) {
              return { data: null, error: null };
            }
            serverRow = { ...serverRow, ...pendingPayload };
            return { data: { ...serverRow }, error: null };
          },
        };
        return builder;
      },
    };

    sync.setMockClient(mockSupabase);
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'counselor-1' } });
    sync.setActiveStudentTracking(studentId, 'counselor-1', 'سارا محمدی', initialUpdatedAt);
    sync.markLocalEditDirty();

    const res = await sync.flushCloudSync({ silent: true });
    assert.equal(res.ok, false);
    assert.equal(res.conflict, true);
    assert.equal(res.serverUpdatedAt, remoteUpdatedAt);
    assert.equal(serverRow.school_name, 'نسخه دستگاه دیگر', 'Concurrent remote edit must not be overwritten');
    assert.equal(sync.getStatus().activeStudentId, studentId, 'Must not treat optimistic-lock mismatch as notFound');
    assert.equal(sync.getStatus().pendingCloudSync, true);
    app.cancelPendingSave();
  }],
  ['keepalive rejects expired JWTs and conflict detection catches clock skew & sub-second edits', (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const state = app.getInitialState();
    state.student.fullName = 'رضا احمدی';
    app.setState(state);
    app.cancelPendingSave();

    let fetchCalled = false;
    sandbox.fetch = async () => { fetchCalled = true; return { ok: true, json: async () => [] }; };

    sync.setAuthSession({
      access_token: 'expired-tok',
      expires_at: Math.floor(Date.now() / 1000) - 60,
      user: { id: 'counselor-1' },
    });
    sync.setActiveStudentTracking('student-exp-1', 'counselor-1', 'رضا احمدی', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();

    const res = sync.flushCloudSyncKeepalive();
    assert.deepEqual({ ...res }, { sent: false, reason: 'tokenExpired' });
    assert.equal(fetchCalled, false, 'Expired JWT must not fire keepalive PATCH');

    // Clock skew (remote earlier than local) and sub-second changes must both register as changed
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:08.000Z', '2026-12-15T10:00:10.000Z'), true);
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:10.250Z', '2026-12-15T10:00:10.000Z'), true);
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:10.000+00:00', '2026-12-15T10:00:10.000Z'), false);
    app.cancelPendingSave();
  }],
  ['sw.js push deep links stay within subpath scope, queue while locked, and confirm modals carry .no-print', (html) => {
    // 1. Validate sw.js buildSafePushTargetUrl directly in an isolated VM
    const swCode = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
    const swSandbox = {
      URL,
      self: {
        addEventListener: () => {},
        registration: { scope: 'https://esayest.github.io/study-planner/' },
      },
    };
    vm.createContext(swSandbox);
    vm.runInContext(swCode, swSandbox, { filename: 'sw.js' });
    assert.equal(
      swSandbox.buildSafePushTargetUrl({ url: '/?student=abc', studentId: 'abc' }, 'https://esayest.github.io/study-planner/'),
      'https://esayest.github.io/study-planner/?student=abc'
    );
    assert.equal(
      swSandbox.buildSafePushTargetUrl({ studentId: 'abc' }, 'https://esayest.github.io/study-planner/'),
      'https://esayest.github.io/study-planner/?student=abc'
    );
    assert.equal(
      swSandbox.buildSafePushTargetUrl({ url: 'https://evil.example/phish', studentId: 'abc' }, 'https://esayest.github.io/study-planner/'),
      'https://esayest.github.io/study-planner/?student=abc'
    );

    // 2. Push target arriving while unauthenticated is queued and consumed on login
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    assert.equal(sync.handlePushNavigationTarget({ studentId: 'stu-42', openStudents: false }), false);
    assert.deepEqual(
      { ...sync.consumePendingPushNavigationParams() },
      { studentId: 'stu-42', openStudents: false }
    );
    assert.equal(sync.consumePendingPushNavigationParams(), null);

    // 3. Dynamic confirm modal includes .no-print so it never prints over A4 pages
    let createdModal = null;
    sandbox.document.body.appendChild = (el) => { createdModal = el; };
    app.showConfirmModal({ title: 'تست', message: 'پیام تست' });
    assert.ok(createdModal && createdModal.className.includes('no-print'), 'Confirm modal overlay must include .no-print');
    app.cancelPendingSave();
  }],
  ['sync conflict modal closes cleanly on sign-out and respects deferral after dismissal', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'student-defer-1';
    const initialUpdatedAt = '2026-12-15T10:00:00.000Z';
    const remoteUpdatedAt = '2026-12-15T10:05:00.000Z';

    const state = app.getInitialState();
    state.student.fullName = 'نرگس کریمی';
    app.setState(state);
    app.cancelPendingSave();

    const overlays = [];
    const cancelListeners = [];
    const origCreateEl = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const el = origCreateEl(tag);
      el.isConnected = true;
      el.remove = () => {
        el.isConnected = false;
        const idx = overlays.indexOf(el);
        if (idx >= 0) overlays.splice(idx, 1);
      };
      const cancelBtn = origCreateEl('button');
      cancelBtn.addEventListener = (type, fn) => { if (type === 'click') cancelListeners.push(fn); };
      el.querySelector = (sel) => (sel === '#btn-sync-conflict-cancel' ? cancelBtn : null);
      return el;
    };
    sandbox.document.body.appendChild = (el) => { overlays.push(el); };
    sandbox.document.querySelectorAll = (sel) => (sel === '#sync-conflict-modal-overlay' ? overlays.slice() : []);

    const mockSupabase = {
      from() {
        const builder = {
          select() { return builder; },
          eq() { return builder; },
          async maybeSingle() {
            return { data: { id: studentId, full_name: 'نرگس کریمی', updated_at: remoteUpdatedAt }, error: null };
          },
        };
        return builder;
      },
    };
    sync.setMockClient(mockSupabase);
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'counselor-1' } });
    sync.setActiveStudentTracking(studentId, 'counselor-1', 'نرگس کریمی', initialUpdatedAt);
    sync.markLocalEditDirty();

    // First conflict opens modal
    const r1 = await sync.flushCloudSync({ silent: true });
    assert.equal(r1.conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, true);
    assert.equal(overlays.length, 1);

    // Dismissing with "فعلاً دست نزن" defers this conflict
    cancelListeners.pop()();
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);
    assert.equal(sync.getStatus().deferredSyncConflictKey, `${studentId}|${remoteUpdatedAt}`);

    // Subsequent silent sync does NOT pop the modal back up
    const r2 = await sync.flushCloudSync({ silent: true });
    assert.equal(r2.conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);

    // Explicit non-silent sync DOES show the modal again, and closeSyncConflictModal(true) removes it cleanly
    const r3 = await sync.flushCloudSync({ silent: false });
    assert.equal(r3.conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, true);
    sync.closeSyncConflictModal(true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);
    assert.equal(overlays.length, 0);
    app.cancelPendingSave();
  }],
  ['logout falls back to local signOut when network signOut fails or browser is offline', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const signOutCalls = [];
    const wireAutoConfirm = () => {
      sandbox.document.body.appendChild = (overlay) => {
        const confirmBtn = createFakeElement('btn-modal-confirm');
        const origQuery = overlay.querySelector;
        overlay.querySelector = (sel) => (sel === '#btn-modal-confirm' ? confirmBtn : origQuery(sel));
        setTimeout(() => confirmBtn.dispatchEvent(new Event('click')), 0);
      };
    };

    // Case 1: online global signOut returns an error -> must invoke scope: 'local'
    wireAutoConfirm();
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'u-logout-1' } });
    sync.setUserProfile({ id: 'u-logout-1', role: 'counselor', display_name: 'مشاور ۱' });
    sync.setMockClient({
      auth: {
        signOut: async (opts) => {
          signOutCalls.push(opts || null);
          if (!opts) return { error: new Error('network failed') };
          return { error: null };
        },
      },
    });
    sync.handleLogout();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(signOutCalls.length, 2);
    assert.equal(signOutCalls[0], null);
    assert.deepEqual({ ...signOutCalls[1] }, { scope: 'local' });

    // Case 2: offline -> directly calls scope: 'local'
    signOutCalls.length = 0;
    sandbox.navigator.onLine = false;
    sync.setAuthSession({ access_token: 'tok-2', user: { id: 'u-logout-2' } });
    sync.handleLogout();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(signOutCalls.length, 1);
    assert.deepEqual({ ...signOutCalls[0] }, { scope: 'local' });
    app.cancelPendingSave();
  }],
  ['manual save and force-overwrite errors after a prior sync are not swallowed', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'stu-manual-err';
    const state = app.getInitialState();
    state.student.fullName = 'نرگس راد';
    app.setState(state);
    app.cancelPendingSave();

    let shouldFail = false;
    sync.setMockClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: studentId, full_name: 'نرگس راد', updated_at: '2026-12-15T10:00:00.000Z' },
              error: null,
            }),
          }),
        }),
        update: (payload) => {
          const chain = {
            eq: () => chain,
            select: () => ({
              maybeSingle: async () => {
                if (shouldFail) {
                  return { data: null, error: { message: 'Bad Request', status: 400 } };
                }
                return {
                  data: {
                    id: studentId,
                    counselor_id: 'c-1',
                    full_name: payload.full_name,
                    field_of_study: payload.field_of_study,
                    weeks_passed: payload.weeks_passed,
                    school_name: payload.school_name,
                    updated_at: payload.updated_at,
                  },
                  error: null,
                };
              },
            }),
          };
          return chain;
        },
      }),
    });
    sync.setAuthSession({ access_token: 'tok', user: { id: 'c-1' } });
    sync.setActiveStudentTracking(studentId, 'c-1', 'نرگس راد', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();

    // First sync succeeds -> lastSyncedEditVersion === localEditVersion
    const first = await sync.flushCloudSync({ silent: true });
    assert.equal(first.ok, true);
    assert.equal(sync.getStatus().lastSyncedEditVersion, sync.getStatus().localEditVersion);

    // Subsequent manual save fails with non-retryable 400 -> must set cloudSyncFailed = true (not swallowed!)
    shouldFail = true;
    sync.saveCurrentPlanAsStudent();
    await new Promise((r) => setTimeout(r, 25));
    const st = sync.getStatus();
    assert.equal(st.cloudSyncFailed, true, 'Manual save error must set cloudSyncFailed instead of being swallowed');
    assert.equal(st.pendingCloudSync, true);
    app.cancelPendingSave();
  }],
  ['startup blank fallback without local draft clears stale activeStudentId instead of binding empty plan', async (html) => {
    const { app, sandbox, storage } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const uid = 'u-startup-offline';
    storage.set(`forootan_kia_active_student_${uid}`, 'stu-server-real');
    storage.set(`forootan_kia_active_student_name_${uid}`, 'امیرحسین واقعی');
    storage.set(`forootan_kia_active_student_updated_at_${uid}`, '2026-12-15T10:00:00.000Z');
    sandbox.navigator.onLine = false;
    sync.setAuthSession({ access_token: 'tok', user: { id: uid } });
    sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور تست' });

    await sync.loadWorkspaceForCurrentUser();
    assert.equal(sync.getStatus().activeStudentId, null, 'Offline blank fallback must not stay bound to server student');
    assert.equal(storage.has(`forootan_kia_active_student_${uid}`), false);
    app.cancelPendingSave();
  }],
  ['keepalive blocks during unresolved conflict or failed sync and does not lock unnamed initial name', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'stu-ka-1';
    const state = app.getInitialState();
    state.student.fullName = 'عل';
    app.setState(state);
    app.cancelPendingSave();

    let fetchCount = 0;
    sandbox.fetch = async () => {
      fetchCount += 1;
      return {
        ok: true,
        json: async () => [{ id: studentId, full_name: 'عل', updated_at: '2026-12-15T10:05:00.000Z' }],
      };
    };

    sync.setAuthSession({
      access_token: 'valid-tok',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'c-1' },
    });
    sync.setActiveStudentTracking(studentId, 'c-1', 'دانش‌آموز بدون نام', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();

    // Conflict modal open -> keepalive must NOT dispatch
    sync.setSyncConflictModalOpen(true);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'conflict' });
    sync.setSyncConflictModalOpen(false);

    // Deferred conflict -> keepalive must NOT dispatch
    sync.setDeferredSyncConflictKey(`${studentId}|2026-12-15T10:01:00.000Z`);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'conflict' });
    sync.setDeferredSyncConflictKey('');

    // Permanent sync failure -> keepalive must NOT dispatch
    sync.setCloudSyncFailed(true);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'syncFailed' });
    sync.setCloudSyncFailed(false);
    assert.equal(fetchCount, 0);

    // Unnamed student keepalive succeeds -> must NOT lock activeStudentOriginalName to partial name 'عل'
    const kaRes = sync.flushCloudSyncKeepalive();
    assert.deepEqual({ ...kaRes }, { sent: true, reason: 'dispatched' });
    await sync.getStatus().cloudSyncInFlightPromise;
    assert.equal(sync.getStatus().activeStudentOriginalName, 'دانش‌آموز بدون نام');
    app.getState().student.fullName = 'علی رضایی';
    assert.equal(sync.hasActiveStudentNameChanged(), false);
    app.cancelPendingSave();
  }],
  ['session sign-out aborts reset flush, New Plan invalidates background openStudentById, and createNewCloudStudent preserves mid-flight edits', async (html) => {
    const { app, sandbox, ensureElement } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;

    // 1. Sign-out during flushActiveStudentBeforeReset must return false
    let releaseSync = null;
    sync.setMockClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: () => new Promise((resolve) => {
              releaseSync = () => resolve({ data: { id: 'stu-a', full_name: 'الف', updated_at: '2026-12-15T10:00:00.000Z' }, error: null });
            }),
          }),
        }),
        update: () => {
          const chain = {
            eq: () => chain,
            select: () => ({ maybeSingle: async () => ({ data: { id: 'stu-a', full_name: 'الف', updated_at: '2026-12-15T10:01:00.000Z' }, error: null }) }),
          };
          return chain;
        },
      }),
    });
    const stA = app.getInitialState();
    stA.student.fullName = 'الف';
    app.setState(stA);
    app.cancelPendingSave();
    sync.setAuthSession({ access_token: 'tok-a', user: { id: 'u-a' } });
    sync.setActiveStudentTracking('stu-a', 'u-a', 'الف', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();
    const resetFlushPromise = sync.flushActiveStudentBeforeReset();
    sync.resetWorkspaceOnSignOut();
    releaseSync();
    assert.equal(await resetFlushPromise, false, 'Sign-out mid-flush must abort reset');

    // 2. Background openStudentById must not clobber handleNewPlan
    let resolveBgOpen = null;
    sync.setAuthSession({ access_token: 'tok-b', user: { id: 'u-b' } });
    sync.setUserProfile({ id: 'u-b', role: 'counselor', display_name: 'مشاور ب' });
    sync.setMockClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: () => new Promise((resolve) => {
              const remotePlan = app.getInitialState();
              remotePlan.student.fullName = 'پرونده قدیمی';
              resolveBgOpen = () => resolve({
                data: { id: 'stu-old', counselor_id: 'u-b', full_name: 'پرونده قدیمی', plan_data: remotePlan, updated_at: '2026-12-15T10:00:00.000Z' },
                error: null,
              });
            }),
          }),
        }),
      }),
    });
    const bgOpenPromise = sync.openStudentById('stu-old', { abortOnLocalEdit: true, silent: true });
    sandbox.document.body.appendChild = (overlay) => {
      const confirmBtn = createFakeElement('btn-modal-confirm');
      const origQuery = overlay.querySelector;
      overlay.querySelector = (sel) => (sel === '#btn-modal-confirm' ? confirmBtn : origQuery(sel));
      setTimeout(() => confirmBtn.dispatchEvent(new Event('click')), 0);
    };
    sync.handleNewPlan();
    await new Promise((r) => setTimeout(r, 25));
    resolveBgOpen();
    assert.equal(await bgOpenPromise, false, 'Stale background openStudentById must abort after New Plan');
    assert.equal(app.getState().student.fullName, '');

    // 3. createNewCloudStudent({ fromCurrentState: true }) preserves edits typed while insert is in-flight
    let resolveInsert = null;
    const planToSave = app.getInitialState();
    planToSave.student.fullName = 'سارا جدید';
    planToSave.planner.blocks[0].sat.topic = 'نسخه اول';
    app.setState(planToSave);
    app.cancelPendingSave();
    sync.setStudentsListCache([]);
    sync.setMockClient({
      from: () => ({
        insert: (payload) => ({
          select: () => ({
            single: () => new Promise((resolve) => {
              resolveInsert = () => resolve({
                data: {
                  id: 'stu-new-1',
                  counselor_id: 'u-b',
                  full_name: payload.full_name,
                  plan_data: payload.plan_data,
                  updated_at: '2026-12-15T11:00:00.000Z',
                },
                error: null,
              });
            }),
          }),
        }),
      }),
    });
    const createPromise = sync.createNewCloudStudent({ fromCurrentState: true });
    await new Promise((r) => setTimeout(r, 0));
    // User types while insert is in flight
    app.getState().planner.blocks[0].sat.topic = 'ویرایش حین ذخیره';
    sync.markLocalEditDirty();
    resolveInsert();
    const created = await createPromise;
    assert.equal(created?.id, 'stu-new-1');
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'ویرایش حین ذخیره');
    assert.equal(sync.getStatus().pendingCloudSync, true);
    app.cancelPendingSave();

    // 4. Duplicate update uses monotonic getNextSyncTimestamp (never earlier than dupStudent.updated_at)
    let capturedUpdateTimestamp = null;
    sync.setActiveStudentTracking(null);
    sync.setStudentsListCache([{ id: 'stu-dup', counselor_id: 'u-b', full_name: 'سارا جدید', updated_at: '2099-01-01T00:00:00.000Z' }]);
    sync.setMockClient({
      from: () => ({
        update: (payload) => {
          capturedUpdateTimestamp = payload.updated_at;
          return {
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'stu-dup',
                    counselor_id: 'u-b',
                    full_name: payload.full_name,
                    plan_data: payload.plan_data,
                    updated_at: payload.updated_at,
                  },
                  error: null,
                }),
              }),
            }),
          };
        },
      }),
    });
    await sync.createNewCloudStudent({ fromCurrentState: true });
    assert.ok(Date.parse(capturedUpdateTimestamp) > Date.parse('2099-01-01T00:00:00.000Z'));

    // 5. resetWorkspaceOnSignOut clears admin counselor filter & modal DOM completely
    const filterEl = ensureElement('students-counselor-filter');
    filterEl.classList.remove('hidden');
    filterEl.innerHTML = '<option value="c2">مشاور مخفی</option>';
    filterEl.value = 'c2';
    const searchEl = ensureElement('students-search-input');
    searchEl.value = 'جستجو';
    const listEl = ensureElement('students-modal-list');
    listEl.innerHTML = '<div>leak</div>';
    const adminListEl = ensureElement('admin-counselors-list');
    adminListEl.innerHTML = '<div>admin-leak</div>';
    const newPassEl = ensureElement('new-counselor-password');
    newPassEl.type = 'text';
    newPassEl.value = 'secret123';

    sync.resetWorkspaceOnSignOut();
    assert.equal(filterEl.classList.contains('hidden'), true);
    assert.equal(filterEl.value, '');
    assert.equal(filterEl.innerHTML.includes('مشاور مخفی'), false);
    assert.equal(searchEl.value, '');
    assert.equal(listEl.innerHTML, '');
    assert.equal(adminListEl.innerHTML, '');
    assert.equal(newPassEl.value, '');
    assert.equal(newPassEl.type, 'password');

    // Offline counselor opening Students modal also enforces hidden/empty counselor filter
    filterEl.classList.remove('hidden');
    filterEl.value = 'c2';
    ensureElement('students-manager-modal');
    sandbox.navigator.onLine = false;
    sync.setUserProfile({ id: 'u-c', role: 'counselor', display_name: 'مشاور' });
    sync.openStudentsModal();
    assert.equal(filterEl.classList.contains('hidden'), true);
    assert.equal(filterEl.value, '');
    app.cancelPendingSave();
  }],
];
