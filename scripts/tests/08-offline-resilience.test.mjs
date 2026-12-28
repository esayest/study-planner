import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { ROOT_DIR, createAppTestContext, createFakeElement } from './harness.mjs';

export const tests = [
  ['sw.js navigate handler falls back cleanly on offline rejection, 503 responses, and Lie-Fi timeouts without promise cycles', async () => {
    const swText = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');

    const runNavigateScenario = async ({ fetchImpl, timeoutMsOverride = 20 }) => {
      const listeners = {};
      const cachedShell = {
        ok: true,
        status: 200,
        type: 'basic',
        redirected: false,
        body: '<html>cached-shell</html>',
        clone() { return { ...this }; },
      };
      const putCalls = [];
      const swCode = swText.replace(/const NAVIGATE_NETWORK_TIMEOUT_MS = \d+;/, `const NAVIGATE_NETWORK_TIMEOUT_MS = ${timeoutMsOverride};`);
      const swSandbox = {
        self: null,
        URL,
        Headers,
        Response: class FakeResponse {
          constructor(body, init = {}) {
            this.body = body;
            this.status = init.status ?? 200;
            this.ok = this.status >= 200 && this.status < 300;
            this.type = 'basic';
            this.redirected = false;
            this.headers = init.headers || {};
          }
          clone() { return new FakeResponse(this.body, { status: this.status, headers: this.headers }); }
        },
        Request: class FakeRequest {
          constructor(url, opts) { this.url = url; this.opts = opts; }
        },
        location: {
          origin: 'https://planner.example',
          href: 'https://planner.example/sw.js',
          toString() { return this.href; },
        },
        addEventListener: (type, fn) => { listeners[type] = fn; },
        caches: {
          open: async () => ({
            match: async (req) => {
              const k = typeof req === 'string' ? req : req.url;
              if (k === './index.html' || k === './') return cachedShell;
              return null;
            },
            put: async (key, val) => { putCalls.push({ key, body: val.body }); },
          }),
        },
        fetch: fetchImpl,
        setTimeout,
        clearTimeout,
        console,
        Promise,
        Symbol,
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
      const response = await responded;
      return { response, waited, putCalls };
    };

    // 1. Offline network rejection -> serves cached shell immediately
    const offlineRes = await runNavigateScenario({
      fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
    });
    assert.equal(offlineRes.response.body, '<html>cached-shell</html>');
    await offlineRes.waited;

    // 2. Upstream 503 outage -> serves cached shell instead of error page
    const outageRes = await runNavigateScenario({
      fetchImpl: async () => ({ ok: false, status: 503, type: 'basic', redirected: false, body: '503 bad gateway', clone() { return { ...this }; } }),
    });
    assert.equal(outageRes.response.body, '<html>cached-shell</html>');
    await outageRes.waited;

    // 3. Lie-Fi hang -> times out quickly to cached shell, and late non-200 response completes waitUntil without promise cycle
    let resolveLateNetwork = null;
    const liefiNon200 = await runNavigateScenario({
      fetchImpl: () => new Promise((resolve) => { resolveLateNetwork = resolve; }),
      timeoutMsOverride: 25,
    });
    assert.equal(liefiNon200.response.body, '<html>cached-shell</html>');
    resolveLateNetwork({ ok: false, status: 502, type: 'basic', redirected: false, body: 'bad gateway', clone() { return { ...this }; } });
    await liefiNon200.waited;
    assert.equal(liefiNon200.putCalls.length, 0);

    // 4. Lie-Fi hang followed by late 200 -> still updates cache in background
    let resolveLateOk = null;
    const liefiOk = await runNavigateScenario({
      fetchImpl: () => new Promise((resolve) => { resolveLateOk = resolve; }),
      timeoutMsOverride: 25,
    });
    assert.equal(liefiOk.response.body, '<html>cached-shell</html>');
    resolveLateOk({ ok: true, status: 200, type: 'basic', redirected: false, body: '<html>fresh</html>', clone() { return { ...this }; } });
    await liefiOk.waited;
    assert.ok(liefiOk.putCalls.some((c) => c.key === './index.html' && c.body === '<html>fresh</html>'));
  }],

  ['offline cold launch with expired JWT restores cached session, profile, local draft, and students list without locking user out', async (html) => {
    const uid = 'u-offline-expired';
    const expiredSession = {
      access_token: 'expired-offline-jwt',
      refresh_token: 'valid-refresh-tok',
      expires_at: Math.floor(Date.now() / 1000) - 7200,
      user: { id: uid, email: 'admin@forootan.local' },
    };
    const savedProfile = { id: uid, username: 'admin', display_name: 'مدیر آفلاین', role: 'admin' };
    const cachedStudents = [
      { id: 'stu-1', counselor_id: uid, full_name: 'علی آفلاین', weeks_passed: '۳', updated_at: '2026-12-20T10:00:00.000Z' },
    ];

    const seedCtx = createAppTestContext({ html });
    const savedDraft = seedCtx.app.getSampleState();
    savedDraft.student.fullName = 'علی آفلاین';
    savedDraft.student.weeksPassed = '۳';
    seedCtx.app.cancelPendingSave();

    const ctx = createAppTestContext({
      html,
      exposeCloudSyncForTest: true,
      initialAuthLocked: true,
      initialStorage: {
        'sb-ovdkgboxpiretvhfeuzq-auth-token': JSON.stringify(expiredSession),
        [`forootan_kia_profile_${uid}`]: JSON.stringify(savedProfile),
        [`forootan_kia_current_plan_${uid}`]: JSON.stringify(savedDraft),
        [`forootan_kia_active_student_${uid}`]: 'stu-1',
        [`forootan_kia_active_student_name_${uid}`]: 'علی آفلاین',
        [`forootan_kia_active_student_updated_at_${uid}`]: '2026-12-20T10:00:00.000Z',
        [`forootan_kia_dirty_cloud_${uid}`]: '1',
        [`forootan_kia_students_cache_${uid}`]: JSON.stringify(cachedStudents),
      },
    });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;
    sandbox.navigator.onLine = false;

    const authOverlay = ensureElement('auth-login-overlay');
    const syncDot = ensureElement('cloud-sync-dot');
    const statusLabel = ensureElement('cloud-sync-status-label');

    // Simulate Supabase client whose getSession() returns null + AuthRetryableFetchError when offline with expired JWT
    let getSessionCalled = 0;
    sync.setMockClient({
      auth: {
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        getSession: async () => {
          getSessionCalled++;
          const err = new Error('Failed to fetch');
          err.name = 'AuthRetryableFetchError';
          return { data: { session: null }, error: err };
        },
        getUser: async () => { throw new Error('Should not call getUser when offline'); },
      },
      from: () => { throw new Error('Should not query Supabase tables when offline'); },
    });

    assert.equal(sync.readPersistedAuthSession()?.user?.id, uid);
    sync.initAuthSystem();
    const ok = await app.getAuthReadyPromise();
    assert.equal(ok, true, 'Offline startup with expired persisted JWT must unlock app instead of locking user out');
    assert.equal(getSessionCalled, 0, 'Offline expired JWT should skip doomed network refresh in getSession()');
    assert.equal(sandbox.document.body.classList.contains('auth-locked'), false);
    assert.equal(authOverlay.classList.contains('hidden'), true);
    assert.equal(app.getCurrentUserProfile()?.role, 'admin', 'Cached admin profile must be preserved offline');
    assert.equal(app.getState().student.fullName, 'علی آفلاین');
    assert.equal(app.getStudentsList().length, 1, 'Persisted students list cache must hydrate offline');
    assert.equal(sync.getStatus().needsOnlineAuthVerification, true);
    assert.equal(statusLabel.textContent, 'آفلاین', 'Active student bar must show compact offline badge');
    assert.equal(syncDot.className.includes('sync-dot-saving'), false, 'Offline dirty dot must stay steady instead of blinking forever');
    app.cancelPendingSave();
  }],

  ['offline multi-student editing stashes dirty changes, switches between cached students, and drains cleanly on reconnect after token refresh', async (html) => {
    const uid = 'u-multi-offline';
    const ctx = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;

    const windowListeners = new Map();
    sandbox.addEventListener = (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    };

    const planA = app.getSampleState();
    planA.student.fullName = 'دانش‌آموز الف';
    planA.student.schoolName = 'مدرسه الف';
    const planB = app.getSampleState();
    planB.student.fullName = 'دانش‌آموز ب';
    planB.student.schoolName = 'مدرسه ب';

    const serverDb = new Map([
      ['stu-a', { id: 'stu-a', counselor_id: uid, full_name: 'دانش‌آموز الف', field_of_study: planA.student.fieldOfStudy, weeks_passed: '۱', school_name: 'مدرسه الف', plan_data: structuredClone(planA), updated_at: '2026-12-20T10:00:00.000Z' }],
      ['stu-b', { id: 'stu-b', counselor_id: uid, full_name: 'دانش‌آموز ب', field_of_study: planB.student.fieldOfStudy, weeks_passed: '۲', school_name: 'مدرسه ب', plan_data: structuredClone(planB), updated_at: '2026-12-20T10:00:00.000Z' }],
      ['stu-c', { id: 'stu-c', counselor_id: uid, full_name: 'دانش‌آموز ج (کش‌نشده)', field_of_study: 'علوم تجربی', weeks_passed: '۳', school_name: 'مدرسه ج', plan_data: structuredClone(planB), updated_at: '2026-12-20T10:00:00.000Z' }],
    ]);

    let refreshSessionCount = 0;
    let getUserCount = 0;
    const mockClient = {
      auth: {
        refreshSession: async () => {
          refreshSessionCount++;
          return {
            data: {
              session: {
                access_token: 'fresh-token-after-reconnect',
                expires_at: Math.floor(Date.now() / 1000) + 3600,
                user: { id: uid },
              },
            },
            error: null,
          };
        },
        getUser: async () => {
          getUserCount++;
          return { data: { user: { id: uid } }, error: null };
        },
      },
      from: (table) => {
        assert.equal(table, 'students');
        const filters = {};
        let op = 'select';
        let payload = null;
        const builder = {
          select: () => builder,
          update: (p) => { op = 'update'; payload = p; return builder; },
          order: async () => ({
            data: Array.from(serverDb.values()).map(({ plan_data, ...meta }) => meta),
            error: null,
          }),
          eq: (col, val) => { filters[col] = val; return builder; },
          in: async (_col, ids) => ({
            data: ids.map((id) => serverDb.get(id)).filter(Boolean),
            error: null,
          }),
          single: async () => {
            const row = serverDb.get(filters.id) || null;
            return { data: row ? structuredClone(row) : null, error: row ? null : new Error('not found') };
          },
          maybeSingle: async () => {
            const row = serverDb.get(filters.id) || null;
            if (op === 'select') {
              return { data: row ? { id: row.id, full_name: row.full_name, updated_at: row.updated_at } : null, error: null };
            }
            if (!row) return { data: null, error: null };
            if (filters.updated_at && filters.updated_at !== row.updated_at) return { data: null, error: null };
            const updated = { ...row, ...payload };
            serverDb.set(filters.id, updated);
            return { data: { ...updated }, error: null };
          },
        };
        return builder;
      },
    };

    sync.setMockClient(mockClient);
    sync.setAuthSession({
      access_token: 'tok-initial',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: uid },
    });
    sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور آفلاین' });
    sync.bindCloudAndModalEvents();

    // Online: fetch list and open stu-b then stu-a (caches both snapshots locally)
    await sync.fetchStudentsList();
    assert.equal(await sync.openStudentById('stu-b', { silent: true }), true);
    assert.equal(await sync.openStudentById('stu-a', { silent: true }), true);
    assert.ok(sync.getStudentSnapshotFromOfflineCache('stu-a'));
    assert.ok(sync.getStudentSnapshotFromOfflineCache('stu-b'));
    assert.equal(sync.getStudentSnapshotFromOfflineCache('stu-c'), null);

    // Go offline and expire JWT while offline
    sandbox.navigator.onLine = false;
    sync.setAuthSession({
      access_token: 'expired-tok',
      expires_at: Math.floor(Date.now() / 1000) - 600,
      user: { id: uid },
    });

    // Edit stu-a offline
    app.getState().student.schoolName = 'مدرسه الف (ویرایش آفلاین)';
    sync.markLocalEditDirty();

    // Switch to cached stu-b offline -> stu-a must be safely stashed in offlinePending queue!
    assert.equal(await sync.openStudentById('stu-b', { silent: true }), true);
    assert.equal(app.getActiveStudentId(), 'stu-b');
    assert.equal(app.getState().student.schoolName, 'مدرسه ب');
    assert.equal(sync.getOfflinePendingCount(), 1);
    assert.equal(sync.getOfflinePendingStudent('stu-a')?.plan_data?.student?.schoolName, 'مدرسه الف (ویرایش آفلاین)');

    // Edit stu-b offline too
    app.getState().student.schoolName = 'مدرسه ب (ویرایش آفلاین)';
    sync.markLocalEditDirty();

    // Opening uncached stu-c offline must fail cleanly without throwing or wiping stu-b
    const toastContainer = ensureElement('toast-container');
    const toasts = [];
    toastContainer.appendChild = (el) => {
      const msg = el.getAttribute ? el.getAttribute('data-toast-message') : '';
      toasts.push(msg);
    };
    assert.equal(await sync.openStudentById('stu-c', { silent: false }), false);
    assert.equal(app.getActiveStudentId(), 'stu-b');
    assert.ok(toasts.some((m) => m.includes('نسخه آفلاین')), 'Uncached offline open must show friendly Persian warning');

    // Deleting a student offline must immediately warn without touching server
    toasts.length = 0;
    sync.deleteCloudStudent('stu-a');
    assert.ok(toasts.some((m) => m.includes('اتصال اینترنت')), 'Offline delete must warn immediately');

    // Batch PDF offline works for active stu-b + pending stu-a (uses latest offline edits!)
    const offlineBatch = await app.collectAndValidateBatchPlans(['stu-b', 'stu-a']);
    assert.equal(offlineBatch.ok, true);
    assert.equal(offlineBatch.plans.length, 2);
    assert.equal(offlineBatch.plans[0].state.student.schoolName, 'مدرسه ب (ویرایش آفلاین)');
    assert.equal(offlineBatch.plans[1].state.student.schoolName, 'مدرسه الف (ویرایش آفلاین)');

    // Batch PDF offline including uncached stu-c throws clear Persian error
    await assert.rejects(
      () => app.collectAndValidateBatchPlans(['stu-b', 'stu-c']),
      /نسخه آفلاین/
    );

    // Reopen stu-a offline -> restores offline-edited stu-a (stashing stu-b!)
    assert.equal(await sync.openStudentById('stu-a', { silent: true }), true);
    assert.equal(app.getState().student.schoolName, 'مدرسه الف (ویرایش آفلاین)');
    assert.equal(sync.getStatus().pendingCloudSync, true);
    assert.equal(sync.getOfflinePendingStudent('stu-b')?.plan_data?.student?.schoolName, 'مدرسه ب (ویرایش آفلاین)');

    // Reconnect online! Must refresh expired token, sync active stu-a, AND drain queued stu-b!
    sandbox.navigator.onLine = true;
    for (const fn of windowListeners.get('online') || []) {
      await fn();
    }
    await new Promise((r) => setTimeout(r, 40));

    assert.ok(refreshSessionCount >= 1, 'Reconnect with expired token must refresh JWT before syncing');
    assert.equal(serverDb.get('stu-a').school_name, 'مدرسه الف (ویرایش آفلاین)', 'Active offline edits must sync on reconnect');
    assert.equal(serverDb.get('stu-b').school_name, 'مدرسه ب (ویرایش آفلاین)', 'Queued offline edits for other students must drain on reconnect');
    assert.equal(sync.getOfflinePendingCount(), 0);
    assert.equal(sync.getStatus().pendingCloudSync, false);
    assert.equal(getUserCount, 0);
    app.cancelPendingSave();
  }],

  ['offline login form, admin counselors modal, offline students empty state, and Batch PDF asset cache retry behave cleanly', async (html) => {
    const ctx = createAppTestContext({ html, exposeCloudSyncForTest: true, initialAuthLocked: true });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;

    // 1. Login form offline shows notice and blocks submit with Persian message without calling signIn
    const offlineNotice = ensureElement('auth-offline-notice');
    offlineNotice.classList.add('hidden');
    const errAlert = ensureElement('auth-error-alert');
    errAlert.classList.add('hidden');
    const errText = ensureElement('auth-error-text');
    const userInput = ensureElement('auth-username');
    const passInput = ensureElement('auth-password');
    userInput.value = 'counselor1';
    passInput.value = 'secret123';
    const loginForm = ensureElement('auth-login-form');

    let signInCalls = 0;
    sync.setMockClient({
      auth: {
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        getSession: async () => ({ data: { session: null }, error: null }),
        signInWithPassword: async () => { signInCalls++; return { data: null, error: null }; },
      },
    });
    sandbox.navigator.onLine = false;
    sync.initAuthSystem();
    await app.getAuthReadyPromise();

    assert.equal(offlineNotice.classList.contains('hidden'), false, 'Offline login screen must display offline notice');
    userInput.value = 'counselor1';
    passInput.value = 'secret123';
    const submitEv = new Event('submit', { cancelable: true });
    loginForm.dispatchEvent(submitEv);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(signInCalls, 0, 'Offline login submit must not hit Supabase');
    assert.equal(errAlert.classList.contains('hidden'), false);
    assert.ok(errText.textContent.includes('اتصال اینترنت'));

    // 2. Admin callManageCounselors offline throws clear Persian error (not raw Failed to fetch)
    sync.setAuthSession({ access_token: 'tok', user: { id: 'admin-1' } });
    await assert.rejects(
      () => sync.callManageCounselors({ action: 'list' }),
      /مدیریت مشاوران نیازمند اتصال آنلاین است/
    );

    // 3. Students modal offline empty state explains offline cache instead of claiming zero students exist
    const modal = ensureElement('students-manager-modal');
    modal.classList.remove('hidden');
    const listEl = ensureElement('students-modal-list');
    const offlineBanner = ensureElement('students-modal-offline-banner');
    offlineBanner.classList.add('hidden');
    const offlineBannerText = ensureElement('students-modal-offline-banner-text');
    sync.setStudentsListCache([]);
    sync.renderStudentsModalList();
    assert.equal(offlineBanner.classList.contains('hidden'), false, 'Students modal must show offline banner when offline');
    assert.ok(offlineBannerText.textContent.includes('آفلاین'));
    assert.ok(listEl.innerHTML.includes('اتصال اینترنت برقرار نیست'), 'Empty offline modal must not falsely claim zero students registered');

    // 4. Batch PDF fetchUrlAsDataUri does not permanently cache failed offline fetches
    let assetFetchAttempts = 0;
    sandbox.fetch = async () => {
      assetFetchAttempts++;
      if (assetFetchAttempts === 1) {
        return { ok: false, status: 503 };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'image/png' },
        arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer,
      };
    };
    sandbox.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
    const firstAttempt = await sync.fetchUrlAsDataUri('assets/cover-winter-bg.jpg');
    assert.equal(firstAttempt, 'assets/cover-winter-bg.jpg');
    const secondAttempt = await sync.fetchUrlAsDataUri('assets/cover-winter-bg.jpg');
    assert.ok(secondAttempt.startsWith('data:image/png;base64,'), 'Recovered online asset fetch must succeed instead of returning stale cached failure');
    assert.equal(assetFetchAttempts, 2);
    app.cancelPendingSave();
  }],

  ['offline pending queue preserves server conflicts, retains deleted-on-server drafts, warns on offline logout, and avoids false beforeunload blocks', async (html) => {
    const uid = 'u-offline-safety';
    const ctx = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const { app, sandbox } = ctx;
    const sync = sandbox.cloudSyncTest;

    const planConflict = app.getSampleState();
    planConflict.student.fullName = 'سارا تعارض';
    planConflict.student.schoolName = 'ویرایش آفلاین سارا';
    const planDeleted = app.getSampleState();
    planDeleted.student.fullName = 'رضا حذف‌شده';
    planDeleted.student.schoolName = 'ویرایش آفلاین رضا';

    const serverState = new Map([
      ['stu-conflict', {
        id: 'stu-conflict',
        counselor_id: uid,
        full_name: 'سارا تعارض',
        school_name: 'ویرایش دستگاه دیگر',
        updated_at: '2026-12-20T12:00:00.000Z',
      }],
    ]);

    sync.setAuthSession({ access_token: 'tok-ok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } });
    sync.setUserProfile({ id: uid, role: 'counselor', display_name: 'مشاور' });
    sync.setMockClient({
      from: () => {
        const filters = {};
        let op = 'select';
        const builder = {
          select: () => builder,
          update: () => { op = 'update'; return builder; },
          order: async () => ({ data: Array.from(serverState.values()), error: null }),
          eq: (col, val) => { filters[col] = val; return builder; },
          maybeSingle: async () => {
            const row = serverState.get(filters.id) || null;
            if (op === 'select') return { data: row, error: null };
            return { data: null, error: null };
          },
        };
        return builder;
      },
    });

    // Stash one conflicted student (older baseUpdatedAt) and one deleted-on-server student
    assert.equal(sync.stashStudentToOfflinePendingQueue({
      id: 'stu-conflict',
      counselorId: uid,
      originalName: 'سارا تعارض',
      baseUpdatedAt: '2026-12-20T10:00:00.000Z',
      planData: planConflict,
    }), true);
    assert.equal(sync.stashStudentToOfflinePendingQueue({
      id: 'stu-deleted',
      counselorId: uid,
      originalName: 'رضا حذف‌شده',
      baseUpdatedAt: '2026-12-20T10:00:00.000Z',
      planData: planDeleted,
    }), true);

    // 1. Reconnect drain must NOT overwrite server on conflict and must retain both pending entries
    const drainRes = await sync.drainOfflinePendingSyncQueue({ silent: true });
    assert.equal(drainRes.synced, 0);
    assert.equal(drainRes.conflicts, 2);
    assert.equal(serverState.get('stu-conflict').school_name, 'ویرایش دستگاه دیگر', 'Offline queue drain must never clobber newer remote edits');
    assert.equal(sync.getOfflinePendingCount(), 2);

    // 2. fetchStudentsList keeps deleted-on-server pending student visible so edits are recoverable
    const list = await sync.fetchStudentsList();
    assert.ok(list.some((s) => s.id === 'stu-deleted'), 'Pending offline draft for a server-deleted student must remain visible in list');

    // 3. Offline logout confirmation warns clearly about needing internet to log back in
    sandbox.navigator.onLine = false;
    const modalTextParts = [];
    const origCreateEl = sandbox.document.createElement;
    const origCreateTextNode = sandbox.document.createTextNode;
    const origNode = sandbox.Node;
    sandbox.Node = class FakeNode {};
    const attachTextCollector = (node) => {
      node.appendChild = (child) => {
        if (child && typeof child.textContent === 'string' && child.textContent) {
          modalTextParts.push(child.textContent);
        } else if (child && typeof child.nodeValue === 'string' && child.nodeValue) {
          modalTextParts.push(child.nodeValue);
        }
        return child;
      };
      return node;
    };
    const bodyContainer = attachTextCollector(createFakeElement('app-confirm-modal-body'));
    bodyContainer.replaceChildren = () => {};
    sandbox.document.createTextNode = (txt) => ({ nodeType: 3, nodeValue: String(txt || ''), textContent: String(txt || '') });
    sandbox.document.createElement = (tag) => {
      const el = attachTextCollector(origCreateEl(tag));
      el.querySelector = (sel) => (sel === '#app-confirm-modal-body' ? bodyContainer : null);
      return el;
    };
    sandbox.document.body.appendChild = () => {};
    sync.handleLogout();
    sandbox.document.createElement = origCreateEl;
    sandbox.document.createTextNode = origCreateTextNode;
    sandbox.Node = origNode;
    const capturedModalText = modalTextParts.join(' ');
    assert.ok(capturedModalText.includes('آفلاین هستید'), 'Offline logout modal must warn user they are offline');
    assert.ok(capturedModalText.includes('اتصال اینترنت'), 'Offline logout modal must explain internet is required to sign back in');

    // 4. Offline beforeunload does NOT block closing when dirty edits are safely saved locally
    const windowListeners = new Map();
    sandbox.addEventListener = (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    };
    sync.initApp({ deferInitialRender: true });
    app.setState(planConflict);
    sync.setActiveStudentTracking('stu-conflict', uid, 'سارا تعارض', '2026-12-20T10:00:00.000Z');
    sync.markLocalEditDirty();
    let prevented = false;
    const unloadEv = { preventDefault: () => { prevented = true; }, returnValue: undefined };
    for (const fn of windowListeners.get('beforeunload') || []) fn(unloadEv);
    assert.equal(prevented, false, 'Offline beforeunload should not prompt once changes are saved locally');
    app.cancelPendingSave();
  }],

  ['Lie-Fi mode (navigator.onLine true with failing network) unlocks via cached session/profile and opens cached students from offline snapshots', async (html) => {
    const uid = 'u-liefi-1';
    const persistedSession = {
      access_token: 'expired-liefi-jwt',
      refresh_token: 'refresh-liefi',
      expires_at: Math.floor(Date.now() / 1000) - 3600,
      user: { id: uid, email: 'counselor@forootan.local' },
    };
    const savedProfile = { id: uid, username: 'c_liefi', display_name: 'مشاور لای‌فای', role: 'counselor' };

    const seedCtx = createAppTestContext({ html });
    const snapPlan = seedCtx.app.getSampleState();
    snapPlan.student.fullName = 'مریم کش‌شده';
    snapPlan.student.schoolName = 'دبیرستان فرزانگان';
    seedCtx.app.cancelPendingSave();

    const ctx = createAppTestContext({
      html,
      exposeCloudSyncForTest: true,
      initialAuthLocked: true,
      initialStorage: {
        'sb-ovdkgboxpiretvhfeuzq-auth-token': JSON.stringify(persistedSession),
        [`forootan_kia_profile_${uid}`]: JSON.stringify(savedProfile),
        [`forootan_kia_students_cache_${uid}`]: JSON.stringify([
          { id: 'stu-snap', counselor_id: uid, full_name: 'مریم کش‌شده', weeks_passed: '۴', updated_at: '2026-12-20T09:00:00.000Z' },
        ]),
        [`forootan_kia_student_snapshots_${uid}`]: JSON.stringify({
          'stu-snap': {
            id: 'stu-snap',
            counselor_id: uid,
            full_name: 'مریم کش‌شده',
            weeks_passed: '۴',
            updated_at: '2026-12-20T09:00:00.000Z',
            plan_data: snapPlan,
            cachedAt: Date.now(),
          },
        }),
      },
    });
    const { app, sandbox } = ctx;
    const sync = sandbox.cloudSyncTest;
    // Device claims to be online, yet every network call fails (captive portal / dead Wi-Fi)
    sandbox.navigator.onLine = true;

    sync.setMockClient({
      auth: {
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        getSession: async () => {
          const err = new Error('Failed to fetch');
          err.name = 'AuthRetryableFetchError';
          return { data: { session: null }, error: err };
        },
        refreshSession: async () => {
          const err = new Error('Failed to fetch');
          err.name = 'AuthRetryableFetchError';
          return { data: { session: null }, error: err };
        },
        getUser: async () => {
          throw new TypeError('Failed to fetch');
        },
      },
      from: () => {
        const fail = async () => { throw new TypeError('Failed to fetch'); };
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: fail,
          single: fail,
          maybeSingle: fail,
        };
        return chain;
      },
    });

    sync.initAuthSystem();
    const ok = await app.getAuthReadyPromise();
    assert.equal(ok, true, 'Lie-Fi cold launch must fall back to cached session instead of locking user out');
    assert.equal(sandbox.document.body.classList.contains('auth-locked'), false);
    assert.equal(app.getCurrentUserProfile()?.display_name, 'مشاور لای‌فای');
    assert.equal(sync.getStatus().needsOnlineAuthVerification, true);

    // Explicit open in Lie-Fi falls back to local snapshot cleanly
    assert.equal(await sync.openStudentById('stu-snap', { silent: true }), true);
    assert.equal(app.getActiveStudentId(), 'stu-snap');
    assert.equal(app.getState().student.schoolName, 'دبیرستان فرزانگان');
    app.cancelPendingSave();
  }],

  ['offline local students (offline_*) can be created, deleted locally, and auto-migrated via INSERT on reconnect', async (html) => {
    const uid = 'u-local-offline';
    const ctx = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const { app, sandbox, ensureElement } = ctx;
    const sync = sandbox.cloudSyncTest;

    const insertedPayloads = [];
    let insertSeq = 0;
    sync.setMockClient({
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'tok-live', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } } }, error: null }),
        refreshSession: async () => ({ data: { session: null }, error: null }),
      },
      from: (table) => {
        assert.equal(table, 'students');
        return {
          insert: (payload) => {
            insertedPayloads.push(payload);
            const newId = `srv-uuid-${++insertSeq}`;
            const row = {
              id: newId,
              counselor_id: payload.counselor_id,
              full_name: payload.full_name,
              field_of_study: payload.field_of_study,
              weeks_passed: payload.weeks_passed,
              school_name: payload.school_name,
              plan_data: payload.plan_data,
              updated_at: '2026-12-28T12:00:00.000Z',
              counselor: { username: 'c1', display_name: 'مشاور آفلاین' },
            };
            return {
              select: () => ({
                single: async () => ({ data: row, error: null }),
              }),
            };
          },
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
            order: async () => ({ data: [], error: null }),
          }),
        };
      },
    });
    sync.setAuthSession({ access_token: 'tok-live', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } });
    sync.setUserProfile({ id: uid, username: 'c1', display_name: 'مشاور آفلاین', role: 'counselor' });
    sync.setStudentsListCache([]);
    sandbox.navigator.onLine = false;

    // 1. Save first brand-new student offline
    const planA = app.getSampleState();
    planA.student.fullName = 'نیما آفلاین';
    planA.student.weeksPassed = 'هفته اول';
    app.setState(planA);
    const createdA = await sync.createNewCloudStudent({ fromCurrentState: true });
    assert.ok(createdA && app.isOfflineLocalStudentId(createdA.id), 'Offline creation must allocate offline_* ID');
    const localIdA = createdA.id;
    assert.equal(app.getActiveStudentId(), localIdA);
    assert.equal(sync.getStatus().pendingCloudSync, true);
    assert.ok(sync.getOfflinePendingStudent(localIdA, uid)?.isNewLocal === true);

    // Keepalive must skip PATCH for offline_* IDs
    const keepaliveRes = sync.flushCloudSyncKeepalive();
    assert.equal(keepaliveRes.sent, false);
    assert.equal(keepaliveRes.reason, 'offlineLocal');

    // Students modal renders distinct local badge & non-dimmed delete button
    const modal = ensureElement('students-manager-modal');
    const listEl = ensureElement('students-modal-list');
    modal.classList.remove('hidden');
    sync.renderStudentsModalList();
    assert.ok(listEl.innerHTML.includes('آفلاین جدید'), 'Offline-created student must display آفلاین جدید badge');
    assert.ok(!listEl.innerHTML.includes('data-student-action="delete" data-student-id="' + localIdA + '"  class="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-[11px] font-bold transition cursor-pointer active:scale-95 opacity-50"'), 'Local-only offline delete button must not be dimmed offline');

    // 2. Create second local offline student and delete it while still offline
    const planB = app.getSampleState();
    planB.student.fullName = 'آرش موقت';
    app.setState(planB);
    const createdB = await sync.createNewCloudStudent({ fromCurrentState: true });
    assert.ok(createdB && app.isOfflineLocalStudentId(createdB.id));
    const localIdB = createdB.id;
    assert.equal(app.getStudentsList().length, 2);

    // Confirm local deletion offline via mocked confirm button click
    const origCreateEl = sandbox.document.createElement;
    let capturedConfirmBtn = null;
    sandbox.document.createElement = (tag) => {
      const el = origCreateEl(tag);
      const origQs = el.querySelector;
      el.querySelector = (sel) => {
        if (sel === '#btn-modal-confirm') {
          if (!capturedConfirmBtn) capturedConfirmBtn = createFakeElement('btn-modal-confirm');
          return capturedConfirmBtn;
        }
        return origQs ? origQs.call(el, sel) : null;
      };
      return el;
    };
    sandbox.document.body.appendChild = () => {};
    sync.deleteCloudStudent(localIdB);
    assert.ok(capturedConfirmBtn, 'Offline delete of local offline_* student must open confirmation modal');
    capturedConfirmBtn.dispatchEvent(new Event('click'));
    await new Promise((r) => setTimeout(r, 10));
    sandbox.document.createElement = origCreateEl;
    assert.equal(app.getStudentsList().some((s) => s.id === localIdB), false, 'Deleted offline_* student must be removed locally');
    assert.equal(sync.getOfflinePendingStudent(localIdB, uid), null);

    // 3. Reopen localIdA and also stash a queued localIdC, then go online -> INSERT migration
    const planC = app.getSampleState();
    planC.student.fullName = 'مهسا در صف';
    sync.stashStudentToOfflinePendingQueue({
      id: 'offline_queued_c',
      counselorId: uid,
      originalName: 'مهسا در صف',
      baseUpdatedAt: null,
      planData: planC,
      isNewLocal: true,
    });
    assert.equal(await sync.openStudentById(localIdA, { silent: true }), true);
    assert.equal(app.getActiveStudentId(), localIdA);

    sandbox.navigator.onLine = true;
    const syncActiveRes = await sync.flushCloudSync({ silent: true });
    assert.equal(syncActiveRes.ok, true);
    assert.equal(app.getActiveStudentId(), 'srv-uuid-1', 'Active offline_* student must migrate to server UUID on INSERT');
    assert.equal(sync.getStatus().pendingCloudSync, false);
    assert.equal(app.getStudentsList().some((s) => s.id === localIdA), false);
    assert.equal(app.getStudentsList().some((s) => s.id === 'srv-uuid-1'), true);

    const drainRes = await sync.drainOfflinePendingSyncQueue({ silent: true });
    assert.equal(drainRes.synced, 1);
    assert.equal(sync.getOfflinePendingCount(), 0);
    assert.equal(app.getStudentsList().some((s) => s.id === 'offline_queued_c'), false);
    assert.equal(app.getStudentsList().some((s) => s.id === 'srv-uuid-2'), true);
    assert.equal(insertedPayloads.length, 2);
    app.cancelPendingSave();
  }],

  ['offline one-by-one JSON import queues new and existing students cleanly into offlinePendingMap without extra backup buttons or modals', async (html) => {
    assert.ok(!html.includes('id="btn-offline-json-backup"'), 'Header must keep original single-plan JSON buttons without extra backup button');
    assert.ok(!html.includes('id="btn-students-json-backup"'), 'Students modal must not add extra JSON backup button');
    assert.ok(!/<input[^>]*id="file-input-json"[^>]*multiple/.test(html), '#file-input-json must stay one-by-one single file');

    const uid = 'u-import-offline';
    const ctx = createAppTestContext({ html, exposeCloudSyncForTest: true });
    const { app, sandbox } = ctx;
    const sync = sandbox.cloudSyncTest;

    sync.setAuthSession({ access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid } });
    sync.setUserProfile({ id: uid, username: 'c_imp', display_name: 'مشاور ورود', role: 'counselor' });
    sync.setStudentsListCache([
      { id: 'stu-old', counselor_id: uid, full_name: 'سعید قدیمی', weeks_passed: '۲', updated_at: '2026-12-19T10:00:00.000Z' },
    ]);
    sandbox.navigator.onLine = false;

    // 1. Offline one-by-one JSON import of a brand-new student queues offline_* and links active student
    const freshPlan = app.getSampleState();
    freshPlan.student.fullName = 'دانیال ورودی آفلاین';
    app.setState(freshPlan);
    const resNew = await sync.syncImportedJsonWithServer(freshPlan, { confirmOverwrite: false });
    assert.ok(resNew && app.isOfflineLocalStudentId(resNew.id));
    assert.equal(app.getActiveStudentId(), resNew.id);
    assert.equal(sync.getStatus().pendingCloudSync, true);
    assert.ok(sync.getOfflinePendingStudent(resNew.id, uid));

    // 2. Offline one-by-one JSON import matching an existing student updates pending queue & preserves baseUpdatedAt
    const updatedOld = app.getSampleState();
    updatedOld.student.fullName = 'سعید قدیمی';
    updatedOld.student.schoolName = 'ورودی آفلاین جدید';
    app.setState(updatedOld);
    const resDup = await sync.syncImportedJsonWithServer(updatedOld, { confirmOverwrite: false });
    assert.equal(resDup?.id, 'stu-old');
    assert.equal(sync.getOfflinePendingStudent('stu-old', uid)?.baseUpdatedAt, '2026-12-19T10:00:00.000Z');
    assert.equal(sync.getOfflinePendingStudent('stu-old', uid)?.plan_data?.student?.schoolName, 'ورودی آفلاین جدید');
    app.cancelPendingSave();
  }],
];
