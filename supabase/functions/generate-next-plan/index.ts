import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  type HumanitiesCounselorKey,
  type HumanitiesQualityWarning,
  type HumanitiesWeekInsights,
  analyzeHumanitiesCurrentWeek,
  buildHumanitiesPlanSystemPrompt,
  buildHumanitiesRefineSystemPrompt,
  buildHumanitiesRepairInstruction,
  detectEffectiveHumanitiesCounselorStyle,
  isHumanitiesInput,
  resolveHumanitiesCounselorKey,
  selectHumanitiesExemplar,
  validateHumanitiesPlanDraft,
} from './humanities-expert.ts';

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
const HUMANITIES_REPAIR_MIN_BUDGET_MS = 24000;
const HUMANITIES_REPAIR_TIMEOUT_MS = 28000;
const MAX_STREAMED_CONTENT_CHARS = 80000;
const CLIENT_HEARTBEAT_INTERVAL_MS = 4500;
const RETRYABLE_UPSTREAM_STATUSES = new Set([404, 408, 429, 500, 502, 503, 504, 520, 522, 524]);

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

const NON_GRADE_NUM_PREFIXES = new Set([
  'درس', 'دروس', 'فصل', 'فصول', 'گفتار', 'جلسه', 'جلسات', 'ج', 'بخش',
  'صفحه', 'صفحات', 'ص', 'پارت', 'شماره', 'تست', 'سوال', 'سؤال', 'مبحث',
  'تا', 'الی', 'از', 'قسمت', 'اپیزود', 'نکته', 'تمرین', 'مثال', 'بیت',
]);

const NON_GRADE_NUM_SUFFIXES = new Set([
  'تست', 'تستی', 'تستها', 'تستهای', 'سوال', 'سؤال', 'سوالات', 'سؤالات',
  'صفحه', 'صفحات', 'ص', 'دقیقه', 'دق', 'ساعت', 'ساعته', 'پارت', 'تا',
  'درصد', '%', '٪', 'بیت', 'ابیات', 'لغت', 'لغات', 'نکته', 'نکات',
  'مورد', 'عدد', 'تمرین', 'مثال', 'بار', 'مرتبه', 'دور',
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'ابان', 'آبان', 'اذر', 'آذر', 'دی', 'بهمن', 'اسفند',
]);

const SINGLE_GRADE_HUMANITIES_FAMILIES = new Set([
  'mantegh', 'eghtesad', 'ravanshenasi', 'salamat', 'hoosh', 'maharat',
]);

const HUMANITIES_NON_CORE_GENERAL_FAMILIES = new Set([
  'farsi', 'zaban', 'dini', 'salamat',
]);

const VIDEO_SOURCE_STOPWORDS = new Set([
  'استاد', 'اقای', 'آقای', 'خانم', 'دکتر', 'مهندس', 'کلاس', 'دوره', 'موسسه',
  'انلاین', 'آنلاین', 'افلاین', 'آفلاین', 'ویدیو', 'ویدئو', 'فیلم', 'سالیانه',
  'نکته', 'تست', 'جامع', 'پایه', 'تاملند', 'کلاسینو', 'ماز', 'الا', 'آلا',
  'حرف', 'اخر', 'آخر', 'رایگان', 'اپارت', 'آپارات', 'یوتیوب', 'پکیج',
]);

const SUBJECT_STEM_STOPWORDS = new Set([
  'درس', 'فصل', 'گفتار', 'جلسه', 'مرور', 'تست', 'کلاس', 'کتاب', 'پایه',
  'دهم', 'یازدهم', 'دوازدهم', 'عمومی', 'اختصاصی', 'تخصصی', 'جامع', 'و', 'در', 'با',
]);

function normalizePersianForAnalysis(text: string): string {
  if (!text) return '';
  return toLatinDigits(text)
    .replace(/[\u064A\u0649\u06CC\u06D0\u06CD]/g, 'ی')
    .replace(/[\u0643\u06AA]/g, 'ک')
    .replace(/[\u0629\u06C0\u06C1\u06C2]/g, 'ه')
    .replace(/[\u0623\u0625\u0671]/g, 'ا')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u200B\u200D\u200E\u200F\uFEFF]/g, '')
    .replace(/[\u200C\u00A0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isMeaningfulReportField(raw: string): boolean {
  const norm = normalizePersianForAnalysis(raw);
  if (!norm) return false;
  if (/^[\s\-–—_./،,]+$/.test(norm)) return false;
  if (/^(?:ندارد|ندارم|خالی|هیچ|شروع\s*نشده|خوانده\s*نشده|مرور\s*نشده|انجام\s*نشده|ثبت\s*نشده|صفر|0)$/.test(norm)) {
    return false;
  }
  return true;
}

function extractGradeHints(normText: string): { grades: number[]; isMultiGrade: boolean } {
  const grades = new Set<number>();
  let isMultiGrade = false;
  if (!normText) return { grades: [], isMultiGrade: false };

  if (/(?:^|[^آ-ی])دهم(?=$|[^آ-ی])/.test(normText)) grades.add(10);
  if (/(?:^|[^آ-ی])یازدهم(?=$|[^آ-ی])/.test(normText)) grades.add(11);
  if (/(?:^|[^آ-ی])دوازدهم(?=$|[^آ-ی])/.test(normText)) grades.add(12);
  if (/(?:^|[^آ-ی])جامع(?=$|[^آ-ی])/.test(normText)) isMultiGrade = true;

  // "پایه" standalone (e.g. "جامعه پایه") refers to 10th + 11th unless followed by an explicit grade or "ای" ("پایه‌ای")
  const payehMatch = normText.match(/(?:^|[^آ-ی])پایه(?:\s+([آ-ی0-9]+))?/);
  if (payehMatch) {
    const after = payehMatch[1] || '';
    if (after !== 'ای' && !/^(?:10|11|12|دهم|یازدهم|دوازدهم|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم)$/.test(after)) {
      grades.add(10);
      grades.add(11);
    }
  }

  const tokens = normText.match(/[آ-یa-z]+|\d+|[%٪]/g) || [];
  let prevWasGrade = false;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === '10' || tok === '11' || tok === '12') {
      const prev = i > 0 ? tokens[i - 1] : '';
      const next = i + 1 < tokens.length ? tokens[i + 1] : '';
      const next2 = i + 2 < tokens.length ? tokens[i + 2] : '';
      const isContinuationGrade = prev === 'و' && prevWasGrade;
      const blockedByPrefix = Boolean(prev && NON_GRADE_NUM_PREFIXES.has(prev)) && !isContinuationGrade;
      const blockedBySuffix = Boolean(next && NON_GRADE_NUM_SUFFIXES.has(next)) ||
        ((next === 'درس' || next === 'فصل' || next === 'جلسه') && !/^\d+$/.test(next2));
      if (!blockedByPrefix && !blockedBySuffix) {
        grades.add(parseInt(tok, 10));
        prevWasGrade = true;
        continue;
      }
    }
    if (tok !== 'و') {
      prevWasGrade = tok === 'دهم' || tok === 'یازدهم' || tok === 'دوازدهم';
    }
  }

  return { grades: Array.from(grades), isMultiGrade };
}

function matchHumanitiesSubjectFamilies(normText: string): Set<string> {
  const families = new Set<string>();
  if (!normText) return families;

  // Strip multi-word compounds first to prevent cross-subject collisions (e.g. تاریخ ادبیات vs تاریخ)
  let s = ` ${normText} `;
  const consume = (re: RegExp, ...matched: string[]) => {
    if (re.test(s)) {
      for (const m of matched) {
        if (m) families.add(m);
      }
      s = s.replace(re, ' ');
    }
  };

  consume(/(^|[^آ-ی])تاریخ\s+ادبیات\s+فارسی(?=$|[^آ-ی])/g, 'farsi');
  consume(/(^|[^آ-ی])تاریخ\s+ادبیات(?=$|[^آ-ی])/g, 'fonoun');
  consume(/(^|[^آ-ی])علوم\s*(?:و\s*)?فنون(?:\s+ادبی)?(?=$|[^آ-ی])/g, 'fonoun');
  consume(/(^|[^آ-ی])علوم\s+انسانی(?=$|[^آ-ی])/g);
  consume(/(^|[^آ-ی])ادبیات\s+(?:اختصاصی|تخصصی|انسانی)(?=$|[^آ-ی])/g, 'fonoun');
  consume(/(^|[^آ-ی])ادبیات\s+فارسی(?=$|[^آ-ی])/g, 'farsi');
  consume(/(^|[^آ-ی])فارسی\s*(?:و\s*)?ادبیات(?=$|[^آ-ی])/g, 'farsi');
  consume(/(^|[^آ-ی])ریاضی\s*(?:و\s*)?[آا]مار(?=$|[^آ-ی])/g, 'riyazi');
  consume(/(^|[^آ-ی])دین\s*(?:و\s*)?زندگی(?=$|[^آ-ی])/g, 'dini');
  consume(/(^|[^آ-ی])سلامت\s*(?:و\s*)?بهداشت(?=$|[^آ-ی])/g, 'salamat');
  consume(/(^|[^آ-ی])جامعه\s*شناسی(?=$|[^آ-ی])/g, 'jameeh');
  consume(/(^|[^آ-ی])روان\s*شناسی(?=$|[^آ-ی])/g, 'ravanshenasi');
  consume(/(^|[^آ-ی])زبان\s+انگلیسی(?=$|[^آ-ی])/g, 'zaban');
  consume(/(^|[^آ-ی])استعداد\s+معلمی(?=$|[^آ-ی])/g, 'hoosh');
  consume(/(^|[^آ-ی])(?:مهارت\s+معلمی|تعلیم\s*و\s*تربیت)(?=$|[^آ-ی])/g, 'maharat');

  const singleRules: Array<[RegExp, string[]]> = [
    [/(^|[^آ-ی])(?:ریاضیات|ریاضی|[آا]مار|احتمال)(?=$|[^آ-ی])/, ['riyazi']],
    [/(^|[^آ-ی])فنون(?=$|[^آ-ی])/, ['fonoun']],
    [/(^|[^آ-ی])(?:عربی|عرب)(?=$|[^آ-ی])/, ['arabi']],
    [/(^|[^آ-ی])جامعه(?=$|[^آ-ی])/, ['jameeh']],
    [/(^|[^آ-ی])تاریخ(?=$|[^آ-ی])/, ['tarikh']],
    [/(^|[^آ-ی])(?:جغرافیا|جغرافی)(?=$|[^آ-ی])/, ['joghrafa']],
    [/(^|[^آ-ی])منطق(?=$|[^آ-ی])/, ['mantegh']],
    [/(^|[^آ-ی])اقتصاد(?=$|[^آ-ی])/, ['eghtesad']],
    [/(^|[^آ-ی])فلسفه(?=$|[^آ-ی])/, ['falsafeh']],
    [/(^|[^آ-ی])روانشناسی(?=$|[^آ-ی])/, ['ravanshenasi']],
    [/(^|[^آ-ی])(?:زبان|انگلیسی)(?=$|[^آ-ی])/, ['zaban']],
    [/(^|[^آ-ی])(?:فارسی|ادبیات)(?=$|[^آ-ی])/, ['farsi']],
    [/(^|[^آ-ی])دینی(?=$|[^آ-ی])/, ['dini']],
    [/(^|[^آ-ی])(?:سلامت|بهداشت)(?=$|[^آ-ی])/, ['salamat']],
    [/(^|[^آ-ی])(?:مهارت|قرائتی)(?=$|[^آ-ی])/, ['maharat']],
    [/(^|[^آ-ی])هوش(?=$|[^آ-ی])/, ['hoosh']],
  ];

  for (const [re, fams] of singleRules) {
    if (re.test(s)) {
      for (const f of fams) families.add(f);
    }
  }

  if (/(^|[^آ-ی])(?:عروض|قافیه|[آا]رایه(?:\s*ها)?|سبک\s*شناسی|سماعی|قرابت|اختیار\s*زبانی)(?=$|[^آ-ی])/.test(s)) {
    families.add('fonoun');
  }

  return families;
}

function getProgressItemDescriptor(item: ReportSubjectInput): {
  family: string;
  gradeNum: number | null;
  isSingleGrade: boolean;
} {
  const family = item.subjectId.replace(/(?:10|11|12)$/, '');
  let gradeNum: number | null = null;
  if (item.gradeKey === 'grade10') gradeNum = 10;
  else if (item.gradeKey === 'grade11') gradeNum = 11;
  else if (item.gradeKey === 'grade12') gradeNum = 12;
  else {
    const idGrade = item.subjectId.match(/(10|11|12)$/);
    if (idGrade) gradeNum = parseInt(idGrade[1], 10);
  }
  return {
    family,
    gradeNum,
    isSingleGrade: SINGLE_GRADE_HUMANITIES_FAMILIES.has(family),
  };
}

interface UnitTag {
  kind: 'session' | 'lesson' | 'chapter' | 'section' | 'generic';
  num: number;
}

function extractUnitTagsFromCell(normText: string): UnitTag[] {
  const tags: UnitTag[] = [];
  const seen = new Set<string>();
  if (!normText) return tags;

  const pushTag = (kind: UnitTag['kind'], num: number) => {
    if (!Number.isFinite(num) || num < 1 || num > 40) return;
    const key = `${kind}:${num}`;
    if (seen.has(key)) return;
    seen.add(key);
    tags.push({ kind, num });
  };

  const re = /(?:^|[^آ-ی])(جلسه|جلسات|ج|درس|دروس|فصل|فصول|گفتار|بخش|مرور)\s*[:.]?\s*(\d{1,2}(?:\s*(?:و|تا|-|–|—|،|,)\s*\d{1,2})*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normText)) !== null) {
    const kw = m[1];
    let kind: UnitTag['kind'] = 'generic';
    if (kw === 'جلسه' || kw === 'جلسات' || kw === 'ج') kind = 'session';
    else if (kw === 'درس' || kw === 'دروس') kind = 'lesson';
    else if (kw === 'فصل' || kw === 'فصول') kind = 'chapter';
    else if (kw === 'گفتار' || kw === 'بخش') kind = 'section';
    const nums = m[2].match(/\d{1,2}/g) || [];
    for (const numStr of nums) {
      pushTag(kind, parseInt(numStr, 10));
    }
  }
  return tags;
}

function unitTagsOverlap(newTags: UnitTag[], reviewTags: UnitTag[]): boolean {
  for (const nt of newTags) {
    for (const rt of reviewTags) {
      if (nt.num !== rt.num) continue;
      if (nt.kind === rt.kind || nt.kind === 'generic' || rt.kind === 'generic') {
        return true;
      }
    }
  }
  return false;
}

function classifyPlannerCellKind(topic: string, tests: string): {
  isReview: boolean;
  isExam: boolean;
  isNewLearning: boolean;
  unitTags: UnitTag[];
} {
  const normTopic = normalizePersianForAnalysis(topic);
  const normTests = normalizePersianForAnalysis(tests);
  const combined = `${normTopic} ${normTests}`.trim();
  const unitTags = extractUnitTagsFromCell(combined);

  const isExam = /(?:^|[^آ-ی])(?:[آا]زمون(?:ک)?|کوییز|کوئیز|شبیه\s*ساز|تحلیل\s*[آا]زمون)(?=$|[^آ-ی])/.test(combined);

  const hasReviewCue =
    /(?:^|[^آ-ی])(?:مرور|تورق|جمع\s*بندی|تثبیت|بازخوانی|جبرانی|جبران|رفع\s*اشکال|نشان\s*دار|مارک\s*دار|غلط\s*ها|تست\s*(?:مروری|زمان\s*دار|سنجشی|تثبیتی)|زمان\s*دار|سنجشی)(?=$|[^آ-ی])/.test(combined);

  // Only unambiguous dual-purpose cues (e.g. "مرور ج۱ + آموزش فصل ۲" or "تست آموزشی") override a review cell as also containing new learning
  const hasStrongNewOverride =
    /(?:^|[^آ-ی])(?:تست\s*(?:[آا]موزشی|[آا](?=$|[^آ-ی]))|[آا]موزش\s*(?:درس|فصل|گفتار|مبحث|جلسه|جدید)|پیش\s*خوانی)(?=$|[^آ-ی])/.test(combined);

  const hasStandardNewCue =
    hasStrongNewOverride ||
    /(?:^|[^آ-ی])(?:یادگیری|کلاس|فیلم|ویدیو|ویدئو|درسنامه|کتاب\s*درسی|مطالعه|خواندن|خوندن|تکمیل)(?=$|[^آ-ی])/.test(combined) ||
    /(?:^|[^آ-ی])(?:جلسه\s*\d+|ج\s*\d+|درس\s*\d+|فصل\s*\d+|گفتار\s*\d+|بخش\s*\d+|مبحث)(?=$|[^0-9آ-ی])/.test(combined);

  const isPureDrillTopic = /^(?:تست|لغت|لغات|قرابت|املا|روتین)(?:\s|$)/.test(normTopic) &&
    !hasStrongNewOverride &&
    !/(?:^|[^آ-ی])(?:جلسه|کلاس|فیلم|ویدیو|ویدئو|درس|فصل|گفتار)\s*\d*/.test(combined);

  const isReview = hasReviewCue;
  const isNewLearning = !isExam && !isPureDrillTopic && (
    hasReviewCue
      ? hasStrongNewOverride
      : (hasStandardNewCue || (Boolean(normTopic) && Boolean(normTests)))
  );

  return { isReview, isExam, isNewLearning, unitTags };
}

function extractMeaningfulTokens(normText: string, stopwords: Set<string>): string[] {
  const words = normText.match(/[آ-یa-z]{3,}/g) || [];
  return Array.from(new Set(words.filter((w) => !stopwords.has(w))));
}

function isEnabledReportGrade(gradeKey: string, report: SanitizedReportInput): boolean {
  const s = report.settings;
  if (gradeKey === 'grade10') return s?.showGrade10 !== false;
  if (gradeKey === 'grade11') return s?.showGrade11 !== false;
  if (gradeKey === 'grade12') return s?.showGrade12 !== false;
  if (gradeKey === 'farhangian') {
    if (s && typeof s.showFarhangian === 'boolean') return s.showFarhangian;
    return report.progress.some(
      (p) => p.gradeKey === 'farhangian' && (isMeaningfulReportField(p.status) || isMeaningfulReportField(p.r1) || isMeaningfulReportField(p.r2) || isMeaningfulReportField(p.r3)),
    );
  }
  return true;
}

function isHumanitiesCoreSubject(gradeKey: string, family: string): boolean {
  if (gradeKey === 'farhangian') return true;
  return !HUMANITIES_NON_CORE_GENERAL_FAMILIES.has(family);
}

interface LateWeekNewTopicSignal {
  dayKey: string;
  dayLabel: string;
  subject: string;
  entry: string;
  daysBeforeNextWeek: number;
}

interface NeglectedSubjectSignal {
  subject: string;
  gradeKey?: string;
  subjectId?: string;
  source?: string;
  lastStatus?: string;
  reason: 'video_class' | 'in_progress' | 'unstarted_core';
}

interface UnreviewedSubjectSignal {
  gradeKey: string;
  subjectId: string;
  subject: string;
  status: string;
}

interface IndexedStudyCell {
  dayKey: string;
  dayLabel: string;
  calendarIndex: number;
  rowIndex: number;
  topic: string;
  tests: string;
  bucket: string;
  normalizedText: string;
  families: Set<string>;
  grades: number[];
  isMultiGrade: boolean;
  isReview: boolean;
  isExam: boolean;
  isNewLearning: boolean;
  isPairedContinuation: boolean;
  unitTags: UnitTag[];
}

function analyzeCurrentWeek(
  planner: {
    rowCount: number;
    hasNightRoutine: boolean;
    orderedDays: OrderedDayInput[];
    hiddenDays: string[];
    blocks: Array<Record<string, PlanCell>>;
  },
  options: {
    preserveRestParts?: boolean;
    report?: SanitizedReportInput;
    includePlanningSignals?: boolean;
  } = {},
) {
  const keepRestMarkers = options.preserveRestParts !== false;
  const includePlanningSignals = Boolean(options.includePlanningSignals);
  const report = options.report;
  const hiddenSet = new Set(planner.hiddenDays);
  const studyRows = planner.hasNightRoutine ? planner.rowCount - 1 : planner.rowCount;
  const subjectTrails = new Map<string, { parts: number; lastTopic: string; pairedDays: string[] }>();
  const pairedSessions: string[] = [];
  const dailyLoad: Array<Record<string, unknown>> = [];
  const indexedCells: IndexedStudyCell[] = [];
  const activeStudyDays: Array<{ dayKey: string; label: string; calendarIndex: number }> = [];

  let totalFilledStudyParts = 0;
  let totalRestParts = 0;
  let totalTests = 0;
  let totalEduTests = 0;
  let totalReviewTests = 0;
  let testTaggedParts = 0;

  for (let dayIdx = 0; dayIdx < planner.orderedDays.length; dayIdx++) {
    const day = planner.orderedDays[dayIdx];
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
      const trail = subjectTrails.get(bucket) || { parts: 0, lastTopic: '', pairedDays: [] };
      trail.parts += 1;
      trail.lastTopic = `${day.label} پ${r + 1}: ${topic}${tests ? ` — ${tests}` : ''}`;
      subjectTrails.set(bucket, trail);

      const testStats = extractTestNumbers(`${topic} ${tests}`);
      if (testStats.total > 0) {
        totalTests += testStats.total;
        totalEduTests += testStats.educational;
        totalReviewTests += testStats.review;
        testTaggedParts += 1;
      }

      // Detect paired consecutive blocks (e.g., "ادامه جلسه X" or same subject consecutive class parts)
      let isPairedContinuation = false;
      if (r > 0) {
        const prev = planner.blocks[r - 1]?.[day.key];
        if (prev && prev.rest !== true && prev.topic) {
          const prevBucket = normalizeSubjectBucket(prev.topic);
          const isContinuationText = /ادامه|بخش\s*[2۲]|پارت\s*[2۲]/.test(`${topic} ${tests}`);
          if (isContinuationText || (prevBucket && prevBucket === bucket && /جلسه|کلاس|فیلم|ویدیو|ویدئو/.test(`${prev.topic} ${prev.tests} ${topic} ${tests}`))) {
            isPairedContinuation = true;
            pairedSessions.push(`${day.label} پ${r}+پ${r + 1}: ${prev.topic} (${prev.tests || '-'}) ← ${topic} (${tests || '-'})`);
            const ownerTrail = subjectTrails.get(prevBucket || bucket);
            if (ownerTrail && !ownerTrail.pairedDays.includes(day.label)) {
              ownerTrail.pairedDays.push(day.label);
            }
          }
        }
      }

      if (includePlanningSignals) {
        const normCombined = normalizePersianForAnalysis(`${topic} ${tests}`);
        const kind = classifyPlannerCellKind(topic, tests);
        const gradeHints = extractGradeHints(normCombined);
        indexedCells.push({
          dayKey: day.key,
          dayLabel: day.label,
          calendarIndex: dayIdx,
          rowIndex: r,
          topic,
          tests,
          bucket,
          normalizedText: normCombined,
          families: matchHumanitiesSubjectFamilies(normCombined),
          grades: gradeHints.grades,
          isMultiGrade: gradeHints.isMultiGrade,
          isReview: kind.isReview,
          isExam: kind.isExam,
          isNewLearning: kind.isNewLearning,
          isPairedContinuation,
          unitTags: kind.unitTags,
        });
      }
    }

    if (studyParts > 0) {
      activeStudyDays.push({ dayKey: day.key, label: day.label, calendarIndex: dayIdx });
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
  }

  const subjects = Array.from(subjectTrails.entries())
    .sort((a, b) => b[1].parts - a[1].parts)
    .slice(0, 24)
    .map(([subject, info]) => ({
      subject,
      weeklyParts: info.parts,
      lastTopic: info.lastTopic,
      ...(info.pairedDays.length > 0 ? { pairedDays: info.pairedDays } : {}),
    }));

  const activeDaysCount = keepRestMarkers
    ? Math.max(0, planner.orderedDays.length - hiddenSet.size)
    : planner.orderedDays.length;
  const totalTargetStudyParts = keepRestMarkers
    ? Math.max(0, activeDaysCount * studyRows - totalRestParts)
    : activeDaysCount * studyRows;

  // Cross-week spaced repetition & Page 2 <-> Page 4 gap signals (next-week planning mode only)
  const lateWeekNewTopics: LateWeekNewTopicSignal[] = [];
  const neglectedSubjects: NeglectedSubjectSignal[] = [];
  const unreviewedSubjects: UnreviewedSubjectSignal[] = [];

  if (includePlanningSignals && indexedCells.length > 0) {
    // 1. Late-week new topics (last 2 active study days within 3 calendar days of next week's start)
    const maxCalendarDist = Math.min(3, planner.orderedDays.length);
    const lateDays = activeStudyDays
      .filter((d) => (planner.orderedDays.length - d.calendarIndex) <= maxCalendarDist)
      .slice(-2);
    const lateDayIndexSet = new Set(lateDays.map((d) => d.calendarIndex));
    const seenLateKeys = new Set<string>();

    const cellsShareSubject = (a: IndexedStudyCell, b: IndexedStudyCell): boolean => {
      let sharedFamily = false;
      for (const f of a.families) {
        if (b.families.has(f)) {
          sharedFamily = true;
          break;
        }
      }
      if (sharedFamily) {
        if (a.grades.length > 0 && b.grades.length > 0 && !a.isMultiGrade && !b.isMultiGrade) {
          return a.grades.some((g) => b.grades.includes(g));
        }
        return true;
      }
      return Boolean(a.bucket && a.bucket === b.bucket);
    };

    for (const cell of indexedCells) {
      if (!lateDayIndexSet.has(cell.calendarIndex)) continue;
      if (!cell.isNewLearning || cell.isPairedContinuation) continue;

      // Exclude topics already reviewed on a subsequent active day in the same week
      const reviewedLaterSameWeek = indexedCells.some((later) => {
        if (later.calendarIndex <= cell.calendarIndex) return false;
        if (!later.isReview) return false;
        if (!cellsShareSubject(cell, later)) return false;
        if (cell.unitTags.length > 0 && later.unitTags.length > 0) {
          return unitTagsOverlap(cell.unitTags, later.unitTags);
        }
        return true;
      });
      if (reviewedLaterSameWeek) continue;

      const unitKey = cell.unitTags.map((t) => `${t.kind}:${t.num}`).join(',');
      const dedupeKey = `${cell.dayKey}|${cell.bucket}|${unitKey || cell.topic}`;
      if (seenLateKeys.has(dedupeKey)) continue;
      seenLateKeys.add(dedupeKey);

      lateWeekNewTopics.push({
        dayKey: cell.dayKey,
        dayLabel: cell.dayLabel,
        subject: cell.bucket,
        entry: cell.tests ? `${cell.topic} — ${cell.tests}` : cell.topic,
        daysBeforeNextWeek: planner.orderedDays.length - cell.calendarIndex,
      });
      if (lateWeekNewTopics.length >= 10) break;
    }
  }

  if (includePlanningSignals && report) {
    const matchProgressItemInPlanner = (item: ReportSubjectInput) => {
      const desc = getProgressItemDescriptor(item);
      const normSubjectName = normalizePersianForAnalysis(item.subject);
      const nameFamilies = matchHumanitiesSubjectFamilies(normSubjectName);
      if (desc.family) nameFamilies.add(desc.family);
      const fallbackStems = nameFamilies.size === 0
        ? extractMeaningfulTokens(normSubjectName, SUBJECT_STEM_STOPWORDS)
        : [];

      let totalParts = 0;
      let reviewParts = 0;
      let explicitGradeParts = 0;

      for (const cell of indexedCells) {
        let subjMatched = false;
        for (const f of nameFamilies) {
          if (cell.families.has(f)) {
            subjMatched = true;
            break;
          }
        }
        if (!subjMatched && fallbackStems.length > 0) {
          subjMatched = fallbackStems.some((stem) => cell.normalizedText.includes(stem));
        }
        if (!subjMatched) continue;

        let gradeCompatible = true;
        let explicitMatch = false;
        if (desc.gradeNum !== null && !desc.isSingleGrade) {
          if (cell.grades.length > 0 && !cell.isMultiGrade) {
            gradeCompatible = cell.grades.includes(desc.gradeNum);
            explicitMatch = gradeCompatible;
          }
        } else {
          explicitMatch = true;
        }
        if (!gradeCompatible) continue;

        totalParts++;
        if (cell.isReview) reviewParts++;
        if (explicitMatch) explicitGradeParts++;
      }

      return { totalParts, reviewParts, explicitGradeParts, desc };
    };

    // 2a. Active video classes with 0 parts last week (only meaningful when last week had scheduled study parts)
    const hasPriorWeekSchedule = totalFilledStudyParts > 0;
    const activeVideoClasses = (!hasPriorWeekSchedule || report.settings?.showVideoClasses === false)
      ? []
      : report.videoClasses.filter(
          (vc) => isMeaningfulReportField(vc.subject) && (isMeaningfulReportField(vc.progress) || isMeaningfulReportField(vc.source)),
        );

    const videoMeta = activeVideoClasses.map((vc) => {
      const normSubj = normalizePersianForAnalysis(vc.subject);
      const normSrc = normalizePersianForAnalysis(vc.source);
      return {
        vc,
        families: matchHumanitiesSubjectFamilies(normSubj),
        grades: extractGradeHints(`${normSubj} ${normSrc}`),
        subjectStems: extractMeaningfulTokens(normSubj, SUBJECT_STEM_STOPWORDS),
        sourceTokens: extractMeaningfulTokens(normSrc, VIDEO_SOURCE_STOPWORDS),
      };
    });

    const neglectedVideoEntries: NeglectedSubjectSignal[] = [];
    for (let i = 0; i < videoMeta.length; i++) {
      const vm = videoMeta[i];
      const siblings = videoMeta.filter((other, idx) => (
        idx !== i && Array.from(vm.families).some((f) => other.families.has(f))
      ));
      const siblingSourceTokens = siblings.flatMap((s) => s.sourceTokens);

      const matched = indexedCells.some((cell) => {
        const subjMatch = vm.families.size > 0
          ? Array.from(vm.families).some((f) => cell.families.has(f))
          : (vm.subjectStems.length > 0 && vm.subjectStems.some((st) => cell.normalizedText.includes(st)));
        if (!subjMatch) return false;
        if (vm.grades.grades.length > 0 && cell.grades.length > 0 && !cell.isMultiGrade) {
          if (!vm.grades.grades.some((g) => cell.grades.includes(g))) return false;
        }
        if (siblings.length > 0 && vm.sourceTokens.length > 0) {
          const matchesOwnSource = vm.sourceTokens.some((tok) => cell.normalizedText.includes(tok));
          const matchesSiblingSource = siblingSourceTokens.some((tok) => cell.normalizedText.includes(tok));
          if (matchesSiblingSource && !matchesOwnSource) return false;
        }
        return true;
      });

      if (!matched) {
        neglectedVideoEntries.push({
          subject: vm.vc.subject,
          ...(vm.vc.source ? { source: vm.vc.source } : {}),
          ...(vm.vc.progress ? { lastStatus: vm.vc.progress } : {}),
          reason: 'video_class',
        });
      }
    }

    // 2b. Enabled Page 4 progress subjects: neglected (0 parts) & unreviewed (status filled, r1 empty, not reviewed this week)
    const enabledProgress = report.progress.filter((item) => isEnabledReportGrade(item.gradeKey, report));
    const gradeStats = new Map<string, { filledProgressCount: number; explicitPlannerSubjects: number }>();
    const evaluatedProgress = enabledProgress.map((item) => {
      const hasStatus = isMeaningfulReportField(item.status);
      const hasR1 = isMeaningfulReportField(item.r1);
      const hasAnyReview = hasR1 || isMeaningfulReportField(item.r2) || isMeaningfulReportField(item.r3);
      const hasAnyProgress = hasStatus || hasAnyReview;
      const match = matchProgressItemInPlanner(item);

      const gs = gradeStats.get(item.gradeKey) || { filledProgressCount: 0, explicitPlannerSubjects: 0 };
      if (hasAnyProgress) gs.filledProgressCount += 1;
      if (match.explicitGradeParts > 0) gs.explicitPlannerSubjects += 1;
      gradeStats.set(item.gradeKey, gs);

      return { item, hasStatus, hasAnyReview, hasAnyProgress, match };
    });

    const hasGradeToggleNarrowing = Boolean(
      report.settings && (
        report.settings.showGrade10 === false ||
        report.settings.showGrade11 === false ||
        report.settings.showGrade12 === false
      ),
    );

    const neglectedInProgress: NeglectedSubjectSignal[] = [];
    const neglectedUnstartedCore: NeglectedSubjectSignal[] = [];
    const unreviewedCandidates: Array<UnreviewedSubjectSignal & { priority: number }> = [];

    for (const ev of evaluatedProgress) {
      const { item, hasStatus, hasAnyReview, hasAnyProgress, match } = ev;
      const gs = gradeStats.get(item.gradeKey) || { filledProgressCount: 0, explicitPlannerSubjects: 0 };

      if (hasStatus && !hasAnyReview && match.reviewParts === 0) {
        const priority = (match.totalParts > 0 ? 2 : 0) + (gs.explicitPlannerSubjects > 0 ? 1 : 0);
        unreviewedCandidates.push({
          gradeKey: item.gradeKey,
          subjectId: item.subjectId,
          subject: item.subject,
          status: item.status,
          priority,
        });
      }

      if (!hasPriorWeekSchedule || match.totalParts > 0) continue;

      if (hasAnyProgress) {
        neglectedInProgress.push({
          gradeKey: item.gradeKey,
          subjectId: item.subjectId,
          subject: item.subject,
          lastStatus: item.status || item.r1 || item.r2 || item.r3,
          reason: 'in_progress',
        });
      } else {
        const isExplicitlyActiveGrade =
          (item.gradeKey === 'farhangian' && report.settings?.showFarhangian === true) ||
          hasGradeToggleNarrowing ||
          (gs.filledProgressCount === 0 && gs.explicitPlannerSubjects >= 2);

        if (isExplicitlyActiveGrade && isHumanitiesCoreSubject(item.gradeKey, match.desc.family)) {
          neglectedUnstartedCore.push({
            gradeKey: item.gradeKey,
            subjectId: item.subjectId,
            subject: item.subject,
            reason: 'unstarted_core',
          });
        }
      }
    }

    unreviewedCandidates
      .sort((a, b) => b.priority - a.priority)
      .slice(0, 10)
      .forEach(({ gradeKey, subjectId, subject, status }) => {
        unreviewedSubjects.push({ gradeKey, subjectId, subject, status });
      });

    // Combine neglected signals prioritizing active video classes and started Page 4 subjects first
    for (const entry of neglectedVideoEntries) {
      if (neglectedSubjects.length >= 12) break;
      neglectedSubjects.push(entry);
    }
    for (const entry of neglectedInProgress) {
      if (neglectedSubjects.length >= 12) break;
      neglectedSubjects.push(entry);
    }
    let addedUnstarted = 0;
    for (const entry of neglectedUnstartedCore) {
      if (neglectedSubjects.length >= 12 || addedUnstarted >= 6) break;
      neglectedSubjects.push(entry);
      addedUnstarted++;
    }
  }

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
    ...(pairedSessions.length > 0 ? { pairedConsecutiveSessions: pairedSessions.slice(0, 12) } : {}),
    dailyLoad,
    ...(includePlanningSignals && lateWeekNewTopics.length > 0 ? { lateWeekNewTopics } : {}),
    ...(includePlanningSignals && neglectedSubjects.length > 0 ? { neglectedSubjects } : {}),
    ...(includePlanningSignals && unreviewedSubjects.length > 0 ? { unreviewedSubjects } : {}),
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

const STATIC_REPORT_ONLY_SYSTEM_PROMPT = [
  'تو یک مشاور ارشد تخصصی رشته «ادبیات و علوم انسانی» در ایران هستی. در این درخواست، فقط باید جدول پیشرفت، منابع، کلاس‌ها و تنظیمات نمایش «صفحه ۴» (reportUpdates) یک دانش‌آموز رشته انسانی را بر اساس برنامه هفته گذشته (completedWeekPlanner) و نکات مشاور تکمیل یا ویرایش کنی و هیچ برنامه هفتگی جدیدی تولید نکنی.',
  '',
  'قوانین قطعی:',
  '1. خروجی فقط یک JSON معتبر شامل "summary" (۲ تا ۳ جمله کوتاه فارسی از تغییرات صفحه ۴) و "reportUpdates" باشد.',
  '2. صفحه ۴ منحصراً ثبت «پیشرفت انجام‌شده در هفته گذشته» (موجود در completedWeekPlanner و completedWeekAnalysis) است. هیچ مبحث فرضی یا آینده‌ای اضافه نکن و هرگز شماره درس غیرواقعی یا حذفی/آزاد (مثل جامعه ۱۰ درس ۱۴، جغرافیا ۱۲ درس ۷ به بعد، یا فارسی ۴/۱۳/۱۵) ثبت نکن.',
  '3. اولویت و پالایش نکات مشاور: counselorInstruction بر همه ارجح است. اگر counselorPrivateNotes (یا counselorHighlightedNotes) ارسال شده، تنها نکات مستقیم و جاری مرتبط با تکمیل/ناتمام ماندن دروس یا تنظیمات صفحه ۴ همین هفته را لحاظ کن و تمام موارد مالی/اداری، تماس با اولیاء، شخصی/خانوادگی یا قدیمی را ۱۰۰٪ نادیده بگیر و هرگز وارد فیلدهای چاپ‌شونده صفحه ۴ نکن.',
  '4. مقادیر قبلی reportContext را حفظ و فقط موارد تازه تکمیل‌شده را به آن‌ها اضافه یا به‌روز کن (مثلاً «درس ۱» ← «درس ۱ و ۲»). برای خالی کردن صریح یک فیلد از clearFields استفاده کن؛ فیلدهای دست‌نخورده را هرگز در clearFields نیاور.',
  '5. ستون‌های progress: status آخرین مبحث مطالعه/کلاس تکمیل‌شده؛ r1/r2/r3 مرور اول تا سوم. فقط از gradeKey (grade10/grade11/grade12/farhangian) و subjectId دقیقاً موجود در reportContext.progress یا reportContext.emptySubjectsByGrade (با قالب "subjectId:نام درس") استفاده کن و فقط موارد تغییریافته را بیاور. دروس پایه‌های غیرفعال (طبق reportContext.settings) را ویرایش نکن مگر اینکه همان پایه را در reportUpdates.settings فعال کنی یا مشاور بخواهد.',
  '6. در books و videoClasses برای هر آیتم action را مشخص کن: "update" (با id دقیق، شامل ویرایش نام/درس/منبع/مباحث/یادداشت/پیشروی یا clearFields)، "add" (بدون id)، یا "delete" (با id؛ در books حداقل یک کتاب حفظ شود).',
  '7. reportUpdates.settings (اختیاری): فقط در صورت نیاز یا درخواست مشاور، showGrade10، showGrade11، showGrade12، showFarhangian یا showVideoClasses را تغییر بده. اگر کلاس ویدیویی جدیدی اضافه کردی و showVideoClasses خاموش بود، آن را true کن.',
  '8. متن‌ها کوتاه، مناسب چاپ A4، با اعداد فارسی (۰-۹) و بدون مارک‌داون یا HTML باشند.',
].join('\n');

function buildReportOnlySystemPrompt(): string {
  return STATIC_REPORT_ONLY_SYSTEM_PROMPT;
}

const STATIC_REPORT_ONLY_REFINE_SYSTEM_PROMPT = [
  'تو یک مشاور ارشد تخصصی رشته «ادبیات و علوم انسانی» در ایران هستی. پیش‌نویس فعلی به‌روزرسانی «صفحه ۴» (currentDraft.reportUpdates) آماده است و مشاور فقط اصلاحات جزئی طبق «refinementInstruction» می‌خواهد.',
  '',
  'قوانین قطعی اصلاح دقیق (Surgical Refinement):',
  '1. خروجی فقط یک JSON معتبر شامل "summary" (۱ تا ۳ جمله کوتاه فارسی از دقیقاً آنچه تغییر کرد) و "reportUpdates" باشد.',
  '2. تمام موارد settings، progress، books و videoClasses در currentDraft.reportUpdates که در refinementInstruction به تغییر یا حذف آن‌ها اشاره نشده را عیناً بدون تغییر حفظ کن.',
  '3. فقط تغییرات درخواستی مشاور — اصلاح متن، خالی کردن فیلد با clearFields، افزودن ("add")، حذف ("delete")، تغییر تنظیمات نمایش جداول در settings، یا صرف‌نظر از به‌روزرسانی یک مورد (حذف از آرایه) — را اعمال کن.',
  '4. برای ویرایش/حذف فقط از gradeKey/subjectId (از reportContext.progress یا reportContext.emptySubjectsByGrade) و idهای موجود در reportContext استفاده کن؛ هیچ مبحث آینده‌ای یا شماره درس غیرواقعی/حذفی ثبت نکن، اعداد فارسی (۰-۹) و بدون مارک‌داون/HTML بنویس و متن محرمانه/اداری از counselorPrivateNotes را وارد صفحه ۴ نکن.',
].join('\n');

function buildReportOnlyRefineSystemPrompt(): string {
  return STATIC_REPORT_ONLY_REFINE_SYSTEM_PROMPT;
}

function buildRefinePatchSchema(includeReportUpdates: boolean) {
  const properties: Record<string, unknown> = {
    summary: {
      type: 'array',
      items: { type: 'string' },
    },
    hiddenDays: {
      type: 'array',
      items: { type: 'string' },
    },
    cellPatches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          dayKey: { type: 'string' },
          partIndex: { type: 'integer' },
          topic: { type: 'string' },
          tests: { type: 'string' },
          rest: { type: 'boolean' },
        },
        required: ['dayKey', 'partIndex', 'topic', 'tests'],
        additionalProperties: false,
      },
    },
    blueprintPatches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['upsert', 'remove'] },
          subject: { type: 'string' },
          lastWeekEnd: { type: 'string' },
          nextWeekGoal: { type: 'string' },
          targetParts: { type: 'integer' },
        },
        required: ['action', 'subject'],
        additionalProperties: false,
      },
    },
  };

  if (includeReportUpdates) {
    properties.reportUpdates = buildReportUpdatesSchema();
  }

  return {
    type: 'object',
    properties,
    required: ['summary', 'cellPatches'],
    additionalProperties: false,
  };
}

function refinementNeedsLayoutChange(instruction: string): boolean {
  const norm = normalizePersianForAnalysis(instruction);
  if (!norm) return false;
  const dayNames = '(?:شنبه|یکشنبه|دوشنبه|سه\\s*شنبه|چهارشنبه|پنج\\s*شنبه|جمعه)';
  return (
    /(?:تعداد\s*روز|روز\s*شروع|شروع\s*(?:برنامه|هفته)?\s*(?:از|به)|تعداد\s*پارت|ردیف\s*(?:اضافه|کم|جدید)|پارت\s*(?:اضافه|کم|بیشتر|کمتر)\s*(?:به\s*همه|برای\s*همه|کن))/.test(norm) ||
    new RegExp(`از\\s*${dayNames}\\s*(?:شروع|تا\\s*${dayNames})`).test(norm) ||
    /(?:^|[^0-9])(?:[2-9]|1[0-4])\s*(?:روزه|روزش|روز\s*(?:بشه|بکن|کن|شود|بچین))/.test(norm) ||
    /(?:^|[^0-9])(?:[3-9]|1[01])\s*(?:پارته|پارتش)/.test(norm) ||
    /(?:برنامه|جدول|هر\s*روز|روزها|بکن|بشه|کن|شود|تبدیل\s*به)\s*(?:رو\s*)?(?:[3-9]|1[01])\s*پارت(?=$|[^آ-ی])/.test(norm) ||
    /(?:دو\s*هفته\s*(?:ای|کن|بشه|بچین|شود)|تبدیل\s*به\s*(?:دو|یک)\s*هفته)/.test(norm) ||
    (/روتین\s*شبانه/.test(norm) && /(?:فعال|غیرفعال|حذف|بردار|اضافه|روشن|خاموش|نذار|بذار|باشه|نباشه)/.test(norm)) ||
    /(?:کل\s*برنامه|از\s*نو|از\s*اول|دوباره\s*بچین|همه\s*روزها\s*رو\s*عوض)/.test(norm)
  );
}

function refinementReferencesPreviousWeek(instruction: string): boolean {
  const norm = normalizePersianForAnalysis(instruction);
  if (!norm) return false;
  return /(?:هفته\s*(?:قبل|گذشته)|برنامه\s*قبل|قبلی|مثل\s*قبل|عین\s*قبل|جا\s*افتاد|برگرد|last\s*week|previous\s*week)/.test(norm);
}

function refinementReferencesReport(instruction: string): boolean {
  const norm = normalizePersianForAnalysis(instruction);
  if (!norm) return false;
  return /(?:صفحه\s*4|صفحه\s*چهار|گزارش|پیشرفت|کتاب|منبع|منابع|کلاس\s*(?:ویدیو|ویدئو|انلاین|آنلاین)|جدول\s*(?:دهم|یازدهم|دوازدهم|فرهنگیان|کلاس|پیشرفت)|پایه\s*(?:دهم|یازدهم|دوازدهم)|فرهنگیان|مرور\s*(?:اول|دوم|سوم|[123])|به\s*روز\s*(?:کن|نکن|شه|نشه)|ثبت\s*(?:کن|نکن|شه|نشه)|r1|r2|r3|report)/.test(norm);
}

function plannerUsesLiteralPipe(planner: {
  orderedDays: OrderedDayInput[];
  hiddenDays: string[];
  blocks: Array<Record<string, PlanCell>>;
}): boolean {
  const hiddenSet = new Set(planner.hiddenDays || []);
  for (const row of planner.blocks || []) {
    if (!row || typeof row !== 'object') continue;
    for (const d of planner.orderedDays || []) {
      if (hiddenSet.has(d.key)) continue;
      const cell = row[d.key];
      if (!cell || cell.rest === true || cell.hidden === true) continue;
      if ((cell.topic && cell.topic.includes('|')) || (cell.tests && cell.tests.includes('|'))) {
        return true;
      }
    }
  }
  return false;
}

function sanitizeAiCellText(
  rawTopic: string,
  rawTests: string,
  topicMax: number,
  testsMax: number,
  allowPipe: boolean,
): { topic: string; tests: string } {
  let topic = rawTopic;
  let tests = rawTests;

  if (!allowPipe && (topic.includes('|') || tests.includes('|'))) {
    // Strip stray leading/trailing pipes (e.g. "امتحان دینی |" or "| ۱۵ تست")
    topic = topic.replace(/^\s*\|+\s*|\s*\|+\s*$/g, '').trim();
    tests = tests.replace(/^\s*\|+\s*|\s*\|+\s*$/g, '').trim();

    // If the model merged "topic | tests" into topic with empty tests, split back cleanly into the two fields
    if (topic.includes('|') && !tests) {
      const pipeIdx = topic.indexOf('|');
      const left = topic.slice(0, pipeIdx).trim();
      const right = topic.slice(pipeIdx + 1).replace(/\s*\|+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
      if (left && right) {
        topic = left;
        tests = right;
      } else {
        topic = left || right;
      }
    }

    if (topic.includes('|')) {
      topic = topic.replace(/\s*\|+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
    }
    if (tests.includes('|')) {
      tests = tests.replace(/\s*\|+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
    }
  }

  return {
    topic: clampText(topic, topicMax),
    tests: clampText(tests, testsMax),
  };
}

function applyRefinePatchToDraft(
  rawData: Record<string, unknown>,
  input: ReturnType<typeof sanitizeIncomingPayload>,
  options: { allowReportUpdates?: boolean } = {},
) {
  const allowReportUpdates = options.allowReportUpdates !== undefined
    ? options.allowReportUpdates
    : refinementReferencesReport(input.refinement?.instruction || '');
  // Seamless fallback if a provider relaxed json_schema and returned full days[]/blocks[]
  if (
    !Array.isArray(rawData.cellPatches) &&
    ((Array.isArray(rawData.days) && rawData.days.length > 0) || (Array.isArray(rawData.blocks) && rawData.blocks.length > 0))
  ) {
    const resolved = resolveAiSettingsAndBlocks(rawData, input);
    const rawBlueprint = Array.isArray(rawData.planBlueprint)
      ? rawData.planBlueprint
      : (input.refinement?.draft.planBlueprint || []);
    const rawReportUpdates = (allowReportUpdates && rawData.reportUpdates && typeof rawData.reportUpdates === 'object')
      ? (rawData.reportUpdates as Record<string, unknown>)
      : (input.refinement?.draft.reportUpdates || null);
    return {
      plannerSettings: resolved.plannerSettings,
      blocks: resolved.blocks,
      planBlueprint: rawBlueprint,
      reportUpdates: rawReportUpdates,
    };
  }

  const draft = input.refinement?.draft;
  const basePs = draft?.plannerSettings || {
    dayCount: input.planner.dayCount,
    rowCount: input.planner.rowCount,
    startDay: input.planner.startDay,
    hasNightRoutine: input.planner.hasNightRoutine,
    hiddenDays: input.planner.hiddenDays,
  };

  const dayCount = Math.max(2, Math.min(14, basePs.dayCount));
  const rowCount = Math.max(3, Math.min(11, basePs.rowCount));
  const startDay = VALID_BASE_DAY_KEYS.has(basePs.startDay) ? basePs.startDay : input.planner.startDay;
  const hasNightRoutine = Boolean(basePs.hasNightRoutine);
  const orderedDays = buildOrderedDays(startDay, dayCount);
  const validKeys = new Set(orderedDays.map((d) => d.key));

  let hiddenDays = Array.from(
    new Set(
      (Array.isArray(rawData.hiddenDays) ? rawData.hiddenDays : basePs.hiddenDays)
        .map((k) => normalizeDayKeyAlias(String(k || '')))
        .filter((k) => validKeys.has(k)),
    ),
  );
  if (hiddenDays.length >= orderedDays.length) {
    hiddenDays = hiddenDays.slice(0, Math.max(0, orderedDays.length - 1));
  }
  const hiddenSet = new Set(hiddenDays);

  const topicMax = input.constraints.topicMaxLength;
  const testsMax = input.constraints.testsMaxLength;

  // Clone draft grid verbatim so untouched cells are guaranteed 100% preserved
  const blocks: Array<Record<string, PlanCell>> = Array.from({ length: rowCount }, () => {
    const row: Record<string, PlanCell> = {};
    for (const d of orderedDays) {
      row[d.key] = { topic: '', tests: '' };
    }
    return row;
  });

  if (Array.isArray(draft?.days)) {
    for (const dayEntry of draft.days) {
      const dk = normalizeDayKeyAlias(dayEntry.dayKey);
      if (!validKeys.has(dk) || hiddenSet.has(dk)) continue;
      for (let r = 0; r < Math.min(rowCount, dayEntry.parts.length); r++) {
        const part = dayEntry.parts[r];
        if (!part) continue;
        blocks[r][dk] = part.rest === true
          ? { topic: '', tests: '', rest: true }
          : { topic: clampText(part.topic, topicMax), tests: clampText(part.tests, testsMax) };
      }
    }
  }

  // Apply surgical cellPatches on top of cloned draft
  const allowPipe = plannerUsesLiteralPipe(input.planner);
  if (Array.isArray(rawData.cellPatches)) {
    for (const entry of rawData.cellPatches) {
      if (!entry || typeof entry !== 'object') continue;
      const patch = entry as Record<string, unknown>;
      const dk = normalizeDayKeyAlias(String(patch.dayKey || ''));
      if (!validKeys.has(dk) || hiddenSet.has(dk)) continue;
      const partIdx = parseInt(toLatinDigits(String(patch.partIndex ?? -1)), 10);
      if (!Number.isFinite(partIdx) || partIdx < 0 || partIdx >= rowCount) continue;

      const cleaned = sanitizeAiCellText(
        clampText(patch.topic, topicMax),
        clampText(patch.tests, testsMax),
        topicMax,
        testsMax,
        allowPipe,
      );
      const isRestLabelOnly = !cleaned.topic || /^(?:پارت\s*)?(?:استراحت|تفریح|وقت\s*آزاد|تایم\s*آزاد)$/i.test(cleaned.topic);
      const isRest = patch.rest === true && isRestLabelOnly && !cleaned.tests;
      blocks[partIdx][dk] = isRest
        ? { topic: '', tests: '', rest: true }
        : { topic: cleaned.topic, tests: cleaned.tests };
    }
  }

  // Merge optional blueprintPatches onto draft.planBlueprint
  const nextBlueprint = Array.isArray(draft?.planBlueprint)
    ? draft.planBlueprint.map((b) => ({ ...b }))
    : [];
  if (Array.isArray(rawData.blueprintPatches)) {
    for (const entry of rawData.blueprintPatches) {
      if (!entry || typeof entry !== 'object') continue;
      const bp = entry as Record<string, unknown>;
      const action = clampText(bp.action, 12).toLowerCase();
      const subj = clampText(bp.subject, 60);
      if (!subj) continue;
      const normSubj = normalizePersianForAnalysis(subj);
      const existingIdx = nextBlueprint.findIndex((b) => normalizePersianForAnalysis(b.subject) === normSubj);
      if (action === 'remove') {
        if (existingIdx !== -1) nextBlueprint.splice(existingIdx, 1);
        continue;
      }
      if (action === 'upsert') {
        const lastWeekEnd = clampText(bp.lastWeekEnd, 120);
        const nextWeekGoal = clampText(bp.nextWeekGoal, 160);
        const hasTargetParts = bp.targetParts !== undefined && bp.targetParts !== null;
        const targetParts = hasTargetParts
          ? Math.max(0, Math.min(50, parseInt(String(bp.targetParts), 10) || 0))
          : undefined;
        if (existingIdx !== -1) {
          if (lastWeekEnd) nextBlueprint[existingIdx].lastWeekEnd = lastWeekEnd;
          if (nextWeekGoal) nextBlueprint[existingIdx].nextWeekGoal = nextWeekGoal;
          if (targetParts !== undefined) nextBlueprint[existingIdx].targetParts = targetParts;
        } else if (nextWeekGoal && nextBlueprint.length < 16) {
          nextBlueprint.push({
            subject: subj,
            lastWeekEnd,
            nextWeekGoal,
            targetParts: targetParts ?? 1,
          });
        }
      }
    }
  }

  const nextReportUpdates = (allowReportUpdates && rawData.reportUpdates && typeof rawData.reportUpdates === 'object')
    ? (rawData.reportUpdates as Record<string, unknown>)
    : (draft?.reportUpdates || null);

  return {
    plannerSettings: {
      dayCount,
      rowCount,
      startDay,
      hasNightRoutine,
      hiddenDays,
    },
    blocks,
    planBlueprint: nextBlueprint,
    reportUpdates: nextReportUpdates,
  };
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

  const allowPipe = plannerUsesLiteralPipe(input.planner);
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
        const cleaned = sanitizeAiCellText(
          clampText(part.topic, topicMax),
          clampText(part.tests, testsMax),
          topicMax,
          testsMax,
          allowPipe,
        );
        const isRestLabelOnly = !cleaned.topic || /^(?:پارت\s*)?(?:استراحت|تفریح|وقت\s*آزاد|تایم\s*آزاد)$/i.test(cleaned.topic);
        const isRest = restPolicy.allowRestInOutput && part.rest === true && isRestLabelOnly && !cleaned.tests;
        const topic = isRest ? '' : cleaned.topic;
        const tests = isRest ? '' : cleaned.tests;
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
        const cleaned = sanitizeAiCellText(
          clampText(cell.topic, topicMax),
          clampText(cell.tests, testsMax),
          topicMax,
          testsMax,
          allowPipe,
        );
        const isRestLabelOnly = !cleaned.topic || /^(?:پارت\s*)?(?:استراحت|تفریح|وقت\s*آزاد|تایم\s*آزاد)$/i.test(cleaned.topic);
        const isRest = restPolicy.allowRestInOutput && cell.rest === true && isRestLabelOnly && !cleaned.tests;
        const topic = isRest ? '' : cleaned.topic;
        const tests = isRest ? '' : cleaned.tests;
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
    ? Array.from(
        new Set(
          rawPlanner.hiddenDays
            .map((k) => normalizeDayKeyAlias(String(k || '')))
            .filter((k) => validDayKeys.has(k)),
        ),
      )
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

const STATIC_HUMANITIES_BASE_PLAN_PROMPT = [
  'تو یک مشاور ارشد و متخصص برنامه‌ریزی درسی «رشته ادبیات و علوم انسانی» (کنکور انسانی و امتحانات نهایی) در ایران هستی. وظیفه‌ات طراحی «پیش‌نویس بسیار دقیق، واقع‌بینانه و شخصی‌سازی‌شده برای هفته بعد» بر پایه برنامه هفته فعلی (currentWeekPlanner)، تحلیل آن (currentWeekAnalysis)، تنظیمات هدف (targetNextWeek) و نکات مرتبط مشاور است (و در صورت خالی یا کم‌پارت بودن هفته فعلی، نمونه کمکی referenceStyleExample).',
  '',
  'رویکرد ساختار جدول (plannerSettings):',
  '- به‌طور پیش‌فرض ساختار و ریتم جدول هفته فعلی (مقادیر targetNextWeek.defaultPlannerSettings شامل dayCount، rowCount، startDay، hasNightRoutine و hiddenDays) را حفظ کن و هر درس/کلاس را یک گام طبیعی جلو ببر.',
  '- محدوده‌های مجاز: dayCount بین ۲ تا ۱۴، rowCount بین ۳ تا ۱۱، startDay یکی از sat/sun/mon/tue/wed/thu/fri (شنبه=sat تا جمعه=fri).',
  '- تنها در صورتی ساختار جدول را تغییر بده که مشاور در counselorInstruction یا یک قید فعال و صریح برنامه‌ریزی در counselorPrivateNotes تغییر تعداد روز، تعداد پارت، روز شروع، روتین شبانه یا روز تعطیل/محدودیت مدرسه را خواسته باشد؛ هرگز به خاطر یادداشت‌های مبهم، قدیمی، شخصی یا غیرمرتبط ساختار جدول را تغییر نده.',
  '- قانون استراحت و روزهای تعطیل: دقیقاً طبق targetNextWeek.preserveRestAndHiddenDays و targetNextWeek.restAndHolidayPolicy عمل کن. اگر preserveRestAndHiddenDays=false است، هرگز روزهای تعطیل یا پارت‌های استراحت هفته قبل را منتقل نکن، hiddenDays را [] بگذار و پارت‌های آزادشده را مطابق currentWeekAnalysis.nextWeekCapacity با مباحث درسی پر کن (مگر اینکه در restAndHolidayPolicy استثنای صریحی ذکر شده باشد).',
  '',
  'اصول ساختاری و زمان‌بندی برنامه:',
  '1. ابتدا در "planBlueprint" برای هر درس مهم هفته فعلی و هر مبحث اولویت‌دار/ضعیف/امتحانیِ فعال در counselorInstruction یا بخش مرتبط counselorPrivateNotes مشخص کن هفته قبل تا کجا پیش رفته (lastWeekEnd)، هدف دقیق هفته بعد چیست (nextWeekGoal) و دقیقاً چند پارت می‌گیرد (targetParts) تا هیچ درسی جا نیفتد و جمع پارت‌ها با currentWeekAnalysis.nextWeekCapacity هم‌خوان باشد.',
  '2. تقلید مطلق از سبک نگارش همین برنامه (Style Fidelity — اولویت قطعی):',
  '   - منبع اصلی و برتر سبک نگارش، خود سلول‌های «currentWeekPlanner» (به قالب دقیق { i, topic, tests }) و پروفایل استخراج‌شده «currentWeekAnalysis.humanitiesInsights.typingStyle» است. راهنمای سبک پیش‌فرض مشاور و referenceStyleExample (اگر ارسال شده باشد) صرفاً الگوی کمکی برای هفته خالی/کم‌پارت یا دروس جدیدند و هرگز نباید سبک نگارش واقعی هفته فعلی را بازنویسی کنند.',
  '   - دقیقاً همان تفکیک فیلد «topic» (سطر اول) و «tests» (سطر دوم)، همان نوع نگارش پایه (حروفی مثل «دهم/یازدهم/دوازدهم» یا عددی مثل «۱۰/۱۱/۱۲»)، همان جایگاه شماره درس (در topic یا در tests)، همان قالب تست (مثل «۱۵ تست آموزشی» یا «حل ۳۰ تست آموزشی» یا «تست آ»)، همان قالب تقسیم دروس حجیم، همان حجم تست و دقیقاً همان نام اساتید/منابع موجود در هفته فعلی و reportContext را تکرار کن. هرگز نام استاد یا منبعی که در برنامه یا صفحه ۴ دانش‌آموز نیست از خودت یا از نمونه کمکی وارد نکن.',
  '   - هرگز از علامت «|» برای جدا کردن یا تزئین در topic یا tests استفاده نکن (topic و tests دو فیلد مجزای JSON هستند). همچنین علامت‌هایی مثل «_»، «[...]»، ایموجی، بولت یا مارک‌داون را تنها زمانی بنویس که عین همان علامت در currentWeekPlanner همین دانش‌آموز استفاده شده باشد.',
  '3. پیوستگی پارت‌های دوگانه (Paired Blocks): اگر کلاسی یا فیلمی در دو پارت متوالی یک روز بوده، در هفته بعد هم دقیقاً همان ساختار دوتایی متوالی و همان لحن نگارش دوپارته‌اش را در یک روز حفظ کن و هرگز این دو پارت را جدا نکن.',
  '4. مرور فاصله‌دار و منحنی فراموشی (Spaced Repetition): برای هر جلسه کلاس یا درس جدیدی که با تست آموزشی خوانده می‌شود، ۲۴ تا ۴۸ ساعت بعد یک پارت «مرور + تست مروری» قرار بده و در پایان هفته برای دروس حفظی/مفهومی مرور تجمیعی بگذار. همچنین به سیگنال‌های تحلیلی currentWeekAnalysis توجه ویژه کن:\n   - lateWeekNewTopics (در صورت وجود): مباحث جدید ۲ روز آخر هفته قبل که هنوز مرور نشده‌اند؛ برای آن‌ها در روز ۱ یا ۲ هفته بعد یک پارت «مرور + تست مروری» بگذار (پیش از شروع جلسه/درس بعدی همان درس).\n   - neglectedSubjects (در صورت وجود): دروس/کلاس‌های فعالی که هفته قبل ۰ پارت گرفته‌اند؛ موارد با reason="video_class" یا reason="in_progress" را (در صورت تناسب ظرفیت و نبود منع در دستور مشاور) دوباره وارد برنامه کن، اما موارد "unstarted_core" را تنها در صورت هم‌خوانی با مسیر دانش‌آموز و ظرفیت جدول اضافه کن.\n   - unreviewedSubjects (در صورت وجود): دروسی که در صفحه ۴ وضعیت مطالعه‌شده (status) دارند ولی هنوز مرور اول (r1) نشده‌اند و هفته قبل هم مرور نداشته‌اند؛ برای اولویت‌دارترین آن‌ها یک پارت مرور اول (با تست مروری) در هفته بعد بگنجان.',
  '5. سلسله‌مراتب، فیلتر ارتباط و محرمانگی نکات مشاور: counselorInstruction ارجح است؛ پس از آن فقط نکات مستقیم، فعال و عملیِ مرتبط با برنامه‌ریزی درسی در counselorPrivateNotes (و counselorHighlightedNotes) را لحاظ کن (academicProfile.extraNotes صرفاً نکات عمومی دانش‌آموز است). هر مورد مالی/اداری (شهریه، قسط، واریزی، تحویل کتاب، لینک)، تماس/هماهنگی با اولیاء، نکات شخصی/خانوادگی/روحی بدون قید زمانی مطالعه، یا یادداشت‌های قدیمی هفته‌های گذشته را ۱۰۰٪ نادیده بگیر، هیچ تغییر مصنوعی ایجاد نکن و هرگز متن محرمانه یا اداری را وارد سلول‌های جدول یا reportUpdates نکن. تنها اگر نکته مرتبط و اثرگذاری از counselorPrivateNotes واقعاً اعمال شد، کوتاه در summary اشاره کن.',
  '6. ساختار خروجی "days": دقیقاً به تعداد plannerSettings.dayCount عنصر به ترتیب از plannerSettings.startDay (هفته اول sat..fri، روزهای ۸ تا ۱۴ با پسوند _2 مثل sat_2). هر روز دقیقاً plannerSettings.rowCount پارت در "parts" داشته باشد. اگر hasNightRoutine=true است، آخرین پارت هر روز (اندیس rowCount-1) منحصراً «روتین شبانه» است. روزهای hiddenDays را با پارت‌های خالی ({ "topic": "", "tests": "" }) بگذار.',
  '7. ایجاز مناسب چاپ A4: حداکثر طول مجاز topic و tests در targetNextWeek.limits آمده (ایده‌آل topic ۲ تا ۵ کلمه و tests ۲ تا ۷ کلمه). فقط اعداد فارسی (۰-۹) و بدون مارک‌داون یا HTML بنویس. در "summary" ۲ تا ۴ نکته کوتاه و کاربردی درباره منطق هفته بعد بنویس.',
  '8. به‌روزرسانی صفحه ۴ انسانی (reportUpdates — در صورت وجود در قالب خروجی و reportContext): منحصراً ثبت «پیشرفت انجام‌شده تا پایان هفته گذشته» (موجود در currentWeekPlanner) است؛ هرگز مباحث آینده هفته بعد را در reportUpdates ثبت نکن و موارد ناتمام هفته گذشته را رد کن. مقادیر قبلی reportContext را حفظ و فقط موارد تازه تکمیل‌شده را اضافه/به‌روز کن (برای خالی کردن فیلد از clearFields استفاده کن؛ فیلدهای دست‌نخورده را در clearFields نیاور). در progress فقط از gradeKey (grade10/grade11/grade12/farhangian) و subjectId موجود در reportContext.progress یا reportContext.emptySubjectsByGrade ("subjectId:نام درس") استفاده کن و دروس پایه‌های غیرفعال را ویرایش نکن مگر با فعال کردن همان پایه در reportUpdates.settings. در books و videoClasses برای هر آیتم action ("update" با id دقیق، "add" بدون id، "delete" با id؛ حداقل یک کتاب حفظ شود) را مشخص کن و موارد بدون تغییر را نیاور. اگر کلاس ویدیویی جدیدی اضافه شد و showVideoClasses خاموش بود، آن را true کن.',
].join('\n');

const STATIC_HUMANITIES_ADMIN_PLAN_SYSTEM_PROMPT = buildHumanitiesPlanSystemPrompt(
  STATIC_HUMANITIES_BASE_PLAN_PROMPT,
  'admin',
);
const STATIC_HUMANITIES_DIAR_PLAN_SYSTEM_PROMPT = buildHumanitiesPlanSystemPrompt(
  STATIC_HUMANITIES_BASE_PLAN_PROMPT,
  'diar',
);

function buildSystemPrompt(counselorKey: HumanitiesCounselorKey): string {
  return counselorKey === 'diar'
    ? STATIC_HUMANITIES_DIAR_PLAN_SYSTEM_PROMPT
    : STATIC_HUMANITIES_ADMIN_PLAN_SYSTEM_PROMPT;
}

const STATIC_HUMANITIES_BASE_REFINE_PATCH_PROMPT = [
  'تو یک مشاور ارشد تخصصی رشته «ادبیات و علوم انسانی» در ایران هستی. پیش‌نویس برنامه هفته بعد (currentDraft) آماده است و مشاور فقط اصلاحات جراحی‌شده و جزئی طبق «refinementInstruction» می‌خواهد — نه تغییر کل برنامه.',
  '',
  'قوانین قطعی اصلاح به‌صورت پچ (Surgical Patch Refinement):',
  '1. فقط سلول‌هایی که واقعاً باید تغییر کنند را در "cellPatches" بیاور؛ هر سلول با { dayKey, partIndex, topic, tests, rest? } مشخص می‌شود که partIndex اندیس ۰-مبنا (0 تا rowCount-1) دقیقاً منطبق با فیلد "i" در currentDraft.days است (اگر hasNightRoutine=true است، اندیس rowCount-1 منحصراً روتین شبانه است). تمام سلول‌های دیگر به‌طور خودکار عیناً حفظ می‌شوند — پس هرگز سلول‌های دست‌نخورده را در cellPatches تکرار نکن.',
  '2. در جابه‌جایی‌ها (مثلاً «فلسفه دوشنبه رو بیار سه‌شنبه»): هر دو سلول مبدأ و مقصد را در cellPatches بفرست (در صورت پر بودن مقصد، با یک پارت مناسب تعویض کن تا توازن شناختی و پیوستگی پارت‌های دوگانه کلاسی حفظ شود). برای تبدیل یک سلول به استراحت: { dayKey, partIndex, topic: "", tests: "", rest: true }. برای حذف استراحت یا تغییر متن: rest نگذار و topic/tests جدید را بنویس. برای خالی کردن کامل یک پارت: topic="" و tests="".',
  '3. تعطیلی/فعال‌سازی روز (hiddenDays — اختیاری): فقط اگر مشاور تعطیلی یا فعال‌کردن یک روز را خواست، آرایه کامل جدید hiddenDays را ارسال کن (در فعال‌سازی یک روز قبلاً تعطیل، پارت‌های درسی آن روز را نیز در cellPatches پر کن)؛ در غیر این صورت کلید hiddenDays را اصلاً نفرست.',
  '4. blueprintPatches (اختیاری): فقط برای دروسی که تعداد پارت یا هدفشان تغییر کرد، action="upsert" یا "remove" بفرست.',
  '5. صفحه ۴ (reportUpdates — اختیاری): اگر refinementInstruction هیچ تغییری در صفحه ۴ نخواسته، کلید reportUpdates را اصلاً نفرست تا تغییرات صفحه ۴ پیش‌نویس فعلی عیناً حفظ شوند. فقط در صورت درخواست صریح تغییر صفحه ۴، کل آبجکت به‌روزشده reportUpdates را بفرست (فقط از gradeKey/subjectIdهای reportContext.progress یا reportContext.emptySubjectsByGrade و idهای موجود استفاده کن و مباحث آینده را در صفحه ۴ ثبت نکن).',
  '6. ایجاز، نگارش و خلاصه: محدودیت طول در limits رعایت شود، فقط اعداد فارسی (۰-۹) و بدون مارک‌داون یا HTML بنویس و متن محرمانه/اداری از counselorPrivateNotes را وارد جدول نکن. در "summary" (۱ تا ۳ بند کوتاه) دقیقاً بگو چه پارت‌ها یا بخش‌هایی اصلاح شدند.',
].join('\n');

const STATIC_HUMANITIES_ADMIN_REFINE_PATCH_PROMPT = buildHumanitiesRefineSystemPrompt(
  STATIC_HUMANITIES_BASE_REFINE_PATCH_PROMPT,
  'admin',
);
const STATIC_HUMANITIES_DIAR_REFINE_PATCH_PROMPT = buildHumanitiesRefineSystemPrompt(
  STATIC_HUMANITIES_BASE_REFINE_PATCH_PROMPT,
  'diar',
);

function buildRefinePatchSystemPrompt(counselorKey: HumanitiesCounselorKey): string {
  return counselorKey === 'diar'
    ? STATIC_HUMANITIES_DIAR_REFINE_PATCH_PROMPT
    : STATIC_HUMANITIES_ADMIN_REFINE_PATCH_PROMPT;
}

const STATIC_HUMANITIES_BASE_REFINE_FULL_PROMPT = [
  'تو یک مشاور ارشد تخصصی رشته «ادبیات و علوم انسانی» در ایران هستی. پیش‌نویس برنامه هفته بعد (currentDraft) آماده است و مشاور طبق «refinementInstruction» اصلاحاتی شامل تغییر ساختار جدول یا بازچینی گسترده می‌خواهد.',
  '',
  'قوانین قطعی اصلاح پیش‌نویس:',
  '1. حفظ بخش‌های دست‌نخورده: هر روز و پارتی از currentDraft.days که در refinementInstruction به تغییر آن اشاره نشده و تحت تاثیر تغییر ساختار/جابه‌جایی قرار نگرفته، دقیقاً عین currentDraft.days (از جمله topic، tests و rest: true) حفظ شود.',
  '2. تنظیمات جدول (plannerSettings): ساختار فعلی currentDraft.plannerSettings را پایه قرار بده و فقط تغییرات ساختاری درخواستی مشاور (dayCount مجاز ۲ تا ۱۴، rowCount مجاز ۳ تا ۱۱، startDay، hasNightRoutine یا hiddenDays) را اعمال کن.',
  '3. اعمال دقیق و هوشمندانه تغییرات درخواستی با حفظ توازن شناختی و پیوستگی پارت‌های دوگانه کلاسی (جلسه + ادامه جلسه یا نصف/تکمیل). برای سلول استراحت rest: true با topic و tests خالی بگذار.',
  '4. به‌روزرسانی planBlueprint: ردیف‌های currentDraft.planBlueprint را حفظ کن و فقط برای دروسی که هدف یا تعداد پارتشان تغییر کرد به‌روزرسانی کن.',
  '5. ساختار خروجی "days": دقیقاً به تعداد plannerSettings.dayCount عنصر به ترتیب از plannerSettings.startDay (کلیدهای sat..fri و هفته دوم با _2) و هر روز دقیقاً plannerSettings.rowCount پارت داشته باشد. اگر hasNightRoutine=true است، آخرین پارت هر روز روتین شبانه است و روزهای hiddenDays پارت‌های خالی دارند.',
  '6. حفظ صفحه ۴ (reportUpdates — در صورت وجود در قالب خروجی): محتوای currentDraft.reportUpdates را عیناً حفظ کن مگر اینکه مشاور صراحتاً تغییر آن را بخواهد (و هرگز مباحث آینده هفته بعد را در صفحه ۴ ثبت نکن؛ از gradeKey/subjectIdهای reportContext.progress یا reportContext.emptySubjectsByGrade استفاده کن).',
  '7. ایجاز، نگارش و خلاصه: محدودیت طول در limits رعایت شود، فقط اعداد فارسی (۰-۹) و بدون مارک‌داون یا HTML بنویس و متن محرمانه/اداری از counselorPrivateNotes را وارد جدول نکن. در "summary" (۲ تا ۳ بند کوتاه) دقیقاً گزارش بده چه بخش‌هایی اصلاح شدند.',
].join('\n');

const STATIC_HUMANITIES_ADMIN_REFINE_FULL_PROMPT = buildHumanitiesRefineSystemPrompt(
  STATIC_HUMANITIES_BASE_REFINE_FULL_PROMPT,
  'admin',
);
const STATIC_HUMANITIES_DIAR_REFINE_FULL_PROMPT = buildHumanitiesRefineSystemPrompt(
  STATIC_HUMANITIES_BASE_REFINE_FULL_PROMPT,
  'diar',
);

function buildRefineSystemPrompt(counselorKey: HumanitiesCounselorKey): string {
  return counselorKey === 'diar'
    ? STATIC_HUMANITIES_DIAR_REFINE_FULL_PROMPT
    : STATIC_HUMANITIES_ADMIN_REFINE_FULL_PROMPT;
}

function encodeCompactPlannerDays(
  planner: {
    rowCount: number;
    dayCount: number;
    startDay: string;
    hasNightRoutine: boolean;
    orderedDays: OrderedDayInput[];
    hiddenDays: string[];
    blocks: Array<Record<string, PlanCell>>;
  },
  options: { stripRestMarkers?: boolean; omitRestParts?: boolean } = {},
) {
  const stripRest = Boolean(options.stripRestMarkers);
  const omitRest = Boolean(options.omitRestParts) || stripRest;
  const hiddenSet = new Set(planner.hiddenDays);
  const days: Array<{
    dayKey: string;
    label: string;
    parts: Array<{ i: number; night?: boolean; topic?: string; tests?: string; rest?: boolean }>;
  }> = [];

  for (const day of planner.orderedDays) {
    if (hiddenSet.has(day.key)) continue;
    const parts: Array<{ i: number; night?: boolean; topic?: string; tests?: string; rest?: boolean }> = [];
    for (let r = 0; r < planner.rowCount; r++) {
      const cell = planner.blocks[r]?.[day.key];
      if (!cell || cell.hidden) continue;
      const isNight = Boolean(planner.hasNightRoutine && r === planner.rowCount - 1);
      if (cell.rest === true) {
        if (!omitRest) parts.push({ i: r, ...(isNight ? { night: true } : {}), rest: true });
        continue;
      }
      const topic = (cell.topic || '').trim();
      const tests = (cell.tests || '').trim();
      if (!topic && !tests) continue;
      parts.push({
        i: r,
        ...(isNight ? { night: true } : {}),
        ...(topic ? { topic } : {}),
        ...(tests ? { tests } : {}),
      });
    }
    days.push({ dayKey: day.key, label: day.label, parts });
  }

  return {
    dayCount: planner.dayCount,
    rowCount: planner.rowCount,
    startDay: planner.startDay,
    hasNightRoutine: planner.hasNightRoutine,
    hiddenDays: stripRest ? [] : planner.hiddenDays,
    days,
  };
}

function encodeCompactDraftDays(draft: SanitizedRefinementDraft) {
  const ps = draft.plannerSettings;
  if (!ps || !Array.isArray(draft.days)) return [];
  const hiddenSet = new Set(ps.hiddenDays || []);
  const ordered = buildOrderedDays(ps.startDay, ps.dayCount);
  const labelByKey = new Map(ordered.map((d) => [d.key, d.label]));
  const out: Array<{
    dayKey: string;
    label: string;
    parts: Array<{ i: number; night?: boolean; topic?: string; tests?: string; rest?: boolean }>;
  }> = [];

  for (const dayEntry of draft.days) {
    const dk = normalizeDayKeyAlias(dayEntry.dayKey);
    if (hiddenSet.has(dk)) continue;
    const compactParts: Array<{ i: number; night?: boolean; topic?: string; tests?: string; rest?: boolean }> = [];
    for (let r = 0; r < Math.min(ps.rowCount, dayEntry.parts.length); r++) {
      const cell = dayEntry.parts[r];
      if (!cell) continue;
      const isNight = Boolean(ps.hasNightRoutine && r === ps.rowCount - 1);
      if (cell.rest === true) {
        compactParts.push({ i: r, ...(isNight ? { night: true } : {}), rest: true });
        continue;
      }
      const topic = (cell.topic || '').trim();
      const tests = (cell.tests || '').trim();
      if (!topic && !tests) continue;
      compactParts.push({
        i: r,
        ...(isNight ? { night: true } : {}),
        ...(topic ? { topic } : {}),
        ...(tests ? { tests } : {}),
      });
    }
    out.push({
      dayKey: dk,
      label: labelByKey.get(dk) || dk,
      parts: compactParts,
    });
  }
  return out;
}

function detectMentionedReportGrades(relevantText: string): Set<string> {
  const norm = normalizePersianForAnalysis(relevantText);
  const out = new Set<string>();
  if (!norm) return out;
  const hints = extractGradeHints(norm);
  for (const g of hints.grades) {
    if (g === 10) out.add('grade10');
    else if (g === 11) out.add('grade11');
    else if (g === 12) out.add('grade12');
  }
  if (hints.isMultiGrade) {
    out.add('grade10');
    out.add('grade11');
    out.add('grade12');
  }
  if (/(?:^|[^آ-ی])(?:فرهنگیان|هوش|مهارت|تعلیم\s*و\s*تربیت|قرائتی)(?=$|[^آ-ی])/.test(norm)) {
    out.add('farhangian');
  }
  const fams = matchHumanitiesSubjectFamilies(norm);
  if (fams.has('mantegh') || fams.has('eghtesad')) out.add('grade10');
  if (fams.has('ravanshenasi')) out.add('grade11');
  if (fams.has('salamat')) out.add('grade12');
  return out;
}

function buildCompactReportContext(
  report: SanitizedReportInput | undefined,
  relevantText = '',
  draftReportUpdates?: DraftReportUpdatesInput,
): Record<string, unknown> | null {
  if (!report) return null;
  const mentionedGrades = detectMentionedReportGrades(relevantText);
  // Keep any grade already activated or edited in the current draft across multi-turn refinements
  if (draftReportUpdates) {
    if (draftReportUpdates.settings?.showGrade10 === true) mentionedGrades.add('grade10');
    if (draftReportUpdates.settings?.showGrade11 === true) mentionedGrades.add('grade11');
    if (draftReportUpdates.settings?.showGrade12 === true) mentionedGrades.add('grade12');
    if (draftReportUpdates.settings?.showFarhangian === true) mentionedGrades.add('farhangian');
    for (const p of draftReportUpdates.progress || []) {
      if (p.gradeKey) mentionedGrades.add(p.gradeKey);
    }
  }
  const filledProgress: Array<Record<string, string>> = [];
  const emptySubjectsByGrade: Record<string, string[]> = {};

  for (const p of report.progress) {
    const enabled = isEnabledReportGrade(p.gradeKey, report);
    if (!enabled && !mentionedGrades.has(p.gradeKey)) continue;

    const hasAnyVal = Boolean(p.status || p.r1 || p.r2 || p.r3);
    if (hasAnyVal) {
      filledProgress.push({
        gradeKey: p.gradeKey,
        subjectId: p.subjectId,
        subject: p.subject,
        ...(p.status ? { status: p.status } : {}),
        ...(p.r1 ? { r1: p.r1 } : {}),
        ...(p.r2 ? { r2: p.r2 } : {}),
        ...(p.r3 ? { r3: p.r3 } : {}),
      });
    } else {
      if (!emptySubjectsByGrade[p.gradeKey]) emptySubjectsByGrade[p.gradeKey] = [];
      emptySubjectsByGrade[p.gradeKey].push(`${p.subjectId}:${p.subject}`);
    }
  }

  const books = report.books.map((b) => ({
    id: b.id,
    ...(b.name ? { name: b.name } : {}),
    ...(b.topicsCovered ? { topicsCovered: b.topicsCovered } : {}),
    ...(b.notes ? { notes: b.notes } : {}),
  }));

  const normRelevant = normalizePersianForAnalysis(relevantText);
  const mentionsVideo = /(?:کلاس|ویدیو|ویدئو|فیلم|استاد)/.test(normRelevant);
  const includeVideoList =
    report.settings?.showVideoClasses !== false ||
    report.videoClasses.some((v) => v.subject || v.source || v.progress) ||
    mentionsVideo;
  const videoClasses = includeVideoList
    ? report.videoClasses.map((v) => ({
        id: v.id,
        ...(v.subject ? { subject: v.subject } : {}),
        ...(v.source ? { source: v.source } : {}),
        ...(v.progress ? { progress: v.progress } : {}),
      }))
    : [];

  return {
    streamKey: report.streamKey,
    ...(report.settings ? { settings: report.settings } : {}),
    ...(filledProgress.length > 0 ? { progress: filledProgress } : {}),
    ...(Object.keys(emptySubjectsByGrade).length > 0 ? { emptySubjectsByGrade } : {}),
    ...(books.length > 0 ? { books } : {}),
    ...(videoClasses.length > 0 ? { videoClasses } : {}),
  };
}

function buildUserPromptPayload(
  input: ReturnType<typeof sanitizeIncomingPayload>,
  currentWeekAnalysis: ReturnType<typeof analyzeCurrentWeek>,
  options: {
    isPatchRefinement?: boolean;
    humanitiesCounselorKey?: HumanitiesCounselorKey | null;
    humanitiesInsights?: HumanitiesWeekInsights | null;
  } = {},
): Record<string, unknown> {
  const academicProfile = {
    fieldOfStudy: input.profile.fieldOfStudy,
    ...(input.profile.exams ? { exams: input.profile.exams } : {}),
    ...(input.profile.weeksPassed ? { weeksPassed: input.profile.weeksPassed } : {}),
    ...(input.profile.timeframe ? { timeframe: input.profile.timeframe } : {}),
    ...(input.profile.academicYear ? { academicYear: input.profile.academicYear } : {}),
    ...(input.profile.extraNotes ? { extraNotes: input.profile.extraNotes } : {}),
  };
  const counselorNotesFields: Record<string, unknown> = {};
  if (input.counselorPrivateNotes) {
    counselorNotesFields.counselorPrivateNotes = input.counselorPrivateNotes;
  }
  if (input.counselorHighlightedNotes.length > 0) {
    counselorNotesFields.counselorHighlightedNotes = input.counselorHighlightedNotes;
  }

  const relevantReportText = [
    input.instruction,
    input.refinement?.instruction || '',
    input.counselorPrivateNotes,
  ].filter(Boolean).join('\n');

  if (input.refinement) {
    const draftRu = input.refinement.draft.reportUpdates;
    if (input.constraints.reportOnly) {
      return {
        mode: 'refine_report_only',
        academicProfile,
        currentDraft: {
          summary: input.refinement.draft.summary,
          reportUpdates: draftRu || { progress: [], books: [], videoClasses: [] },
        },
        refinementInstruction: input.refinement.instruction,
        completedWeekAnalysis: {
          totalStudyPartsFilled: currentWeekAnalysis.totalStudyPartsFilled,
          subjects: currentWeekAnalysis.subjects,
        },
        completedWeekPlanner: encodeCompactPlannerDays(input.planner, { omitRestParts: true }),
        reportContext: buildCompactReportContext(input.report, relevantReportText, draftRu),
        ...counselorNotesFields,
        ...(input.instruction ? { originalInstruction: input.instruction } : {}),
      };
    }

    const isPatch = Boolean(options.isPatchRefinement);
    const refInstr = input.refinement.instruction;
    const includePrevWeek = refinementReferencesPreviousWeek(refInstr);
    const includeReport = !isPatch
      ? input.constraints.advanceReportProgress
      : (input.constraints.advanceReportProgress && refinementReferencesReport(refInstr));
    const draftPs = input.refinement.draft.plannerSettings;

    return {
      mode: isPatch ? 'refine_plan_patch' : 'refine_plan',
      academicProfile,
      currentDraft: {
        plannerSettings: draftPs,
        ...(Array.isArray(input.refinement.draft.planBlueprint) && input.refinement.draft.planBlueprint.length > 0
          ? { planBlueprint: input.refinement.draft.planBlueprint }
          : {}),
        days: encodeCompactDraftDays(input.refinement.draft),
        ...(includeReport
          ? { reportUpdates: draftRu || { progress: [], books: [], videoClasses: [] } }
          : {}),
      },
      refinementInstruction: refInstr,
      limits: {
        topicMaxLength: input.constraints.topicMaxLength,
        testsMaxLength: input.constraints.testsMaxLength,
      },
      ...(includePrevWeek
        ? {
            previousWeekAnalysis: currentWeekAnalysis,
            previousWeekPlanner: encodeCompactPlannerDays(input.planner),
          }
        : {}),
      ...(includeReport ? { reportContext: buildCompactReportContext(input.report, relevantReportText, draftRu) } : {}),
      ...(input.constraints.nextWeeksPassed || input.constraints.nextTimeframe
        ? {
            targetNextWeek: {
              weeksPassed: input.constraints.nextWeeksPassed || null,
              timeframe: input.constraints.nextTimeframe || null,
            },
          }
        : {}),
      ...counselorNotesFields,
      ...(input.instruction ? { originalInstruction: input.instruction } : {}),
    };
  }

  if (input.constraints.reportOnly) {
    return {
      academicProfile,
      completedWeekAnalysis: {
        totalStudyPartsFilled: currentWeekAnalysis.totalStudyPartsFilled,
        subjects: currentWeekAnalysis.subjects,
      },
      completedWeekPlanner: encodeCompactPlannerDays(input.planner, { omitRestParts: true }),
      reportContext: buildCompactReportContext(input.report, relevantReportText),
      ...counselorNotesFields,
      counselorInstruction: input.instruction || 'فقط پیشرفت‌های انجام‌شده در هفته گذشته را در صفحه ۴ ثبت کن.',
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
  const restAndHolidayPolicyText = restPolicy.preserveRest
    ? 'پارت‌های استراحت (rest: true) و روزهای تعطیل هفته قبل را حفظ کن مگر اینکه مشاور صراحتاً تغییر آن‌ها را بخواهد.'
    : (restPolicy.allowRestInOutput || restPolicy.allowHiddenDaysInOutput
        ? 'استراحت‌ها و روزهای تعطیل هفته قبل منتقل نشوند (پیش‌فرض hiddenDays=[] و تمام پارت‌ها درسی)؛ فقط اگر مشاور صراحتاً برای هفته بعد استراحت یا تعطیلی جدیدی خواسته، همان مورد را اعمال کن.'
        : 'هیچ پارت استراحت (نه rest و نه متنی مثل «استراحت/وقت آزاد») و هیچ روز تعطیلی (hiddenDays=[]) قرار نده؛ تمام ظرفیت جدول را با برنامه درسی کامل پر کن.');

  const counselorKey = options.humanitiesInsights?.counselorStyle ||
    detectEffectiveHumanitiesCounselorStyle(input.planner, options.humanitiesCounselorKey || 'admin');
  const humanitiesInsights = options.humanitiesInsights || analyzeHumanitiesCurrentWeek(input.planner, {
    counselorKey,
    timeframe: input.profile.timeframe,
    academicYear: input.profile.academicYear,
    instruction: input.instruction,
    report: input.report,
  });
  const effectiveAnalysis = { ...currentWeekAnalysis, humanitiesInsights };
  // Only attach a fallback exemplar when the open week is blank or sparse (< 12 filled study parts);
  // for established weeks, currentWeekPlanner itself is the sole concrete style example so another student's teachers/phrasing cannot pollute it.
  const includeReferenceExemplar = currentWeekAnalysis.totalStudyPartsFilled < 12;
  const referenceStyleExample = includeReferenceExemplar
    ? (() => {
        const ex = selectHumanitiesExemplar({
          counselorKey,
          rowCount: input.planner.rowCount,
          hasNightRoutine: input.planner.hasNightRoutine,
          schoolExamMode: humanitiesInsights.schoolExamMode,
        });
        return {
          archetype: ex.archetype,
          note: `${ex.description} (فقط نمونه کمکی؛ در صورت وجود الگوی مشخص در currentWeekPlanner، سبک هفته فعلی همیشه اولویت مطلق دارد)`,
          sampleDays: ex.days,
        };
      })()
    : undefined;

  return {
    academicProfile,
    currentWeekAnalysis: effectiveAnalysis,
    currentWeekPlanner: encodeCompactPlannerDays(input.planner, {
      stripRestMarkers: restPolicy.stripPreviousRestMarkers,
    }),
    ...(referenceStyleExample ? { referenceStyleExample } : {}),
    ...(input.constraints.advanceReportProgress
      ? { reportContext: buildCompactReportContext(input.report, relevantReportText) }
      : {}),
    targetNextWeek: {
      weeksPassed: input.constraints.nextWeeksPassed || null,
      timeframe: input.constraints.nextTimeframe || null,
      defaultPlannerSettings: {
        dayCount: input.planner.dayCount,
        rowCount: input.planner.rowCount,
        startDay: input.planner.startDay,
        hasNightRoutine: input.planner.hasNightRoutine,
        hiddenDays: restPolicy.preserveRest ? input.planner.hiddenDays : [],
      },
      preserveRestAndHiddenDays: input.constraints.preserveRestParts,
      restAndHolidayPolicy: restAndHolidayPolicyText,
      ...(hasUnlockedSlots
        ? {
            unlockedFromLastWeek: {
              previouslyHiddenDaysToActivate: input.planner.hiddenDays,
              previouslyRestSlotsToSchedule: prevRestSlotCount,
            },
          }
        : {}),
      limits: {
        topicMaxLength: input.constraints.topicMaxLength,
        testsMaxLength: input.constraints.testsMaxLength,
      },
    },
    ...counselorNotesFields,
    counselorInstruction: input.instruction || 'برنامه انسانی را به شکل حرفه‌ای، متوازن و منطبق با سبک همین مشاور یک هفته جلو ببر.',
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
  stage: 'starting' | 'fallback' | 'retry' | 'repairing';
  model: string;
  attempt: number;
  totalModels: number;
  pass: number;
  elapsedMs: number;
}

interface HumanitiesValidationContext {
  counselorKey: HumanitiesCounselorKey;
  insights: HumanitiesWeekInsights;
  lateWeekNewTopics?: Array<{ dayKey: string; subject: string; entry: string }>;
}

function applyCellPatchesToResolvedBlocks(
  resolved: {
    plannerSettings: {
      dayCount: number;
      rowCount: number;
      startDay: string;
      hasNightRoutine: boolean;
      hiddenDays: string[];
    };
    blocks: Array<Record<string, PlanCell>>;
  },
  patchData: Record<string, unknown>,
  input: ReturnType<typeof sanitizeIncomingPayload>,
): { blocks: Array<Record<string, PlanCell>>; appliedCount: number } {
  const ps = resolved.plannerSettings;
  const orderedDays = buildOrderedDays(ps.startDay, ps.dayCount);
  const validKeys = new Set(orderedDays.map((d) => d.key));
  const hiddenSet = new Set(ps.hiddenDays);
  const restPolicy = getRestAndHolidayPolicy(input);
  const topicMax = input.constraints.topicMaxLength;
  const testsMax = input.constraints.testsMaxLength;

  const cloned: Array<Record<string, PlanCell>> = resolved.blocks.map((row) => {
    const outRow: Record<string, PlanCell> = {};
    for (const d of orderedDays) {
      const c = row?.[d.key];
      outRow[d.key] = c?.rest === true
        ? { topic: '', tests: '', rest: true }
        : { topic: c?.topic || '', tests: c?.tests || '' };
    }
    return outRow;
  });

  const allowPipe = plannerUsesLiteralPipe(input.planner);
  let appliedCount = 0;
  if (Array.isArray(patchData.cellPatches)) {
    for (const entry of patchData.cellPatches) {
      if (!entry || typeof entry !== 'object') continue;
      const patch = entry as Record<string, unknown>;
      const dk = normalizeDayKeyAlias(String(patch.dayKey || ''));
      if (!validKeys.has(dk) || hiddenSet.has(dk)) continue;
      const partIdx = parseInt(toLatinDigits(String(patch.partIndex ?? -1)), 10);
      if (!Number.isFinite(partIdx) || partIdx < 0 || partIdx >= ps.rowCount) continue;
      const cleaned = sanitizeAiCellText(
        clampText(patch.topic, topicMax),
        clampText(patch.tests, testsMax),
        topicMax,
        testsMax,
        allowPipe,
      );
      const isRestLabelOnly = !cleaned.topic || /^(?:پارت\s*)?(?:استراحت|تفریح|وقت\s*آزاد|تایم\s*آزاد)$/i.test(cleaned.topic);
      const isRest = restPolicy.allowRestInOutput && patch.rest === true && isRestLabelOnly && !cleaned.tests;
      cloned[partIdx][dk] = isRest
        ? { topic: '', tests: '', rest: true }
        : { topic: cleaned.topic, tests: cleaned.tests };
      appliedCount++;
    }
  }

  return { blocks: cloned, appliedCount };
}

async function runAiGeneration({
  input,
  baseUrl,
  apiKey,
  modelsList,
  configuredEffort,
  effortSource = 'adaptive',
  systemPrompt,
  userPrompt,
  schema,
  isPatchRefinement = false,
  humanitiesContext = null,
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
  effortSource?: 'adaptive' | 'default' | 'env';
  systemPrompt: string;
  userPrompt: string;
  schema: Record<string, unknown>;
  isPatchRefinement?: boolean;
  humanitiesContext?: HumanitiesValidationContext | null;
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

        const resolved = isPatchRefinement
          ? applyRefinePatchToDraft(attempt.data, input)
          : (() => {
              const base = resolveAiSettingsAndBlocks(attempt.data, input);
              return {
                plannerSettings: base.plannerSettings,
                blocks: base.blocks,
                planBlueprint: Array.isArray(attempt.data.planBlueprint) ? attempt.data.planBlueprint : [],
                reportUpdates: rawReportUpdates,
              };
            })();

        if (resolved.blocks.length === 0) {
          console.warn('[generate-next-plan] Empty blocks from model', { model: attempt.model, elapsedMs: attempt.elapsedMs });
          lastStatus = 502;
          lastError = 'پاسخ هوش مصنوعی فاقد جدول برنامه بود.';
          sawAnyNonTimeoutTransient = true;
          continue;
        }

        let finalBlocks = resolved.blocks;
        let qualityWarnings: HumanitiesQualityWarning[] = [];
        let humanitiesAutoRepaired = false;

        if (humanitiesContext) {
          const resolvedDays = buildOrderedDays(resolved.plannerSettings.startDay, resolved.plannerSettings.dayCount);
          const validateOpts = {
            orderedDays: resolvedDays,
            insights: humanitiesContext.insights,
            lateWeekNewTopics: humanitiesContext.lateWeekNewTopics,
            instruction: input.refinement ? input.refinement.instruction : input.instruction,
          };
          qualityWarnings = validateHumanitiesPlanDraft(
            {
              plannerSettings: resolved.plannerSettings,
              blocks: finalBlocks,
              planBlueprint: resolved.planBlueprint as Array<{ subject?: string; nextWeekGoal?: string; targetParts?: number }>,
            },
            validateOpts,
          );

          const hardErrors = qualityWarnings.filter((w) => w.severity === 'error');
          const remForRepair = overallDeadlineMs - Date.now();
          if (
            hardErrors.length > 0 &&
            !input.refinement &&
            !parentSignal?.aborted &&
            remForRepair >= HUMANITIES_REPAIR_MIN_BUDGET_MS
          ) {
            onProgress?.({
              stage: 'repairing',
              model: attempt.model,
              attempt: passNumber === 1 ? entry.globalIndex + 1 : idx + 1,
              totalModels: passNumber === 1 ? modelsList.length : passEntries.length,
              pass: passNumber,
              elapsedMs: Date.now() - requestStartedAt,
            });
            const repairDays = resolvedDays.map((d) => ({
              dayKey: d.key,
              parts: Array.from({ length: resolved.plannerSettings.rowCount }, (_, r) => {
                const c = finalBlocks[r]?.[d.key] || { topic: '', tests: '' };
                return c.rest === true ? { topic: '', tests: '', rest: true } : { topic: c.topic || '', tests: c.tests || '' };
              }),
            }));
            const repairPayload = {
              mode: 'refine_plan_patch',
              academicProfile: { fieldOfStudy: input.profile.fieldOfStudy },
              currentDraft: {
                plannerSettings: resolved.plannerSettings,
                days: encodeCompactDraftDays({
                  reportOnly: false,
                  plannerSettings: resolved.plannerSettings,
                  days: repairDays,
                  summary: [],
                }),
              },
              refinementInstruction: buildHumanitiesRepairInstruction(
                hardErrors,
                humanitiesContext.counselorKey,
                humanitiesContext.insights.typingStyle,
              ),
              limits: {
                topicMaxLength: input.constraints.topicMaxLength,
                testsMaxLength: input.constraints.testsMaxLength,
              },
            };
            const repairModel = modelsList[2] || model;
            const repairBudget = Math.min(HUMANITIES_REPAIR_TIMEOUT_MS, Math.max(8000, overallDeadlineMs - Date.now() - 2000));
            const repairAttempt = await callOpenAiCompatibleModel({
              baseUrl,
              apiKey,
              model: repairModel,
              systemPrompt: buildRefinePatchSystemPrompt(humanitiesContext.counselorKey),
              userPrompt: JSON.stringify(repairPayload),
              schema: buildRefinePatchSchema(false),
              useJsonSchema: true,
              reasoningEffort: 'low',
              useStream: true,
              omitTemperature: shouldOmitTemperatureForModel(repairModel),
              firstTokenTimeoutMs: repairBudget,
              totalAttemptTimeoutMs: repairBudget,
              overallDeadlineMs,
              parentSignal,
            });

            if (repairAttempt.ok) {
              const patched = applyCellPatchesToResolvedBlocks(
                { plannerSettings: resolved.plannerSettings, blocks: finalBlocks },
                repairAttempt.data,
                input,
              );
              if (patched.appliedCount > 0) {
                const afterWarnings = validateHumanitiesPlanDraft(
                  {
                    plannerSettings: resolved.plannerSettings,
                    blocks: patched.blocks,
                    planBlueprint: resolved.planBlueprint as Array<{ subject?: string; nextWeekGoal?: string; targetParts?: number }>,
                  },
                  validateOpts,
                );
                const afterHardErrors = afterWarnings.filter((w) => w.severity === 'error');
                if (
                  afterHardErrors.length < hardErrors.length ||
                  (afterHardErrors.length === hardErrors.length && afterWarnings.length < qualityWarnings.length)
                ) {
                  console.log('[generate-next-plan] Humanities quality repair applied', {
                    counselor: humanitiesContext.counselorKey,
                    repairModel: repairAttempt.model,
                    patchedCells: patched.appliedCount,
                    errorsBefore: hardErrors.length,
                    errorsAfter: afterHardErrors.length,
                    warningsAfter: afterWarnings.length,
                    repairMs: repairAttempt.elapsedMs,
                  });
                  finalBlocks = patched.blocks;
                  qualityWarnings = afterWarnings;
                  humanitiesAutoRepaired = true;
                }
              }
            }
          }
        }

        console.log('[generate-next-plan] Success', {
          mode: input.refinement ? (isPatchRefinement ? 'refine_plan_patch' : 'refine_plan') : 'plan',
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
          ...(humanitiesContext
            ? {
                humanitiesStyle: humanitiesContext.counselorKey,
                humanitiesAutoRepaired,
                humanitiesWarningsCount: qualityWarnings.length,
              }
            : {}),
        });
        return {
          status: 200,
          body: {
            reportOnly: false,
            plannerSettings: resolved.plannerSettings,
            planBlueprint: resolved.planBlueprint,
            blocks: finalBlocks,
            summary: rawSummary,
            reportUpdates: input.constraints.advanceReportProgress ? resolved.reportUpdates : null,
            model: attempt.model,
            ...(humanitiesContext
              ? {
                  humanitiesExpertApplied: true,
                  humanitiesStyle: humanitiesContext.counselorKey,
                  humanitiesAutoRepaired,
                  qualityWarnings,
                }
              : {}),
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

function resolveAdaptiveReasoningEffort(
  input: ReturnType<typeof sanitizeIncomingPayload>,
  currentWeekAnalysis: ReturnType<typeof analyzeCurrentWeek>,
  options: { isPatchRefinement?: boolean } = {},
): 'low' | 'medium' | 'high' {
  const isReportOnly = input.constraints.reportOnly;
  const isRefinement = Boolean(input.refinement);
  const isPatchRefinement = Boolean(options.isPatchRefinement);

  if (isReportOnly) {
    const complexNotes = input.counselorPrivateNotes.length > 1500 ||
      (input.refinement ? input.refinement.instruction.length : input.instruction.length) > 350;
    return complexNotes ? 'medium' : 'low';
  }

  if (isRefinement) {
    const refInstr = input.refinement?.instruction || '';
    if (isPatchRefinement) {
      const touchesReport = refinementReferencesReport(refInstr);
      const touchesPrevWeek = refinementReferencesPreviousWeek(refInstr);
      return (refInstr.length > 220 || touchesReport || touchesPrevWeek) ? 'medium' : 'low';
    }
    const targetDays = input.refinement?.draft.plannerSettings?.dayCount || input.planner.dayCount;
    const asksMultiWeek = targetDays >= 10 || /(?:دو\s*هفته|1[0-4]\s*روز)/.test(normalizePersianForAnalysis(refInstr));
    return asksMultiWeek ? 'high' : 'medium';
  }

  // Full next-week plan: reserve 'high' for multi-week, dense, empty-start, unlocked, or rich-notes plans; use 'medium' for routine 2-7 day continuations
  const normInstr = normalizePersianForAnalysis(input.instruction);
  const requestsMultiWeek = input.planner.dayCount >= 10 || /(?:دو\s*هفته|1[0-4]\s*روز)/.test(normInstr);
  const hasRichNotes = input.counselorPrivateNotes.length >= 400 || input.instruction.length >= 180;
  const isHighDensity = input.planner.rowCount >= 9;
  const isBlankWeekStart = currentWeekAnalysis.totalStudyPartsFilled === 0;
  const hasUnlockedHiddenDays = !input.constraints.preserveRestParts && input.planner.hiddenDays.length > 0;
  const activeNeglectedCount = (currentWeekAnalysis.neglectedSubjects || [])
    .filter((n) => n.reason !== 'unstarted_core').length;
  const hasManyGaps = (activeNeglectedCount + (currentWeekAnalysis.unreviewedSubjects?.length || 0)) >= 4;

  if (requestsMultiWeek || hasRichNotes || isHighDensity || isBlankWeekStart || hasUnlockedHiddenDays || hasManyGaps) {
    return 'high';
  }
  return 'medium';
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

    const counselorKey = resolveHumanitiesCounselorKey(callerProfile);
    if (!counselorKey) {
      return jsonResp({ error: 'این قابلیت فقط برای مشاوران مجاز رشته انسانی فعال است.' }, 403);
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
    if (!isHumanitiesInput(input)) {
      return jsonResp(
        { error: 'دستیار هوشمند برنامه‌ریزی منحصراً برای رشته ادبیات و علوم انسانی فعال است.' },
        400,
      );
    }
    if (input.constraints.reportOnly && !input.report) {
      return jsonResp(
        { error: 'جدول پیشرفت یا منابعی در صفحه ۴ برای رشته انسانی یافت نشد.' },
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

    const restPolicy = getRestAndHolidayPolicy(input);
    const isPatchRefinement = Boolean(
      input.refinement &&
      !isReportOnly &&
      !refinementNeedsLayoutChange(input.refinement.instruction),
    );
    const includeReportInPatch = Boolean(
      isPatchRefinement &&
      input.constraints.advanceReportProgress &&
      refinementReferencesReport(input.refinement?.instruction || ''),
    );
    const includePlanningSignals = !isReportOnly && !input.refinement;
    const currentWeekAnalysis = analyzeCurrentWeek(input.planner, {
      preserveRestParts: !restPolicy.stripPreviousRestMarkers,
      report: includePlanningSignals ? input.report : undefined,
      includePlanningSignals,
    });

    // Dedicated Humanities-only analysis & quality validation for admin and diar.
    // Match style against the open plan itself (e.g. if admin opens a diar student) while keeping caller auth strict.
    const effectiveCounselorKey = detectEffectiveHumanitiesCounselorStyle(input.planner, counselorKey);
    const humanitiesInsights = !isReportOnly
      ? analyzeHumanitiesCurrentWeek(input.planner, {
          counselorKey: effectiveCounselorKey,
          timeframe: input.profile.timeframe,
          academicYear: input.profile.academicYear,
          instruction: input.refinement ? input.refinement.instruction : input.instruction,
          report: input.report,
        })
      : null;
    const humanitiesContext: HumanitiesValidationContext | null = humanitiesInsights
      ? {
          counselorKey: effectiveCounselorKey,
          insights: humanitiesInsights,
          lateWeekNewTopics: currentWeekAnalysis.lateWeekNewTopics,
        }
      : null;

    const configuredEffortRaw = (
      Deno.env.get('AI_REASONING_EFFORT') ||
      Deno.env.get('ai_reasoning_effort') ||
      secrets.ai_reasoning_effort ||
      ''
    ).trim();
    const configuredEffort = configuredEffortRaw
      ? resolveReasoningEffortForRequest(configuredEffortRaw)
      : resolveAdaptiveReasoningEffort(input, currentWeekAnalysis, { isPatchRefinement });
    const effortSource: 'adaptive' | 'env' = configuredEffortRaw ? 'env' : 'adaptive';
    const startModelIndex = Math.max(
      0,
      Math.min(Math.max(0, modelsList.length - 1), input.constraints.startModelIndex),
    );

    const systemPrompt = input.refinement
      ? (isReportOnly
          ? buildReportOnlyRefineSystemPrompt()
          : (isPatchRefinement
              ? buildRefinePatchSystemPrompt(effectiveCounselorKey)
              : buildRefineSystemPrompt(effectiveCounselorKey)))
      : (isReportOnly
          ? buildReportOnlySystemPrompt()
          : buildSystemPrompt(effectiveCounselorKey));
    const userPrompt = JSON.stringify(
      buildUserPromptPayload(input, currentWeekAnalysis, {
        isPatchRefinement,
        humanitiesCounselorKey: effectiveCounselorKey,
        humanitiesInsights,
      }),
    );

    const schema = isReportOnly
      ? buildReportOnlySchema()
      : (isPatchRefinement
          ? buildRefinePatchSchema(includeReportInPatch)
          : buildResponseSchema(input.constraints.advanceReportProgress, restPolicy.allowRestInOutput));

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
            isPatchRefinement,
            humanitiesContext,
            requestStartedAt,
            startModelIndex,
            allowContinuation,
            parentSignal: requestAbort.signal,
            onProgress(ev) {
              const isDuplicateInitial = ev.stage === 'starting' && ev.attempt === startModelIndex + 1 && ev.pass === 1;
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
        isPatchRefinement,
        humanitiesContext,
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
