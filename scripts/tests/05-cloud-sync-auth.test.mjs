import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { ROOT_DIR, createAppTestContext, createFakeElement, wireAutoConfirm } from './harness.mjs';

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

    let serverRow = { id: studentId, counselor_id: 'c1', full_name: 'علی رضایی', school_name: 'مدرسه ۱', plan_data: structuredClone(state), updated_at: initialUpdatedAt };
    let releaseUpdateV1 = null;
    let updateV1Started = null;
    const updateV1StartedPromise = new Promise((r) => { updateV1Started = r; });
    const updateFiltersSeen = [];

    sync.setMockClient({
      from(table) {
        assert.equal(table, 'students');
        const filters = {};
        let op = 'select';
        let pendingPayload = null;
        const b = {
          select: () => b,
          update: (p) => { op = 'update'; pendingPayload = p; return b; },
          eq: (k, v) => { filters[k] = v; return b; },
          async maybeSingle() {
            if (op === 'select') return { data: filters.id === serverRow.id ? { id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at } : null, error: null };
            updateFiltersSeen.push({ ...filters });
            updateV1Started();
            await new Promise((r) => { releaseUpdateV1 = r; });
            if (filters.updated_at && filters.updated_at !== serverRow.updated_at) return { data: null, error: null };
            serverRow = { ...serverRow, ...pendingPayload };
            return { data: { ...serverRow }, error: null };
          },
        };
        return b;
      },
    });

    const keepaliveCalls = [];
    sandbox.fetch = async (url, init) => {
      const expectedUpdatedAt = new URL(url).searchParams.get('updated_at');
      const body = JSON.parse(init.body);
      keepaliveCalls.push({ expectedUpdatedAt, schoolName: body.school_name });
      if (expectedUpdatedAt && expectedUpdatedAt !== `eq.${serverRow.updated_at}`) return { ok: true, json: async () => [] };
      serverRow = { ...serverRow, ...body };
      return { ok: true, json: async () => [{ id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at }] };
    };

    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'c1' } });
    sync.setActiveStudentTracking(studentId, 'c1', 'علی رضایی', initialUpdatedAt);

    app.getState().student.schoolName = 'مدرسه ۲ (v1)';
    sync.markLocalEditDirty();
    const v1Promise = sync.flushCloudSync({ silent: true });
    await updateV1StartedPromise;

    app.getState().student.schoolName = 'مدرسه ۳ (v2)';
    sync.markLocalEditDirty();
    sandbox.document.visibilityState = 'hidden';
    assert.deepEqual({ ...sync.flushPendingSave({ forUnload: true }) }, { sent: false, reason: 'inFlight' });
    assert.equal(keepaliveCalls.length, 0);

    releaseUpdateV1();
    assert.equal((await v1Promise).ok, true);
    assert.equal(updateFiltersSeen[0].updated_at, initialUpdatedAt);

    const chainedResult = await sync.getStatus().cloudSyncInFlightPromise;
    assert.equal(Array.isArray(chainedResult), false);
    assert.equal(chainedResult.ok, true);
    assert.equal(keepaliveCalls.length, 1);
    assert.equal(serverRow.school_name, 'مدرسه ۳ (v2)');
    assert.equal(sync.getStatus().pendingCloudSync, false);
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

    let serverRow = { id: studentId, counselor_id: 'c1', full_name: 'سارا محمدی', school_name: 'نسخه اولیه', updated_at: initialUpdatedAt };
    let selectCount = 0;
    sync.setMockClient({
      from() {
        const filters = {};
        let op = 'select';
        let pendingPayload = null;
        const b = {
          select: () => b,
          update: (p) => { op = 'update'; pendingPayload = p; return b; },
          eq: (k, v) => { filters[k] = v; return b; },
          async maybeSingle() {
            if (op === 'select') {
              const snap = { id: serverRow.id, full_name: serverRow.full_name, updated_at: serverRow.updated_at };
              if (++selectCount === 1) serverRow = { ...serverRow, school_name: 'نسخه دستگاه دیگر', updated_at: remoteUpdatedAt };
              return { data: snap, error: null };
            }
            if (filters.updated_at && filters.updated_at !== serverRow.updated_at) return { data: null, error: null };
            serverRow = { ...serverRow, ...pendingPayload };
            return { data: { ...serverRow }, error: null };
          },
        };
        return b;
      },
    });
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'c1' } });
    sync.setActiveStudentTracking(studentId, 'c1', 'سارا محمدی', initialUpdatedAt);
    sync.markLocalEditDirty();

    const res = await sync.flushCloudSync({ silent: true });
    assert.equal(res.ok, false);
    assert.equal(res.conflict, true);
    assert.equal(res.serverUpdatedAt, remoteUpdatedAt);
    assert.equal(serverRow.school_name, 'نسخه دستگاه دیگر');
    assert.equal(sync.getStatus().activeStudentId, studentId);
    assert.equal(sync.getStatus().pendingCloudSync, true);
  }],

  ['keepalive rejects expired JWTs, blocks during conflicts/failures, preserves unnamed lock, and detects clock skew', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'stu-ka-1';
    const state = app.getInitialState();
    state.student.fullName = 'عل';
    app.setState(state);

    let fetchCount = 0;
    sandbox.fetch = async () => {
      fetchCount += 1;
      return { ok: true, json: async () => [{ id: studentId, full_name: 'عل', updated_at: '2026-12-15T10:05:00.000Z' }] };
    };

    // 1. Expired JWT blocked
    sync.setAuthSession({ access_token: 'expired', expires_at: Math.floor(Date.now() / 1000) - 60, user: { id: 'c1' } });
    sync.setActiveStudentTracking(studentId, 'c1', 'دانش‌آموز بدون نام', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'tokenExpired' });

    // Clock skew & sub-second timestamp change detection
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:08.000Z', '2026-12-15T10:00:10.000Z'), true);
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:10.250Z', '2026-12-15T10:00:10.000Z'), true);
    assert.equal(sync.hasRemoteTimestampChanged('2026-12-15T10:00:10.000+00:00', '2026-12-15T10:00:10.000Z'), false);

    // 2. Valid JWT still blocked during open conflict, deferred conflict, or syncFailed
    sync.setAuthSession({ access_token: 'valid', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'c1' } });
    sync.setSyncConflictModalOpen(true);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'conflict' });
    sync.setSyncConflictModalOpen(false);
    sync.setDeferredSyncConflictKey(`${studentId}|2026-12-15T10:01:00.000Z`);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'conflict' });
    sync.setDeferredSyncConflictKey('');
    sync.setCloudSyncFailed(true);
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: false, reason: 'syncFailed' });
    sync.setCloudSyncFailed(false);
    assert.equal(fetchCount, 0);

    // 3. Unnamed student keepalive does not lock activeStudentOriginalName to partial typing
    assert.deepEqual({ ...sync.flushCloudSyncKeepalive() }, { sent: true, reason: 'dispatched' });
    await sync.getStatus().cloudSyncInFlightPromise;
    assert.equal(sync.getStatus().activeStudentOriginalName, 'دانش‌آموز بدون نام');
    app.getState().student.fullName = 'علی رضایی';
    assert.equal(sync.hasActiveStudentNameChanged(), false);
  }],

  ['sw.js push deep links stay within subpath scope, queue while locked, and confirm modals carry .no-print', (html) => {
    const swCode = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
    const swSandbox = { URL, self: { addEventListener: () => {}, registration: { scope: 'https://esayest.github.io/study-planner/' } } };
    vm.createContext(swSandbox);
    vm.runInContext(swCode, swSandbox, { filename: 'sw.js' });
    const scope = 'https://esayest.github.io/study-planner/';
    assert.equal(swSandbox.buildSafePushTargetUrl({ url: '/?student=abc', studentId: 'abc' }, scope), `${scope}?student=abc`);
    assert.equal(swSandbox.buildSafePushTargetUrl({ studentId: 'abc' }, scope), `${scope}?student=abc`);
    assert.equal(swSandbox.buildSafePushTargetUrl({ url: 'https://evil.example/phish', studentId: 'abc' }, scope), `${scope}?student=abc`);

    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    assert.equal(sync.handlePushNavigationTarget({ studentId: 'stu-42', openStudents: false }), false);
    assert.deepEqual({ ...sync.consumePendingPushNavigationParams() }, { studentId: 'stu-42', openStudents: false });
    assert.equal(sync.consumePendingPushNavigationParams(), null);

    let createdModal = null;
    sandbox.document.body.appendChild = (el) => { createdModal = el; };
    app.showConfirmModal({ title: 'تست', message: 'پیام تست' });
    assert.ok(createdModal?.className.includes('no-print'));
  }],

  ['sync conflict modal respects deferral after dismissal and closes cleanly on sign-out', async (html) => {
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const studentId = 'student-defer-1';
    const remoteUpdatedAt = '2026-12-15T10:05:00.000Z';

    const state = app.getInitialState();
    state.student.fullName = 'نرگس کریمی';
    app.setState(state);

    const overlays = [];
    const cancelListeners = [];
    const origCreateEl = sandbox.document.createElement;
    sandbox.document.createElement = (tag) => {
      const el = origCreateEl(tag);
      el.isConnected = true;
      el.remove = () => { el.isConnected = false; const i = overlays.indexOf(el); if (i >= 0) overlays.splice(i, 1); };
      const cancelBtn = origCreateEl('button');
      cancelBtn.addEventListener = (type, fn) => { if (type === 'click') cancelListeners.push(fn); };
      el.querySelector = (sel) => (sel === '#btn-sync-conflict-cancel' ? cancelBtn : null);
      return el;
    };
    sandbox.document.body.appendChild = (el) => overlays.push(el);
    sandbox.document.querySelectorAll = (sel) => (sel === '#sync-conflict-modal-overlay' ? overlays.slice() : []);

    sync.setMockClient({
      from: () => {
        const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: { id: studentId, full_name: 'نرگس کریمی', updated_at: remoteUpdatedAt }, error: null }) };
        return b;
      },
    });
    sync.setAuthSession({ access_token: 'tok-1', user: { id: 'c1' } });
    sync.setActiveStudentTracking(studentId, 'c1', 'نرگس کریمی', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();

    assert.equal((await sync.flushCloudSync({ silent: true })).conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, true);

    cancelListeners.pop()();
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);
    assert.equal(sync.getStatus().deferredSyncConflictKey, `${studentId}|${remoteUpdatedAt}`);

    assert.equal((await sync.flushCloudSync({ silent: true })).conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);

    assert.equal((await sync.flushCloudSync({ silent: false })).conflict, true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, true);
    sync.closeSyncConflictModal(true);
    assert.equal(sync.getStatus().isSyncConflictModalOpen, false);
    assert.equal(overlays.length, 0);
  }],

  ['logout falls back to local signOut when network fails or offline, and offline blank startup clears stale tracking', async (html) => {
    // 1. Logout local fallback (online network error + offline)
    {
      const { sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
      const sync = sandbox.cloudSyncTest;
      const signOutCalls = [];
      wireAutoConfirm(sandbox);
      sync.setAuthSession({ access_token: 'tok-1', user: { id: 'u1' } });
      sync.setUserProfile({ id: 'u1', role: 'counselor', display_name: 'مشاور ۱' });
      sync.setMockClient({
        auth: {
          signOut: async (opts) => {
            signOutCalls.push(opts || null);
            return !opts ? { error: new Error('network failed') } : { error: null };
          },
        },
      });
      sync.handleLogout();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(signOutCalls.length, 2);
      assert.equal(signOutCalls[0], null);
      assert.deepEqual({ ...signOutCalls[1] }, { scope: 'local' });

      signOutCalls.length = 0;
      sandbox.navigator.onLine = false;
      sync.setAuthSession({ access_token: 'tok-2', user: { id: 'u2' } });
      sync.handleLogout();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(signOutCalls.length, 1);
      assert.deepEqual({ ...signOutCalls[0] }, { scope: 'local' });
    }

    // 2. Startup blank fallback without local draft clears stale activeStudentId
    {
      const { sandbox, storage } = createAppTestContext({ html, exposeCloudSyncForTest: true });
      const sync = sandbox.cloudSyncTest;
      const uid = 'u-startup-offline';
      storage.set(`forootan_kia_active_student_${uid}`, 'stu-server-real');
      storage.set(`forootan_kia_active_student_name_${uid}`, 'امیرحسین واقعی');
      storage.set(`forootan_kia_active_student_updated_at_${uid}`, '2026-12-15T10:00:00.000Z');
      sandbox.navigator.onLine = false;
      sync.setAuthSession({ access_token: 'tok', user: { id: uid } });
      sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور' });

      await sync.loadWorkspaceForCurrentUser();
      assert.equal(sync.getStatus().activeStudentId, null);
      assert.equal(storage.has(`forootan_kia_active_student_${uid}`), false);
    }
  }],

  ['manual save errors are not swallowed, sign-out aborts reset flush, New Plan invalidates background open, and createNewCloudStudent handles mid-flight edits', async (html) => {
    const { app, sandbox, ensureElement } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;

    // 1. Manual save non-retryable 400 after prior sync sets cloudSyncFailed
    const studentId = 'stu-manual-err';
    const state = app.getInitialState();
    state.student.fullName = 'نرگس راد';
    app.setState(state);
    let shouldFail = false;
    sync.setMockClient({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: studentId, full_name: 'نرگس راد', updated_at: '2026-12-15T10:00:00.000Z' }, error: null }) }) }),
        update: (p) => {
          const chain = {
            eq: () => chain,
            select: () => ({ maybeSingle: async () => (shouldFail ? { data: null, error: { message: 'Bad Request', status: 400 } } : { data: { id: studentId, counselor_id: 'c1', ...p }, error: null }) }),
          };
          return chain;
        },
      }),
    });
    sync.setAuthSession({ access_token: 'tok', user: { id: 'c1' } });
    sync.setActiveStudentTracking(studentId, 'c1', 'نرگس راد', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();
    assert.equal((await sync.flushCloudSync({ silent: true })).ok, true);

    shouldFail = true;
    sync.saveCurrentPlanAsStudent();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(sync.getStatus().cloudSyncFailed, true);
    assert.equal(sync.getStatus().pendingCloudSync, true);

    // 2. Sign-out mid-flush aborts flushActiveStudentBeforeReset
    let releaseSync = null;
    sync.setMockClient({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: () => new Promise((r) => { releaseSync = () => r({ data: { id: 'stu-a', full_name: 'الف', updated_at: '2026-12-15T10:00:00.000Z' }, error: null }); }) }) }),
        update: () => { const c = { eq: () => c, select: () => ({ maybeSingle: async () => ({ data: { id: 'stu-a', full_name: 'الف', updated_at: '2026-12-15T10:01:00.000Z' }, error: null }) }) }; return c; },
      }),
    });
    const stA = app.getInitialState();
    stA.student.fullName = 'الف';
    app.setState(stA);
    sync.setAuthSession({ access_token: 'tok-a', user: { id: 'u-a' } });
    sync.setActiveStudentTracking('stu-a', 'u-a', 'الف', '2026-12-15T10:00:00.000Z');
    sync.markLocalEditDirty();
    const resetFlushPromise = sync.flushActiveStudentBeforeReset();
    sync.resetWorkspaceOnSignOut();
    releaseSync();
    assert.equal(await resetFlushPromise, false);

    // 3. New Plan invalidates stale background openStudentById
    let resolveBgOpen = null;
    sync.setAuthSession({ access_token: 'tok-b', user: { id: 'u-b' } });
    sync.setUserProfile({ id: 'u-b', role: 'counselor', display_name: 'مشاور ب' });
    sync.setMockClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: () => new Promise((r) => {
              const p = app.getInitialState();
              p.student.fullName = 'پرونده قدیمی';
              resolveBgOpen = () => r({ data: { id: 'stu-old', counselor_id: 'u-b', full_name: 'پرونده قدیمی', plan_data: p, updated_at: '2026-12-15T10:00:00.000Z' }, error: null });
            }),
          }),
        }),
      }),
    });
    const bgOpenPromise = sync.openStudentById('stu-old', { abortOnLocalEdit: true, silent: true });
    wireAutoConfirm(sandbox);
    sync.handleNewPlan();
    await new Promise((r) => setTimeout(r, 20));
    resolveBgOpen();
    assert.equal(await bgOpenPromise, false);
    assert.equal(app.getState().student.fullName, '');

    // 4. createNewCloudStudent preserves mid-flight edits & uses monotonic timestamp for duplicate update
    let resolveInsert = null;
    const planToSave = app.getInitialState();
    planToSave.student.fullName = 'سارا جدید';
    planToSave.planner.blocks[0].sat.topic = 'نسخه اول';
    app.setState(planToSave);
    sync.setStudentsListCache([]);
    sync.setMockClient({
      from: () => ({
        insert: (p) => ({ select: () => ({ single: () => new Promise((r) => { resolveInsert = () => r({ data: { id: 'stu-new-1', counselor_id: 'u-b', ...p, updated_at: '2026-12-15T11:00:00.000Z' }, error: null }); }) }) }),
      }),
    });
    const createPromise = sync.createNewCloudStudent({ fromCurrentState: true });
    await new Promise((r) => setTimeout(r, 0));
    app.getState().planner.blocks[0].sat.topic = 'ویرایش حین ذخیره';
    sync.markLocalEditDirty();
    resolveInsert();
    assert.equal((await createPromise)?.id, 'stu-new-1');
    assert.equal(app.getState().planner.blocks[0].sat.topic, 'ویرایش حین ذخیره');
    assert.equal(sync.getStatus().pendingCloudSync, true);

    let capturedTs = null;
    sync.setActiveStudentTracking(null);
    sync.setStudentsListCache([{ id: 'stu-dup', counselor_id: 'u-b', full_name: 'سارا جدید', updated_at: '2099-01-01T00:00:00.000Z' }]);
    sync.setMockClient({
      from: () => ({
        update: (p) => { capturedTs = p.updated_at; return { eq: () => ({ select: () => ({ single: async () => ({ data: { id: 'stu-dup', counselor_id: 'u-b', ...p }, error: null }) }) }) }; },
      }),
    });
    await sync.createNewCloudStudent({ fromCurrentState: true });
    assert.ok(Date.parse(capturedTs) > Date.parse('2099-01-01T00:00:00.000Z'));

    // 5. resetWorkspaceOnSignOut wipes counselor filter, search, lists & password fields
    const filterEl = ensureElement('students-counselor-filter');
    filterEl.classList.remove('hidden');
    filterEl.innerHTML = '<option value="c2">مخفی</option>';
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
  }],
];
