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

  ['sw.js caches all 4 cover themes in CORE_ASSETS, serves instant offline shell, rejects captive-portal responses, and warms cache on message', async () => {
    const swText = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
    assert.ok(swText.includes("'./assets/cover-autumn-bg.jpg'") && swText.includes("'./assets/cover-winter-bg.jpg'"));
    const coreBlock = swText.slice(swText.indexOf('const CORE_ASSETS = ['), swText.indexOf('const OPTIONAL_ASSETS = ['));
    assert.ok(coreBlock.includes('./assets/cover-autumn-bg.jpg') && coreBlock.includes('./assets/cover-winter-bg.jpg'));
    assert.ok(coreBlock.includes('./assets/academy-logo-transparent.png') && coreBlock.includes('./js/supabase.min.js'));

    const makeSw = ({ onLine = true, fetchImpl, cacheMap = new Map() } = {}) => {
      const listeners = {};
      const putCalls = [];
      const swSandbox = {
        self: null, URL, Headers,
        navigator: { onLine },
        Response: class FakeResponse {
          constructor(body, init = {}) {
            this.body = body;
            this.status = init.status ?? 200;
            this.ok = this.status >= 200 && this.status < 300;
            this.type = 'basic';
            this.redirected = false;
            this.url = init.url || '';
            const hdrs = init.headers || {};
            this.headers = { get: (k) => hdrs[k] ?? hdrs[k.toLowerCase()] ?? null };
          }
          clone() { return new FakeResponse(this.body, { status: this.status, url: this.url, headers: { 'content-type': this.headers.get('content-type') || '' } }); }
        },
        Request: class { constructor(url, opts) { this.url = url; this.opts = opts; } },
        location: { origin: 'https://planner.example', href: 'https://planner.example/sw.js', toString() { return this.href; } },
        addEventListener: (t, fn) => { listeners[t] = fn; },
        caches: {
          open: async () => ({
            match: async (req, opts) => {
              const raw = typeof req === 'string' ? req : req.url;
              if (cacheMap.has(raw)) return cacheMap.get(raw);
              if (opts && opts.ignoreSearch) {
                const base = raw.split('?')[0];
                for (const [k, v] of cacheMap.entries()) {
                  if (k.split('?')[0] === base) return v;
                }
              }
              return null;
            },
            put: async (key, val) => { cacheMap.set(key, val); putCalls.push({ key, body: val.body }); },
          }),
        },
        fetch: fetchImpl, setTimeout, clearTimeout, console: { log: noop, warn: noop, error: noop }, Promise, Symbol,
      };
      swSandbox.self = swSandbox;
      vm.runInNewContext(swText, swSandbox, { filename: 'sw.js' });
      return { listeners, putCalls, cacheMap, Response: swSandbox.Response };
    };

    // 1. Offline navigate returns cached shell immediately with 0 network fetch calls
    let offlineFetchCalls = 0;
    const cachedShell = { ok: true, status: 200, type: 'basic', redirected: false, body: '<html>cached</html>', clone() { return { ...this }; } };
    const swOff = makeSw({
      onLine: false,
      cacheMap: new Map([['./index.html', cachedShell]]),
      fetchImpl: async () => { offlineFetchCalls++; return cachedShell; },
    });
    let resp = null;
    swOff.listeners.fetch({
      request: { method: 'GET', mode: 'navigate', url: 'https://planner.example/' },
      respondWith: (p) => { resp = p; },
      waitUntil: noop,
    });
    assert.equal((await resp).body, '<html>cached</html>');
    assert.equal(offlineFetchCalls, 0);

    // 2. Captive portal 200 OK with non-HTML or cross-origin URL falls back to cached shell without overwriting cache
    const swPortal = makeSw({
      onLine: true,
      cacheMap: new Map([['./index.html', cachedShell]]),
      fetchImpl: async () => ({
        ok: true, status: 200, type: 'basic', redirected: false,
        url: 'https://captive.isp.local/login',
        headers: { get: () => 'text/html' },
        body: '<html>captive-portal</html>',
        clone() { return { ...this }; },
      }),
    });
    let portalResp = null;
    let portalWait = null;
    swPortal.listeners.fetch({
      request: { method: 'GET', mode: 'navigate', url: 'https://planner.example/' },
      respondWith: (p) => { portalResp = p; },
      waitUntil: (p) => { portalWait = p; },
    });
    assert.equal((await portalResp).body, '<html>cached</html>');
    await portalWait;
    assert.equal(swPortal.putCalls.length, 0);

    // 3. Immutable asset with query mismatch serves immediately from cache (0 network calls)
    let fontFetchCalls = 0;
    const cachedIcon = { ok: true, status: 200, type: 'basic', body: 'icon-bytes' };
    const swStatic = makeSw({
      onLine: true,
      cacheMap: new Map([['https://planner.example/assets/icons/icon-192.png?v=2', cachedIcon]]),
      fetchImpl: async () => { fontFetchCalls++; throw new Error('should not hit network'); },
    });
    let staticResp = null;
    swStatic.listeners.fetch({
      request: { method: 'GET', mode: 'no-cors', url: 'https://planner.example/assets/icons/icon-192.png' },
      respondWith: (p) => { staticResp = p; },
      waitUntil: noop,
    });
    assert.equal((await staticResp).body, 'icon-bytes');
    assert.equal(fontFetchCalls, 0);

    // 4. WARM_OFFLINE_CACHE fetches missing assets and reports complete readiness
    const swWarm = makeSw({
      onLine: true,
      cacheMap: new Map([['./index.html', cachedShell]]),
      fetchImpl: async (req) => ({
        ok: true, status: 200, type: 'basic', redirected: false,
        body: `asset:${req.url}`,
        clone() { return { ...this }; },
      }),
    });
    let warmReply = null;
    let warmWait = null;
    swWarm.listeners.message({
      data: { type: 'WARM_OFFLINE_CACHE' },
      ports: [{ postMessage: (msg) => { warmReply = msg; } }],
      waitUntil: (p) => { warmWait = p; },
    });
    await warmWait;
    assert.equal(warmReply?.ok, true);
    assert.equal(warmReply?.missing?.length, 0);
    assert.equal(warmReply?.cachedCount, warmReply?.totalCount);
  }],

  ['auth blackout guard blocks ISP HTML block pages, preserves offline session on unexpected SIGNED_OUT, and skips redundant Lie-Fi getUser', async (html) => {
    const uid = 'u-blackout-auth';
    const tokenKey = 'sb-ovdkgboxpiretvhfeuzq-auth-token';
    const storedSession = JSON.stringify({
      access_token: 'exp-tok',
      refresh_token: 'rt-1',
      expires_at: Math.floor(Date.now() / 1000) - 7200,
      user: { id: uid },
    });
    const { app, sandbox, storage } = createAppTestContext({
      html, exposeCloudSyncForTest: true, initialAuthLocked: true,
      initialStorage: {
        [tokenKey]: storedSession,
        [`forootan_kia_profile_${uid}`]: JSON.stringify({ id: uid, username: 'c_guard', display_name: 'مشاور مقاوم', role: 'counselor' }),
      },
    });
    const sync = sandbox.cloudSyncTest;

    // 1. Blackout-safe Supabase fetch rejects immediately offline & converts HTML 403 firewall pages into network errors
    const safeFetch = sync.createBlackoutSafeSupabaseFetch();
    let rawFetchCalls = 0;
    sandbox.fetch = async () => {
      rawFetchCalls++;
      return { ok: false, status: 403, headers: { get: () => 'text/html; charset=utf-8' } };
    };
    sandbox.navigator.onLine = false;
    await assert.rejects(() => safeFetch('https://ovdkgboxpiretvhfeuzq.supabase.co/auth/v1/token'), { name: 'TypeError', message: /Failed to fetch/ });
    assert.equal(rawFetchCalls, 0);

    sandbox.navigator.onLine = true;
    await assert.rejects(() => safeFetch('https://ovdkgboxpiretvhfeuzq.supabase.co/auth/v1/token'), { name: 'TypeError', message: /HTML network block page/ });
    assert.equal(rawFetchCalls, 1);

    assert.equal(sync.isDefinitiveAuthError({ name: 'AuthUnknownError', status: 403, message: '<html>Blocked</html>' }), false);
    assert.equal(sync.isDefinitiveAuthError({ name: 'AuthApiError', status: 401, message: 'invalid jwt' }), true);

    // 2. Lie-Fi startup skips redundant getUser() when getSession() already failed transiently
    let authChangeCb = null;
    let getUserCalls = 0;
    const retryErr = async () => ({ data: { session: null }, error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' }) });
    sync.setMockClient({
      auth: {
        onAuthStateChange: (cb) => { authChangeCb = cb; return { data: { subscription: { unsubscribe: noop } } }; },
        getSession: retryErr,
        refreshSession: retryErr,
        getUser: async () => { getUserCalls++; throw new TypeError('Failed to fetch'); },
        signOut: async () => ({ error: null }),
      },
      from: () => { const c = { select: () => c, eq: () => c, order: async () => { throw new TypeError('Failed to fetch'); }, maybeSingle: async () => { throw new TypeError('Failed to fetch'); } }; return c; },
    });

    sync.initAuthSystem();
    assert.equal(await app.getAuthReadyPromise(), true);
    assert.equal(getUserCalls, 0, 'must skip redundant getUser() after getSession Lie-Fi fallback');
    assert.equal(sync.getStatus().isServerTemporarilyUnreachable, true);

    // 3. Unexpected SIGNED_OUT & removeItem while offline must NOT wipe token or lock out counselor
    sandbox.navigator.onLine = false;
    sync.getSwitchableAuthStorage().removeItem(tokenKey);
    assert.ok(storage.has(tokenKey), 'persisted auth token must survive accidental background removal while offline');
    authChangeCb('SIGNED_OUT', null);
    assert.equal(sandbox.document.body.classList.contains('auth-locked'), false);
    assert.equal(app.getCurrentUserProfile()?.display_name, 'مشاور مقاوم');
  }],

  ['Lie-Fi blackout falls back to offline_* on student create/import, prevents stranded dirty edits, and allows clean tab close', async (html) => {
    const uid = 'u-liefi-crud';
    const { app, sandbox } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;
    const windowListeners = new Map();
    sandbox.addEventListener = (t, fn) => { if (!windowListeners.has(t)) windowListeners.set(t, []); windowListeners.get(t).push(fn); };

    const planA = app.getSampleState();
    planA.student.fullName = 'دانش‌آموز الف';
    planA.student.schoolName = 'مدرسه الف';
    let serverOnline = false;
    let updatedSchoolOnServer = '';
    const failNet = async () => { throw new TypeError('Failed to fetch'); };

    sync.setAuthSession({ access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } });
    sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور' });
    sync.setStudentsListCache([
      { id: 'stu-a', counselor_id: uid, full_name: 'دانش‌آموز الف', updated_at: '2026-12-20T10:00:00.000Z' },
      { id: 'stu-uncached', counselor_id: uid, full_name: 'کش‌نشده', updated_at: '2026-12-20T10:00:00.000Z' },
    ]);
    sync.setMockClient({
      auth: { getUser: async () => ({ data: { user: { id: uid } }, error: null }) },
      from: () => {
        const filters = {};
        let op = 'select';
        let payload = null;
        const b = {
          select: () => b,
          insert: (p) => { op = 'insert'; payload = p; return b; },
          update: (p) => { op = 'update'; payload = p; return b; },
          eq: (k, v) => { filters[k] = v; return b; },
          order: async () => (serverOnline ? { data: [{ id: 'stu-a', counselor_id: uid, full_name: 'دانش‌آموز الف', updated_at: '2026-12-20T10:00:00.000Z' }], error: null } : failNet()),
          single: async () => (serverOnline ? { data: { id: 'srv-1', counselor_id: uid, ...payload, updated_at: '2026-12-21T10:00:00.000Z' }, error: null } : failNet()),
          maybeSingle: async () => {
            if (!serverOnline) return failNet();
            if (op === 'select') return { data: { id: 'stu-a', full_name: 'دانش‌آموز الف', updated_at: '2026-12-20T10:00:00.000Z' }, error: null };
            updatedSchoolOnServer = payload.school_name;
            return { data: { id: 'stu-a', counselor_id: uid, ...payload }, error: null };
          },
        };
        return b;
      },
    });
    sync.initApp({ deferInitialRender: true });
    sync.bindCloudAndModalEvents();

    // 1. Stranded-dirty regression: dirty active stu-a tries to open uncached stu-uncached on Lie-Fi -> fails -> stu-a stays dirty (not stranded!)
    app.setState(planA);
    sync.setActiveStudentTracking('stu-a', uid, 'دانش‌آموز الف', '2026-12-20T10:00:00.000Z');
    app.getState().student.schoolName = 'ویرایش حین بلک‌اوت';
    sync.markLocalEditDirty();
    assert.equal(await sync.openStudentById('stu-uncached', { silent: true }), false);
    assert.equal(app.getActiveStudentId(), 'stu-a');
    assert.equal(sync.getStatus().pendingCloudSync, true, 'active student dirty flag must be restored if opening target fails');
    assert.equal(sync.getStatus().isServerTemporarilyUnreachable, true);

    // 2. beforeunload during Lie-Fi blackout does not falsely trap user
    let prevented = false;
    for (const fn of windowListeners.get('beforeunload') || []) fn({ preventDefault: () => { prevented = true; } });
    assert.equal(prevented, false);

    // 3. Reconnecting syncs the recovered dirty active student to server
    serverOnline = true;
    for (const fn of windowListeners.get('online') || []) await fn();
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(updatedSchoolOnServer, 'ویرایش حین بلک‌اوت');
    assert.equal(sync.getStatus().pendingCloudSync, false);

    // 4. Lie-Fi blackout student creation & JSON import fall back to offline_* local students instead of failing
    serverOnline = false;
    const planNew = app.getSampleState();
    planNew.student.fullName = 'کیان لای‌فای';
    app.setState(planNew);
    sync.setActiveStudentTracking(null);
    const createdLieFi = await sync.createNewCloudStudent({ fromCurrentState: true });
    assert.ok(createdLieFi && app.isOfflineLocalStudentId(createdLieFi.id));

    const planImp = app.getSampleState();
    planImp.student.fullName = 'باربد ورودی لای‌فای';
    app.setState(planImp);
    const importedLieFi = await sync.syncImportedJsonWithServer(planImp, { confirmOverwrite: false });
    assert.ok(importedLieFi && app.isOfflineLocalStudentId(importedLieFi.id));
  }],

  ['IndexedDB offline vault & bulk pre-blackout sync survive localStorage L1 eviction and power offline open + Batch PDF', async (html) => {
    const uid = 'u-idb-vault';
    const { app, sandbox, storage, ensureElement } = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const sync = sandbox.cloudSyncTest;

    // Minimal in-memory IndexedDB mock matching the subset used by 04b-offline-vault.js
    const idbRecords = new Map();
    const fireAsync = (fn) => setTimeout(() => { if (typeof fn === 'function') fn(); }, 0);
    sandbox.IDBKeyRange = { only: (v) => ({ only: v }) };
    sandbox.indexedDB = {
      open: () => {
        const req = {};
        const db = {
          objectStoreNames: { contains: () => true },
          transaction: () => {
            const tx = { oncomplete: null, onerror: null, onabort: null };
            const store = {
              put: (val) => { idbRecords.set(val.storageKey, structuredClone(val)); },
              delete: (key) => { idbRecords.delete(key); },
              get: (key) => {
                const gReq = { result: null, onsuccess: null, onerror: null };
                fireAsync(() => { gReq.result = idbRecords.has(key) ? structuredClone(idbRecords.get(key)) : undefined; gReq.onsuccess?.(); });
                return gReq;
              },
              index: () => ({
                openCursor: (range) => {
                  const cReq = { result: null, onsuccess: null, onerror: null };
                  const targetUid = range && typeof range === 'object' ? range.only : range;
                  const matching = Array.from(idbRecords.values()).filter((r) => r.uid === targetUid);
                  let idx = 0;
                  const emitNext = () => {
                    fireAsync(() => {
                      if (idx >= matching.length) {
                        cReq.result = null;
                        cReq.onsuccess?.({ target: cReq });
                        return;
                      }
                      const curVal = structuredClone(matching[idx++]);
                      cReq.result = {
                        value: curVal,
                        delete: () => { idbRecords.delete(curVal.storageKey); },
                        continue: emitNext,
                      };
                      cReq.onsuccess?.({ target: cReq });
                    });
                  };
                  emitNext();
                  return cReq;
                },
              }),
            };
            tx.objectStore = () => store;
            fireAsync(() => { tx.oncomplete?.(); });
            return tx;
          },
        };
        fireAsync(() => { req.result = db; req.onsuccess?.(); });
        return req;
      },
    };

    const makePlan = (name, school) => {
      const p = app.getSampleState();
      p.student.fullName = name;
      p.student.schoolName = school;
      return p;
    };
    const dbRows = new Map([
      ['s1', { id: 's1', counselor_id: uid, full_name: 'زهرا یک', weeks_passed: '۱', updated_at: '2026-12-20T10:00:00.000Z', plan_data: makePlan('زهرا یک', 'مدرسه ۱') }],
      ['s2', { id: 's2', counselor_id: uid, full_name: 'مریم دو', weeks_passed: '۲', updated_at: '2026-12-20T11:00:00.000Z', plan_data: makePlan('مریم دو', 'مدرسه ۲') }],
      ['s3', { id: 's3', counselor_id: uid, full_name: 'نگار سه', weeks_passed: '۳', updated_at: '2026-12-20T12:00:00.000Z', plan_data: makePlan('نگار سه', 'مدرسه ۳') }],
    ]);

    const inQueries = [];
    sync.setAuthSession({ access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } });
    sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور' });
    sync.setStudentsListCache(Array.from(dbRows.values()).map(({ plan_data, ...meta }) => meta));
    sync.setMockClient({
      from: () => ({
        select: () => ({
          order: async () => ({ data: Array.from(dbRows.values()).map(({ plan_data, ...meta }) => meta), error: null }),
          in: async (_col, ids) => {
            inQueries.push(ids.slice());
            return { data: ids.map((id) => dbRows.get(id)).filter(Boolean), error: null };
          },
        }),
      }),
    });

    // Pre-seed s1 as already up-to-date in IndexedDB vault -> automatic sync should only fetch s2 & s3
    await sync.putStudentSnapshotsBatchInVault([dbRows.get('s1')], uid);
    const syncRes = await sync.syncStudentsSnapshotsForOffline({ scope: 'auto' });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.downloaded, 2);
    assert.equal(syncRes.ready, 3);
    assert.deepEqual(Array.from(inQueries[0]).sort(), ['s2', 's3']);

    // Wipe localStorage L1 snapshots completely -> go offline -> IndexedDB L2 must still serve open & Batch PDF
    storage.delete(`forootan_kia_student_snapshots_${uid}`);
    sandbox.navigator.onLine = false;

    const opened = await sync.openStudentById('s2', { silent: true });
    assert.equal(opened, true);
    assert.equal(app.getState().student.schoolName, 'مدرسه ۲');

    const batchRes = await app.collectAndValidateBatchPlans(['s1', 's2', 's3']);
    assert.equal(batchRes.ok, true);
    assert.equal(batchRes.plans.length, 3);
    assert.equal(batchRes.plans[2].state.student.schoolName, 'مدرسه ۳');

    // Offline "Select All" in Batch mode skips uncached s4, and collecting s4 names it explicitly
    sync.setStudentsListCache([
      ...app.getStudentsList(),
      { id: 's4-uncached', counselor_id: uid, full_name: 'حسین کش‌نشده', weeks_passed: '۴', updated_at: '2026-12-20T13:00:00.000Z' },
    ]);
    ensureElement('students-manager-modal').classList.remove('hidden');
    app.setStudentsBatchSelectMode(true);
    app.toggleSelectAllVisibleBatchStudents();
    assert.deepEqual(Array.from(app.getSelectedBatchStudentIds()).sort(), ['s1', 's2', 's3']);
    await assert.rejects(() => app.collectAndValidateBatchPlans(['s1', 's4-uncached']), /حسین کش‌نشده/);
  }],
];
