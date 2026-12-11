import { createClient } from 'npm:@supabase/supabase-js@2';
import * as webpush from 'jsr:@negrel/webpush@0.5.0';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

function toPersianDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)] || d);
}

function jsonResp(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function getServiceKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.default === 'string' && parsed.default) return parsed.default;
    } catch {
      // ignore parse failure and fall back
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createAppServer(vapidSubject: string, vapidPublicKey: string, vapidPrivateKey: string) {
  const pubBytes = base64UrlToBytes(vapidPublicKey);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('Invalid VAPID public key format (expected 65-byte uncompressed P-256 point)');
  }
  const x = bytesToBase64Url(pubBytes.slice(1, 33));
  const y = bytesToBase64Url(pubBytes.slice(33, 65));

  const vapidKeys = await webpush.importVapidKeys({
    publicKey: { kty: 'EC', crv: 'P-256', x, y, ext: true },
    privateKey: { kty: 'EC', crv: 'P-256', x, y, d: vapidPrivateKey, ext: true },
  });

  return await webpush.ApplicationServer.new({
    contactInformation: vapidSubject,
    vapidKeys,
  });
}

function getTehranDateInfo(now = new Date()): { isoDate: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value || '9');
  const hour = Number.isFinite(rawHour) ? rawHour % 24 : 9;

  return {
    isoDate: `${year}-${month}-${day}`,
    hour,
  };
}

interface PushSubRow {
  id: string;
  counselor_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface DueStudentRow {
  id: string;
  counselor_id: string;
  full_name: string | null;
  plan_end_date: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return jsonResp({ error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = getServiceKey();
    if (!supabaseUrl || !serviceKey) {
      return jsonResp({ error: 'Server misconfigured: missing Supabase credentials' }, 500);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Read VAPID keys & cron secret from Vault (with env override if configured)
    const { data: vaultSecrets, error: secErr } = await admin.rpc('get_push_runtime_secrets');
    if (secErr) {
      return jsonResp({ error: 'Failed to load push secrets: ' + secErr.message }, 500);
    }
    const secrets = (vaultSecrets && typeof vaultSecrets === 'object' ? vaultSecrets : {}) as Record<string, string>;

    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || secrets.vapid_public_key || '';
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || secrets.vapid_private_key || '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || secrets.vapid_subject || 'https://esayest.github.io/study-planner/';
    const expectedCronSecret = Deno.env.get('PUSH_CRON_SECRET') || secrets.push_cron_secret || '';

    if (!vapidPublicKey || !vapidPrivateKey) {
      return jsonResp({ error: 'VAPID keys are not configured' }, 500);
    }

    const appServer = await createAppServer(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const action = String(body?.action || '').trim();

    // Send Web Push to a list of subscriptions and clean up expired 404/410 endpoints
    const deliverToSubscriptions = async (subs: PushSubRow[], payloadObj: Record<string, unknown>) => {
      const payloadStr = JSON.stringify(payloadObj);
      let sent = 0;
      let failed = 0;
      const staleIds: string[] = [];

      await Promise.all(
        subs.map(async (sub) => {
          try {
            const subscriber = appServer.subscribe({
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            });
            await subscriber.pushTextMessage(payloadStr, {
              ttl: 21600,
              urgency: webpush.Urgency.High,
            });
            sent++;
          } catch (err: unknown) {
            failed++;
            const maybeErr = err as {
              isGone?: () => boolean;
              response?: { status?: number };
              statusCode?: number;
              message?: string;
            };
            const status = Number(maybeErr?.response?.status ?? maybeErr?.statusCode) || 0;
            const gone = (typeof maybeErr?.isGone === 'function' && maybeErr.isGone()) || status === 404 || status === 410;
            if (gone) {
              staleIds.push(sub.id);
            } else {
              console.warn('[Push Send Error]', status, maybeErr?.message || err);
            }
          }
        })
      );

      if (staleIds.length > 0) {
        await admin.from('push_subscriptions').delete().in('id', staleIds);
      }

      return { sent, failed, cleaned: staleIds.length };
    };

    // Mode 1: Authenticated counselor test notification
    if (action === 'test') {
      const authHeader = req.headers.get('Authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) return jsonResp({ error: 'Unauthorized' }, 401);

      const { data: userRes, error: authErr } = await admin.auth.getUser(token);
      if (authErr || !userRes?.user) {
        return jsonResp({ error: 'Invalid session' }, 401);
      }

      const { data: subs, error: subErr } = await admin
        .from('push_subscriptions')
        .select('id, counselor_id, endpoint, p256dh, auth')
        .eq('counselor_id', userRes.user.id);

      if (subErr) throw subErr;
      const subRows = (subs || []) as PushSubRow[];
      if (subRows.length === 0) {
        return jsonResp({ ok: true, sent: 0, failed: 0, cleaned: 0 });
      }

      const result = await deliverToSubscriptions(subRows, {
        title: 'اعلان‌های سامانه برنامه‌ریزی فعال است',
        body: 'در هر روزی که آخرین روز برنامه دانش‌آموزان شما باشد، ساعت ۹ صبح و ۱۵ عصر یادآور دریافت خواهید کرد.',
        tag: 'study-planner-test',
        url: './',
      });

      return jsonResp({ ok: true, ...result });
    }

    // Mode 2: Scheduled daily reminder sweep (authenticated via x-cron-secret)
    const providedSecret = req.headers.get('x-cron-secret') || '';
    if (!expectedCronSecret || !timingSafeEqual(providedSecret, expectedCronSecret)) {
      return jsonResp({ error: 'Unauthorized' }, 401);
    }

    const tehran = getTehranDateInfo();
    const targetDate = typeof body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : tehran.isoDate;
    const slot: 'morning' | 'afternoon' = body?.slot === 'afternoon'
      ? 'afternoon'
      : body?.slot === 'morning'
        ? 'morning'
        : (tehran.hour < 12 ? 'morning' : 'afternoon');
    const dryRun = Boolean(body?.dryRun);

    const { data: dueStudentsRaw, error: dueErr } = await admin
      .from('students')
      .select('id, counselor_id, full_name, plan_end_date')
      .eq('plan_end_date', targetDate);

    if (dueErr) throw dueErr;
    const dueStudents = (dueStudentsRaw || []) as DueStudentRow[];
    if (dueStudents.length === 0) {
      return jsonResp({ ok: true, targetDate, slot, dryRun, dueStudents: 0, counselorsNotified: 0, sent: 0 });
    }

    // Filter out students already notified for this (date, slot)
    const { data: existingLogs, error: logErr } = await admin
      .from('push_notification_logs')
      .select('counselor_id, student_id')
      .eq('plan_end_date', targetDate)
      .eq('slot', slot);

    if (logErr) throw logErr;
    const alreadySentSet = new Set(
      (existingLogs || []).map((l: { counselor_id: string; student_id: string }) => `${l.counselor_id}:${l.student_id}`)
    );

    const byCounselor = new Map<string, DueStudentRow[]>();
    for (const s of dueStudents) {
      if (!s.counselor_id) continue;
      if (alreadySentSet.has(`${s.counselor_id}:${s.id}`)) continue;
      const list = byCounselor.get(s.counselor_id) || [];
      list.push(s);
      byCounselor.set(s.counselor_id, list);
    }

    if (byCounselor.size === 0) {
      return jsonResp({ ok: true, targetDate, slot, dryRun, dueStudents: dueStudents.length, pendingStudents: 0, counselorsNotified: 0, sent: 0 });
    }

    const counselorIds = Array.from(byCounselor.keys());
    const { data: allSubsRaw, error: subsErr } = await admin
      .from('push_subscriptions')
      .select('id, counselor_id, endpoint, p256dh, auth')
      .in('counselor_id', counselorIds);

    if (subsErr) throw subsErr;
    const subsByCounselor = new Map<string, PushSubRow[]>();
    for (const sub of (allSubsRaw || []) as PushSubRow[]) {
      const list = subsByCounselor.get(sub.counselor_id) || [];
      list.push(sub);
      subsByCounselor.set(sub.counselor_id, list);
    }

    let totalSent = 0;
    let totalFailed = 0;
    let totalCleaned = 0;
    let counselorsNotified = 0;
    const logRowsToInsert: Array<{ counselor_id: string; student_id: string; plan_end_date: string; slot: string }> = [];

    for (const [counselorId, studentsList] of byCounselor.entries()) {
      const subs = subsByCounselor.get(counselorId) || [];
      if (subs.length === 0) continue;

      const names = studentsList.map((s) => (s.full_name && s.full_name.trim()) ? s.full_name.trim() : 'دانش‌آموز بدون نام');
      let payload: Record<string, unknown>;

      if (studentsList.length === 1) {
        payload = {
          title: 'یادآور پایان برنامه دانش‌آموز',
          body: `امروز آخرین روز برنامه «${names[0]}» است. لطفاً برنامه جدید را تنظیم کنید.`,
          tag: `plan-reminder-${targetDate}-${slot}`,
          url: `./?student=${encodeURIComponent(studentsList[0].id)}`,
          studentId: studentsList[0].id,
          openStudentsModal: false,
        };
      } else {
        const preview = names.slice(0, 3).join('، ') + (names.length > 3 ? ` و ${toPersianDigits(names.length - 3)} نفر دیگر` : '');
        payload = {
          title: `یادآور پایان برنامه (${toPersianDigits(studentsList.length)} دانش‌آموز)`,
          body: `امروز آخرین روز برنامه این دانش‌آموزان است: ${preview}`,
          tag: `plan-reminder-${targetDate}-${slot}`,
          url: './?open_students=1',
          studentId: null,
          openStudentsModal: true,
        };
      }

      if (dryRun) {
        counselorsNotified++;
        continue;
      }

      const res = await deliverToSubscriptions(subs, payload);
      totalSent += res.sent;
      totalFailed += res.failed;
      totalCleaned += res.cleaned;

      if (res.sent > 0) {
        counselorsNotified++;
        for (const s of studentsList) {
          logRowsToInsert.push({
            counselor_id: counselorId,
            student_id: s.id,
            plan_end_date: targetDate,
            slot,
          });
        }
      }
    }

    if (!dryRun && logRowsToInsert.length > 0) {
      const { error: insErr } = await admin
        .from('push_notification_logs')
        .upsert(logRowsToInsert, {
          onConflict: 'counselor_id,student_id,plan_end_date,slot',
          ignoreDuplicates: true,
        });
      if (insErr) {
        console.warn('[Push Log Upsert Error]', insErr);
      }
    }

    return jsonResp({
      ok: true,
      targetDate,
      slot,
      dryRun,
      dueStudents: dueStudents.length,
      counselorsNotified,
      sent: totalSent,
      failed: totalFailed,
      cleaned: totalCleaned,
    });
  } catch (err) {
    console.error('[send-plan-reminders]', err);
    return jsonResp({ error: (err as Error)?.message || 'Server error' }, 500);
  }
});
