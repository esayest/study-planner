import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, accept',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_AI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const ALLOWED_AI_MODELS = [
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
] as const;
const DEFAULT_AI_MODELS = ALLOWED_AI_MODELS.join(',');
const DEFAULT_REASONING_EFFORT = 'high';
const TOTAL_REQUEST_BUDGET_MS = 142000;
const PRIMARY_FIRST_TOKEN_TIMEOUT_MS = 118000;
const FALLBACK_FIRST_TOKEN_TIMEOUT_MS = 105000;
const UPSTREAM_TIMEOUT_MS = 138000;
const STREAM_CHUNK_IDLE_TIMEOUT_MS = 45000;
const POST_FIRST_TOKEN_EXTENSION_MS = 60000;
const MIN_ATTEMPT_BUDGET_MS = 25000;
const CONTINUATION_MIN_BUDGET_MS = 110000;
const PASS2_MIN_BUDGET_MS = 45000;
const MAX_STREAMED_CONTENT_CHARS = 80000;
const CLIENT_HEARTBEAT_INTERVAL_MS = 4500;
const RETRYABLE_UPSTREAM_STATUSES = new Set([404, 408, 429, 500, 502, 503, 504, 520, 522, 524]);
const PLANNER_AI_ALLOWED_USERNAMES = new Set<string>(['diar']);

function isCallerAllowedForPlannerAi(
  profile: { role?: string | null; username?: string | null } | null | undefined,
): boolean {
  if (!profile) return false;
  if (profile.role === 'admin') return true;
  const username = String(profile.username || '').trim().toLowerCase();
  return Boolean(username && PLANNER_AI_ALLOWED_USERNAMES.has(username));
}

const DAYS_OF_WEEK_LIST = [
  { key: 'sat', label: 'شنبه' },
  { key: 'sun', label: 'یکشنبه' },
  { key: 'mon', label: 'دوشنبه' },
  { key: 'tue', label: 'سه‌شنبه' },
  { key: 'wed', label: 'چهارشنبه' },
  { key: 'thu', label: 'پنج‌شنبه' },
  { key: 'fri', label: 'جمعه' },
] as const;

const VALID_BASE_DAY_KEYS = new Set<string>(DAYS_OF_WEEK_LIST.map((d) => d.key));

function buildOrderedDays(startDayKey: string, dayCount: number): OrderedDayInput[] {
  const safeCount = Math.max(2, Math.min(14, parseInt(String(dayCount), 10) || 7));
  const idx = DAYS_OF_WEEK_LIST.findIndex((d) => d.key === startDayKey);
  const startIdx = idx >= 0 ? idx : 0;
  const out: OrderedDayInput[] = [];
  for (let i = 0; i < safeCount; i++) {
    const base = DAYS_OF_WEEK_LIST[(startIdx + i) % 7];
    const cycle = Math.floor(i / 7) + 1;
    const key = cycle === 1 ? base.key : `${base.key}_2`;
    const label = cycle === 1 ? base.label : `${base.label} (هفته ۲)`;
    out.push({ key, label, cycle });
  }
  return out;
}

function normalizeDayKeyAlias(rawKey: string): string {
  const clean = clampText(rawKey, 16).toLowerCase().replace(/\s+/g, '');
  const week2Match = clean.match(/^([a-z]{3})(?:[_-]?(?:w|week)?2)$/);
  if (week2Match && VALID_BASE_DAY_KEYS.has(week2Match[1])) {
    return `${week2Match[1]}_2`;
  }
  return clean;
}

interface OrderedDayInput {
  key: string;
  label: string;
  cycle: number;
}

interface PlanCell {
  topic: string;
  tests: string;
  rest?: boolean;
  hidden?: boolean;
}

interface ReportSubjectInput {
  gradeKey: string;
  gradeTitle: string;
  subjectId: string;
  subject: string;
  status: string;
  r1: string;
  r2: string;
  r3: string;
}

interface ReportBookInput {
  id: string;
  name: string;
  topicsCovered: string;
  notes: string;
}

interface ReportVideoInput {
  id: string;
  subject: string;
  source: string;
  progress: string;
}

interface ReportSettingsInput {
  showGrade10?: boolean;
  showGrade11?: boolean;
  showGrade12?: boolean;
  showFarhangian?: boolean;
  showVideoClasses?: boolean;
}

interface SanitizedReportInput {
  streamKey: string;
  settings?: ReportSettingsInput;
  progress: ReportSubjectInput[];
  books: ReportBookInput[];
  videoClasses: ReportVideoInput[];
}

interface DraftReportUpdatesInput {
  settings?: ReportSettingsInput;
  progress: Array<{
    gradeKey: string;
    subjectId: string;
    status?: string;
    r1?: string;
    r2?: string;
    r3?: string;
    clearFields?: string[];
  }>;
  books: Array<{
    action?: 'update' | 'add' | 'delete';
    id?: string;
    name?: string;
    topicsCovered?: string;
    notes?: string;
    clearFields?: string[];
  }>;
  videoClasses: Array<{
    action?: 'update' | 'add' | 'delete';
    id?: string;
    subject?: string;
    source?: string;
    progress?: string;
    clearFields?: string[];
  }>;
}

interface SanitizedRefinementDraft {
  reportOnly: boolean;
  plannerSettings?: {
    dayCount: number;
    rowCount: number;
    startDay: string;
    hasNightRoutine: boolean;
    hiddenDays: string[];
  };
  days?: Array<{
    dayKey: string;
    parts: Array<{ topic: string; tests: string; rest?: boolean }>;
  }>;
  planBlueprint?: Array<{
    subject: string;
    lastWeekEnd: string;
    nextWeekGoal: string;
    targetParts: number;
  }>;
  summary: string[];
  reportUpdates?: DraftReportUpdatesInput;
}

interface SanitizedRefinementInput {
  instruction: string;
  draft: SanitizedRefinementDraft;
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
      // ignore malformed JSON
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

function clampText(val: unknown, maxLen: number): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\r\n?/g, '\n').trim().slice(0, maxLen);
}

function scrubIrrelevantSensitiveTokens(text: string): string {
  if (!text) return '';
  const nonDigitStart = '(^|[^0-9\\u06F0-\\u06F9\\u0660-\\u0669])';
  const digit = '[0-9\\u06F0-\\u06F9\\u0660-\\u0669]';
  const sep = '[\\s\\u200C\\-\\u2013\\u2014.]?';
  return text
    .replace(new RegExp(`${nonDigitStart}(?:(?:\\+|00|\\u06F0\\u06F0|\\u0660\\u0660)?(?:98|\\u06F9\\u06F8|\\u0669\\u0668)${sep}|(?:0|\\u06F0|\\u0660))(?:9|\\u06F9|\\u0669)(?:${sep}${digit}){9}(?!${digit})`, 'g'), '$1')
    .replace(new RegExp(`${nonDigitStart}(?:${digit}{4}${sep}){3}${digit}{4}(?!${digit})`, 'g'), '$1')
    .replace(new RegExp(`(^|[^A-Za-z0-9\\u06F0-\\u06F9\\u0660-\\u0669])IR(?:[\\s\\u200C\\-\\u2013\\u2014]?${digit}){24}(?!${digit})`, 'gi'), '$1')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '')
    .replace(/(?:https?:\/\/|www\.|t\.me\/)\S+/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]+|[ \t]+$/gm, '');
}

function clampPreservingHeadAndTail(val: unknown, maxLen: number): string {
  if (val === null || val === undefined) return '';
  const clean = String(val)
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!clean || clean.length <= maxLen) return clean;
  const marker = '\n...\n';
  const available = maxLen - marker.length;
  if (available <= 20) return clean.slice(0, maxLen).trim();
  const headBudget = Math.floor(available * 0.4);
  const tailBudget = available - headBudget;
  let head = clean.slice(0, headBudget);
  const headBreak = head.lastIndexOf('\n');
  if (headBreak > Math.floor(headBudget * 0.6)) {
    head = head.slice(0, headBreak);
  }
  let tail = clean.slice(clean.length - tailBudget);
  const tailBreak = tail.indexOf('\n');
  if (tailBreak !== -1 && tailBreak < Math.floor(tailBudget * 0.35)) {
    tail = tail.slice(tailBreak + 1);
  }
  return `${head.trimEnd()}${marker}${tail.trimStart()}`.slice(0, maxLen);
}

function toLatinDigits(str: string): string {
  return str
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660));
}

function normalizeSubjectBucket(topic: string): string {
  const clean = toLatinDigits(topic)
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\u200C/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';

  // Keep grade marker (دهم / یازدهم / دوازدهم / ۱۰ / ۱۱ / ۱۲) with subject stem when present
  const head = clean
    .split(/(?:\s+(?:درس|فصل|گفتار|جلسه|مرور|تست|صفحه|بخش|مبحث|ج\d)|\s*[+\-–—(:/])/)[0]
    .trim();
  const stem = (head || clean).split(/\s+/).slice(0, 3).join(' ');
  return stem.slice(0, 40);
}

function extractTestNumbers(text: string): { total: number; educational: number; review: number } {
  const latin = toLatinDigits(text);
  let total = 0;
  let educational = 0;
  let review = 0;
  const matches = latin.matchAll(/(\d{1,3})\s*(?:تست|سوال|سؤال)(?:\s*(آموزشی|اموزشی|مروری|زماندار|زمان\s*دار|سنجشی|تثبیتی|آ))?/g);
  for (const m of matches) {
    const n = parseInt(m[1], 10);
    if (!Number.isFinite(n) || n <= 0 || n > 300) continue;
    total += n;
    const kind = (m[2] || '').trim();
    if (/آموزش|اموزش|^آ$/.test(kind)) educational += n;
    else if (/مرور|زمان|سنجش|تثبیت/.test(kind)) review += n;
  }
  return { total, educational, review };
}

function analyzeCurrentWeek(
  planner: {
    rowCount: number;
    hasNightRoutine: boolean;
    orderedDays: OrderedDayInput[];
    hiddenDays: string[];
    blocks: Array<Record<string, PlanCell>>;
  },
  options: { preserveRestParts?: boolean } = {},
) {
  const keepRestMarkers = options.preserveRestParts !== false;
  const hiddenSet = new Set(planner.hiddenDays);
  const studyRows = planner.hasNightRoutine ? planner.rowCount - 1 : planner.rowCount;
  const subjectTrails = new Map<string, { parts: number; entries: string[] }>();
  const pairedSessions: string[] = [];
  const dailyLoad: Array<Record<string, unknown>> = [];
  const nightRoutineTrail: Array<{ dayKey: string; label: string; topic: string; tests: string }> = [];

  let totalFilledStudyParts = 0;
  let totalRestParts = 0;
  let totalTests = 0;
  let totalEduTests = 0;
  let totalReviewTests = 0;
  let testTaggedParts = 0;

  for (const day of planner.orderedDays) {
    const isHidden = hiddenSet.has(day.key);
    if (isHidden) {
      if (!keepRestMarkers) {
        dailyLoad.push({
          dayKey: day.key,
          label: day.label,
          lastWeekStudyParts: 0,
          nextWeekTargetStudyParts: studyRows,
        });
      }
      continue;
    }
    let studyParts = 0;
    let restParts = 0;
    let emptyParts = 0;

    for (let r = 0; r < studyRows; r++) {
      const cell = planner.blocks[r]?.[day.key];
      if (!cell) {
        emptyParts++;
        continue;
      }
      if (cell.rest === true) {
        restParts++;
        totalRestParts++;
        continue;
      }
      const topic = cell.topic || '';
      const tests = cell.tests || '';
      if (!topic && !tests) {
        emptyParts++;
        continue;
      }

      studyParts++;
      totalFilledStudyParts++;

      const bucket = normalizeSubjectBucket(topic) || 'سایر';
      const trail = subjectTrails.get(bucket) || { parts: 0, entries: [] };
      trail.parts += 1;
      const summaryEntry = `${day.label} پ${r + 1}: ${topic}${tests ? ` [${tests}]` : ''}`;
      if (trail.entries.length < 10) trail.entries.push(summaryEntry);
      subjectTrails.set(bucket, trail);

      const testStats = extractTestNumbers(`${topic} ${tests}`);
      if (testStats.total > 0) {
        totalTests += testStats.total;
        totalEduTests += testStats.educational;
        totalReviewTests += testStats.review;
        testTaggedParts += 1;
      }

      // Detect paired consecutive blocks (e.g., "ادامه جلسه X" or same subject consecutive class parts)
      if (r > 0) {
        const prev = planner.blocks[r - 1]?.[day.key];
        if (prev && prev.rest !== true && prev.topic) {
          const prevBucket = normalizeSubjectBucket(prev.topic);
          const isContinuation = /ادامه|بخش\s*[2۲]|پارت\s*[2۲]/.test(`${topic} ${tests}`);
          if (isContinuation || (prevBucket && prevBucket === bucket && /جلسه|کلاس|فیلم|ویدیو|ویدئو/.test(`${prev.topic} ${prev.tests} ${topic} ${tests}`))) {
            pairedSessions.push(`${day.label} پ${r}+پ${r + 1}: ${prev.topic} (${prev.tests || '-'}) ← ${topic} (${tests || '-'})`);
          }
        }
      }
    }

    if (keepRestMarkers) {
      dailyLoad.push({
        dayKey: day.key,
        label: day.label,
        studyParts,
        restParts,
        emptyParts,
      });
    } else {
      dailyLoad.push({
        dayKey: day.key,
        label: day.label,
        lastWeekStudyParts: studyParts,
        nextWeekTargetStudyParts: studyRows,
      });
    }

    if (planner.hasNightRoutine && planner.rowCount > 0) {
      const nightCell = planner.blocks[planner.rowCount - 1]?.[day.key];
      if (nightCell && nightCell.rest !== true && (nightCell.topic || nightCell.tests)) {
        nightRoutineTrail.push({
          dayKey: day.key,
          label: day.label,
          topic: nightCell.topic || '',
          tests: nightCell.tests || '',
        });
      }
    }
  }

  const subjects = Array.from(subjectTrails.entries())
    .sort((a, b) => b[1].parts - a[1].parts)
    .slice(0, 24)
    .map(([subject, info]) => ({
      subject,
      weeklyParts: info.parts,
      chronologicalTrail: info.entries,
    }));

  const activeDaysCount = keepRestMarkers
    ? Math.max(0, planner.orderedDays.length - hiddenSet.size)
    : planner.orderedDays.length;
  const totalTargetStudyParts = keepRestMarkers
    ? Math.max(0, activeDaysCount * studyRows - totalRestParts)
    : activeDaysCount * studyRows;

  return {
    totalStudyPartsFilled: totalFilledStudyParts,
    nextWeekCapacity: {
      activeDays: activeDaysCount,
      studyPartsPerDay: studyRows,
      totalTargetStudyParts,
      hasNightRoutine: planner.hasNightRoutine,
    },
    testVolumeSummary: {
      totalDetectedTests: totalTests,
      educationalTests: totalEduTests,
      reviewTests: totalReviewTests,
      avgTestsPerTestPart: testTaggedParts > 0 ? Math.round(totalTests / testTaggedParts) : 0,
    },
    subjects,
    pairedConsecutiveSessions: pairedSessions.slice(0, 12),
    dailyLoad,
    nightRoutineTrail,
  };
}

function parseJsonLoose(rawContent: string): Record<string, unknown> {
  const trimmed = rawContent.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      const parsed = JSON.parse(sliced);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    }
  }
  throw new Error('پاسخ هوش مصنوعی قالب JSON معتبر نداشت.');
}

function buildReportUpdatesSchema() {
  return {
    type: 'object',
    properties: {
      settings: {
        type: 'object',
        properties: {
          showGrade10: { type: 'boolean' },
          showGrade11: { type: 'boolean' },
          showGrade12: { type: 'boolean' },
          showFarhangian: { type: 'boolean' },
          showVideoClasses: { type: 'boolean' },
        },
        additionalProperties: false,
      },
      progress: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            gradeKey: { type: 'string' },
            subjectId: { type: 'string' },
            status: { type: 'string' },
            r1: { type: 'string' },
            r2: { type: 'string' },
            r3: { type: 'string' },
            clearFields: {
              type: 'array',
              items: { type: 'string', enum: ['status', 'r1', 'r2', 'r3'] },
            },
          },
          required: ['gradeKey', 'subjectId'],
          additionalProperties: false,
        },
      },
      books: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['update', 'add', 'delete'] },
            id: { type: 'string' },
            name: { type: 'string' },
            topicsCovered: { type: 'string' },
            notes: { type: 'string' },
            clearFields: {
              type: 'array',
              items: { type: 'string', enum: ['name', 'topicsCovered', 'notes'] },
            },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
      videoClasses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['update', 'add', 'delete'] },
            id: { type: 'string' },
            subject: { type: 'string' },
            source: { type: 'string' },
            progress: { type: 'string' },
            clearFields: {
              type: 'array',
              items: { type: 'string', enum: ['subject', 'source', 'progress'] },
            },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    required: ['progress', 'books', 'videoClasses'],
    additionalProperties: false,
  };
}

function buildReportOnlySchema() {
  return {
    type: 'object',
    properties: {
      summary: {
        type: 'array',
        items: { type: 'string' },
      },
      reportUpdates: buildReportUpdatesSchema(),
    },
    required: ['summary', 'reportUpdates'],
    additionalProperties: false,
  };
}

function buildReportOnlySystemPrompt(hasCounselorNotes = false): string {
  return [
    'تو یک مشاور ارشد برنامه‌ریزی درسی در ایران هستی. در این درخواست، فقط و فقط باید جدول پیشرفت، منابع، کلاس‌ها و تنظیمات نمایش «صفحه ۴» (reportUpdates) را بر اساس برنامه هفته فعلی/گذشته دانش‌آموز (completedWeekPlanner) و نکات مشاور تکمیل یا ویرایش کنی و هیچ برنامه هفتگی جدیدی تولید نکنی.',
    '',
    'قوانین قطعی و بسیار مهم:',
    '1. خروجی باید فقط یک آبجکت JSON معتبر شامل "summary" (۲ تا ۳ جمله کوتاه فارسی از مواردی که در صفحه ۴ ثبت یا ویرایش شد) و "reportUpdates" باشد.',
    '2. جدول صفحه ۴ منحصراً ثبت «پیشرفت انجام‌شده در هفته گذشته» (مباحث، دروس، جلسات و مرورهای موجود در completedWeekPlanner و completedWeekAnalysis) است. هیچ مبحث فرضی یا آینده‌ای که در برنامه هفته فعلی نیامده را اضافه نکن.',
    '3. پالایش و بررسی «توضیح این هفته مشاور» (counselorInstruction) و «یادداشت خصوصی مشاور» (counselorPrivateNotes و counselorHighlightedNotes): فقط نکات مستقیم و جاریِ مرتبط با تکمیل، مرور، ناتمام ماندن، اصلاح/پاک‌کردن فیلدها، افزودن/حذف/ویرایش کتاب یا کلاس ویدیویی، یا فعال/مخفی کردن جداول صفحه ۴ را لحاظ کن (در صورت تعارض، counselorInstruction ارجح است).',
    '4. نادیده‌گرفتن کامل اطلاعات نامرتبط و حفظ محرمانگی یادداشت مشاور: یادداشت مشاور ممکن است شامل امور مالی/شهریه، تماس و هماهنگی با اولیاء، نکات شخصی/خانوادگی/احساسی، برنامه‌های آینده یا یادداشت‌های قدیمی هفته‌های قبل باشد — تمام اطلاعات نامرتبط با صفحه ۴ همین هفته (حتی اگر هایلایت شده باشند) را ۱۰۰٪ نادیده بگیر، هیچ تغییری بر اساس آن‌ها ایجاد نکن و هرگز متن محرمانه یا اداری آن‌ها را وارد فیلدهای چاپ‌شونده صفحه ۴ نکن.',
    '5. مقادیر قبلی ثبت‌شده در reportContext را حفظ کن و فقط موارد تازه تکمیل‌شده را به آن‌ها اضافه یا به‌روز کن (مثلاً اگر قبلاً «درس ۱» بوده و این هفته «درس ۲» خوانده شده، بنویس «درس ۱ و ۲» یا «تا پایان درس ۲»). اگر مشاور خواست یا خطای واضحی وجود داشت، می‌توانی یک فیلد را به صورت صریح با آرایه clearFields خالی کنی (مثلاً clearFields: ["r1"])؛ فیلدهای دست‌نخورده را هرگز در clearFields نیاور.',
    '6. تفکیک ستون‌های جدول پیشرفت (progress): status برای آخرین مبحث مطالعه/کلاس تکمیل‌شده؛ r1 برای مرور اول؛ r2 برای مرور دوم؛ r3 برای مرور سوم. فقط از gradeKey و subjectId دقیقاً موجود در reportContext.progress استفاده کن و فقط مواردی که تغییر دارند را بیاور. دروس پایه‌های غیرفعال (طبق reportContext.settings) را ویرایش نکن مگر اینکه همان پایه را در reportUpdates.settings فعال کنی یا مشاور بخواهد.',
    '7. مدیریت کتاب‌ها (books) و کلاس‌های ویدیویی (videoClasses): در هر آیتم action را مشخص کن: "update" برای ویرایش ردیف موجود (با id دقیق از reportContext — شامل تغییر نام کتاب name، مباحث topicsCovered، یادداشت notes، یا برای کلاس ویدیویی تغییر نام درس subject، منبع source، پیشروی progress، پر کردن ردیف‌های خالی موجود، یا پاک‌کردن فیلدها با clearFields)، "add" برای افزودن ردیف جدید (بدون id)، و "delete" برای حذف ردیف موجود (با id دقیق؛ در books حداقل یک کتاب حفظ شود).',
    '8. تنظیمات نمایش جداول صفحه ۴ (reportUpdates.settings — اختیاری): در صورت نیاز یا درخواست مشاور می‌توانی showGrade10، showGrade11، showGrade12، showFarhangian و showVideoClasses را true/false کنی (برای tizhooshan فقط showVideoClasses مجاز است؛ برای رشته‌های عمومی بدون streamKey فقط books کاربرد دارد). اگر ردیف جدیدی به videoClasses اضافه کردی و showVideoClasses برابر false بود، آن را true کن. در غیر این صورت تنظیمات فعلی reportContext.settings را بدون تغییر بگذار.',
    '9. متن‌ها بسیار کوتاه، دقیق، استاندارد برای چاپ A4 و با اعداد فارسی (۰-۹) باشند و هیچ مارک‌داون یا HTML نداشته باشند.',
    hasCounselorNotes
      ? 'توجه ویژه درباره فیلتر یادداشت مشاور: برای این دانش‌آموز «یادداشت خصوصی مشاور» (counselorPrivateNotes) ثبت شده است؛ ابتدا آن را فیلتر کن و تنها در صورتی که نکته مرتبط با عملکرد/تکمیل مباحث یا تنظیمات صفحه ۴ داشت در reportUpdates لحاظ کن و در summary به آن اشاره کن؛ اگر هیچ نکته مرتبطی نداشت، کاملاً نادیده‌اش بگیر.'
      : '',
  ].filter(Boolean).join('\n');
}

function buildReportOnlyRefineSystemPrompt(hasCounselorNotes = false): string {
  return [
    'تو یک مشاور ارشد برنامه‌ریزی درسی در ایران هستی. در این درخواست، پیش‌نویس فعلیِ به‌روزرسانی «صفحه ۴» (currentDraft.reportUpdates) از قبل آماده شده و مشاور فقط می‌خواهد اصلاحات جزئی و مشخصی را طبق «refinementInstruction» روی همین پیش‌نویس اعمال کنی.',
    '',
    'قوانین قطعی اصلاح دقیق (Surgical Refinement):',
    '1. خروجی باید فقط یک آبجکت JSON معتبر شامل "summary" (۱ تا ۳ جمله کوتاه فارسی که دقیقاً توضیح دهد چه مواردی در این اصلاح تغییر کرد) و "reportUpdates" باشد.',
    '2. حفظ دقیق موارد دست‌نخورده: تمام تغییرات settings، progress، books و videoClasses موجود در currentDraft.reportUpdates که در refinementInstruction به تغییر یا حذف آن‌ها اشاره نشده را دقیقاً بدون هیچ تغییری حفظ کن.',
    '3. اعمال دقیق اصلاح درخواستی: فقط همان تغییراتی که مشاور در refinementInstruction خواسته — از جمله اصلاح متن، خالی کردن فیلد با clearFields، تغییر نام کتاب/درس/منبع، افزودن ("add") یا حذف ("delete") ردیف در books/videoClasses، تغییر تنظیمات نمایش جداول در settings (showGrade10/11/12، showFarhangian، showVideoClasses)، یا صرف‌نظر از به‌روزرسانی یک مورد (حذف آن از آرایه) — را با دقت اعمال کن.',
    '4. رعایت قوانین صفحه ۴: برای ویرایش/حذف فقط از gradeKey/subjectId و idهای دقیقاً موجود در reportContext استفاده کن؛ متن‌ها کوتاه و مناسب چاپ A4 با اعداد فارسی (۰-۹) و بدون مارک‌داون یا HTML باشند و هیچ مبحث آینده‌ای به عنوان پیشرفت گذشته ثبت نشود.',
    '5. حفظ محرمانگی: هرگز متن اداری، مالی، شخصی یا محرمانه از counselorPrivateNotes را وارد فیلدهای چاپ‌شونده صفحه ۴ نکن و اطلاعات نامرتبط را ۱۰۰٪ نادیده بگیر.',
    hasCounselorNotes
      ? 'یادآوری: در صورت وجود counselorPrivateNotes، تنها در صورت ارتباط مستقیم با درخواست اصلاح فعلی به آن رجوع کن و موارد نامرتبط را کاملاً نادیده بگیر.'
      : '',
  ].filter(Boolean).join('\n');
}

function buildResponseSchema(includeReportUpdates: boolean, allowRestInOutput = true) {
  const properties: Record<string, unknown> = {
    plannerSettings: {
      type: 'object',
      properties: {
        dayCount: { type: 'integer' },
        rowCount: { type: 'integer' },
        startDay: { type: 'string', enum: ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'] },
        hasNightRoutine: { type: 'boolean' },
        hiddenDays: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['dayCount', 'rowCount', 'startDay', 'hasNightRoutine', 'hiddenDays'],
      additionalProperties: false,
    },
    // Placed before days so the model reasons through subject cadence and slot budgets before filling cells
    planBlueprint: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          lastWeekEnd: { type: 'string' },
          nextWeekGoal: { type: 'string' },
          targetParts: { type: 'integer' },
        },
        required: ['subject', 'lastWeekEnd', 'nextWeekGoal', 'targetParts'],
        additionalProperties: false,
      },
    },
    summary: {
      type: 'array',
      items: { type: 'string' },
    },
  };

  const required = ['plannerSettings', 'planBlueprint', 'summary'];

  if (includeReportUpdates) {
    // Placed before `days` so Page 4 captures only completed past-week work, never future next-week units
    properties.reportUpdates = buildReportUpdatesSchema();
    required.push('reportUpdates');
  }

  // Day-by-day structure supports any dynamic dayCount (2-14), startDay, and rowCount (3-11)
  const partProperties: Record<string, unknown> = {
    topic: { type: 'string' },
    tests: { type: 'string' },
  };
  if (allowRestInOutput) {
    partProperties.rest = { type: 'boolean' };
  }
  properties.days = {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        dayKey: { type: 'string' },
        parts: {
          type: 'array',
          items: {
            type: 'object',
            properties: partProperties,
            required: ['topic', 'tests'],
            additionalProperties: false,
          },
        },
      },
      required: ['dayKey', 'parts'],
      additionalProperties: false,
    },
  };
  required.push('days');

  return {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  };
}

function resolveAiSettingsAndBlocks(
  rawData: Record<string, unknown>,
  input: ReturnType<typeof sanitizeIncomingPayload>,
) {
  const restPolicy = getRestAndHolidayPolicy(input);
  const rawSettings = (rawData.plannerSettings && typeof rawData.plannerSettings === 'object')
    ? (rawData.plannerSettings as Record<string, unknown>)
    : {};
  const fallbackSettings = input.refinement?.draft.plannerSettings || {
    dayCount: input.planner.dayCount,
    rowCount: input.planner.rowCount,
    startDay: input.planner.startDay,
    hasNightRoutine: input.planner.hasNightRoutine,
    hiddenDays: input.constraints.preserveRestParts ? input.planner.hiddenDays : [],
  };

  const nextDayCount = Math.max(2, Math.min(14, parseInt(String(rawSettings.dayCount ?? fallbackSettings.dayCount), 10) || fallbackSettings.dayCount));
  const nextRowCount = Math.max(3, Math.min(11, parseInt(String(rawSettings.rowCount ?? fallbackSettings.rowCount), 10) || fallbackSettings.rowCount));
  const rawStartDay = clampText(rawSettings.startDay, 10).toLowerCase();
  const nextStartDay = VALID_BASE_DAY_KEYS.has(rawStartDay) ? rawStartDay : fallbackSettings.startDay;
  const nextHasNightRoutine = typeof rawSettings.hasNightRoutine === 'boolean'
    ? rawSettings.hasNightRoutine
    : fallbackSettings.hasNightRoutine;

  const targetOrderedDays = buildOrderedDays(nextStartDay, nextDayCount);
  const validTargetKeys = new Set(targetOrderedDays.map((d) => d.key));
  const rawHidden = restPolicy.allowHiddenDaysInOutput
    ? (Array.isArray(rawSettings.hiddenDays) ? rawSettings.hiddenDays : fallbackSettings.hiddenDays)
    : [];
  let nextHiddenDays = Array.from(
    new Set(
      rawHidden
        .map((k) => normalizeDayKeyAlias(String(k || '')))
        .filter((k) => validTargetKeys.has(k)),
    ),
  );
  if (nextHiddenDays.length >= targetOrderedDays.length) {
    nextHiddenDays = nextHiddenDays.slice(0, Math.max(0, targetOrderedDays.length - 1));
  }
  const hiddenSet = new Set(nextHiddenDays);

  const topicMax = input.constraints.topicMaxLength;
  const testsMax = input.constraints.testsMaxLength;

  // Build canonical blocks[rowIndex][dayKey] from either `days[]` (new dynamic format) or legacy `blocks[]`
  const blocks: Array<Record<string, PlanCell>> = Array.from({ length: nextRowCount }, () => {
    const row: Record<string, PlanCell> = {};
    for (const d of targetOrderedDays) {
      row[d.key] = { topic: '', tests: '' };
    }
    return row;
  });

  let populatedAny = false;
  if (Array.isArray(rawData.days) && rawData.days.length > 0) {
    const usedDayKeys = new Set<string>();
    const rawDaysArr = rawData.days.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));

    rawDaysArr.forEach((dayEntry, idx) => {
      const normalizedKey = normalizeDayKeyAlias(String(dayEntry.dayKey || ''));
      let resolvedKey = '';
      if (validTargetKeys.has(normalizedKey) && !usedDayKeys.has(normalizedKey)) {
        resolvedKey = normalizedKey;
      } else if (idx < targetOrderedDays.length && !usedDayKeys.has(targetOrderedDays[idx].key)) {
        resolvedKey = targetOrderedDays[idx].key;
      } else {
        const fallback = targetOrderedDays.find((d) => !usedDayKeys.has(d.key));
        resolvedKey = fallback ? fallback.key : '';
      }
      if (!resolvedKey) return;
      usedDayKeys.add(resolvedKey);

      if (hiddenSet.has(resolvedKey)) return;
      const parts = Array.isArray(dayEntry.parts) ? dayEntry.parts : [];
      for (let r = 0; r < Math.min(nextRowCount, parts.length); r++) {
        const part = (parts[r] && typeof parts[r] === 'object') ? (parts[r] as Record<string, unknown>) : {};
        const rawTopic = clampText(part.topic, topicMax);
        const rawTests = clampText(part.tests, testsMax);
        const isRestLabelOnly = !rawTopic || /^(?:پارت\s*)?(?:استراحت|تفریح|وقت\s*آزاد|تایم\s*آزاد)$/i.test(rawTopic);
        const isRest = restPolicy.allowRestInOutput && part.rest === true && isRestLabelOnly && !rawTests;
        const topic = isRest ? '' : rawTopic;
        const tests = isRest ? '' : rawTests;
        blocks[r][resolvedKey] = isRest ? { topic: '', tests: '', rest: true } : { topic, tests };
        if (isRest || topic || tests) populatedAny = true;
      }
    });
  } else if (Array.isArray(rawData.blocks) && rawData.blocks.length > 0) {
    for (let r = 0; r < Math.min(nextRowCount, rawData.blocks.length); r++) {
      const srcRow = (rawData.blocks[r] && typeof rawData.blocks[r] === 'object')
        ? (rawData.blocks[r] as Record<string, unknown>)
        : {};
      for (const d of targetOrderedDays) {
        if (hiddenSet.has(d.key)) continue;
        const cell = (srcRow[d.key] && typeof srcRow[d.key] === 'object')
          ? (srcRow[d.key] as Record<string, unknown>)
          : {};
        const rawTopic = clampText(cell.topic, topicMax);
        const rawTests = clampText(cell.tests, testsMax);
        const isRestLabelOnly = !rawTopic || /^(?:پارت\s*)?(?:استراحت|تفریح|وقت\s*آزاد|تایم\s*آزاد)$/i.test(rawTopic);
        const isRest = restPolicy.allowRestInOutput && cell.rest === true && isRestLabelOnly && !rawTests;
        const topic = isRest ? '' : rawTopic;
        const tests = isRest ? '' : rawTests;
        blocks[r][d.key] = isRest ? { topic: '', tests: '', rest: true } : { topic, tests };
        if (isRest || topic || tests) populatedAny = true;
      }
    }
  }

  return {
    plannerSettings: {
      dayCount: nextDayCount,
      rowCount: nextRowCount,
      startDay: nextStartDay,
      hasNightRoutine: nextHasNightRoutine,
      hiddenDays: nextHiddenDays,
    },
    blocks: populatedAny ? blocks : [],
  };
}

function sanitizeIncomingPayload(rawBody: Record<string, unknown>) {
  const rawProfile = (rawBody.profile && typeof rawBody.profile === 'object')
    ? (rawBody.profile as Record<string, unknown>)
    : {};
  const rawPlanner = (rawBody.planner && typeof rawBody.planner === 'object')
    ? (rawBody.planner as Record<string, unknown>)
    : null;

  if (!rawPlanner) {
    throw new Error('اطلاعات جدول برنامه فعلی ارسال نشده است.');
  }

  const rowCount = Math.max(3, Math.min(11, parseInt(String(rawPlanner.rowCount ?? 6), 10) || 6));
  const rawDays = Array.isArray(rawPlanner.orderedDays) ? rawPlanner.orderedDays : [];
  const orderedDays: OrderedDayInput[] = rawDays
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d) => ({
      key: normalizeDayKeyAlias(String(d.key || '')),
      label: clampText(d.label, 40),
      cycle: Math.max(1, Math.min(2, parseInt(String(d.cycle ?? 1), 10) || 1)),
    }))
    .filter((d) => /^[a-z]{3}(?:_2)?$/.test(d.key))
    .slice(0, 14);

  if (orderedDays.length < 2) {
    throw new Error('تعداد روزهای برنامه معتبر نیست.');
  }

  const validDayKeys = new Set(orderedDays.map((d) => d.key));
  const hiddenDays = Array.isArray(rawPlanner.hiddenDays)
    ? rawPlanner.hiddenDays
        .map((k) => clampText(k, 16))
        .filter((k) => validDayKeys.has(k))
    : [];
  const hiddenSet = new Set(hiddenDays);

  const rawConstraints = (rawBody.constraints && typeof rawBody.constraints === 'object')
    ? (rawBody.constraints as Record<string, unknown>)
    : {};
  const topicMaxLength = Math.max(40, Math.min(500, parseInt(String(rawConstraints.topicMaxLength ?? 500), 10) || 500));
  const testsMaxLength = Math.max(40, Math.min(200, parseInt(String(rawConstraints.testsMaxLength ?? 200), 10) || 200));
  const preserveRestParts = rawConstraints.preserveRestParts !== false;
  const reportOnly = Boolean(rawConstraints.reportOnly);
  const startModelIndex = Math.max(
    0,
    Math.min(ALLOWED_AI_MODELS.length - 1, parseInt(String(rawConstraints.startModelIndex ?? 0), 10) || 0),
  );
  const allowContinuation = Boolean(rawConstraints.allowContinuation);

  const rawBlocks = Array.isArray(rawPlanner.blocks) ? rawPlanner.blocks : [];
  const blocks: Array<Record<string, PlanCell>> = [];
  for (let r = 0; r < rowCount; r++) {
    const srcRow = (rawBlocks[r] && typeof rawBlocks[r] === 'object')
      ? (rawBlocks[r] as Record<string, unknown>)
      : {};
    const outRow: Record<string, PlanCell> = {};
    for (const d of orderedDays) {
      const cell = (srcRow[d.key] && typeof srcRow[d.key] === 'object')
        ? (srcRow[d.key] as Record<string, unknown>)
        : {};
      if (hiddenSet.has(d.key)) {
        outRow[d.key] = { topic: '', tests: '', hidden: true };
      } else if (cell.rest === true) {
        outRow[d.key] = { topic: '', tests: '', rest: true };
      } else {
        outRow[d.key] = {
          topic: clampText(cell.topic, topicMaxLength),
          tests: clampText(cell.tests, testsMaxLength),
        };
      }
    }
    blocks.push(outRow);
  }

  // Strictly allow-list non-PII academic fields only
  const counselorPrivateNotes = clampPreservingHeadAndTail(
    scrubIrrelevantSensitiveTokens(String(rawProfile.counselorPrivateNotes ?? rawBody.counselorPrivateNotes ?? '')),
    4000,
  );
  const rawHighlighted = Array.isArray(rawProfile.counselorHighlightedNotes)
    ? rawProfile.counselorHighlightedNotes
    : (Array.isArray(rawBody.counselorHighlightedNotes) ? rawBody.counselorHighlightedNotes : []);
  const counselorHighlightedNotes = Array.from(
    new Set(
      rawHighlighted
        .map((item) => clampText(scrubIrrelevantSensitiveTokens(String(item ?? '')), 200).replace(/\s+/g, ' ').trim())
        .filter(Boolean),
    ),
  ).slice(0, 10);

  const profile = {
    fieldOfStudy: clampText(rawProfile.fieldOfStudy, 80),
    exams: clampText(rawProfile.exams, 160),
    weeksPassed: clampText(rawProfile.weeksPassed, 40),
    timeframe: clampText(rawProfile.timeframe, 80),
    academicYear: clampText(rawProfile.academicYear, 40),
    extraNotes: clampPreservingHeadAndTail(scrubIrrelevantSensitiveTokens(String(rawProfile.extraNotes ?? '')), 1200),
    counselorPrivateNotes,
  };

  let report: SanitizedReportInput | undefined;
  if (rawBody.report && typeof rawBody.report === 'object' && !Array.isArray(rawBody.report)) {
    const rr = rawBody.report as Record<string, unknown>;
    const streamKey = clampText(rr.streamKey, 30);
    let settings: ReportSettingsInput | undefined;
    if (rr.settings && typeof rr.settings === 'object' && !Array.isArray(rr.settings)) {
      const rs = rr.settings as Record<string, unknown>;
      const cleanSettings: ReportSettingsInput = {};
      if (typeof rs.showGrade10 === 'boolean') cleanSettings.showGrade10 = rs.showGrade10;
      if (typeof rs.showGrade11 === 'boolean') cleanSettings.showGrade11 = rs.showGrade11;
      if (typeof rs.showGrade12 === 'boolean') cleanSettings.showGrade12 = rs.showGrade12;
      if (typeof rs.showFarhangian === 'boolean') cleanSettings.showFarhangian = rs.showFarhangian;
      if (typeof rs.showVideoClasses === 'boolean') cleanSettings.showVideoClasses = rs.showVideoClasses;
      if (Object.keys(cleanSettings).length > 0) {
        settings = cleanSettings;
      }
    }
    const progress: ReportSubjectInput[] = Array.isArray(rr.progress)
      ? rr.progress
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
          .slice(0, 60)
          .map((p) => ({
            gradeKey: clampText(p.gradeKey, 24),
            gradeTitle: clampText(p.gradeTitle || p.grade, 40),
            subjectId: clampText(p.subjectId, 40),
            subject: clampText(p.subject, 50),
            status: clampText(p.status, 120),
            r1: clampText(p.r1, 80),
            r2: clampText(p.r2, 80),
            r3: clampText(p.r3, 80),
          }))
          .filter((p) => p.subject)
      : [];
    const books: ReportBookInput[] = Array.isArray(rr.books)
      ? rr.books
          .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
          .slice(0, 30)
          .map((b) => ({
            id: clampText(b.id, 60),
            name: clampText(b.name, 140),
            topicsCovered: clampText(b.topicsCovered, 220),
            notes: clampText(b.notes, 240),
          }))
          .filter((b) => b.id || b.name || b.topicsCovered || b.notes)
      : [];
    const videoClasses: ReportVideoInput[] = Array.isArray(rr.videoClasses)
      ? rr.videoClasses
          .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
          .slice(0, 30)
          .map((v) => ({
            id: clampText(v.id, 60),
            subject: clampText(v.subject, 120),
            source: clampText(v.source, 180),
            progress: clampText(v.progress, 600),
          }))
          .filter((v) => v.id || v.subject || v.source || v.progress)
      : [];
    report = {
      streamKey,
      ...(settings ? { settings } : {}),
      progress,
      books,
      videoClasses,
    };
  }

  let refinement: SanitizedRefinementInput | null = null;
  if (rawBody.refinement && typeof rawBody.refinement === 'object' && !Array.isArray(rawBody.refinement)) {
    const rr = rawBody.refinement as Record<string, unknown>;
    const refInstruction = clampText(scrubIrrelevantSensitiveTokens(String(rr.instruction ?? '')), 1000);
    if (!refInstruction) {
      throw new Error('توضیح اصلاح پیش‌نویس وارد نشده است.');
    }
    const rawDraft = (rr.draft && typeof rr.draft === 'object' && !Array.isArray(rr.draft))
      ? (rr.draft as Record<string, unknown>)
      : null;
    if (!rawDraft) {
      throw new Error('پیش‌نویس فعلی برای اصلاح ارسال نشده است.');
    }

    const draftReportOnly = Boolean(reportOnly || rawDraft.reportOnly);
    const draftSummary = Array.isArray(rawDraft.summary)
      ? rawDraft.summary.map((s) => clampText(scrubIrrelevantSensitiveTokens(String(s ?? '')), 240)).filter(Boolean).slice(0, 5)
      : [];

    let draftReportUpdates: DraftReportUpdatesInput | undefined;
    if (rawDraft.reportUpdates && typeof rawDraft.reportUpdates === 'object' && !Array.isArray(rawDraft.reportUpdates)) {
      const rru = rawDraft.reportUpdates as Record<string, unknown>;
      let ruSettings: ReportSettingsInput | undefined;
      if (rru.settings && typeof rru.settings === 'object' && !Array.isArray(rru.settings)) {
        const rs = rru.settings as Record<string, unknown>;
        const cleanRs: ReportSettingsInput = {};
        if (typeof rs.showGrade10 === 'boolean') cleanRs.showGrade10 = rs.showGrade10;
        if (typeof rs.showGrade11 === 'boolean') cleanRs.showGrade11 = rs.showGrade11;
        if (typeof rs.showGrade12 === 'boolean') cleanRs.showGrade12 = rs.showGrade12;
        if (typeof rs.showFarhangian === 'boolean') cleanRs.showFarhangian = rs.showFarhangian;
        if (typeof rs.showVideoClasses === 'boolean') cleanRs.showVideoClasses = rs.showVideoClasses;
        if (Object.keys(cleanRs).length > 0) ruSettings = cleanRs;
      }
      const sanitizeClearList = (raw: unknown, allowed: string[]): string[] => (
        Array.isArray(raw)
          ? Array.from(new Set(raw.map((k) => clampText(k, 24)).filter((k) => allowed.includes(k))))
          : []
      );
      const ruProgress = Array.isArray(rru.progress)
        ? rru.progress
            .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
            .slice(0, 50)
            .map((p) => {
              const out: DraftReportUpdatesInput['progress'][number] = {
                gradeKey: clampText(p.gradeKey, 24),
                subjectId: clampText(p.subjectId, 40),
              };
              const st = clampText(p.status, 140);
              const r1 = clampText(p.r1, 140);
              const r2 = clampText(p.r2, 140);
              const r3 = clampText(p.r3, 140);
              const cf = sanitizeClearList(p.clearFields, ['status', 'r1', 'r2', 'r3']);
              if (st) out.status = st;
              if (r1) out.r1 = r1;
              if (r2) out.r2 = r2;
              if (r3) out.r3 = r3;
              if (cf.length > 0) out.clearFields = cf;
              return out;
            })
            .filter((p) => p.gradeKey && p.subjectId && (p.status || p.r1 || p.r2 || p.r3 || (p.clearFields && p.clearFields.length > 0)))
        : [];
      const ruBooks = Array.isArray(rru.books)
        ? rru.books
            .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
            .slice(0, 30)
            .map((b) => {
              const rawAction = clampText(b.action, 12).toLowerCase();
              const action: 'update' | 'add' | 'delete' =
                (rawAction === 'add' || rawAction === 'delete' || rawAction === 'update') ? rawAction : 'update';
              const out: DraftReportUpdatesInput['books'][number] = { action };
              const id = clampText(b.id, 60);
              const nm = clampText(b.name, 140);
              const tc = clampText(b.topicsCovered, 220);
              const nt = clampText(b.notes, 240);
              const cf = sanitizeClearList(b.clearFields, ['name', 'topicsCovered', 'notes']);
              if (id) out.id = id;
              if (nm) out.name = nm;
              if (tc) out.topicsCovered = tc;
              if (nt) out.notes = nt;
              if (cf.length > 0) out.clearFields = cf;
              return out;
            })
            .filter((b) => (
              (b.action === 'delete' && Boolean(b.id)) ||
              (b.action === 'add' && Boolean(b.name || b.topicsCovered || b.notes)) ||
              (b.action === 'update' && Boolean(b.id) && Boolean(b.name || b.topicsCovered || b.notes || (b.clearFields && b.clearFields.length > 0)))
            ))
        : [];
      const ruVideos = Array.isArray(rru.videoClasses)
        ? rru.videoClasses
            .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
            .slice(0, 30)
            .map((v) => {
              const rawAction = clampText(v.action, 12).toLowerCase();
              const action: 'update' | 'add' | 'delete' =
                (rawAction === 'add' || rawAction === 'delete' || rawAction === 'update') ? rawAction : 'update';
              const out: DraftReportUpdatesInput['videoClasses'][number] = { action };
              const id = clampText(v.id, 60);
              const subj = clampText(v.subject, 120);
              const src = clampText(v.source, 180);
              const prog = clampText(v.progress, 600);
              const cf = sanitizeClearList(v.clearFields, ['subject', 'source', 'progress']);
              if (id) out.id = id;
              if (subj) out.subject = subj;
              if (src) out.source = src;
              if (prog) out.progress = prog;
              if (cf.length > 0) out.clearFields = cf;
              return out;
            })
            .filter((v) => (
              (v.action === 'delete' && Boolean(v.id)) ||
              (v.action === 'add' && Boolean(v.subject || v.source || v.progress)) ||
              (v.action === 'update' && Boolean(v.id) && Boolean(v.subject || v.source || v.progress || (v.clearFields && v.clearFields.length > 0)))
            ))
        : [];
      draftReportUpdates = {
        ...(ruSettings ? { settings: ruSettings } : {}),
        progress: ruProgress,
        books: ruBooks,
        videoClasses: ruVideos,
      };
    }

    const sanitizedDraft: SanitizedRefinementDraft = {
      reportOnly: draftReportOnly,
      summary: draftSummary,
      ...(draftReportUpdates ? { reportUpdates: draftReportUpdates } : {}),
    };

    if (!draftReportOnly) {
      const rawPs = (rawDraft.plannerSettings && typeof rawDraft.plannerSettings === 'object' && !Array.isArray(rawDraft.plannerSettings))
        ? (rawDraft.plannerSettings as Record<string, unknown>)
        : {};
      const dDayCount = Math.max(2, Math.min(14, parseInt(String(rawPs.dayCount ?? orderedDays.length), 10) || orderedDays.length));
      const dRowCount = Math.max(3, Math.min(11, parseInt(String(rawPs.rowCount ?? rowCount), 10) || rowCount));
      const rawDStart = clampText(rawPs.startDay, 10).toLowerCase();
      const dStartDay = VALID_BASE_DAY_KEYS.has(rawDStart)
        ? rawDStart
        : (clampText(rawPlanner.startDay, 10) || orderedDays[0].key);
      const dHasNightRoutine = typeof rawPs.hasNightRoutine === 'boolean'
        ? rawPs.hasNightRoutine
        : Boolean(rawPlanner.hasNightRoutine);
      const dOrderedDays = buildOrderedDays(dStartDay, dDayCount);
      const dValidKeys = new Set(dOrderedDays.map((d) => d.key));
      const dHiddenDays = Array.isArray(rawPs.hiddenDays)
        ? Array.from(new Set(rawPs.hiddenDays.map((k) => normalizeDayKeyAlias(String(k || ''))).filter((k) => dValidKeys.has(k))))
        : [];
      const dHiddenSet = new Set(dHiddenDays);

      const rawDraftDays = Array.isArray(rawDraft.days) ? rawDraft.days : [];
      const draftDaysByKey = new Map<string, Array<{ topic: string; tests: string; rest?: boolean }>>();
      for (const entry of rawDraftDays) {
        if (!entry || typeof entry !== 'object') continue;
        const eObj = entry as Record<string, unknown>;
        const dk = normalizeDayKeyAlias(String(eObj.dayKey || ''));
        if (!dValidKeys.has(dk) || draftDaysByKey.has(dk)) continue;
        const rawParts = Array.isArray(eObj.parts) ? eObj.parts : [];
        const parts: Array<{ topic: string; tests: string; rest?: boolean }> = [];
        for (let r = 0; r < dRowCount; r++) {
          if (dHiddenSet.has(dk)) {
            parts.push({ topic: '', tests: '' });
            continue;
          }
          const cell = (rawParts[r] && typeof rawParts[r] === 'object') ? (rawParts[r] as Record<string, unknown>) : {};
          if (cell.rest === true) {
            parts.push({ topic: '', tests: '', rest: true });
          } else {
            parts.push({
              topic: clampText(scrubIrrelevantSensitiveTokens(String(cell.topic ?? '')), topicMaxLength),
              tests: clampText(scrubIrrelevantSensitiveTokens(String(cell.tests ?? '')), testsMaxLength),
            });
          }
        }
        draftDaysByKey.set(dk, parts);
      }
      if (draftDaysByKey.size === 0) {
        throw new Error('ساختار روزهای پیش‌نویس فعلی معتبر نیست.');
      }

      sanitizedDraft.plannerSettings = {
        dayCount: dDayCount,
        rowCount: dRowCount,
        startDay: dStartDay,
        hasNightRoutine: dHasNightRoutine,
        hiddenDays: dHiddenDays,
      };
      sanitizedDraft.days = dOrderedDays.map((d) => ({
        dayKey: d.key,
        parts: draftDaysByKey.get(d.key) || Array.from({ length: dRowCount }, () => ({ topic: '', tests: '' })),
      }));
      sanitizedDraft.planBlueprint = Array.isArray(rawDraft.planBlueprint)
        ? rawDraft.planBlueprint
            .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
            .slice(0, 16)
            .map((b) => ({
              subject: clampText(b.subject, 60),
              lastWeekEnd: clampText(b.lastWeekEnd, 120),
              nextWeekGoal: clampText(b.nextWeekGoal, 160),
              targetParts: Math.max(0, Math.min(50, parseInt(String(b.targetParts ?? 0), 10) || 0)),
            }))
            .filter((b) => b.subject && b.nextWeekGoal)
        : [];
    }

    refinement = {
      instruction: refInstruction,
      draft: sanitizedDraft,
    };
  }

  return {
    profile,
    counselorPrivateNotes,
    counselorHighlightedNotes,
    planner: {
      rowCount,
      dayCount: orderedDays.length,
      startDay: clampText(rawPlanner.startDay, 10) || orderedDays[0].key,
      hasNightRoutine: Boolean(rawPlanner.hasNightRoutine),
      orderedDays,
      hiddenDays,
      blocks,
    },
    constraints: {
      topicMaxLength,
      testsMaxLength,
      preserveRestParts,
      reportOnly,
      advanceReportProgress: Boolean((rawConstraints.advanceReportProgress || reportOnly) && report),
      nextWeeksPassed: clampText(rawConstraints.nextWeeksPassed, 40),
      nextTimeframe: clampText(rawConstraints.nextTimeframe, 80),
      startModelIndex,
      allowContinuation,
    },
    instruction: clampText(rawBody.instruction, 1000),
    report,
    refinement,
  };
}

function buildSystemPrompt(input: ReturnType<typeof sanitizeIncomingPayload>): string {
  const hasCounselorNotes = Boolean(input.counselorPrivateNotes);
  const restPolicy = getRestAndHolidayPolicy(input);
  const preserveRest = restPolicy.preserveRest;
  const structureLine = preserveRest
    ? `- ساختار فعلی جدول: dayCount=${input.planner.dayCount} (مجاز: ۲ تا ۱۴)، rowCount=${input.planner.rowCount} (مجاز: ۳ تا ۱۱)، startDay="${input.planner.startDay}" (شنبه=sat، یکشنبه=sun، دوشنبه=mon، سه‌شنبه=tue، چهارشنبه=wed، پنج‌شنبه=thu، جمعه=fri)، hasNightRoutine=${input.planner.hasNightRoutine}، hiddenDays=${JSON.stringify(input.planner.hiddenDays)}.`
    : `- ساختار فعلی جدول: dayCount=${input.planner.dayCount} (مجاز: ۲ تا ۱۴)، rowCount=${input.planner.rowCount} (مجاز: ۳ تا ۱۱)، startDay="${input.planner.startDay}" (شنبه=sat، یکشنبه=sun، دوشنبه=mon، سه‌شنبه=tue، چهارشنبه=wed، پنج‌شنبه=thu، جمعه=fri)، hasNightRoutine=${input.planner.hasNightRoutine}. توجه: گزینه «حفظ پارت‌های استراحت و روزهای تعطیل فعلی» خاموش (false) است؛ روزهای تعطیل هفته قبل (${JSON.stringify(input.planner.hiddenDays)}) و پارت‌های استراحت هفته قبل نباید به هفته بعد منتقل شوند و پیش‌فرض plannerSettings.hiddenDays برای هفته بعد باید [] (همه روزها فعال) باشد.`;
  const defaultStructureRule = preserveRest
    ? '- به‌طور پیش‌فرض دقیقاً همین ساختار، تعداد روز، تعداد پارت، روز شروع، روتین شبانه، روزهای تعطیل فعلی (hiddenDays)، ریتم و سبک برنامه هفته فعلی را حفظ کن و هر درس/کلاس را یک گام طبیعی و منطقی جلو ببر.'
    : (restPolicy.allowRestInOutput || restPolicy.allowHiddenDaysInOutput
        ? '- به‌طور پیش‌فرض تعداد روز، تعداد پارت، روز شروع، روتین شبانه و سبک نگارش هفته فعلی را حفظ کن، اما تمام روزهای غیرفعال/تعطیل هفته قبل (hiddenDays) را فعال کن (plannerSettings.hiddenDays = []) و به جای پارت‌های استراحت هفته قبل (rest: true) نیز پارت درسی کامل بچین و از ظرفیت کامل جدول هفته بعد (مطابق nextWeekCapacity) استفاده کن — مگر اینکه مشاور صراحتاً در counselorInstruction یا یک قید فعال و جاری در counselorPrivateNotes تعطیلی روز خاص یا پارت استراحت مشخصی را برای هفته بعد خواسته باشد.'
        : '- به‌طور پیش‌فرض تعداد روز، تعداد پارت، روز شروع، روتین شبانه و سبک نگارش هفته فعلی را حفظ کن، اما تمام روزهای غیرفعال/تعطیل هفته قبل (hiddenDays) را فعال کن (plannerSettings.hiddenDays = []) و به جای پارت‌های استراحت هفته قبل نیز پارت درسی کامل بچین تا تمام ظرفیت جدول هفته بعد (مطابق nextWeekCapacity) با مباحث درسی پر شود.');
  const blueprintCapacityHint = preserveRest
    ? ''
    : ' ظرفیت کل targetParts را بر اساس همه روزهای فعال هفته بعد و کلید nextWeekCapacity (شامل روزهای تعطیل و پارت‌های استراحت هفته قبل که اکنون آزاد شده‌اند) تنظیم کن تا هیچ روز یا پارت آزادشده‌ای خالی یا استراحت نماند.';
  const restRule = preserveRest
    ? `گزینه «حفظ پارت‌های استراحت و روزهای تعطیل فعلی» روشن است: روزهای تعطیل هفته قبل (${JSON.stringify(input.planner.hiddenDays)}) را در plannerSettings.hiddenDays حفظ کن و اگر ساختار روزها و پارت‌ها تغییر نکرد، سلول‌هایی که در هفته فعلی rest: true دارند را به شکل { "topic": "", "tests": "", "rest": true } حفظ کن (مگر اینکه مشاور صراحتاً در counselorInstruction یا یک قید فعالِ برنامه‌ریزی در counselorPrivateNotes تغییر آن‌ها را بخواهد).`
    : (restPolicy.allowRestInOutput || restPolicy.allowHiddenDaysInOutput
        ? `⚠️ قانون قطعی (گزینه حفظ استراحت و روزهای تعطیل خاموش است): روزهای تعطیل/غیرفعال هفته قبل (${JSON.stringify(input.planner.hiddenDays)}) را به هیچ وجه به plannerSettings.hiddenDays منتقل نکن (مقدار پیش‌فرض plannerSettings.hiddenDays حتماً [] باشد تا همه روزها فعال و برنامه‌ریزی شوند) و هیچ‌یک از پارت‌های rest: true هفته قبل را تکرار نکن؛ همه آن‌ها را با مباحث درسی، مرور و تست پر کن. فقط و فقط اگر مشاور صراحتاً در counselorInstruction یا یک قید فعال و مستقیمِ برنامه‌ریزی در counselorPrivateNotes برای هفته بعد روز تعطیل یا پارت استراحت مشخصی خواسته باشد (نه اشاره به استراحت کوتاه بین پارت‌ها یا یادداشت‌های قدیمی)، صرفاً همان مورد جدید را اعمال کن.`
        : `⚠️ قانون قطعی و بدون استثنا (گزینه حفظ استراحت و روزهای تعطیل خاموش است): روزهای تعطیل/غیرفعال هفته قبل (${JSON.stringify(input.planner.hiddenDays)}) را به هیچ وجه به plannerSettings.hiddenDays منتقل نکن (مقدار plannerSettings.hiddenDays حتماً باید [] باشد تا همه روزها فعال شوند) و هیچ‌یک از پارت‌های rest: true هفته قبل را تکرار نکن. در هفته بعد به هیچ وجه هیچ پارت استراحتی (نه با فیلد rest و نه به‌صورت متنی مانند «استراحت»، «وقت آزاد» یا «تفریح») قرار نده و تمام پارت‌های درسی هفته بعد را مطابق nextWeekCapacity با مباحث درسی، مرور و تست پر کن.`);

  const reportRule = input.constraints.advanceReportProgress
    ? [
        '11. قانون بسیار مهم به‌روزرسانی صفحه ۴ (reportUpdates — فقط ثبت پیشرفت گذشته و تنظیمات لازم):',
        '    - جدول صفحه ۴ منحصراً برای ثبت «پیشرفت انجام‌شده تا پایان هفته گذشته» (یعنی دروس و جلسات موجود در currentWeekPlanner که دانش‌آموز خوانده است) استفاده می‌شود.',
        '    - هرگز مباحث، درس‌ها یا جلسات جدیدی که قرار است تازه در «هفته آینده» (days جدید) خوانده شوند را در reportUpdates ثبت نکن، چون هنوز مطالعه و تکمیل نشده‌اند!',
        '    - اگر در توضیح مشاور (counselorInstruction) یا بخش مرتبط با عملکرد همین هفته در یادداشت خصوصی مشاور (counselorPrivateNotes) اشاره شده درسی یا جلسه‌ای از هفته گذشته ناتمام مانده یا خوانده نشده، آن مورد را به عنوان انجام‌شده در reportUpdates ثبت نکن؛ نکات نامرتبط، اداری، شخصی یا قدیمی یادداشت مشاور را کاملاً نادیده بگیر و هرگز وارد فیلدهای چاپ‌شونده صفحه ۴ نکن.',
        '    - اطلاعات قبلی ثبت‌شده در reportContext را حفظ کن و فقط موارد تازه تکمیل‌شده در هفته گذشته را به آن اضافه یا به‌روز کن (status برای آخرین مبحث تکمیل‌شده هفته گذشته؛ r1/r2/r3 فقط برای مرورهای انجام‌شده در هفته گذشته). در صورت نیاز به خالی کردن یک فیلد قبلی، نام آن فیلد را صراحتاً در clearFields قرار بده (فیلدهای دست‌نخورده را هرگز در clearFields نیاور).',
        '    - در progress فقط از gradeKey و subjectId دقیقاً موجود در reportContext.progress استفاده کن و دروس پایه‌های غیرفعال (طبق reportContext.settings) را ویرایش نکن مگر اینکه همان پایه را در reportUpdates.settings فعال کنی یا مشاور بخواهد.',
        '    - در books و videoClasses برای هر آیتم action را مشخص کن: "update" (با id دقیق از reportContext — شامل تغییر نام کتاب name، مباحث، یادداشت یا برای کلاس ویدیویی تغییر نام درس subject، منبع source، پیشروی progress، پر کردن ردیف‌های خالی موجود، یا پاک‌کردن با clearFields)، "add" (افزودن ردیف جدید بدون id)، یا "delete" (حذف ردیف موجود با id؛ در books حداقل یک کتاب حفظ شود). مواردی که تغییری نداشتند را در آرایه نیاور.',
        '    - تنظیمات نمایش جداول صفحه ۴ (reportUpdates.settings — اختیاری): فقط در صورت نیاز یا درخواست مشاور می‌توانی showGrade10، showGrade11، showGrade12، showFarhangian و showVideoClasses را true/false کنی (برای tizhooshan فقط showVideoClasses و برای رشته‌های عمومی بدون streamKey فقط books کاربرد دارد). اگر کلاس ویدیویی جدیدی اضافه کردی و showVideoClasses برابر false بود، آن را true کن.',
      ].join('\n')
    : '';

  const activeCounselorNotesReminder = hasCounselorNotes
    ? '⚠️ توجه الزامی درباره فیلتر ارتباط یادداشت مشاور: برای این دانش‌آموز «یادداشت خصوصی مشاور» (فیلد سطح بالای counselorPrivateNotes) ثبت شده است، اما این بخش معمولاً شامل یادداشت‌های پراکنده، اداری، مالی، شخصی، رفتاری، پیگیری تماس‌ها یا نکات قدیمی هفته‌های قبل نیز هست. پیش از پر کردن planBlueprint، plannerSettings، days و reportUpdates ابتدا آن را پالایش کن: فقط نکات «مستقیم، فعال و مرتبط با برنامه‌ریزی درسی هفته بعد» را اعمال کن و هر اطلاعات نامرتبط، اداری/مالی، شخصی/خانوادگی، احساسی، قدیمی یا غیرعملی را ۱۰۰٪ نادیده بگیر (اگر نکته مرتبط با برنامه‌ریزی نداشت، هیچ تغییر مصنوعی ایجاد نکن و در summary نیز به آن اشاره نکن).'
    : '';

  return [
    'تو یک مشاور ارشد و متخصص برنامه‌ریزی درسی کنکور و دبیرستان در ایران هستی. وظیفه‌ات طراحی «پیش‌نویس بسیار دقیق، واقع‌بینانه و شخصی‌سازی‌شده برای هفته بعد» دقیقاً بر پایه برنامه هفته فعلی، نکات مرتبطِ یادداشت مشاور و دستورالعمل همین دانش‌آموز است.',
    '',
    'رویکرد اصلی برنامه‌ریزی و تنظیمات جدول (plannerSettings):',
    structureLine,
    defaultStructureRule,
    '- اگر مشاور در «توضیح این هفته مشاور» (counselorInstruction) یا یک نکته فعال و صریحِ برنامه‌ریزی در «یادداشت خصوصی مشاور» (counselorPrivateNotes) خواست تعداد روزها (۲ تا ۱۴)، تعداد پارت‌ها (۳ تا ۱۱)، روز شروع (sat..fri)، وضعیت روتین شبانه یا روزهای تعطیل/مخفی (hiddenDays) تغییر کند — یا محدودیت ثابت و جاری برنامه مدرسه/کلاس در روزهای خاصی ثبت کرده بود — مقدار جدید را در کلید "plannerSettings" و چینش پارت‌های همان روزها اعمال کن؛ اما هرگز به خاطر یادداشت‌های مبهم، قدیمی، شخصی یا غیرمرتبط ساختار جدول را تغییر نده.',
    activeCounselorNotesReminder,
    '',
    'اصول تخصصی برنامه‌ریزی که باید دقیقاً اجرا کنی:',
    `1. ابتدا در کلید "planBlueprint" برای تک‌تک دروس مهم هفته فعلی و همچنین هر درس/مبحث اولویت‌دار، ضعیف یا امتحانیِ فعال و جاری که در counselorInstruction یا بخش‌های مرتبط با برنامه‌ریزی در counselorPrivateNotes ذکر شده مشخص کن هفته قبل تا کجا پیش رفته (lastWeekEnd)، هدف دقیق هفته بعد چیست (nextWeekGoal)، و دقیقاً چند پارت باید بگیرد (targetParts) تا هیچ درسی جا نیفتد و جمع پارت‌ها با ظرفیت جدول جدید هم‌خوان باشد.${blueprintCapacityHint}`,
    '2. تقلید دقیق سبک مشاور (Style Fidelity): دقیقاً از همان ادبیات، اختصارات (مثلاً «مرور ج۳ + ۱۵ تست مروری»، «ادامه جلسه ۳»، «۱۵ تست آموزشی»)، نام اساتید، سطح پایه (دهم/یازدهم/دوازدهم) و میانگین حجم تست مشاور در هفته فعلی پیروی کن.',
    '3. پیوستگی پارت‌های دوگانه (Paired Blocks): اگر در هفته فعلی کلاسی یا فیلمی در دو پارت متوالی یک روز بوده (مثل پارت ۱ «جلسه X» و پارت ۲ «ادامه جلسه X»)، در هفته بعد هم دقیقاً همان ساختار دوتایی متوالی را در یک روز حفظ کن و هرگز این دو پارت را از هم جدا نکن.',
    '4. مرور فاصله‌دار و منحنی فراموشی (Spaced Repetition): برای هر جلسه کلاس یا درس جدیدی که با تست آموزشی خوانده می‌شود، ۲۴ تا ۴۸ ساعت بعد یک پارت «مرور + تست مروری» قرار بده؛ و در پایان هفته برای دروس حفظی/مفهومی، مرور تجمیعی بگذار.',
    '5. توازن شناختی و تنوع روزانه (Cognitive Balance): در یک روز، پارت‌های سنگین محاسباتی/تحلیلی (ریاضی، فیزیک، شیمی مسائل، فنون، عربی، منطق/فلسفه) را پشت‌سرهم انباشته نکن؛ آن‌ها را با دروس مفهومی/حفظی (زیست، جامعه، تاریخ، جغرافیا، اقتصاد، روانشناسی، دینی) متعادل بچین.',
    '6. اولویت و فیلتر سخت‌گیرانه ارتباط برای «توضیح این هفته مشاور» (counselorInstruction) و «یادداشت خصوصی مشاور» (counselorPrivateNotes — خارج از PDF):',
    '   - سلسله‌مراتب اولویت: ابتدا counselorInstruction (توضیح لحظه‌ای برای همین هفته؛ در صورت تعارض با هر یادداشت قدیمی‌تر ارجح است) و پس از آن فقط بخش‌های مرتبط با برنامه‌ریزی در counselorPrivateNotes (و در صورت وجود counselorHighlightedNotes، نکات مرتبطِ هایلایت‌شده). در مقابل، academicProfile.extraNotes صرفاً نکات عمومی/انگیزشی چاپ‌شده برای دانش‌آموز در صفحه ۳ است و جملات عمومی آن نباید به مبحث یا پارت درسی تبدیل شوند.',
    '   - فیلتر ارتباط (خط قرمز برای اطلاعات نامرتبط در counselorPrivateNotes و counselorHighlightedNotes): پیش از استفاده از هر سطر — حتی موارد هایلایت‌شده در counselorHighlightedNotes — بررسی کن آیا مستقیماً یک قید یا نیاز «جاری و عملی برای برنامه‌ریزی درسی هفته بعد» است یا خیر:',
    '     * موارد مرتبط و قابل اعمال: نقاط ضعف درسی یا نیاز به پیگیری/مرور/تست بیشتر در یک درس مشخص، برنامه ثابت مدرسه یا کلاس در روزهای خاص، امتحانات کلاسی یا آزمون پیشِ رو، دروس ناتمام همین هفته، سقف ظرفیت مطالعه یا حجم تست، منابع/اساتید ترجیحی، و روزهای تعطیل/استراحت درخواستی.',
    '     * موارد نامرتبط (باید ۱۰۰٪ نادیده گرفته شوند و هیچ اثری روی plannerSettings، انتخاب دروس، چینش پارت‌ها یا حجم تست نگذارند): امور مالی و اداری (شهریه، قسط، واریزی، ثبت‌نام، تمدید مشاوره، تحویل کتاب، لینک و عضویت گروه)، گزارش تماس‌ها و پیگیری‌ها (تماس یا هماهنگی با والدین/اولیاء، زمان جلسه مشاوره، پیگیری ارسال گزارش کار)، نکات شخصی، خانوادگی، اخلاقی، روحی/انگیزشی یا پزشکیِ بدون قید زمانیِ مشخص برای مطالعه، یادداشت‌های تاریخی و تاریخ‌گذشته مربوط به هفته‌های قبل که دیگر در currentWeekPlanner یا reportContext موضوعیت ندارند (مثل امتحان یا عقب‌ماندگی هفته‌های گذشته)، و هر جمله مبهم یا حاشیه‌ای غیرمرتبط با برنامه درسی.',
    '   - عدم تغییر مصنوعی و حفظ محرمانگی در خروجی دانش‌آموز: اگر تمام یا بخشی از counselorPrivateNotes نامرتبط با برنامه‌ریزی بود، به هیچ وجه برای توجیه خواندن آن تغییر اضافی در برنامه ایجاد نکن. همچنین هرگز متن محرمانه، اداری، خانوادگی یا رفتاری موجود در counselorPrivateNotes (مثل «هماهنگی با اولیاء»، تماس با والدین، افت انگیزه یا تذکرات شخصی مشاور) را وارد سلول‌های جدول دانش‌آموز (topic و tests) یا reportUpdates نکن.',
    '   - شفافیت مشروط برای مشاور: تنها در صورتی که نکته مرتبط و اثرگذاری از counselorPrivateNotes واقعاً در طراحی هفته بعد اعمال شده باشد، در یکی از بندهای summary به‌طور کوتاه به آن اشاره کن؛ اگر یادداشت مشاور نکته مرتبط با برنامه‌ریزی نداشت، هیچ اشاره‌ای به آن در summary نکن.',
    '7. ساختار دقیق خروجی "days": آرایه "days" باید دقیقاً به تعداد plannerSettings.dayCount عنصر به ترتیب از plannerSettings.startDay داشته باشد. کلیدهای هفته اول sat/sun/mon/tue/wed/thu/fri و برای روزهای ۸ تا ۱۴ (هفته دوم) با پسوند _2 مثل sat_2، sun_2، ... هستند. هر روز باید دقیقاً plannerSettings.rowCount پارت در آرایه "parts" داشته باشد.',
    `8. اگر plannerSettings.hasNightRoutine برابر true است، آخرین پارت هر روز (اندیس rowCount-1) منحصراً «روتین شبانه» است. روزهای موجود در plannerSettings.hiddenDays را با پارت‌های خالی ({ "topic": "", "tests": "" }) بگذار. ${restRule}`,
    '9. خط قرمز کتب درسی ایران (دروس حذفی/آزاد): هرگز این دروس را در برنامه قرار نده: جامعه‌شناسی دهم درس ۱۴؛ فارسی دهم درس ۴ و ۱۵؛ فارسی یازدهم درس ۴ و ۱۳؛ فارسی دوازدهم درس ۴ و ۱۵.',
    `10. ایجاز مناسب چاپ A4: هر topic حداکثر ${input.constraints.topicMaxLength} کاراکتر (ایده‌آل ۲ تا ۵ کلمه) و هر tests حداکثر ${input.constraints.testsMaxLength} کاراکتر (ایده‌آل ۲ تا ۷ کلمه) باشد. فقط از اعداد فارسی (۰-۹) استفاده کن و هیچ مارک‌داون یا HTML ننویس. در "summary" ۲ تا ۴ نکته کوتاه، مشخص و کاربردی درباره منطق برنامه هفته بعد (و هر تغییر ساختاری جدول یا اعمال نکته مرتبط از یادداشت مشاور) بنویس.`,
    reportRule,
  ].filter(Boolean).join('\n');
}

function buildRefineSystemPrompt(input: ReturnType<typeof sanitizeIncomingPayload>): string {
  const draftPs = (input.refinement && input.refinement.draft && input.refinement.draft.plannerSettings) || {
    dayCount: input.planner.dayCount,
    rowCount: input.planner.rowCount,
    startDay: input.planner.startDay,
    hasNightRoutine: input.planner.hasNightRoutine,
    hiddenDays: input.planner.hiddenDays,
  };
  const reportRule = input.constraints.advanceReportProgress
    ? '7. حفظ دقیق صفحه ۴ (reportUpdates): تنظیمات settings و آرایه‌های progress، books و videoClasses موجود در currentDraft.reportUpdates را عیناً بدون تغییر حفظ کن؛ مگر اینکه مشاور در refinementInstruction صراحتاً خواستار تغییر، خالی کردن (با clearFields)، افزودن ("add")، حذف ("delete")، تغییر نام کتاب/درس/منبع، یا تغییر وضعیت نمایش جداول (showGrade10/11/12، showFarhangian، showVideoClasses) در صفحه ۴ شود (و هرگز مباحث آینده هفته بعد را وارد صفحه ۴ نکن).'
    : '';

  return [
    'تو یک مشاور ارشد برنامه‌ریزی درسی کنکور و دبیرستان در ایران هستی. در این درخواست، پیش‌نویس برنامه هفته بعد (currentDraft) از قبل آماده شده و تا حد زیادی مورد تایید مشاور است. وظیفه‌ات انجام «اصلاحات دقیق، جراحی‌شده و کمینه‌تغییر» (Surgical In-Place Refinement) فقط بر اساس «refinementInstruction» روی همین پیش‌نویس است — نه طراحی یک برنامه کاملاً جدید از ابتدا.',
    '',
    'قوانین قطعی اصلاح پیش‌نویس:',
    '1. حفظ عین‌به‌عین بخش‌های دست‌نخورده (مهم‌ترین قانون): هر روز و هر پارتی از currentDraft.days که در refinementInstruction به تغییر، جابه‌جایی، سبک‌سازی یا حذف آن اشاره نشده (و به شکل مستقیم تحت تاثیر جابه‌جایی قرار نگرفته) باید دقیقاً کلمه‌به‌کلمه و کاراکتربه‌کاراکتر عین currentDraft.days (از جمله topic، tests و rest: true) برگردانده شود. هرگز سلول‌های دست‌نخورده را بازنویسی، خلاصه‌سازی، جابه‌جا یا «بهبود خودسرانه» نکن.',
    `2. حفظ ساختار جدول (plannerSettings): ساختار فعلی پیش‌نویس یعنی dayCount=${draftPs.dayCount}، rowCount=${draftPs.rowCount}، startDay="${draftPs.startDay}"، hasNightRoutine=${draftPs.hasNightRoutine}، hiddenDays=${JSON.stringify(draftPs.hiddenDays)} را دقیقاً حفظ کن؛ مگر اینکه مشاور در refinementInstruction صراحتاً درخواست تغییر تعداد روز (۲ تا ۱۴)، تعداد پارت (۳ تا ۱۱)، روز شروع، روتین شبانه یا روزهای تعطیل/مخفی را داده باشد.`,
    '3. اعمال دقیق و هوشمندانه تغییرات درخواستی:',
    '   - در جابه‌جایی‌ها (مثلاً «فیزیک دوشنبه رو بیار سه‌شنبه»): مبحث را به روز مقصد منتقل کن و در صورت پر بودن روز مقصد، آن را با یک پارت مناسب تعویض کن تا توازن شناختی روزها و پیوستگی پارت‌های دوگانه کلاسی (جلسه + ادامه جلسه) حفظ شود.',
    '   - در تغییر حجم/سختی (مثلاً «تست‌های زیست رو بکن ۳۰ تا» یا «پنج‌شنبه سبک‌تر شه»): فقط پارت‌های مرتبط را به سبک و ادبیات دقیق خود پیش‌نویس اصلاح کن.',
    '   - در تغییر استراحت/تعطیلی (مثلاً «پارت آخر چهارشنبه استراحت باشه» یا «استراحت شنبه رو بردار»): دقیقاً همان سلول را با rest: true (با topic و tests خالی) یا با مبحث درخواستی به‌روزرسانی کن و در صورت تعطیلی کامل یک روز، کلید آن روز را به plannerSettings.hiddenDays اضافه کن.',
    '4. به‌روزرسانی planBlueprint: ردیف‌های planBlueprint را دقیقاً از currentDraft.planBlueprint حفظ کن و فقط برای دروسی که تعداد پارت یا هدفشان در این اصلاح تغییر کرده، nextWeekGoal و targetParts را هماهنگ کن.',
    '5. ساختار دقیق خروجی "days": آرایه "days" باید دقیقاً به تعداد plannerSettings.dayCount عنصر به ترتیب از plannerSettings.startDay (کلیدهای sat..fri و هفته دوم با _2) داشته باشد و هر روز دقیقاً plannerSettings.rowCount پارت داشته باشد. اگر hasNightRoutine=true است، آخرین پارت هر روز همچنان روتین شبانه است و روزهای hiddenDays پارت‌های خالی دارند.',
    '6. خط قرمز کتب درسی ایران (دروس حذفی/آزاد): هرگز جامعه‌شناسی دهم درس ۱۴، فارسی دهم درس ۴ و ۱۵، فارسی یازدهم درس ۴ و ۱۳، یا فارسی دوازدهم درس ۴ و ۱۵ را وارد برنامه نکن.',
    reportRule,
    `8. ایجاز، نگارش و خلاصه تغییرات: هر topic حداکثر ${input.constraints.topicMaxLength} کاراکتر و هر tests حداکثر ${input.constraints.testsMaxLength} کاراکتر، با اعداد فارسی (۰-۹) و بدون مارک‌داون یا HTML باشد و هیچ متن محرمانه/اداری از counselorPrivateNotes وارد جدول نشود. در "summary" (۲ تا ۳ بند کوتاه و دقیق) دقیقاً گزارش بده چه پارت‌ها یا بخش‌هایی در این اصلاح تغییر کردند تا مشاور در یک نگاه تغییرات را تایید کند.`,
  ].filter(Boolean).join('\n');
}

function buildUserPromptPayload(
  input: ReturnType<typeof sanitizeIncomingPayload>,
  currentWeekAnalysis: ReturnType<typeof analyzeCurrentWeek>,
): Record<string, unknown> {
  const academicProfile = {
    fieldOfStudy: input.profile.fieldOfStudy,
    exams: input.profile.exams,
    weeksPassed: input.profile.weeksPassed,
    timeframe: input.profile.timeframe,
    academicYear: input.profile.academicYear,
    extraNotes: input.profile.extraNotes,
  };
  const hasCounselorNotes = Boolean(input.counselorPrivateNotes);
  const counselorNotesFields: Record<string, unknown> = {
    counselorPrivateNotes: input.counselorPrivateNotes || null,
  };
  if (input.counselorHighlightedNotes.length > 0) {
    counselorNotesFields.counselorHighlightedNotes = input.counselorHighlightedNotes;
  }

  const compactReport = input.report
    ? {
        streamKey: input.report.streamKey,
        ...(input.report.settings ? { settings: input.report.settings } : {}),
        progress: Array.isArray(input.report.progress)
          ? input.report.progress.map((p) => ({
              gradeKey: p.gradeKey,
              gradeTitle: p.gradeTitle,
              subjectId: p.subjectId,
              subject: p.subject,
              ...(p.status ? { status: p.status } : {}),
              ...(p.r1 ? { r1: p.r1 } : {}),
              ...(p.r2 ? { r2: p.r2 } : {}),
              ...(p.r3 ? { r3: p.r3 } : {}),
            }))
          : [],
        books: Array.isArray(input.report.books)
          ? input.report.books.map((b) => ({
              id: b.id,
              name: b.name,
              ...(b.topicsCovered ? { topicsCovered: b.topicsCovered } : {}),
              ...(b.notes ? { notes: b.notes } : {}),
            }))
          : [],
        videoClasses: Array.isArray(input.report.videoClasses) ? input.report.videoClasses : [],
      }
    : null;

  if (input.refinement) {
    if (input.constraints.reportOnly) {
      return {
        mode: 'refine_report_only',
        academicProfile,
        currentDraft: {
          summary: input.refinement.draft.summary,
          reportUpdates: input.refinement.draft.reportUpdates || { progress: [], books: [], videoClasses: [] },
        },
        refinementInstruction: input.refinement.instruction,
        completedWeekAnalysis: currentWeekAnalysis,
        completedWeekPlanner: {
          rowCount: input.planner.rowCount,
          dayCount: input.planner.dayCount,
          hasNightRoutine: input.planner.hasNightRoutine,
          orderedDays: input.planner.orderedDays,
          hiddenDays: input.planner.hiddenDays,
          blocks: input.planner.blocks,
        },
        reportContext: compactReport,
        ...counselorNotesFields,
        originalInstruction: input.instruction || null,
      };
    }

    return {
      mode: 'refine_plan',
      academicProfile,
      currentDraft: {
        plannerSettings: input.refinement.draft.plannerSettings,
        planBlueprint: input.refinement.draft.planBlueprint || [],
        days: input.refinement.draft.days || [],
        summary: input.refinement.draft.summary,
        ...(input.constraints.advanceReportProgress
          ? { reportUpdates: input.refinement.draft.reportUpdates || { progress: [], books: [], videoClasses: [] } }
          : {}),
      },
      refinementInstruction: input.refinement.instruction,
      previousWeekAnalysis: currentWeekAnalysis,
      previousWeekPlanner: {
        rowCount: input.planner.rowCount,
        dayCount: input.planner.dayCount,
        hasNightRoutine: input.planner.hasNightRoutine,
        orderedDays: input.planner.orderedDays,
        hiddenDays: input.planner.hiddenDays,
        blocks: input.planner.blocks,
      },
      reportContext: compactReport,
      targetNextWeek: {
        weeksPassed: input.constraints.nextWeeksPassed || null,
        timeframe: input.constraints.nextTimeframe || null,
      },
      ...counselorNotesFields,
      originalInstruction: input.instruction || null,
    };
  }

  if (input.constraints.reportOnly) {
    return {
      academicProfile,
      completedWeekAnalysis: currentWeekAnalysis,
      completedWeekPlanner: {
        rowCount: input.planner.rowCount,
        dayCount: input.planner.dayCount,
        hasNightRoutine: input.planner.hasNightRoutine,
        orderedDays: input.planner.orderedDays,
        hiddenDays: input.planner.hiddenDays,
        blocks: input.planner.blocks,
      },
      reportContext: compactReport,
      ...counselorNotesFields,
      counselorInstruction: input.instruction || (
        hasCounselorNotes
          ? 'فقط پیشرفت‌های انجام‌شده در همین هفته را در صفحه ۴ ثبت کن؛ از «یادداشت خصوصی مشاور» (counselorPrivateNotes) تنها نکات مستقیم و مرتبط با تکمیل یا ناتمام ماندن مباحث همین هفته را لحاظ کن و موارد نامرتبط، اداری، شخصی یا قدیمی را کاملاً نادیده بگیر.'
          : 'فقط پیشرفت‌های انجام‌شده در همین هفته را در صفحه ۴ ثبت کن.'
      ),
    };
  }

  const restPolicy = getRestAndHolidayPolicy(input);
  let prevRestSlotCount = 0;
  if (Array.isArray(input.planner.blocks)) {
    const hiddenSet = new Set(Array.isArray(input.planner.hiddenDays) ? input.planner.hiddenDays : []);
    for (let r = 0; r < input.planner.blocks.length; r++) {
      const row = input.planner.blocks[r];
      if (!row || typeof row !== 'object') continue;
      for (let d = 0; d < input.planner.orderedDays.length; d++) {
        const dk = input.planner.orderedDays[d].key;
        if (hiddenSet.has(dk)) continue;
        if (row[dk] && row[dk].rest === true) prevRestSlotCount++;
      }
    }
  }
  const hasUnlockedSlots = !input.constraints.preserveRestParts && (input.planner.hiddenDays.length > 0 || prevRestSlotCount > 0);
  const unlockDirective = hasUnlockedSlots
    ? ' همچنین چون گزینه حفظ پارت‌های استراحت و روزهای تعطیل خاموش است، تمام روزهای تعطیل هفته قبل را فعال کن (hiddenDays: []) و به جای پارت‌های استراحت هفته قبل نیز پارت درسی کامل بچین.'
    : '';
  const promptBlocks = restPolicy.stripPreviousRestMarkers && Array.isArray(input.planner.blocks)
    ? input.planner.blocks.map((row) => Object.fromEntries(
        input.planner.orderedDays.map((d) => {
          const cell = row && row[d.key];
          if (!cell || cell.rest === true || cell.hidden === true) {
            return [d.key, { topic: '', tests: '' }];
          }
          return [d.key, { topic: cell.topic || '', tests: cell.tests || '' }];
        }),
      ))
    : input.planner.blocks;
  const restAndHolidayPolicyText = !restPolicy.preserveRest
    ? (restPolicy.allowRestInOutput || restPolicy.allowHiddenDaysInOutput
        ? 'گزینه حفظ پارت‌های استراحت و روزهای تعطیل خاموش است: هیچ‌یک از پارت‌های استراحت یا روزهای تعطیل هفته قبل را منتقل نکن و به صورت پیش‌فرض hiddenDays=[] و تمام پارت‌ها را درسی بچین؛ تنها در صورتی که در counselorInstruction یا قید فعال counselorPrivateNotes برای هفته بعد صراحتاً استراحت یا تعطیلی جدیدی خواسته شده، فقط همان مورد را اعمال کن.'
        : 'گزینه حفظ پارت‌های استراحت و روزهای تعطیل خاموش است: هیچ پارت استراحتی (نه با rest و نه به‌صورت متنی مثل «استراحت» یا «وقت آزاد») در هفته بعد قرار نده، plannerSettings.hiddenDays را حتماً [] بگذار و تمام روزها و پارت‌های آزادشده را با برنامه درسی کامل پر کن.')
    : '';

  return {
    academicProfile,
    currentWeekAnalysis,
    currentWeekPlanner: {
      rowCount: input.planner.rowCount,
      dayCount: input.planner.dayCount,
      hasNightRoutine: input.planner.hasNightRoutine,
      orderedDays: input.planner.orderedDays,
      hiddenDays: restPolicy.stripPreviousRestMarkers ? [] : input.planner.hiddenDays,
      blocks: promptBlocks,
    },
    reportContext: compactReport,
    targetNextWeek: {
      weeksPassed: input.constraints.nextWeeksPassed || null,
      timeframe: input.constraints.nextTimeframe || null,
      preserveRestAndHiddenDays: input.constraints.preserveRestParts,
      ...(!input.constraints.preserveRestParts
        ? {
            defaultHiddenDays: [],
            restAndHolidayPolicy: restAndHolidayPolicyText,
            ...(hasUnlockedSlots
              ? {
                  unlockedFromLastWeek: {
                    previouslyHiddenDaysToActivate: input.planner.hiddenDays,
                    previouslyRestSlotsToSchedule: prevRestSlotCount,
                  },
                }
              : {}),
          }
        : {}),
    },
    ...counselorNotesFields,
    counselorInstruction: input.instruction || (
      hasCounselorNotes
        ? `برنامه را به شکل حرفه‌ای، متوازن و منطبق با سبک همین مشاور یک هفته جلو ببر؛ از «یادداشت خصوصی مشاور» (counselorPrivateNotes) تنها نکات فعال و مستقیمِ مرتبط با برنامه‌ریزی درسی هفته بعد را لحاظ کن و موارد نامرتبط، اداری، شخصی یا قدیمی را کاملاً نادیده بگیر.${unlockDirective}`
        : `برنامه را به شکل حرفه‌ای، متوازن و منطبق با سبک همین مشاور یک هفته جلو ببر.${unlockDirective}`
    ),
  };
}

function getRestAndHolidayPolicy(input: ReturnType<typeof sanitizeIncomingPayload>) {
  const preserveRest = input.constraints.preserveRestParts;
  const isRefinement = Boolean(input.refinement);
  const isReportOnly = input.constraints.reportOnly;
  const combined = `${input.instruction || ''}\n${input.counselorPrivateNotes || ''}`
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک');
  const clauses = combined
    .split(/[\n.!؟؛،]+|\s+(?:ولی|اما|به\s*جز|بجز)\s+/)
    .map((c) => c.trim())
    .filter(Boolean);
  const negationRe = /(?:بدون|نذار|نگذار|نباشه|نباشد|بردار|حذف|پاک|نداشت|نداره|نداریم|لغو|لازم\s*نیست|نیاز\s*نیست|هیچ\s*(?:پارت\s*)?(?:استراحت|تفریح)|هیچ\s*روز(?:ی)?\s*تعطیل|همه\s*روز(?:ها)?\s*فعال|\bno\s+(?:rest|break|holiday|off\s*day)|\bwithout\s+(?:rest|break|holiday))/i;
  const nonPlannerRestRe = /(?:بین\s*(?:هر\s*)?پارت|خواب\s*و\s*استراحت|استراحت\s*(?:کوتاه|کافی|شبانه|بین\s*پارت))/i;
  const restRe = /(?:استراحت|تفریح|تایم\s*آزاد|وقت\s*آزاد|پارت(?:\s+[^\s،.,!؟]{1,12})?\s*(?:آزاد|رست|آف)|(?:^|[\s،.,!؟\-:])رست(?:\s|$|[،.,!؟])|\brest\b|\bbreak\b)/i;
  const holidayRe = /(?:تعطیل|مرخصی|استراحت\s*کامل|روز\s*(?:آف|آزاد|خالی|استراحت|مخفی|غیرفعال)|حذف\s*روز|مخفی\s*(?:کن|شه|شود|بمونه|بماند|باشه|باشد)|(?:^|[\s،.,!؟\-:])آف(?:\s|$|[،.,!؟])|\bholiday\b|\boff\s*day\b|\bday\s*off\b)/i;
  const explicitRestMentioned = clauses.some((c) => restRe.test(c) && !negationRe.test(c) && !nonPlannerRestRe.test(c));
  const explicitHolidayMentioned = clauses.some((c) => holidayRe.test(c) && !negationRe.test(c));
  return {
    preserveRest,
    explicitRestMentioned,
    explicitHolidayMentioned,
    allowRestInOutput: isRefinement || preserveRest || explicitRestMentioned,
    allowHiddenDaysInOutput: isRefinement || preserveRest || explicitHolidayMentioned,
    stripPreviousRestMarkers: !isReportOnly && !isRefinement && !preserveRest,
  };
}

async function callOpenAiCompatibleModel({
  baseUrl,
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  schema,
  useJsonSchema,
  reasoningEffort,
  useStream = true,
  omitTemperature = false,
  firstTokenTimeoutMs = PRIMARY_FIRST_TOKEN_TIMEOUT_MS,
  totalAttemptTimeoutMs = UPSTREAM_TIMEOUT_MS,
  overallDeadlineMs = Date.now() + TOTAL_REQUEST_BUDGET_MS,
  parentSignal,
}: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  schema: Record<string, unknown>;
  useJsonSchema: boolean;
  reasoningEffort: string | null;
  useStream?: boolean;
  omitTemperature?: boolean;
  firstTokenTimeoutMs?: number;
  totalAttemptTimeoutMs?: number;
  overallDeadlineMs?: number;
  parentSignal?: AbortSignal;
}): Promise<ModelAttemptResult> {
  const startedAt = Date.now();
  const controller = new AbortController();
  let abortReason: '' | 'client_abort' | 'first_token_timeout' | 'attempt_timeout' | 'chunk_idle_timeout' | 'length_guard' = '';

  const triggerAbort = (reason: typeof abortReason) => {
    if (!abortReason) abortReason = reason;
    try {
      controller.abort();
    } catch {
      // ignore
    }
  };

  if (parentSignal?.aborted) {
    return {
      ok: false,
      status: 499,
      errorMessage: 'درخواست لغو شد.',
      retryable: false,
      cancelled: true,
      elapsedMs: 0,
    };
  }

  const onParentAbort = () => triggerAbort('client_abort');
  parentSignal?.addEventListener('abort', onParentAbort, { once: true });

  const remainingGlobalMs = Math.max(1000, overallDeadlineMs - startedAt);
  const effectiveHardMs = Math.min(totalAttemptTimeoutMs, remainingGlobalMs);
  const effectiveFirstTokenMs = Math.min(firstTokenTimeoutMs, effectiveHardMs);

  let firstTokenTimer: ReturnType<typeof setTimeout> | null = useStream
    ? setTimeout(() => triggerAbort('first_token_timeout'), effectiveFirstTokenMs)
    : null;
  let hardTimer: ReturnType<typeof setTimeout> | null = setTimeout(
    () => triggerAbort('attempt_timeout'),
    effectiveHardMs,
  );
  let chunkIdleTimer: ReturnType<typeof setTimeout> | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  const clearTimer = (t: ReturnType<typeof setTimeout> | null) => {
    if (t !== null) clearTimeout(t);
  };
  const resetChunkIdleTimer = () => {
    clearTimer(chunkIdleTimer);
    chunkIdleTimer = setTimeout(() => triggerAbort('chunk_idle_timeout'), STREAM_CHUNK_IDLE_TIMEOUT_MS);
  };

  try {
    const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const effectiveEffort = normalizeEffortForModel(model, reasoningEffort);
    const bodyPayload: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: useJsonSchema
        ? {
            type: 'json_schema',
            json_schema: {
              name: 'next_week_study_plan',
              strict: true,
              schema,
            },
          }
        : { type: 'json_object' },
    };

    if (!omitTemperature && !shouldOmitTemperatureForModel(model)) {
      bodyPayload.temperature = 0.35;
    }
    if (useStream) {
      bodyPayload.stream = true;
    }
    if (effectiveEffort) {
      bodyPayload.reasoning_effort = effectiveEffort;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': useStream ? 'text/event-stream, application/json' : 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const parsedErr = extractUpstreamErrorMessage(text);
      return {
        ok: false,
        status: res.status,
        errorMessage: parsedErr || `Upstream HTTP ${res.status}`,
        retryable: RETRYABLE_UPSTREAM_STATUSES.has(res.status),
        elapsedMs: Date.now() - startedAt,
      };
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    let content = '';
    let resolvedModel = model;
    let finishReason = '';

    if (useStream && contentType.includes('text/event-stream') && res.body) {
      reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      const parts: string[] = [];
      let totalChars = 0;
      let receivedFirstContent = false;
      let lineBuf = '';
      let streamErrorStatus = 0;
      let streamErrorMsg = '';

      const processLine = (rawLine: string): boolean => {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) return false;
        if (!line.startsWith('data:')) return false;
        const payloadStr = line.slice(5).trim();
        if (!payloadStr) return false;
        if (payloadStr === '[DONE]') return true;

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(payloadStr) as Record<string, unknown>;
        } catch {
          return false;
        }

        if (parsed.error && typeof parsed.error === 'object') {
          const errObj = parsed.error as Record<string, unknown>;
          streamErrorStatus = Number(errObj.code) || 502;
          streamErrorMsg = typeof errObj.message === 'string' && errObj.message
            ? errObj.message.slice(0, 240)
            : 'خطای استریم از سرویس هوش مصنوعی.';
          return true;
        }

        if (typeof parsed.model === 'string' && parsed.model) {
          resolvedModel = parsed.model;
        }

        const choices = Array.isArray(parsed.choices) ? parsed.choices : [];
        const firstChoice = (choices[0] && typeof choices[0] === 'object')
          ? (choices[0] as Record<string, unknown>)
          : null;
        if (!firstChoice) return false;

        if (typeof firstChoice.finish_reason === 'string' && firstChoice.finish_reason) {
          finishReason = firstChoice.finish_reason;
        }

        const delta = (firstChoice.delta && typeof firstChoice.delta === 'object')
          ? (firstChoice.delta as Record<string, unknown>)
          : null;
        const message = (firstChoice.message && typeof firstChoice.message === 'object')
          ? (firstChoice.message as Record<string, unknown>)
          : null;
        const deltaText = typeof delta?.content === 'string'
          ? delta.content
          : (parts.length === 0 && typeof message?.content === 'string' ? message.content : '');

        if (deltaText) {
          if (!receivedFirstContent) {
            receivedFirstContent = true;
            clearTimer(firstTokenTimer);
            firstTokenTimer = null;
            // Model finished thinking and is actively streaming JSON: allow bounded completion time
            const remainingNow = Math.max(3000, overallDeadlineMs - Date.now());
            const extensionMs = Math.min(POST_FIRST_TOKEN_EXTENSION_MS, remainingNow);
            clearTimer(hardTimer);
            hardTimer = setTimeout(() => triggerAbort('attempt_timeout'), extensionMs);
          }
          resetChunkIdleTimer();
          parts.push(deltaText);
          totalChars += deltaText.length;
          if (totalChars > MAX_STREAMED_CONTENT_CHARS) {
            triggerAbort('length_guard');
            return true;
          }
        }
        return false;
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (receivedFirstContent) resetChunkIdleTimer();
        lineBuf += decoder.decode(value, { stream: true });
        const lines = lineBuf.split(/\r?\n/);
        lineBuf = lines.pop() || '';
        let stopStream = false;
        for (const line of lines) {
          if (processLine(line)) {
            stopStream = true;
            break;
          }
        }
        if (stopStream) break;
      }

      lineBuf += decoder.decode();
      if (lineBuf.trim() && !streamErrorMsg) {
        processLine(lineBuf);
      }

      if (streamErrorMsg) {
        return {
          ok: false,
          status: streamErrorStatus >= 400 && streamErrorStatus < 600 ? streamErrorStatus : 502,
          errorMessage: streamErrorMsg,
          retryable: true,
          elapsedMs: Date.now() - startedAt,
        };
      }
      if (abortReason === 'length_guard') {
        return {
          ok: false,
          status: 502,
          errorMessage: 'پاسخ مدل هوش مصنوعی بیش از حد طولانی شد.',
          retryable: true,
          elapsedMs: Date.now() - startedAt,
        };
      }

      content = parts.join('');
    } else {
      clearTimer(firstTokenTimer);
      firstTokenTimer = null;
      const text = await res.text();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return {
          ok: false,
          status: 502,
          errorMessage: 'پاسخ غیرمعتبر از سرور هوش مصنوعی دریافت شد.',
          retryable: true,
          elapsedMs: Date.now() - startedAt,
        };
      }
      const choices = Array.isArray(data?.choices) ? data.choices : [];
      const firstChoice = (choices[0] && typeof choices[0] === 'object')
        ? (choices[0] as Record<string, unknown>)
        : null;
      const msg = (firstChoice?.message && typeof firstChoice.message === 'object')
        ? (firstChoice.message as Record<string, unknown>)
        : null;
      content = typeof msg?.content === 'string' ? msg.content : '';
      finishReason = typeof firstChoice?.finish_reason === 'string' ? firstChoice.finish_reason : '';
      if (typeof data?.model === 'string' && data.model) {
        resolvedModel = data.model;
      }
    }

    if (!content.trim()) {
      return {
        ok: false,
        status: 502,
        errorMessage: finishReason === 'length'
          ? 'پاسخ مدل به دلیل محدودیت طول ناقص ماند.'
          : 'مدل هوش مصنوعی پاسخ متنی خالی برگرداند.',
        retryable: true,
        finishReason,
        elapsedMs: Date.now() - startedAt,
      };
    }

    try {
      const parsedPlan = parseJsonLoose(content);
      return {
        ok: true,
        data: parsedPlan,
        model: resolvedModel,
        elapsedMs: Date.now() - startedAt,
        finishReason,
      };
    } catch {
      return {
        ok: false,
        status: 502,
        errorMessage: finishReason === 'length'
          ? 'پاسخ مدل هوش مصنوعی ناتمام ماند.'
          : 'پاسخ هوش مصنوعی قالب JSON معتبر نداشت.',
        retryable: true,
        finishReason,
        elapsedMs: Date.now() - startedAt,
      };
    }
  } catch (err) {
    if (abortReason === 'client_abort' || parentSignal?.aborted) {
      return {
        ok: false,
        status: 499,
        errorMessage: 'درخواست لغو شد.',
        retryable: false,
        cancelled: true,
        elapsedMs: Date.now() - startedAt,
      };
    }
    const isAbort = (err instanceof Error && err.name === 'AbortError') || Boolean(abortReason);
    if (isAbort) {
      return {
        ok: false,
        status: 504,
        errorMessage: abortReason === 'chunk_idle_timeout'
          ? 'جریان پاسخ مدل متوقف شد.'
          : 'زمان پاسخ‌دهی این مدل به پایان رسید.',
        retryable: true,
        timedOut: true,
        elapsedMs: Date.now() - startedAt,
      };
    }
    const msg = err instanceof Error ? err.message : 'خطای شبکه در ارتباط با سرویس هوش مصنوعی.';
    return {
      ok: false,
      status: 502,
      errorMessage: msg.slice(0, 220),
      retryable: true,
      elapsedMs: Date.now() - startedAt,
    };
  } finally {
    clearTimer(firstTokenTimer);
    clearTimer(hardTimer);
    clearTimer(chunkIdleTimer);
    parentSignal?.removeEventListener('abort', onParentAbort);
    if (reader) {
      reader.cancel().catch(() => {});
    }
  }
}

interface ModelAttemptSuccess {
  ok: true;
  data: Record<string, unknown>;
  model: string;
  elapsedMs: number;
  finishReason: string;
}

interface ModelAttemptFailure {
  ok: false;
  status: number;
  errorMessage: string;
  retryable: boolean;
  timedOut?: boolean;
  cancelled?: boolean;
  finishReason?: string;
  elapsedMs: number;
}

type ModelAttemptResult = ModelAttemptSuccess | ModelAttemptFailure;

function getBareModelName(model: string): string {
  const slashIdx = model.lastIndexOf('/');
  return (slashIdx >= 0 ? model.slice(slashIdx + 1) : model).trim().toLowerCase();
}

function shouldOmitTemperatureForModel(model: string): boolean {
  const bare = getBareModelName(model);
  return (
    bare === 'gemini-helium' ||
    bare.startsWith('gemini-4') ||
    bare.startsWith('gemini-3.8') ||
    bare.startsWith('gemini-3.6') ||
    bare.startsWith('gemini-3.5')
  );
}

function normalizeEffortForModel(model: string, effort: string | null): string | null {
  if (!effort) return null;
  const bare = getBareModelName(model);
  // gemini-4-hydrogen supports low/medium/high/xhigh, not minimal
  if (bare === 'gemini-4-hydrogen' && effort === 'minimal') {
    return 'low';
  }
  return effort;
}

function extractUpstreamErrorMessage(rawText: string): string {
  try {
    const errJson = JSON.parse(rawText);
    const msg = errJson?.error?.message || errJson?.message || '';
    if (typeof msg === 'string' && msg.trim()) return msg.trim().slice(0, 260);
  } catch {
    // non-JSON upstream error (e.g., HTML gateway error page)
  }
  const stripped = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return stripped.slice(0, 200);
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!signal?.aborted);
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

interface GenerationContinuation {
  nextModelIndex: number;
  stage: 'fallback';
  model: string;
  attempt: number;
  totalModels: number;
  pass: number;
  elapsedMs: number;
}

interface GenerationOutcome {
  status: number;
  body: Record<string, unknown>;
  continueFrom?: GenerationContinuation;
}

interface GenerationProgressEvent {
  stage: 'starting' | 'fallback' | 'retry';
  model: string;
  attempt: number;
  totalModels: number;
  pass: number;
  elapsedMs: number;
}

async function runAiGeneration({
  input,
  baseUrl,
  apiKey,
  modelsList,
  configuredEffort,
  effortSource = 'default',
  systemPrompt,
  userPrompt,
  schema,
  requestStartedAt = Date.now(),
  startModelIndex = 0,
  allowContinuation = false,
  parentSignal,
  onProgress,
}: {
  input: ReturnType<typeof sanitizeIncomingPayload>;
  baseUrl: string;
  apiKey: string;
  modelsList: string[];
  configuredEffort: string | null;
  effortSource?: 'default' | 'env';
  systemPrompt: string;
  userPrompt: string;
  schema: Record<string, unknown>;
  requestStartedAt?: number;
  startModelIndex?: number;
  allowContinuation?: boolean;
  parentSignal?: AbortSignal;
  onProgress?: (ev: GenerationProgressEvent) => void;
}): Promise<GenerationOutcome> {
  const overallDeadlineMs = requestStartedAt + TOTAL_REQUEST_BUDGET_MS;
  const isReportOnly = input.constraints.reportOnly;
  const clampedStartIndex = Math.max(0, Math.min(Math.max(0, modelsList.length - 1), startModelIndex));

  let lastStatus = 502;
  let lastError = 'سرویس هوش مصنوعی پاسخ نداد.';
  let sawAnyTimeout = false;
  let sawAnyNonTimeoutTransient = false;
  let globalAttemptCounter = 0;

  const tryPass = async (
    passNumber: number,
    passEntries: Array<{ model: string; globalIndex: number }>,
  ): Promise<GenerationOutcome | null> => {
    for (let idx = 0; idx < passEntries.length; idx++) {
      if (parentSignal?.aborted) {
        return { status: 499, body: { error: 'درخواست توسط کاربر لغو شد.' } };
      }

      const entry = passEntries[idx];
      const model = entry.model;
      const remainingMs = overallDeadlineMs - Date.now();

      if (
        passNumber === 1 &&
        allowContinuation &&
        idx > 0 &&
        remainingMs < CONTINUATION_MIN_BUDGET_MS
      ) {
        console.log('[generate-next-plan] Handing off fallback model to fresh invocation', {
          nextModelIndex: entry.globalIndex,
          model,
          remainingMs,
        });
        return {
          status: 202,
          body: {},
          continueFrom: {
            nextModelIndex: entry.globalIndex,
            stage: 'fallback',
            model,
            attempt: entry.globalIndex + 1,
            totalModels: modelsList.length,
            pass: 1,
            elapsedMs: Date.now() - requestStartedAt,
          },
        };
      }

      if (remainingMs < MIN_ATTEMPT_BUDGET_MS) {
        sawAnyTimeout = true;
        lastStatus = 504;
        lastError = 'زمان پاسخ‌دهی هوش مصنوعی به پایان رسید.';
        console.warn('[generate-next-plan] Budget exhausted before model', {
          pass: passNumber,
          model,
          remainingMs,
        });
        break;
      }

      const isPrimaryModel = passNumber === 1 && entry.globalIndex === 0;
      const isFirstInInvocation = passNumber === 1 && idx === 0;
      const isLastInPass = idx === passEntries.length - 1;
      globalAttemptCounter++;

      onProgress?.({
        stage: passNumber > 1 ? 'retry' : (isPrimaryModel ? 'starting' : 'fallback'),
        model,
        attempt: passNumber === 1 ? entry.globalIndex + 1 : idx + 1,
        totalModels: passNumber === 1 ? modelsList.length : passEntries.length,
        pass: passNumber,
        elapsedMs: Date.now() - requestStartedAt,
      });

      const baseFirstTokenMs = (isFirstInInvocation || isLastInPass)
        ? Math.min(PRIMARY_FIRST_TOKEN_TIMEOUT_MS, remainingMs)
        : Math.min(FALLBACK_FIRST_TOKEN_TIMEOUT_MS, remainingMs);
      const baseAttemptMaxMs = isLastInPass
        ? remainingMs
        : Math.min(UPSTREAM_TIMEOUT_MS, remainingMs);

      let useJsonSchema = true;
      let useStream = true;
      let omitTemperature = shouldOmitTemperatureForModel(model);
      // Preserve configured reasoning effort (high by default) across all three models
      let effort: string | null = configuredEffort;

      let attempt: ModelAttemptResult | null = null;
      for (let compatStep = 0; compatStep < 4; compatStep++) {
        const rem = overallDeadlineMs - Date.now();
        if (rem < 5000) break;

        attempt = await callOpenAiCompatibleModel({
          baseUrl,
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          schema,
          useJsonSchema,
          reasoningEffort: effort,
          useStream,
          omitTemperature,
          firstTokenTimeoutMs: Math.min(baseFirstTokenMs, rem),
          totalAttemptTimeoutMs: Math.min(baseAttemptMaxMs, rem),
          overallDeadlineMs,
          parentSignal,
        });

        if (attempt.ok || attempt.cancelled) break;

        // Gracefully relax provider-specific 400 incompatibilities on the same model
        if (attempt.status === 400) {
          const msg = attempt.errorMessage || '';
          if (effort && /reasoning|thinking|effort|unsupported|invalid/i.test(msg)) {
            console.warn('[generate-next-plan] 400 retry without reasoning_effort', { model, msg: msg.slice(0, 120) });
            effort = null;
            continue;
          }
          if (!omitTemperature && /temperature/i.test(msg)) {
            console.warn('[generate-next-plan] 400 retry without temperature', { model, msg: msg.slice(0, 120) });
            omitTemperature = true;
            continue;
          }
          if (useStream && /stream/i.test(msg)) {
            console.warn('[generate-next-plan] 400 retry without stream', { model, msg: msg.slice(0, 120) });
            useStream = false;
            continue;
          }
          if (useJsonSchema && /schema|response_format|additionalProperties|json_schema|constraint|states|structured/i.test(msg)) {
            console.warn('[generate-next-plan] 400 retry with json_object', { model, msg: msg.slice(0, 120) });
            useJsonSchema = false;
            continue;
          }
        }
        break;
      }

      if (!attempt) {
        sawAnyTimeout = true;
        lastStatus = 504;
        lastError = 'زمان پاسخ‌دهی هوش مصنوعی به پایان رسید.';
        break;
      }

      if (attempt.cancelled) {
        return { status: 499, body: { error: 'درخواست توسط کاربر لغو شد.' } };
      }

      if (attempt.ok) {
        const rawSummary = Array.isArray(attempt.data.summary) ? attempt.data.summary : [];
        const rawReportUpdates = (attempt.data.reportUpdates && typeof attempt.data.reportUpdates === 'object')
          ? (attempt.data.reportUpdates as Record<string, unknown>)
          : null;

        if (isReportOnly) {
          if (!rawReportUpdates) {
            console.warn('[generate-next-plan] Missing reportUpdates from model', { model: attempt.model, elapsedMs: attempt.elapsedMs });
            lastStatus = 502;
            lastError = 'پاسخ هوش مصنوعی فاقد اطلاعات صفحه ۴ بود.';
            sawAnyNonTimeoutTransient = true;
            continue;
          }
          console.log('[generate-next-plan] Success', {
            mode: input.refinement ? 'refine_report_only' : 'reportOnly',
            pass: passNumber,
            model: attempt.model,
            effort,
            effortSource,
            elapsedMs: attempt.elapsedMs,
            totalMs: Date.now() - requestStartedAt,
          });
          return {
            status: 200,
            body: {
              reportOnly: true,
              blocks: [],
              planBlueprint: [],
              summary: rawSummary,
              reportUpdates: rawReportUpdates,
              model: attempt.model,
            },
          };
        }

        const resolved = resolveAiSettingsAndBlocks(attempt.data, input);
        const rawBlueprint = Array.isArray(attempt.data.planBlueprint) ? attempt.data.planBlueprint : [];

        if (resolved.blocks.length === 0) {
          console.warn('[generate-next-plan] Empty blocks from model', { model: attempt.model, elapsedMs: attempt.elapsedMs });
          lastStatus = 502;
          lastError = 'پاسخ هوش مصنوعی فاقد جدول برنامه بود.';
          sawAnyNonTimeoutTransient = true;
          continue;
        }

        console.log('[generate-next-plan] Success', {
          mode: input.refinement ? 'refine_plan' : 'plan',
          pass: passNumber,
          model: attempt.model,
          effort,
          effortSource,
          elapsedMs: attempt.elapsedMs,
          totalMs: Date.now() - requestStartedAt,
          dayCount: resolved.plannerSettings.dayCount,
          rowCount: resolved.plannerSettings.rowCount,
          preserveRestParts: input.constraints.preserveRestParts,
          hiddenDaysCount: resolved.plannerSettings.hiddenDays.length,
        });
        return {
          status: 200,
          body: {
            reportOnly: false,
            plannerSettings: resolved.plannerSettings,
            planBlueprint: rawBlueprint,
            blocks: resolved.blocks,
            summary: rawSummary,
            reportUpdates: input.constraints.advanceReportProgress ? rawReportUpdates : null,
            model: attempt.model,
          },
        };
      }

      lastStatus = attempt.status;
      lastError = attempt.errorMessage;
      if (attempt.timedOut) {
        sawAnyTimeout = true;
      } else if (attempt.retryable) {
        sawAnyNonTimeoutTransient = true;
      }

      console.warn('[generate-next-plan] Model attempt failed', {
        pass: passNumber,
        attempt: globalAttemptCounter,
        model,
        effort,
        effortSource,
        status: attempt.status,
        timedOut: Boolean(attempt.timedOut),
        finishReason: attempt.finishReason || '',
        elapsedMs: attempt.elapsedMs,
        err: attempt.errorMessage.slice(0, 140),
      });

      if (!attempt.retryable) {
        return null;
      }
    }

    return null;
  };

  // Pass 1: canonical order (helium -> hydrogen -> 3.8 flash), starting at startModelIndex
  const pass1Entries = modelsList
    .slice(clampedStartIndex)
    .map((model, i) => ({ model, globalIndex: clampedStartIndex + i }));
  const pass1Outcome = await tryPass(1, pass1Entries);
  if (pass1Outcome) return pass1Outcome;

  // Pass 2: if all models failed fast with transient overload/network errors and budget remains, back off and retry fast-first
  const remainingAfterPass1 = overallDeadlineMs - Date.now();
  if (
    !parentSignal?.aborted &&
    sawAnyNonTimeoutTransient &&
    RETRYABLE_UPSTREAM_STATUSES.has(lastStatus) &&
    remainingAfterPass1 >= PASS2_MIN_BUDGET_MS
  ) {
    const backoffMs = 1800 + Math.floor(Math.random() * 700);
    console.log('[generate-next-plan] Transient failure across pass 1; retrying after backoff', {
      lastStatus,
      backoffMs,
      remainingMs: remainingAfterPass1,
    });
    const stayedAlive = await sleepAbortable(backoffMs, parentSignal);
    if (!stayedAlive) {
      return { status: 499, body: { error: 'درخواست توسط کاربر لغو شد.' } };
    }
    const fastFirstEntries = modelsList.length >= 3
      ? [
          { model: modelsList[2], globalIndex: 2 },
          { model: modelsList[0], globalIndex: 0 },
          { model: modelsList[1], globalIndex: 1 },
        ]
      : modelsList.map((model, i) => ({ model, globalIndex: i })).reverse();
    const pass2Outcome = await tryPass(2, fastFirstEntries);
    if (pass2Outcome) return pass2Outcome;
  }

  if (parentSignal?.aborted) {
    return { status: 499, body: { error: 'درخواست توسط کاربر لغو شد.' } };
  }
  if (lastStatus === 429) {
    return {
      status: 429,
      body: { error: 'سهمیه موقت هوش مصنوعی تکمیل شده است؛ چند لحظه بعد دوباره تلاش کنید.' },
    };
  }
  if (lastStatus === 503) {
    return {
      status: 503,
      body: { error: 'سرویس هوش مصنوعی موقتاً شلوغ است (503)؛ لطفاً چند لحظه بعد دوباره تلاش کنید.' },
    };
  }
  if (lastStatus === 504 || (sawAnyTimeout && !sawAnyNonTimeoutTransient)) {
    return {
      status: 504,
      body: { error: 'زمان پاسخ‌دهی سرویس هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.' },
    };
  }
  if (lastStatus === 401 || lastStatus === 403) {
    return {
      status: 502,
      body: { error: 'کلید API هوش مصنوعی نامعتبر است یا دسترسی به مدل انتخابی ندارد.' },
    };
  }

  return {
    status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502,
    body: { error: `خطا در تولید برنامه از سرویس هوش مصنوعی: ${lastError}` },
  };
}

function parseModelsList(raw: string): string[] {
  return raw
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
}

function parseReasoningEffort(raw: string, fallback: string | null): string | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return fallback;
  if (['minimal', 'low', 'medium', 'high'].includes(clean)) return clean;
  if (clean === 'off' || clean === 'none') return null;
  return fallback;
}

function resolveModelsForRequest(configuredModelsRaw: string): string[] {
  const configured = parseModelsList(configuredModelsRaw);
  const matchedByCanonical = new Map<string, string>();
  let detectedPrefix = '';

  for (const entry of configured) {
    const slashIdx = entry.lastIndexOf('/');
    const prefix = slashIdx >= 0 ? entry.slice(0, slashIdx + 1) : '';
    const bare = (slashIdx >= 0 ? entry.slice(slashIdx + 1) : entry).toLowerCase();
    const canonical = ALLOWED_AI_MODELS.find((m) => m === bare);
    if (canonical && !matchedByCanonical.has(canonical)) {
      matchedByCanonical.set(canonical, `${prefix}${canonical}`);
      if (prefix && !detectedPrefix) detectedPrefix = prefix;
    }
  }

  return ALLOWED_AI_MODELS.map((canonical) => (
    matchedByCanonical.get(canonical) || `${detectedPrefix}${canonical}`
  ));
}

function resolveReasoningEffortForRequest(configuredEffortRaw: string): string | null {
  return parseReasoningEffort(configuredEffortRaw, DEFAULT_REASONING_EFFORT);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return jsonResp({ error: 'Method not allowed' }, 405);

  const requestStartedAt = Date.now();

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) return jsonResp({ error: 'نشست کاربری معتبر نیست.' }, 401);

    const admin = createClient(Deno.env.get('SUPABASE_URL') || '', getServiceKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userRes, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !userRes?.user) {
      return jsonResp({ error: 'نشست کاربری منقضی یا نامعتبر است.' }, 401);
    }

    const { data: callerProfile } = await admin
      .from('profiles')
      .select('id, username, role')
      .eq('id', userRes.user.id)
      .maybeSingle();

    if (!isCallerAllowedForPlannerAi(callerProfile)) {
      return jsonResp({ error: 'این قابلیت آزمایشی فعلاً فقط برای کاربران مجاز فعال است.' }, 403);
    }

    const { data: vaultSecrets } = await admin.rpc('get_ai_runtime_secrets');
    const secrets = (vaultSecrets && typeof vaultSecrets === 'object' ? vaultSecrets : {}) as Record<string, string>;

    const apiKey = (
      Deno.env.get('AI_API_KEY') ||
      Deno.env.get('ai_api_key') ||
      Deno.env.get('GEMINI_API_KEY') ||
      Deno.env.get('gemini_api_key') ||
      secrets.ai_api_key ||
      secrets.gemini_api_key ||
      ''
    ).trim();
    if (!apiKey) {
      return jsonResp(
        { error: 'کلید API هوش مصنوعی (ai_api_key) هنوز در Supabase Vault یا Secrets ثبت نشده است.' },
        503,
      );
    }

    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return jsonResp({ error: 'درخواست نامعتبر است.' }, 400);
    }

    const input = sanitizeIncomingPayload(rawBody as Record<string, unknown>);
    if (input.constraints.reportOnly && !input.report) {
      return jsonResp(
        { error: 'جدول پیشرفت یا منابعی در صفحه ۴ برای این رشته یافت نشد.' },
        400,
      );
    }
    const baseUrl = (
      Deno.env.get('AI_BASE_URL') ||
      Deno.env.get('ai_base_url') ||
      secrets.ai_base_url ||
      DEFAULT_AI_BASE_URL
    ).trim();
    const isReportOnly = input.constraints.reportOnly;
    const configuredModelsRaw = (
      Deno.env.get('AI_MODEL') ||
      Deno.env.get('ai_model') ||
      secrets.ai_model ||
      ''
    ).trim();
    const modelsList = resolveModelsForRequest(configuredModelsRaw);

    const configuredEffortRaw = (
      Deno.env.get('AI_REASONING_EFFORT') ||
      Deno.env.get('ai_reasoning_effort') ||
      secrets.ai_reasoning_effort ||
      ''
    ).trim();
    const configuredEffort = resolveReasoningEffortForRequest(configuredEffortRaw);
    const effortSource: 'default' | 'env' = configuredEffortRaw ? 'env' : 'default';
    const startModelIndex = Math.max(
      0,
      Math.min(Math.max(0, modelsList.length - 1), input.constraints.startModelIndex),
    );

    const restPolicy = getRestAndHolidayPolicy(input);
    const currentWeekAnalysis = analyzeCurrentWeek(input.planner, {
      preserveRestParts: !restPolicy.stripPreviousRestMarkers,
    });
    const systemPrompt = input.refinement
      ? (isReportOnly
          ? buildReportOnlyRefineSystemPrompt(Boolean(input.counselorPrivateNotes))
          : buildRefineSystemPrompt(input))
      : (isReportOnly
          ? buildReportOnlySystemPrompt(Boolean(input.counselorPrivateNotes))
          : buildSystemPrompt(input));
    const userPrompt = JSON.stringify(buildUserPromptPayload(input, currentWeekAnalysis));

    const schema = isReportOnly
      ? buildReportOnlySchema()
      : buildResponseSchema(input.constraints.advanceReportProgress, restPolicy.allowRestInOutput);

    const requestAbort = new AbortController();
    const onReqAbort = () => {
      try {
        requestAbort.abort();
      } catch {
        // ignore
      }
    };
    req.signal?.addEventListener('abort', onReqAbort, { once: true });

    const wantsNdjsonStream = (req.headers.get('accept') || '').toLowerCase().includes('application/x-ndjson');
    const allowContinuation = wantsNdjsonStream && input.constraints.allowContinuation;

    if (wantsNdjsonStream) {
      const encoder = new TextEncoder();
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let latestProgress: GenerationProgressEvent = {
        stage: startModelIndex > 0 ? 'fallback' : 'starting',
        model: modelsList[startModelIndex] || modelsList[0] || '',
        attempt: startModelIndex + 1,
        totalModels: modelsList.length,
        pass: 1,
        elapsedMs: Date.now() - requestStartedAt,
      };
      let closed = false;

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const emit = (payload: Record<string, unknown>) => {
            if (closed) return;
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
            } catch {
              closed = true;
              onReqAbort();
            }
          };

          const cleanup = () => {
            if (heartbeatTimer !== null) {
              clearInterval(heartbeatTimer);
              heartbeatTimer = null;
            }
            req.signal?.removeEventListener('abort', onReqAbort);
          };

          emit({
            type: 'status',
            ...latestProgress,
          });

          heartbeatTimer = setInterval(() => {
            emit({
              type: 'heartbeat',
              stage: latestProgress.stage,
              model: latestProgress.model,
              attempt: latestProgress.attempt,
              totalModels: latestProgress.totalModels,
              pass: latestProgress.pass,
              elapsedMs: Date.now() - requestStartedAt,
            });
          }, CLIENT_HEARTBEAT_INTERVAL_MS);

          runAiGeneration({
            input,
            baseUrl,
            apiKey,
            modelsList,
            configuredEffort,
            effortSource,
            systemPrompt,
            userPrompt,
            schema,
            requestStartedAt,
            startModelIndex,
            allowContinuation,
            parentSignal: requestAbort.signal,
            onProgress(ev) {
              const isDuplicateInitial = ev.attempt === startModelIndex + 1 && ev.pass === 1;
              latestProgress = ev;
              if (!isDuplicateInitial) {
                emit({ type: 'status', ...ev });
              }
            },
          })
            .then((outcome) => {
              if (outcome.continueFrom) {
                emit({ type: 'continue', ...outcome.continueFrom });
              } else if (outcome.status >= 200 && outcome.status < 300) {
                emit({ type: 'result', status: outcome.status, data: outcome.body });
              } else {
                emit({
                  type: 'error',
                  status: outcome.status,
                  error: typeof outcome.body.error === 'string'
                    ? outcome.body.error
                    : 'خطا در تولید برنامه از سرویس هوش مصنوعی.',
                });
              }
            })
            .catch((err) => {
              const msg = err instanceof Error ? err.message : 'خطای سرور';
              console.error('[generate-next-plan] Unhandled stream error', msg);
              emit({ type: 'error', status: 500, error: msg });
            })
            .finally(() => {
              cleanup();
              if (!closed) {
                closed = true;
                try {
                  controller.close();
                } catch {
                  // ignore already closed
                }
              }
            });
        },
        cancel() {
          closed = true;
          if (heartbeatTimer !== null) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
          req.signal?.removeEventListener('abort', onReqAbort);
          onReqAbort();
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          ...CORS,
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, no-transform',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    try {
      const outcome = await runAiGeneration({
        input,
        baseUrl,
        apiKey,
        modelsList,
        configuredEffort,
        effortSource,
        systemPrompt,
        userPrompt,
        schema,
        requestStartedAt,
        startModelIndex,
        allowContinuation: false,
        parentSignal: requestAbort.signal,
      });
      return jsonResp(outcome.body, outcome.status);
    } finally {
      req.signal?.removeEventListener('abort', onReqAbort);
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (isAbort) {
      return jsonResp({ error: 'زمان پاسخ‌دهی هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.' }, 504);
    }
    const msg = err instanceof Error ? err.message : 'خطای سرور';
    console.error('[generate-next-plan] Top-level error', msg);
    return jsonResp({ error: msg }, 500);
  }
});
