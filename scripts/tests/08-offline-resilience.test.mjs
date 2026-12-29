import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { ROOT_DIR, createAppTestContext, noop, wireAutoConfirm } from './harness.mjs';

export const tests = [
  ['sw.js navigate handler falls back cleanly on offline rejection, 503 responses, and Lie-Fi timeouts without promise cycles', async () => {
    const swText = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
    const runNavigate = async ({ fetchImpl, timeoutMs = 20 }) => {
      const listeners = {};
      const cachedShell = { ok: true, status: 200, type: 'basic', redirected: false, body: '<html>cached-shell</html>', clone() { return { ...this }; } };
      const putCalls = [];
      const swCode = swText.replace(/const NAVIGATE_NETWORK_TIMEOUT_MS = \d+;/, `const NAVIGATE_NETWORK_TIMEOUT_MS = ${timeoutMs};`);
      const swSandbox = {
        self: null, URL, Headers,
        Response: class FakeResponse {
          constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.ok = this.status >= 200 && this.status < 300; this.type = 'basic'; this.redirected = false; this.headers = init.headers || {}; }
          clone() { return new FakeResponse(this.body, { status: this.status, headers: this.headers }); }
        },
        Request: class { constructor(url, opts) { this.url = url; this.opts = opts; } },
        location: { origin: 'https://planner.example', href: 'https://planner.example/sw.js', toString() { return this.href; } },
        addEventListener: (t, fn) => { listeners[t] = fn; },
        caches: {
          open: async () => ({
            match: async (req) => ((typeof req === 'string' ? req : req.url) === './index.html' || req === './' ? cachedShell : null),
            put: async (key, val) => putCalls.push({ key, body: val.body }),
          }),
        },
        fetch: fetchImpl, setTimeout, clearTimeout, console: { log: noop, warn: noop, error: noop }, Promise, Symbol,
      };
      swSandbox.self = swSandbox;
      vm.runInNewContext(swCode, swSandbox, { filename: 'sw.js' });

      let responded = null;
      let waited = null;
      listeners.fetch({
        request: { method: 'GET', mode: 'navigate', url: 'https://planner.example/?student=123' },
        preloadResponse: null,
        respondWith: (p) => { responded = p; },
        waitUntil: (p) => { waited = p; },
      });
      return { response: await responded, waited, putCalls };
    };

    // Offline rejection & 503 outage -> cached shell
    const offRes = await runNavigate({ fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
    assert.equal(offRes.response.body, '<html>cached-shell</html>');
    await offRes.waited;

    const errRes = await runNavigate({ fetchImpl: async () => ({ ok: false, status: 503, type: 'basic', redirected: false, body: '503', clone() { return { ...this }; } }) });
    assert.equal(errRes.response.body, '<html>cached-shell</html>');
    await errRes.waited;

    // Lie-Fi timeout: late 502 skipped, late 200 updates cache
    let resolve502 = null;
    const liefi502 = await runNavigate({ fetchImpl: () => new Promise((r) => { resolve502 = r; }), timeoutMs: 20 });
    assert.equal(liefi502.response.body, '<html>cached-shell</html>');
    resolve502({ ok: false, status: 502, type: 'basic', redirected: false, body: '502', clone() { return { ...this }; } });
    await liefi502.waited;
    assert.equal(liefi502.putCalls.length, 0);

    let resolve200 = null;
    const liefi200 = await runNavigate({ fetchImpl: () => new Promise((r) => { resolve200 = r; }), timeoutMs: 20 });
    assert.equal(liefi200.response.body, '<html>cached-shell</html>');
    resolve200({ ok: true, status: 200, type: 'basic', redirected: false, body: '<html>fresh</html>', clone() { return { ...this }; } });
    await liefi200.waited;
    assert.ok(liefi200.putCalls.some((c) => c.key === './index.html' && c.body === '<html>fresh</html>'));
  }],

  ['offline cold launch & Lie-Fi startup with expired JWT restore cached session, profile, draft & snapshots without locking out', async (html) => {
    const seed = createAppTestContext({ html }).app.getSampleState();
    seed.student.fullName = 'علی آفلاین';
    seed.student.schoolName = 'دبیرستان فرزانگان';

    // 1. Offline cold launch skips network refresh & restores admin profile, draft, and students list
    {
      const uid = 'u-offline-expired';
      const { app, sandbox, ensureElement } = createAppTestContext({
        html, exposeCloudSyncForTest: true, initialAuthLocked: true,
        initialStorage: {
          'sb-ovdkgboxpiretvhfeuzq-auth-token': JSON.stringify({ access_token: 'exp', refresh_token: 'rt', expires_at: Math.floor(Date.now() / 1000) - 7200, user: { id: uid } }),
          [`forootan_kia_profile_${uid}`]: JSON.stringify({ id: uid, username: 'admin', display_name: 'مدیر آفلاین', role: 'admin' }),
          [`forootan_kia_current_plan_${uid}`]: JSON.stringify(seed),
          [`forootan_kia_active_student_${uid}`]: 'stu-1',
          [`forootan_kia_active_student_name_${uid}`]: 'علی آفلاین',
          [`forootan_kia_active_student_updated_at_${uid}`]: '2026-12-20T10:00:00.000Z',
          [`forootan_kia_dirty_cloud_${uid}`]: '1',
          [`forootan_kia_students_cache_${uid}`]: JSON.stringify([{ id: 'stu-1', counselor_id: uid, full_name: 'علی آفلاین', updated_at: '2026-12-20T10:00:00.000Z' }]),
        },
      });
      const sync = sandbox.cloudSyncTest;
      sandbox.navigator.onLine = false;
      const authOverlay = ensureElement('auth-login-overlay');
      const syncDot = ensureElement('cloud-sync-dot');
      const statusLabel = ensureElement('cloud-sync-status-label');
      let getSessionCalls = 0;
      sync.setMockClient({
        auth: {
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe: noop } } }),
          getSession: async () => { getSessionCalls++; return { data: { session: null }, error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' }) }; },
        },
      });

      sync.initAuthSystem();
      assert.equal(await app.getAuthReadyPromise(), true);
      assert.equal(getSessionCalls, 0);
      assert.equal(sandbox.document.body.classList.contains('auth-locked'), false);
      assert.equal(authOverlay.classList.contains('hidden'), true);
      assert.equal(app.getCurrentUserProfile()?.role, 'admin');
      assert.equal(app.getState().student.fullName, 'علی آفلاین');
      assert.equal(app.getStudentsList().length, 1);
      assert.equal(sync.getStatus().needsOnlineAuthVerification, true);
      assert.equal(statusLabel.textContent, 'آفلاین');
      assert.equal(syncDot.className.includes('sync-dot-saving'), false);
    }

    // 2. Lie-Fi mode (navigator.onLine true with failing network) unlocks & opens cached student snapshot
    {
      const uid = 'u-liefi';
      const { app, sandbox } = createAppTestContext({
        html, exposeCloudSyncForTest: true, initialAuthLocked: true,
        initialStorage: {
          'sb-ovdkgboxpiretvhfeuzq-auth-token': JSON.stringify({ access_token: 'exp', refresh_token: 'rt', expires_at: Math.floor(Date.now() / 1000) - 3600, user: { id: uid } }),
          [`forootan_kia_profile_${uid}`]: JSON.stringify({ id: uid, username: 'c_liefi', display_name: 'مشاور لای‌فای', role: 'counselor' }),
          [`forootan_kia_students_cache_${uid}`]: JSON.stringify([{ id: 'stu-snap', counselor_id: uid, full_name: 'علی آفلاین', updated_at: '2026-12-20T09:00:00.000Z' }]),
          [`forootan_kia_student_snapshots_${uid}`]: JSON.stringify({ 'stu-snap': { id: 'stu-snap', counselor_id: uid, full_name: 'علی آفلاین', updated_at: '2026-12-20T09:00:00.000Z', plan_data: seed, cachedAt: Date.now() } }),
        },
      });
      const sync = sandbox.cloudSyncTest;
      const failNet = async () => { throw new TypeError('Failed to fetch'); };
      const retryErr = async () => ({ data: { session: null }, error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' }) });
      sync.setMockClient({
        auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: noop } } }), getSession: retryErr, refreshSession: retryErr, getUser: failNet },
        from: () => { const c = { select: () => c, eq: () => c, order: failNet, single: failNet, maybeSingle: failNet }; return c; },
      });

      sync.initAuthSystem();
      assert.equal(await app.getAuthReadyPromise(), true);
      assert.equal(app.getCurrentUserProfile()?.display_name, 'مشاور لای‌فای');
      assert.equal(await sync.openStudentById('stu-snap', { silent: true }), true);
      assert.equal(app.getState().student.schoolName, 'دبیرستان فرزانگان');
    }
  }],

  ['offline multi-student editing stashes dirty changes, supports offline Batch PDF, and drains on reconnect after token refresh', async (html) => {
    const uid = 'u-multi-offline';
    const { app, sandbox, ensureElement } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const windowListeners = new Map();
    sandbox.addEventListener = (t, fn) => { if (!windowListeners.has(t)) windowListeners.set(t, []); windowListeners.get(t).push(fn); };

    const planA = app.getSampleState(); planA.student.fullName = 'دانش‌آموز الف'; planA.student.schoolName = 'مدرسه الف';
    const planB = app.getSampleState(); planB.student.fullName = 'دانش‌آموز ب'; planB.student.schoolName = 'مدرسه ب';
    const serverDb = new Map([
      ['stu-a', { id: 'stu-a', counselor_id: uid, full_name: 'دانش‌آموز الف', field_of_study: planA.student.fieldOfStudy, weeks_passed: '۱', school_name: 'مدرسه الف', plan_data: structuredClone(planA), updated_at: '2026-12-20T10:00:00.000Z' }],
      ['stu-b', { id: 'stu-b', counselor_id: uid, full_name: 'دانش‌آموز ب', field_of_study: planB.student.fieldOfStudy, weeks_passed: '۲', school_name: 'مدرسه ب', plan_data: structuredClone(planB), updated_at: '2026-12-20T10:00:00.000Z' }],
      ['stu-c', { id: 'stu-c', counselor_id: uid, full_name: 'کش‌نشده', field_of_study: 'علوم تجربی', weeks_passed: '۳', school_name: 'مدرسه ج', plan_data: structuredClone(planB), updated_at: '2026-12-20T10:00:00.000Z' }],
    ]);

    let refreshCount = 0;
    sync.setMockClient({
      auth: {
        refreshSession: async () => { refreshCount++; return { data: { session: { access_token: 'fresh-tok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } } }, error: null }; },
        getUser: async () => ({ data: { user: { id: uid } }, error: null }),
      },
      from: () => {
        const filters = {};
        let op = 'select';
        let payload = null;
        const b = {
          select: () => b, update: (p) => { op = 'update'; payload = p; return b; },
          order: async () => ({ data: Array.from(serverDb.values()).map(({ plan_data, ...meta }) => meta), error: null }),
          eq: (k, v) => { filters[k] = v; return b; },
          in: async (_c, ids) => ({ data: ids.map((id) => serverDb.get(id)).filter(Boolean), error: null }),
          single: async () => { const r = serverDb.get(filters.id); return { data: r ? structuredClone(r) : null, error: r ? null : new Error('not found') }; },
          maybeSingle: async () => {
            const r = serverDb.get(filters.id);
            if (op === 'select') return { data: r ? { id: r.id, full_name: r.full_name, updated_at: r.updated_at } : null, error: null };
            if (!r || (filters.updated_at && filters.updated_at !== r.updated_at)) return { data: null, error: null };
            const updated = { ...r, ...payload };
            serverDb.set(filters.id, updated);
            return { data: { ...updated }, error: null };
          },
        };
        return b;
      },
    });
    sync.setAuthSession({ access_token: 'tok-init', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } });
    sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور' });
    sync.bindCloudAndModalEvents();

    await sync.fetchStudentsList();
    assert.equal(await sync.openStudentById('stu-b', { silent: true }), true);
    assert.equal(await sync.openStudentById('stu-a', { silent: true }), true);

    sandbox.navigator.onLine = false;
    sync.setAuthSession({ access_token: 'expired', expires_at: Math.floor(Date.now() / 1000) - 600, user: { id: uid } });
    app.getState().student.schoolName = 'مدرسه الف (آفلاین)';
    sync.markLocalEditDirty();

    assert.equal(await sync.openStudentById('stu-b', { silent: true }), true);
    assert.equal(sync.getOfflinePendingCount(), 1);
    app.getState().student.schoolName = 'مدرسه ب (آفلاین)';
    sync.markLocalEditDirty();

    const toasts = [];
    ensureElement('toast-container').appendChild = (el) => toasts.push(el.getAttribute?.('data-toast-message') || '');
    assert.equal(await sync.openStudentById('stu-c', { silent: false }), false);
    assert.ok(toasts.some((m) => m.includes('نسخه آفلاین')));
    sync.deleteCloudStudent('stu-a');
    assert.ok(toasts.some((m) => m.includes('اتصال اینترنت')));

    // Offline Batch PDF uses latest offline edits & blocks uncached students
    const batch = await app.collectAndValidateBatchPlans(['stu-b', 'stu-a']);
    assert.equal(batch.ok, true);
    assert.equal(batch.plans[0].state.student.schoolName, 'مدرسه ب (آفلاین)');
    assert.equal(batch.plans[1].state.student.schoolName, 'مدرسه الف (آفلاین)');
    await assert.rejects(() => app.collectAndValidateBatchPlans(['stu-b', 'stu-c']), /نسخه آفلاین/);

    // Reopen stu-a & reconnect -> refreshes JWT, syncs active & drains queued edits
    assert.equal(await sync.openStudentById('stu-a', { silent: true }), true);
    sandbox.navigator.onLine = true;
    for (const fn of windowListeners.get('online') || []) await fn();
    await new Promise((r) => setTimeout(r, 35));

    assert.ok(refreshCount >= 1);
    assert.equal(serverDb.get('stu-a').school_name, 'مدرسه الف (آفلاین)');
    assert.equal(serverDb.get('stu-b').school_name, 'مدرسه ب (آفلاین)');
    assert.equal(sync.getOfflinePendingCount(), 0);
    assert.equal(sync.getStatus().pendingCloudSync, false);
  }],

  ['offline login form, admin modal, and Batch PDF asset cache retry behave cleanly', async (html) => {
    const { app, sandbox, ensureElement } = createAppTestContext({ html, exposeCloudSyncForTest: true, initialAuthLocked: true });
    const sync = sandbox.cloudSyncTest;

    const offlineNotice = ensureElement('auth-offline-notice'); offlineNotice.classList.add('hidden');
    const errAlert = ensureElement('auth-error-alert'); errAlert.classList.add('hidden');
    const errText = ensureElement('auth-error-text');
    ensureElement('auth-username').value = 'c1';
    ensureElement('auth-password').value = 'secret123';
    const loginForm = ensureElement('auth-login-form');

    let signInCalls = 0;
    sync.setMockClient({
      auth: {
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: noop } } }),
        getSession: async () => ({ data: { session: null }, error: null }),
        signInWithPassword: async () => { signInCalls++; return { data: null, error: null }; },
      },
    });
    sandbox.navigator.onLine = false;
    sync.initAuthSystem();
    await app.getAuthReadyPromise();

    assert.equal(offlineNotice.classList.contains('hidden'), false);
    ensureElement('auth-username').value = 'c1';
    ensureElement('auth-password').value = 'secret123';
    loginForm.dispatchEvent(new Event('submit', { cancelable: true }));
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(signInCalls, 0);
    assert.ok(!errAlert.classList.contains('hidden') && errText.textContent.includes('اتصال اینترنت'));

    sync.setAuthSession({ access_token: 'tok', user: { id: 'admin-1' } });
    await assert.rejects(() => sync.callManageCounselors({ action: 'list' }), /اتصال آنلاین/);

    let attempts = 0;
    sandbox.fetch = async () => (++attempts === 1
      ? { ok: false, status: 503 }
      : { ok: true, status: 200, headers: { get: () => 'image/png' }, arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer });
    assert.equal(await sync.fetchUrlAsDataUri('assets/cover-winter-bg.jpg'), 'assets/cover-winter-bg.jpg');
    assert.ok((await sync.fetchUrlAsDataUri('assets/cover-winter-bg.jpg')).startsWith('data:image/png;base64,'));
    assert.equal(attempts, 2);
  }],

  ['offline pending queue preserves conflicts, retains deleted-on-server drafts, and avoids false beforeunload blocks', async (html) => {
    const uid = 'u-offline-safety';
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;

    const planConflict = app.getSampleState(); planConflict.student.fullName = 'سارا تعارض'; planConflict.student.schoolName = 'آفلاین سارا';
    const planDeleted = app.getSampleState(); planDeleted.student.fullName = 'رضا حذف‌شده';
    const serverState = new Map([['stu-conflict', { id: 'stu-conflict', counselor_id: uid, full_name: 'سارا تعارض', school_name: 'دستگاه دیگر', updated_at: '2026-12-20T12:00:00.000Z' }]]);

    sync.setAuthSession({ access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } });
    sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور' });
    sync.setMockClient({
      from: () => {
        const filters = {};
        let op = 'select';
        const b = {
          select: () => b, update: () => { op = 'update'; return b; },
          order: async () => ({ data: Array.from(serverState.values()), error: null }),
          eq: (k, v) => { filters[k] = v; return b; },
          maybeSingle: async () => ({ data: op === 'select' ? (serverState.get(filters.id) || null) : null, error: null }),
        };
        return b;
      },
    });

    sync.stashStudentToOfflinePendingQueue({ id: 'stu-conflict', counselorId: uid, originalName: 'سارا تعارض', baseUpdatedAt: '2026-12-20T10:00:00.000Z', planData: planConflict });
    sync.stashStudentToOfflinePendingQueue({ id: 'stu-deleted', counselorId: uid, originalName: 'رضا حذف‌شده', baseUpdatedAt: '2026-12-20T10:00:00.000Z', planData: planDeleted });

    const drainRes = await sync.drainOfflinePendingSyncQueue({ silent: true });
    assert.equal(drainRes.synced, 0);
    assert.equal(drainRes.conflicts, 2);
    assert.equal(serverState.get('stu-conflict').school_name, 'دستگاه دیگر');
    assert.ok((await sync.fetchStudentsList()).some((s) => s.id === 'stu-deleted'));

    // Offline beforeunload does not block closing once saved locally
    sandbox.navigator.onLine = false;
    const windowListeners = new Map();
    sandbox.addEventListener = (t, fn) => { if (!windowListeners.has(t)) windowListeners.set(t, []); windowListeners.get(t).push(fn); };
    sync.initApp({ deferInitialRender: true });
    app.setState(planConflict);
    sync.setActiveStudentTracking('stu-conflict', uid, 'سارا تعارض', '2026-12-20T10:00:00.000Z');
    sync.markLocalEditDirty();
    let prevented = false;
    for (const fn of windowListeners.get('beforeunload') || []) fn({ preventDefault: () => { prevented = true; } });
    assert.equal(prevented, false);
  }],

  ['offline local students (offline_*) and offline JSON imports queue, delete locally, and migrate via INSERT on reconnect', async (html) => {
    const uid = 'u-local-offline';
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;

    let insertSeq = 0;
    const inserted = [];
    sync.setMockClient({
      auth: { getSession: async () => ({ data: { session: { access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } } }, error: null }), refreshSession: async () => ({ data: { session: null }, error: null }) },
      from: () => ({
        insert: (p) => { inserted.push(p); const id = `srv-uuid-${++insertSeq}`; return { select: () => ({ single: async () => ({ data: { id, ...p, updated_at: '2026-12-28T12:00:00.000Z' }, error: null }) }) }; },
        select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }), order: async () => ({ data: [], error: null }) }),
      }),
    });
    sync.setAuthSession({ access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } });
    sync.setUserProfile({ id: uid, username: 'c1', display_name: 'مشاور', role: 'counselor' });
    sync.setStudentsListCache([{ id: 'stu-old', counselor_id: uid, full_name: 'سعید قدیمی', weeks_passed: '۲', updated_at: '2026-12-19T10:00:00.000Z' }]);
    sandbox.navigator.onLine = false;

    // 1. Create offline_* student -> keepalive skips PATCH
    const planA = app.getSampleState(); planA.student.fullName = 'نیما آفلاین';
    app.setState(planA);
    const createdA = await sync.createNewCloudStudent({ fromCurrentState: true });
    assert.ok(createdA && app.isOfflineLocalStudentId(createdA.id));
    assert.equal(sync.flushCloudSyncKeepalive().reason, 'offlineLocal');

    // 2. Create & delete second local offline_* student
    const planB = app.getSampleState(); planB.student.fullName = 'آرش موقت';
    app.setState(planB);
    const createdB = await sync.createNewCloudStudent({ fromCurrentState: true });
    wireAutoConfirm(sandbox);
    sync.deleteCloudStudent(createdB.id);
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(app.getStudentsList().some((s) => s.id === createdB.id), false);

    // 3. Offline one-by-one JSON imports queue new offline_* and existing students preserving baseUpdatedAt
    const freshImport = app.getSampleState(); freshImport.student.fullName = 'دانیال ورودی';
    app.setState(freshImport);
    const impNew = await sync.syncImportedJsonWithServer(freshImport, { confirmOverwrite: false });
    assert.ok(impNew && app.isOfflineLocalStudentId(impNew.id));

    const dupImport = app.getSampleState(); dupImport.student.fullName = 'سعید قدیمی'; dupImport.student.schoolName = 'ورودی جدید';
    app.setState(dupImport);
    const impDup = await sync.syncImportedJsonWithServer(dupImport, { confirmOverwrite: false });
    assert.equal(impDup?.id, 'stu-old');
    assert.equal(sync.getOfflinePendingStudent('stu-old', uid)?.baseUpdatedAt, '2026-12-19T10:00:00.000Z');

    // 4. Reconnect migrates active & queued offline_* students via INSERT
    assert.equal(await sync.openStudentById(createdA.id, { silent: true }), true);
    sandbox.navigator.onLine = true;
    assert.equal((await sync.flushCloudSync({ silent: true })).ok, true);
    assert.equal(app.getActiveStudentId(), 'srv-uuid-1');

    const drainRes = await sync.drainOfflinePendingSyncQueue({ silent: true });
    assert.ok(drainRes.synced >= 1);
    assert.equal(inserted.length, 2);
  }],
];
