import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_AI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const ALLOWED_AI_MODELS = [
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
] as const;
const DEFAULT_AI_MODELS = ALLOWED_AI_MODELS.join(',');
const DEFAULT_REASONING_EFFORT = 'medium';
const UPSTREAM_TIMEOUT_MS = 95000;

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
  const clean = clampText(rawKey, 16).toLowerCase();
  if (/^[a-z]{3}_w2$/.test(clean)) {
    return `${clean.slice(0, 3)}_2`;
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

interface SanitizedReportInput {
  streamKey: string;
  progress: ReportSubjectInput[];
  books: ReportBookInput[];
  videoClasses: ReportVideoInput[];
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

function analyzeCurrentWeek(planner: {
  rowCount: number;
  hasNightRoutine: boolean;
  orderedDays: OrderedDayInput[];
  hiddenDays: string[];
  blocks: Array<Record<string, PlanCell>>;
}) {
  const hiddenSet = new Set(planner.hiddenDays);
  const studyRows = planner.hasNightRoutine ? planner.rowCount - 1 : planner.rowCount;
  const subjectTrails = new Map<string, { parts: number; entries: string[] }>();
  const pairedSessions: string[] = [];
  const dailyLoad: Array<{ dayKey: string; label: string; studyParts: number; restParts: number; emptyParts: number }> = [];
  const nightRoutineTrail: Array<{ dayKey: string; label: string; topic: string; tests: string }> = [];

  let totalFilledStudyParts = 0;
  let totalTests = 0;
  let totalEduTests = 0;
  let totalReviewTests = 0;
  let testTaggedParts = 0;

  for (const day of planner.orderedDays) {
    if (hiddenSet.has(day.key)) continue;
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

    dailyLoad.push({
      dayKey: day.key,
      label: day.label,
      studyParts,
      restParts,
      emptyParts,
    });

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

  return {
    totalStudyPartsFilled: totalFilledStudyParts,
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

function buildReportOnlySchema() {
  return {
    type: 'object',
    properties: {
      summary: {
        type: 'array',
        items: { type: 'string' },
      },
      reportUpdates: {
        type: 'object',
        properties: {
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
                id: { type: 'string' },
                topicsCovered: { type: 'string' },
                notes: { type: 'string' },
              },
              required: ['id'],
              additionalProperties: false,
            },
          },
          videoClasses: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                progress: { type: 'string' },
              },
              required: ['id', 'progress'],
              additionalProperties: false,
            },
          },
        },
        required: ['progress', 'books', 'videoClasses'],
        additionalProperties: false,
      },
    },
    required: ['summary', 'reportUpdates'],
    additionalProperties: false,
  };
}

function buildReportOnlySystemPrompt(hasCounselorNotes = false): string {
  return [
    'تو یک مشاور ارشد برنامه‌ریزی درسی در ایران هستی. در این درخواست، فقط و فقط باید جدول پیشرفت و منابع «صفحه ۴» (reportUpdates) را بر اساس برنامه هفته فعلی/گذشته دانش‌آموز (completedWeekPlanner) تکمیل یا به‌روزرسانی کنی و هیچ برنامه هفتگی جدیدی تولید نکنی.',
    '',
    'قوانین قطعی و بسیار مهم:',
    '1. خروجی باید فقط یک آبجکت JSON معتبر شامل "summary" (۲ تا ۳ جمله کوتاه فارسی از مواردی که در صفحه ۴ ثبت شد) و "reportUpdates" باشد.',
    '2. جدول صفحه ۴ منحصراً ثبت «پیشرفت انجام‌شده در هفته گذشته» (مباحث، دروس، جلسات و مرورهای موجود در completedWeekPlanner و completedWeekAnalysis) است. هیچ مبحث فرضی یا آینده‌ای که در برنامه هفته فعلی نیامده را اضافه نکن.',
    '3. پالایش و بررسی «توضیح این هفته مشاور» (counselorInstruction) و «یادداشت خصوصی مشاور» (counselorPrivateNotes و counselorHighlightedNotes): فقط نکات مستقیم و جاریِ مرتبط با تکمیل، مرور یا ناتمام ماندن مباحث همین هفته را لحاظ کن — اگر صراحتاً اشاره شده درسی یا جلسه‌ای از همین هفته ناتمام مانده یا انجام نشده، آن مورد را به عنوان تکمیل‌شده ثبت نکن؛ و اگر تکمیل یا مرور مشخصی در آن‌ها ذکر شده، دقیقاً اعمال کن (در صورت تعارض، counselorInstruction ارجح است).',
    '4. نادیده‌گرفتن کامل اطلاعات نامرتبط و حفظ محرمانگی یادداشت مشاور: یادداشت مشاور ممکن است شامل امور مالی/شهریه، تماس و هماهنگی با اولیاء، نکات شخصی/خانوادگی/احساسی، برنامه‌های آینده یا یادداشت‌های قدیمی هفته‌های قبل باشد — تمام اطلاعات نامرتبط با پیشرفت همین هفته (حتی اگر هایلایت شده باشند) را ۱۰۰٪ نادیده بگیر، هیچ تغییری بر اساس آن‌ها ایجاد نکن و هرگز متن محرمانه یا اداری آن‌ها را وارد فیلدهای چاپ‌شونده صفحه ۴ (status، r1..r3، topicsCovered، notes، progress) نکن.',
    '5. مقادیر قبلی ثبت‌شده در reportContext را حفظ کن و فقط موارد تازه تکمیل‌شده را به آن‌ها اضافه یا به‌روز کن (مثلاً اگر قبلاً «درس ۱» بوده و این هفته «درس ۲» خوانده شده، بنویس «درس ۱ و ۲» یا «تا پایان درس ۲»).',
    '6. تفکیک ستون‌های جدول پیشرفت: status برای آخرین مبحث مطالعه/کلاس تکمیل‌شده؛ r1 برای مرور اول؛ r2 برای مرور دوم؛ r3 برای مرور سوم. فقط فیلدهایی را پر کن که در هفته گذشته واقعاً انجام شده و نسبت به reportContext تغییر کرده‌اند.',
    '7. در progress فقط از gradeKey و subjectId دقیقاً موجود در reportContext.progress استفاده کن. در books و videoClasses فقط از id دقیقاً موجود در reportContext استفاده کن و مواردی که تغییری نداشتند را در آرایه نیاور.',
    '8. متن‌ها بسیار کوتاه، دقیق، استاندارد برای چاپ A4 و با اعداد فارسی (۰-۹) باشند و هیچ مارک‌داون یا HTML نداشته باشند.',
    hasCounselorNotes
      ? 'توجه ویژه درباره فیلتر یادداشت مشاور: برای این دانش‌آموز «یادداشت خصوصی مشاور» (counselorPrivateNotes) ثبت شده است؛ ابتدا آن را فیلتر کن و تنها در صورتی که نکته مرتبط با عملکرد/تکمیل مباحث همین هفته داشت در reportUpdates لحاظ کن و در summary به آن اشاره کن؛ اگر هیچ نکته مرتبطی نداشت، کاملاً نادیده‌اش بگیر.'
      : '',
  ].filter(Boolean).join('\n');
}

function buildResponseSchema(includeReportUpdates: boolean) {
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
    properties.reportUpdates = {
      type: 'object',
      properties: {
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
              id: { type: 'string' },
              topicsCovered: { type: 'string' },
              notes: { type: 'string' },
            },
            required: ['id'],
            additionalProperties: false,
          },
        },
        videoClasses: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              progress: { type: 'string' },
            },
            required: ['id', 'progress'],
            additionalProperties: false,
          },
        },
      },
      required: ['progress', 'books', 'videoClasses'],
      additionalProperties: false,
    };
    required.push('reportUpdates');
  }

  // Day-by-day structure supports any dynamic dayCount (2-14), startDay, and rowCount (3-11)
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
            properties: {
              topic: { type: 'string' },
              tests: { type: 'string' },
              rest: { type: 'boolean' },
            },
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
  const rawSettings = (rawData.plannerSettings && typeof rawData.plannerSettings === 'object')
    ? (rawData.plannerSettings as Record<string, unknown>)
    : {};

  const nextDayCount = Math.max(2, Math.min(14, parseInt(String(rawSettings.dayCount ?? input.planner.dayCount), 10) || input.planner.dayCount));
  const nextRowCount = Math.max(3, Math.min(11, parseInt(String(rawSettings.rowCount ?? input.planner.rowCount), 10) || input.planner.rowCount));
  const rawStartDay = clampText(rawSettings.startDay, 10).toLowerCase();
  const nextStartDay = VALID_BASE_DAY_KEYS.has(rawStartDay) ? rawStartDay : input.planner.startDay;
  const nextHasNightRoutine = typeof rawSettings.hasNightRoutine === 'boolean'
    ? rawSettings.hasNightRoutine
    : input.planner.hasNightRoutine;

  const targetOrderedDays = buildOrderedDays(nextStartDay, nextDayCount);
  const validTargetKeys = new Set(targetOrderedDays.map((d) => d.key));
  const rawHidden = Array.isArray(rawSettings.hiddenDays) ? rawSettings.hiddenDays : input.planner.hiddenDays;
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
        const isRest = part.rest === true;
        const topic = isRest ? '' : clampText(part.topic, topicMax);
        const tests = isRest ? '' : clampText(part.tests, testsMax);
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
        const isRest = cell.rest === true;
        const topic = isRest ? '' : clampText(cell.topic, topicMax);
        const tests = isRest ? '' : clampText(cell.tests, testsMax);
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
  if (rawBody.report && typeof rawBody.report === 'object') {
    const rr = rawBody.report as Record<string, unknown>;
    const streamKey = clampText(rr.streamKey, 30);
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
          .slice(0, 15)
          .map((b) => ({
            id: clampText(b.id, 60),
            name: clampText(b.name, 120),
            topicsCovered: clampText(b.topicsCovered, 180),
            notes: clampText(b.notes, 200),
          }))
          .filter((b) => b.name || b.topicsCovered || b.notes)
      : [];
    const videoClasses: ReportVideoInput[] = Array.isArray(rr.videoClasses)
      ? rr.videoClasses
          .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
          .slice(0, 15)
          .map((v) => ({
            id: clampText(v.id, 60),
            subject: clampText(v.subject, 100),
            source: clampText(v.source, 120),
            progress: clampText(v.progress, 180),
          }))
          .filter((v) => v.subject || v.source || v.progress)
      : [];
    if (progress.length > 0 || books.length > 0 || videoClasses.length > 0) {
      report = { streamKey, progress, books, videoClasses };
    }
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
    },
    instruction: clampText(rawBody.instruction, 1000),
    report,
  };
}

function buildSystemPrompt(input: ReturnType<typeof sanitizeIncomingPayload>): string {
  const hasCounselorNotes = Boolean(input.counselorPrivateNotes);
  const restRule = input.constraints.preserveRestParts
    ? 'اگر ساختار روزها و پارت‌ها تغییر نکرد، سلول‌هایی که در هفته فعلی rest: true دارند را به شکل { "topic": "", "tests": "", "rest": true } حفظ کن (مگر اینکه مشاور صراحتاً در counselorInstruction یا یک قید فعالِ برنامه‌ریزی در counselorPrivateNotes تغییر پارت استراحت را بخواهد).'
    : 'در صورت نیاز یا طبق درخواست صریح مشاور در counselorInstruction یا یک قید فعالِ برنامه‌ریزی در counselorPrivateNotes می‌توانی برای پارت استراحت rest: true با topic و tests خالی بگذاری.';

  const reportRule = input.constraints.advanceReportProgress
    ? [
        '11. قانون بسیار مهم به‌روزرسانی صفحه ۴ (reportUpdates — فقط ثبت پیشرفت گذشته):',
        '    - جدول صفحه ۴ منحصراً برای ثبت «پیشرفت انجام‌شده تا پایان هفته گذشته» (یعنی دروس و جلسات موجود در currentWeekPlanner که دانش‌آموز خوانده است) استفاده می‌شود.',
        '    - هرگز مباحث، درس‌ها یا جلسات جدیدی که قرار است تازه در «هفته آینده» (days جدید) خوانده شوند را در reportUpdates ثبت نکن، چون هنوز مطالعه و تکمیل نشده‌اند!',
        '    - اگر در توضیح مشاور (counselorInstruction) یا بخش مرتبط با عملکرد همین هفته در یادداشت خصوصی مشاور (counselorPrivateNotes) اشاره شده درسی یا جلسه‌ای از هفته گذشته ناتمام مانده یا خوانده نشده، آن مورد را به عنوان انجام‌شده در reportUpdates ثبت نکن؛ نکات نامرتبط، اداری، شخصی یا قدیمی یادداشت مشاور را کاملاً نادیده بگیر و هرگز وارد فیلدهای چاپ‌شونده صفحه ۴ نکن.',
        '    - اطلاعات قبلی ثبت‌شده در reportContext را حفظ کن و فقط موارد تازه تکمیل‌شده در هفته گذشته را به آن اضافه یا به‌روز کن (status برای آخرین مبحث تکمیل‌شده هفته گذشته؛ r1/r2/r3 فقط برای مرورهای انجام‌شده در هفته گذشته).',
        '    - در progress فقط از gradeKey و subjectId دقیقاً موجود در reportContext.progress استفاده کن؛ در books و videoClasses فقط از id دقیقاً موجود در reportContext استفاده کن و اگر موردی در هفته گذشته پیشرفت جدیدی نداشته، آن را در آرایه نیاور.',
      ].join('\n')
    : '';

  const activeCounselorNotesReminder = hasCounselorNotes
    ? '⚠️ توجه الزامی درباره فیلتر ارتباط یادداشت مشاور: برای این دانش‌آموز «یادداشت خصوصی مشاور» (فیلد سطح بالای counselorPrivateNotes) ثبت شده است، اما این بخش معمولاً شامل یادداشت‌های پراکنده، اداری، مالی، شخصی، رفتاری، پیگیری تماس‌ها یا نکات قدیمی هفته‌های قبل نیز هست. پیش از پر کردن planBlueprint، plannerSettings، days و reportUpdates ابتدا آن را پالایش کن: فقط نکات «مستقیم، فعال و مرتبط با برنامه‌ریزی درسی هفته بعد» را اعمال کن و هر اطلاعات نامرتبط، اداری/مالی، شخصی/خانوادگی، احساسی، قدیمی یا غیرعملی را ۱۰۰٪ نادیده بگیر (اگر نکته مرتبط با برنامه‌ریزی نداشت، هیچ تغییر مصنوعی ایجاد نکن و در summary نیز به آن اشاره نکن).'
    : '';

  return [
    'تو یک مشاور ارشد و متخصص برنامه‌ریزی درسی کنکور و دبیرستان در ایران هستی. وظیفه‌ات طراحی «پیش‌نویس بسیار دقیق، واقع‌بینانه و شخصی‌سازی‌شده برای هفته بعد» دقیقاً بر پایه برنامه هفته فعلی، نکات مرتبطِ یادداشت مشاور و دستورالعمل همین دانش‌آموز است.',
    '',
    'رویکرد اصلی برنامه‌ریزی و تنظیمات جدول (plannerSettings):',
    `- ساختار فعلی جدول: dayCount=${input.planner.dayCount} (مجاز: ۲ تا ۱۴)، rowCount=${input.planner.rowCount} (مجاز: ۳ تا ۱۱)، startDay="${input.planner.startDay}" (شنبه=sat، یکشنبه=sun، دوشنبه=mon، سه‌شنبه=tue، چهارشنبه=wed، پنج‌شنبه=thu، جمعه=fri)، hasNightRoutine=${input.planner.hasNightRoutine}، hiddenDays=${JSON.stringify(input.planner.hiddenDays)}.`,
    '- به‌طور پیش‌فرض دقیقاً همین ساختار، تعداد روز، تعداد پارت، روز شروع، روتین شبانه، ریتم و سبک برنامه هفته فعلی را حفظ کن و هر درس/کلاس را یک گام طبیعی و منطقی جلو ببر.',
    '- اگر مشاور در «توضیح این هفته مشاور» (counselorInstruction) یا یک نکته فعال و صریحِ برنامه‌ریزی در «یادداشت خصوصی مشاور» (counselorPrivateNotes) خواست تعداد روزها (۲ تا ۱۴)، تعداد پارت‌ها (۳ تا ۱۱)، روز شروع (sat..fri)، وضعیت روتین شبانه یا روزهای تعطیل/مخفی (hiddenDays) تغییر کند — یا محدودیت ثابت و جاری برنامه مدرسه/کلاس در روزهای خاصی ثبت کرده بود — مقدار جدید را در کلید "plannerSettings" و چینش پارت‌های همان روزها اعمال کن؛ اما هرگز به خاطر یادداشت‌های مبهم، قدیمی، شخصی یا غیرمرتبط ساختار جدول را تغییر نده.',
    activeCounselorNotesReminder,
    '',
    'اصول تخصصی برنامه‌ریزی که باید دقیقاً اجرا کنی:',
    '1. ابتدا در کلید "planBlueprint" برای تک‌تک دروس مهم هفته فعلی و همچنین هر درس/مبحث اولویت‌دار، ضعیف یا امتحانیِ فعال و جاری که در counselorInstruction یا بخش‌های مرتبط با برنامه‌ریزی در counselorPrivateNotes ذکر شده مشخص کن هفته قبل تا کجا پیش رفته (lastWeekEnd)، هدف دقیق هفته بعد چیست (nextWeekGoal)، و دقیقاً چند پارت باید بگیرد (targetParts) تا هیچ درسی جا نیفتد و جمع پارت‌ها با ظرفیت جدول جدید هم‌خوان باشد.',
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
      reportContext: input.report,
      ...counselorNotesFields,
      counselorInstruction: input.instruction || (
        hasCounselorNotes
          ? 'فقط پیشرفت‌های انجام‌شده در همین هفته را در صفحه ۴ ثبت کن؛ از «یادداشت خصوصی مشاور» (counselorPrivateNotes) تنها نکات مستقیم و مرتبط با تکمیل یا ناتمام ماندن مباحث همین هفته را لحاظ کن و موارد نامرتبط، اداری، شخصی یا قدیمی را کاملاً نادیده بگیر.'
          : 'فقط پیشرفت‌های انجام‌شده در همین هفته را در صفحه ۴ ثبت کن.'
      ),
    };
  }

  return {
    academicProfile,
    currentWeekAnalysis,
    currentWeekPlanner: {
      rowCount: input.planner.rowCount,
      dayCount: input.planner.dayCount,
      hasNightRoutine: input.planner.hasNightRoutine,
      orderedDays: input.planner.orderedDays,
      hiddenDays: input.planner.hiddenDays,
      blocks: input.planner.blocks,
    },
    reportContext: input.report || null,
    targetNextWeek: {
      weeksPassed: input.constraints.nextWeeksPassed || null,
      timeframe: input.constraints.nextTimeframe || null,
    },
    ...counselorNotesFields,
    counselorInstruction: input.instruction || (
      hasCounselorNotes
        ? 'برنامه را به شکل حرفه‌ای، متوازن و منطبق با سبک همین مشاور یک هفته جلو ببر؛ از «یادداشت خصوصی مشاور» (counselorPrivateNotes) تنها نکات فعال و مستقیمِ مرتبط با برنامه‌ریزی درسی هفته بعد را لحاظ کن و موارد نامرتبط، اداری، شخصی یا قدیمی را کاملاً نادیده بگیر.'
        : 'برنامه را به شکل حرفه‌ای، متوازن و منطبق با سبک همین مشاور یک هفته جلو ببر.'
    ),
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
}: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  schema: Record<string, unknown>;
  useJsonSchema: boolean;
  reasoningEffort: string | null;
}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const bodyPayload: Record<string, unknown> = {
      model,
      temperature: 0.35,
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

    if (reasoningEffort) {
      bodyPayload.reasoning_effort = reasoningEffort;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });

    const text = await res.text();
    let parsedErr = '';
    try {
      const errJson = JSON.parse(text);
      parsedErr = errJson?.error?.message || errJson?.message || '';
    } catch {
      parsedErr = text.slice(0, 260);
    }

    if (!res.ok) {
      return {
        ok: false as const,
        status: res.status,
        errorMessage: parsedErr || `Upstream HTTP ${res.status}`,
      };
    }

    const data = JSON.parse(text);
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return {
        ok: false as const,
        status: 502,
        errorMessage: 'مدل هوش مصنوعی پاسخ متنی خالی برگرداند.',
      };
    }

    const parsedPlan = parseJsonLoose(content);
    return {
      ok: true as const,
      data: parsedPlan,
      model: typeof data?.model === 'string' && data.model ? data.model : model,
    };
  } finally {
    clearTimeout(timeoutId);
  }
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
      .select('id, role')
      .eq('id', userRes.user.id)
      .maybeSingle();

    if (!callerProfile || callerProfile.role !== 'admin') {
      return jsonResp({ error: 'این قابلیت آزمایشی فعلاً فقط برای مدیر سامانه فعال است.' }, 403);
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

    const currentWeekAnalysis = analyzeCurrentWeek(input.planner);
    const systemPrompt = isReportOnly
      ? buildReportOnlySystemPrompt(Boolean(input.counselorPrivateNotes))
      : buildSystemPrompt(input);
    const userPrompt = JSON.stringify(buildUserPromptPayload(input, currentWeekAnalysis));

    const schema = isReportOnly
      ? buildReportOnlySchema()
      : buildResponseSchema(input.constraints.advanceReportProgress);
    let lastStatus = 502;
    let lastError = 'سرویس هوش مصنوعی پاسخ نداد.';

    for (const model of modelsList) {
      let useJsonSchema = true;
      let effort: string | null = configuredEffort;
      let attempt = await callOpenAiCompatibleModel({
        baseUrl,
        apiKey,
        model,
        systemPrompt,
        userPrompt,
        schema,
        useJsonSchema,
        reasoningEffort: effort,
      });

      // Retry gracefully if provider/model rejects reasoning_effort or strict json_schema with HTTP 400
      if (!attempt.ok && attempt.status === 400 && effort && /reasoning|thinking|effort|unsupported|invalid/i.test(attempt.errorMessage)) {
        effort = null;
        attempt = await callOpenAiCompatibleModel({
          baseUrl,
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          schema,
          useJsonSchema,
          reasoningEffort: null,
        });
      }

      if (!attempt.ok && attempt.status === 400 && useJsonSchema && /schema|response_format|additionalProperties/i.test(attempt.errorMessage)) {
        useJsonSchema = false;
        attempt = await callOpenAiCompatibleModel({
          baseUrl,
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          schema,
          useJsonSchema: false,
          reasoningEffort: effort,
        });
      }

      if (attempt.ok) {
        const rawSummary = Array.isArray(attempt.data.summary) ? attempt.data.summary : [];
        const rawReportUpdates = (attempt.data.reportUpdates && typeof attempt.data.reportUpdates === 'object')
          ? (attempt.data.reportUpdates as Record<string, unknown>)
          : null;

        if (isReportOnly) {
          if (!rawReportUpdates) {
            lastStatus = 502;
            lastError = 'پاسخ هوش مصنوعی فاقد اطلاعات صفحه ۴ بود.';
            continue;
          }
          return jsonResp({
            reportOnly: true,
            blocks: [],
            planBlueprint: [],
            summary: rawSummary,
            reportUpdates: rawReportUpdates,
            model: attempt.model,
          });
        }

        const resolved = resolveAiSettingsAndBlocks(attempt.data, input);
        const rawBlueprint = Array.isArray(attempt.data.planBlueprint) ? attempt.data.planBlueprint : [];

        if (resolved.blocks.length === 0) {
          lastStatus = 502;
          lastError = 'پاسخ هوش مصنوعی فاقد جدول برنامه بود.';
          continue;
        }
        return jsonResp({
          reportOnly: false,
          plannerSettings: resolved.plannerSettings,
          planBlueprint: rawBlueprint,
          blocks: resolved.blocks,
          summary: rawSummary,
          reportUpdates: input.constraints.advanceReportProgress ? rawReportUpdates : null,
          model: attempt.model,
        });
      }

      lastStatus = attempt.status;
      lastError = attempt.errorMessage;
      // Only try next fallback model on rate limits, overload, or unavailable model IDs
      if (![404, 429, 500, 502, 503, 504].includes(attempt.status)) {
        break;
      }
    }

    if (lastStatus === 429) {
      return jsonResp(
        { error: 'سهمیه موقت هوش مصنوعی تکمیل شده است؛ چند لحظه بعد دوباره تلاش کنید.' },
        429,
      );
    }
    if (lastStatus === 401 || lastStatus === 403) {
      return jsonResp(
        { error: 'کلید API هوش مصنوعی نامعتبر است یا دسترسی به مدل انتخابی ندارد.' },
        502,
      );
    }

    return jsonResp(
      { error: `خطا در تولید برنامه از سرویس هوش مصنوعی: ${lastError}` },
      lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502,
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (isAbort) {
      return jsonResp({ error: 'زمان پاسخ‌دهی هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.' }, 504);
    }
    const msg = err instanceof Error ? err.message : 'خطای سرور';
    return jsonResp({ error: msg }, 500);
  }
});
