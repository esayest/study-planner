// Dedicated Humanities (ادبیات و علوم انسانی) expert knowledge, counselor style overlays
// (admin vs diar), anonymized exemplars, curriculum analysis & post-generation quality validator.
// Strictly PII-free and scoped exclusively to Humanities plans for admin and diar.

export type HumanitiesCounselorKey = 'admin' | 'diar';

export interface HumanitiesTextbookSpec {
  family: string;
  grade: 10 | 11 | 12;
  label: string;
  maxLessons: number;
  maxChapters?: number;
  emptyLessons?: readonly number[];
  styleHistoryLessons?: readonly number[];
  splitMode?: 'always' | 'recommended';
  heavyConceptual?: boolean;
  isGeneral?: boolean;
  note?: string;
}

export interface HumanitiesQualityWarning {
  severity: 'error' | 'warning';
  code:
    | 'invalid_textbook_unit'
    | 'fonoun_non_history_lesson'
    | 'multi_video_class_same_day'
    | 'orphan_paired_block'
    | 'mantegh_falsafeh_same_day'
    | 'heavy_analytical_overload'
    | 'heavy_lesson_unsplit'
    | 'unfinished_split_ignored'
    | 'tarikh_joghrafa_double_new'
    | 'blueprint_grid_mismatch'
    | 'missed_late_week_review'
    | 'vertical_slot_inversion';
  dayKey?: string;
  dayLabel?: string;
  partIndex?: number;
  message: string;
}

export interface HumanitiesIncompleteSplitSignal {
  dayKey: string;
  dayLabel: string;
  subject: string;
  family: string;
  grade: number | null;
  lessonNum: number | null;
  entry: string;
}

export interface HumanitiesBookBoundaryAlert {
  subject: string;
  family: string;
  grade: number;
  currentLesson: number;
  guidance: string;
}

export interface HumanitiesTypingStyleProfile {
  filledCellsAnalyzed: number;
  gradeNotation?: 'words' | 'digits' | 'mixed';
  lessonUnitField?: 'topic' | 'tests' | 'mixed';
  testWording?: 'compact' | 'with_hal_verb';
  videoPairWording?: 'edameh_jalseh' | 'nesf_takmil_brackets' | 'nesf_takmil_dash';
  splitLessonWording?: 'ta_nimeh_takmil' | 'nesf_takmil_dash';
  usesUnderscoreInTopic: boolean;
  usesBracketsInTests: boolean;
  usesPipeChar: boolean;
}

export interface HumanitiesWeekInsights {
  counselorStyle: HumanitiesCounselorKey;
  academicPhase?: string;
  schoolExamMode: boolean;
  usesFonounVideoClass: boolean;
  usesFonounStyleHistoryCadence: boolean;
  typingStyle?: HumanitiesTypingStyleProfile;
  incompleteSplitLessons?: HumanitiesIncompleteSplitSignal[];
  bookBoundaryAlerts?: HumanitiesBookBoundaryAlert[];
  detectedHeavySplitSubjects?: string[];
}

export interface HumanitiesExemplarPart {
  i: number;
  night?: boolean;
  topic: string;
  tests: string;
}

export interface HumanitiesExemplar {
  id: string;
  counselor: HumanitiesCounselorKey;
  archetype: string;
  dayCount: number;
  rowCount: number;
  hasNightRoutine: boolean;
  hasSchoolExam?: boolean;
  hasRestSlots?: boolean;
  description: string;
  days: Array<{ day: string; parts: HumanitiesExemplarPart[] }>;
}

// Verified against official Iranian chap.sch.ir textbooks (1404-1406) & real admin/diar plans
export const HUMANITIES_TEXTBOOK_SPECS: readonly HumanitiesTextbookSpec[] = [
  // Grade 10
  {
    family: 'fonoun',
    grade: 10,
    label: 'علوم و فنون ۱۰',
    maxLessons: 12,
    maxChapters: 4,
    styleHistoryLessons: [1, 4, 7, 10],
    note: 'دروس ۱، ۴، ۷، ۱۰ تاریخ ادبیات و سبک‌شناسی؛ دروس ۲/۵/۸/۱۱ موسیقی شعر و ۳/۶/۹/۱۲ آرایه',
  },
  { family: 'arabi', grade: 10, label: 'عربی ۱۰', maxLessons: 8 },
  {
    family: 'jameeh',
    grade: 10,
    label: 'جامعه‌شناسی ۱۰',
    maxLessons: 16,
    maxChapters: 2,
    emptyLessons: [14],
    note: 'درس ۱۴ خالی/آزاد است؛ پس از درس ۱۳ مستقیماً درس ۱۵ می‌آید و پس از ۱۶ کتاب تمام می‌شود',
  },
  { family: 'tarikh', grade: 10, label: 'تاریخ ۱۰', maxLessons: 16, maxChapters: 3 },
  { family: 'joghrafa', grade: 10, label: 'جغرافیا ۱۰', maxLessons: 10, maxChapters: 3 },
  { family: 'mantegh', grade: 10, label: 'منطق', maxLessons: 10, heavyConceptual: true },
  { family: 'eghtesad', grade: 10, label: 'اقتصاد', maxLessons: 14, maxChapters: 4 },
  { family: 'riyazi', grade: 10, label: 'ریاضی و آمار ۱۰', maxLessons: 12, maxChapters: 4 },
  { family: 'farsi', grade: 10, label: 'فارسی ۱۰', maxLessons: 18, maxChapters: 8, emptyLessons: [4, 15], isGeneral: true },
  { family: 'dini', grade: 10, label: 'دینی ۱۰', maxLessons: 12, isGeneral: true },
  { family: 'zaban', grade: 10, label: 'زبان ۱۰', maxLessons: 4, isGeneral: true },

  // Grade 11
  {
    family: 'fonoun',
    grade: 11,
    label: 'علوم و فنون ۱۱',
    maxLessons: 12,
    maxChapters: 4,
    styleHistoryLessons: [1, 4, 7, 10],
    note: 'دروس ۱، ۴، ۷، ۱۰ تاریخ ادبیات و سبک‌شناسی (عراقی و هندی)',
  },
  { family: 'arabi', grade: 11, label: 'عربی ۱۱', maxLessons: 7 },
  { family: 'jameeh', grade: 11, label: 'جامعه‌شناسی ۱۱', maxLessons: 15, maxChapters: 4 },
  { family: 'tarikh', grade: 11, label: 'تاریخ ۱۱', maxLessons: 16, maxChapters: 4 },
  { family: 'joghrafa', grade: 11, label: 'جغرافیا ۱۱', maxLessons: 11, maxChapters: 4 },
  { family: 'falsafeh', grade: 11, label: 'فلسفه ۱۱', maxLessons: 11, maxChapters: 3, heavyConceptual: true },
  {
    family: 'ravanshenasi',
    grade: 11,
    label: 'روان‌شناسی',
    maxLessons: 8,
    splitMode: 'recommended',
    note: '۸ درس حجیم؛ معمولاً هر درس در ۲ پارت (تا نیمه/نصف + تکمیل) مطالعه و با ۳۰-۴۰ تست مرور می‌شود',
  },
  { family: 'riyazi', grade: 11, label: 'ریاضی و آمار ۱۱', maxLessons: 7, maxChapters: 3 },
  { family: 'farsi', grade: 11, label: 'فارسی ۱۱', maxLessons: 18, maxChapters: 8, emptyLessons: [4, 13], isGeneral: true },
  { family: 'dini', grade: 11, label: 'دینی ۱۱', maxLessons: 12, isGeneral: true },
  { family: 'zaban', grade: 11, label: 'زبان ۱۱', maxLessons: 3, isGeneral: true },

  // Grade 12
  {
    family: 'fonoun',
    grade: 12,
    label: 'علوم و فنون ۱۲',
    maxLessons: 12,
    maxChapters: 4,
    styleHistoryLessons: [1, 4, 7, 10],
    note: 'دروس ۱، ۴، ۷، ۱۰ تاریخ ادبیات و سبک‌شناسی (بازگشت، بیداری و معاصر)',
  },
  { family: 'arabi', grade: 12, label: 'عربی ۱۲', maxLessons: 5 },
  { family: 'jameeh', grade: 12, label: 'جامعه‌شناسی ۱۲', maxLessons: 10 },
  {
    family: 'tarikh',
    grade: 12,
    label: 'تاریخ ۱۲',
    maxLessons: 12,
    splitMode: 'recommended',
    note: '۱۲ درس حجیم و تشریحی‌محور؛ برای مطالعه اول معمولاً در ۲ پارت (تا نیمه/نصف + تکمیل) تقسیم می‌شود',
  },
  {
    family: 'joghrafa',
    grade: 12,
    label: 'جغرافیا ۱۲',
    maxLessons: 6,
    maxChapters: 3,
    splitMode: 'always',
    note: 'فقط ۶ درس بسیار حجیم دارد؛ مطالعه اول هر درس حتماً در ۲ پارت (تا نیمه/نصف + تکمیل) تقسیم شود و هرگز درس ۷ به بعد نگذار',
  },
  { family: 'falsafeh', grade: 12, label: 'فلسفه ۱۲', maxLessons: 12, maxChapters: 3, heavyConceptual: true },
  { family: 'riyazi', grade: 12, label: 'ریاضی و آمار ۱۲', maxLessons: 8, maxChapters: 3 },
  {
    family: 'farsi',
    grade: 12,
    label: 'فارسی ۱۲',
    maxLessons: 18,
    maxChapters: 8,
    emptyLessons: [4, 15],
    splitMode: 'recommended',
    isGeneral: true,
    note: 'دروس ۴ و ۱۵ آزادند؛ هر درس جدید بهتر است در ۲ بخش (قلمرو فکری + قلمرو ادبی و زبانی، یا نصف + تکمیل) با تمرین تشریحی خوانده شود',
  },
  { family: 'dini', grade: 12, label: 'دینی ۱۲', maxLessons: 10, isGeneral: true },
  { family: 'zaban', grade: 12, label: 'زبان ۱۲', maxLessons: 3, isGeneral: true },
  { family: 'salamat', grade: 12, label: 'سلامت و بهداشت ۱۲', maxLessons: 14, maxChapters: 6, isGeneral: true },
];

const SPEC_BY_KEY = new Map<string, HumanitiesTextbookSpec>(
  HUMANITIES_TEXTBOOK_SPECS.map((s) => [`${s.family}:${s.grade}`, s]),
);

const SINGLE_GRADE_BY_FAMILY: Record<string, 10 | 11 | 12> = {
  mantegh: 10,
  eghtesad: 10,
  ravanshenasi: 11,
  salamat: 12,
};

const ANALYTICAL_HUMANITIES_FAMILIES = new Set(['riyazi', 'falsafeh', 'mantegh', 'arabi', 'fonoun']);
const SAME_DAY_PAIRED_VIDEO_FAMILIES = new Set(['fonoun', 'arabi', 'riyazi']);
const GENERAL_FINAL_FAMILIES = new Set(['farsi', 'dini', 'zaban', 'salamat']);

const FONOUN_STYLE_HISTORY_SET = new Set([1, 4, 7, 10]);

export function resolveHumanitiesCounselorKey(
  profile: { role?: string | null; username?: string | null } | null | undefined,
): HumanitiesCounselorKey | null {
  if (!profile) return null;
  const uname = String(profile.username || '').trim().toLowerCase();
  if (uname === 'diar') return 'diar';
  if (profile.role === 'admin') return 'admin';
  return null;
}

export function isHumanitiesInput(input: {
  profile?: { fieldOfStudy?: string };
  report?: { streamKey?: string };
}): boolean {
  const streamKey = String(input.report?.streamKey || '').trim();
  if (streamKey && streamKey !== 'humanities') return false;
  const field = String(input.profile?.fieldOfStudy || '').trim();
  if (field) {
    if (field.includes('معارف')) return false;
    return field === 'ادبیات و علوم انسانی' || field.includes('انسانی');
  }
  return streamKey === 'humanities';
}

function toLatinDigitsH(str: string): string {
  return String(str || '')
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660));
}

function toPersianDigitsH(val: string | number): string {
  return String(val).replace(/[0-9]/g, (d) => String.fromCharCode(0x06f0 + Number(d)));
}

function normFaH(str: string): string {
  return toLatinDigitsH(str)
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

export function getHumanitiesTextbookSpec(family: string, grade: number | null): HumanitiesTextbookSpec | null {
  const resolvedGrade = grade ?? SINGLE_GRADE_BY_FAMILY[family] ?? null;
  if (!resolvedGrade) return null;
  return SPEC_BY_KEY.get(`${family}:${resolvedGrade}`) || null;
}

function detectHumanitiesFamily(normText: string): string {
  if (!normText) return '';
  let s = ` ${normText} `;
  if (/(^|[^آ-ی])(?:امتحان|آزمون|ازمون|شبیه\s*ساز|تحلیل\s*آزمون)(?=$|[^آ-ی])/.test(s)) {
    // Keep subject if exam cell explicitly names a subject for exam-mode detection, otherwise 'exam'
    if (/^\s*(?:امتحان|آزمون|ازمون)\s/.test(normText)) return 'exam';
  }
  if (/(^|[^آ-ی])(?:جبرانی|جبران)(?=$|[^آ-ی])/.test(s)) return 'catchup';
  if (/(^|[^آ-ی])(?:علوم\s*(?:و\s*)?فنون|فنون|تاریخ\s+ادبیات(?!\s+فارسی)|سبک\s*(?:شناسی|خراسانی|عراقی|هندی|بازگشت)|عروض|قافیه|آرایه|ارایه|قرابت|سماعی|اختیار\s*زبانی)(?=$|[^آ-ی])/.test(s)) return 'fonoun';
  if (/(^|[^آ-ی])(?:ریاضی\s*(?:و\s*)?آمار|ریاضی|آمار|امار|احتمال|شمارش|دنباله|الگو)(?=$|[^آ-ی])/.test(s)) return 'riyazi';
  if (/(^|[^آ-ی])(?:عربی|عرب)(?=$|[^آ-ی])/.test(s)) return 'arabi';
  if (/(^|[^آ-ی])(?:فلسفه)(?=$|[^آ-ی])/.test(s)) return 'falsafeh';
  if (/(^|[^آ-ی])(?:منطق)(?=$|[^آ-ی])/.test(s)) return 'mantegh';
  if (/(^|[^آ-ی])(?:اقتصاد)(?=$|[^آ-ی])/.test(s)) return 'eghtesad';
  if (/(^|[^آ-ی])(?:روان\s*شناسی|روانشناسی)(?=$|[^آ-ی])/.test(s)) return 'ravanshenasi';
  if (/(^|[^آ-ی])(?:جامعه)(?=$|[^آ-ی])/.test(s)) return 'jameeh';
  if (/(^|[^آ-ی])(?:تاریخ)(?=$|[^آ-ی])/.test(s)) return 'tarikh';
  if (/(^|[^آ-ی])(?:جغرافی|جغرافیا)(?=$|[^آ-ی])/.test(s)) return 'joghrafa';
  if (/(^|[^آ-ی])(?:فارسی|ادبیات\s+فارسی|دستور\s*جعفری|گنج\s*حکمت|قلمرو)(?=$|[^آ-ی])/.test(s)) return 'farsi';
  if (/(^|[^آ-ی])(?:دینی|دین\s*(?:و\s*)?زندگی)(?=$|[^آ-ی])/.test(s)) return 'dini';
  if (/(^|[^آ-ی])(?:زبان|انگلیسی)(?=$|[^آ-ی])/.test(s)) return 'zaban';
  if (/(^|[^آ-ی])(?:سلامت|بهداشت)(?=$|[^آ-ی])/.test(s)) return 'salamat';
  if (/(^|[^آ-ی])(?:هوش|استعداد\s+معلمی)(?=$|[^آ-ی])/.test(s)) return 'hoosh';
  if (/(^|[^آ-ی])(?:مهارت\s*معلمی|تعلیم\s*و\s*تربیت|قرائتی)(?=$|[^آ-ی])/.test(s)) return 'maharat';
  return '';
}

function detectGradeNum(normText: string, family: string): number | null {
  if (family && SINGLE_GRADE_BY_FAMILY[family]) return SINGLE_GRADE_BY_FAMILY[family];
  if (/(?:^|[^آ-ی])دهم(?=$|[^آ-ی])/.test(normText)) return 10;
  if (/(?:^|[^آ-ی])یازدهم(?=$|[^آ-ی])/.test(normText)) return 11;
  if (/(?:^|[^آ-ی])دوازدهم(?=$|[^آ-ی])/.test(normText)) return 12;

  // Match explicit grade immediately after subject token (e.g. "جامعه 10", "فنون 12", "تاریخ 11")
  const afterSubj = normText.match(
    /(?:فنون|عربی|جامعه|تاریخ|جغرافیا|جغرافی|فلسفه|ریاضی|فارسی|دینی|زبان)\s*(?:شناسی)?\s*(10|11|12)(?=$|[^0-9])/,
  );
  if (afterSubj) return parseInt(afterSubj[1], 10);
  return null;
}

// Extracts explicit textbook lesson numbers ("درس X", "مرور درس XوY", "مرور XوY") while ignoring session ("جلسه"), page ("ص"), test count ("۱۵ تست"), and chapter-scoped ("فصل ۱ درس ۲") numbers.
function extractTextbookLessons(normText: string, family: string): number[] {
  if (!normText) return [];
  // Ignore cells whose primary unit is a video class session ("جلسه 22", "ج 14") unless they also explicitly write "درس X"
  const hasExplicitDars = /(?:^|[^آ-ی])(?:درس|دروس)\s*[:.]?\s*\d{1,2}/.test(normText);
  const isChapterScoped = /(?:^|[^آ-ی])فصل\s*\d{1,2}\s*(?:درس|دروس)\s*\d{1,2}/.test(normText);
  if (isChapterScoped) return [];
  if (/(?:^|[^آ-ی])(?:جلسه|جلسات|ج\s*\d+|ص\s*\d+|صفحه\s*\d+)/.test(normText) && !hasExplicitDars) {
    return [];
  }

  const out = new Set<number>();
  const addNums = (segment: string) => {
    // Reject trailing quantifiers right after a number (e.g., "15 تست", "20 تمرین")
    const cleaned = segment
      .replace(/\d{1,3}\s*(?:تست|سوال|سؤال|تمرین|دقیقه|ساعت|صفحه|ص|بیت|پارت|درصد|%)/g, ' ');
    // Expand simple consecutive ranges only up to 4 items; otherwise endpoints
    const rangeMatches = cleaned.matchAll(/(\d{1,2})\s*(?:تا|الی)\s*(\d{1,2})/g);
    for (const rm of rangeMatches) {
      const a = parseInt(rm[1], 10);
      const b = parseInt(rm[2], 10);
      if (a >= 1 && a <= 30) out.add(a);
      if (b >= 1 && b <= 30) out.add(b);
    }
    const strippedRanges = cleaned.replace(/\d{1,2}\s*(?:تا|الی)\s*\d{1,2}/g, ' ');
    const singles = strippedRanges.match(/\d{1,2}/g) || [];
    for (const s of singles) {
      const n = parseInt(s, 10);
      if (n >= 1 && n <= 30) out.add(n);
    }
  };

  // Pattern 1: explicit "درس X" / "دروس X و Y" / "درس XوY"
  const darsRe = /(?:^|[^آ-ی])(?:درس|دروس)\s*[:.]?\s*(\d{1,2}(?:\s*(?:و|تا|الی|،|,|-)\s*\d{1,2})*)/g;
  let m: RegExpExecArray | null;
  while ((m = darsRe.exec(normText)) !== null) {
    // Guard against "<N> درس" quantifier or "درس X تست"
    const after = normText.slice(m.index + m[0].length).trim();
    if (/^(?:تست|سوال|سؤال|تمرین|صفحه|دقیقه)/.test(after)) continue;
    addNums(m[1]);
  }

  // Pattern 2: "<subject> <grade?> مرور XوY" (e.g. "جامعه دهم مرور 12و13", "جغرافیا دهم مرور 9و10")
  if (out.size === 0 && family !== 'riyazi' && !/(?:جلسه|ج\s*\d+|مبحث|فصل|ص\s*\d+)/.test(normText)) {
    const revRe = /(?:^|[^آ-ی])مرور\s+(\d{1,2}(?:\s*(?:و|تا|الی|،|,)\s*\d{1,2})*)(?=$|[^0-9آ-ی]|\s*(?:\+|،|-|\|))/g;
    while ((m = revRe.exec(normText)) !== null) {
      const after = normText.slice(m.index + m[0].length).trim();
      if (/^(?:تست|سوال|سؤال|تمرین|صفحه|دقیقه|جلسه|فصل|مبحث|بیت)/.test(after)) continue;
      addNums(m[1]);
    }
  }

  return Array.from(out).sort((a, b) => a - b);
}

function isExamOrQuizCell(normCombined: string): boolean {
  if (!normCombined) return false;
  return /(?:^|[^آ-ی])(?:آزمون(?:ک)?|ازمون(?:ک)?|امتحان|کوییز|کوئیز|شبیه\s*ساز|تحلیل\s*(?:آزمون|ازمون))(?=$|[^آ-ی])/.test(normCombined);
}

function isVideoClassCell(normCombined: string): boolean {
  if (!normCombined) return false;
  if (isExamOrQuizCell(normCombined)) return false;
  if (/(?:^|[^آ-ی])(?:مرور|جمع\s*بندی|تورق)(?=$|[^آ-ی])/.test(normCombined)) return false;
  return /(?:^|[^آ-ی])(?:جلسه\s*\d+|ادامه\s*جلسه|کلاس|فیلم|ویدیو|ویدئو|بررسی\s*پیشرفته|عطری|فلاح|کرمی|جواهری|جلالی|قاضی|واعظی|گلاب|خاکساری|قیومی|قریشی|محمدزاده)(?=$|[^آ-ی0-9])/.test(normCombined);
}

function isReviewOnlyCell(normCombined: string): boolean {
  if (!normCombined) return false;
  // "مرور جزوه جلسه X" is always a review of an already-watched class, even when paired with "تست آموزشی"
  if (/(?:^|[^آ-ی])مرور\s*جزوه(?=$|[^آ-ی])/.test(normCombined)) return true;
  const hasReview = /(?:^|[^آ-ی])(?:مرور|تورق|جمع\s*بندی|تثبیت|جبرانی|جبران|رفع\s*اشکال|نشان\s*دار|تست\s*مروری|مرور\s*شب\s*امتحان|مرور\s*قبل\s*از\s*امتحان)(?=$|[^آ-ی])/.test(normCombined);
  const hasNewCue = /(?:^|[^آ-ی])(?:تست\s*(?:آموزشی|اموزشی)|مطالعه\s*درس|تدریس\s*درس|تا\s*نیمه|تکمیل\s*درس|پیش\s*خوانی)(?=$|[^آ-ی])/.test(normCombined);
  return hasReview && !hasNewCue;
}

function isPureDrillOrHomeworkCell(normCombined: string): boolean {
  if (!normCombined) return false;
  if (/(?:^|[^آ-ی])(?:جلسه\s*\d+|مطالعه\s*درس|تدریس|درسنامه|تا\s*نیمه|تکمیل\s*درس)(?=$|[^آ-ی])/.test(normCombined)) return false;
  return /(?:^|[^آ-ی])(?:تکلیف|حل\s*\d+\s*تست|بانک\s*تست|تست\s*های\s*باقی)(?=$|[^آ-ی])/.test(normCombined);
}

function isFonounStyleHistoryReading(family: string, normCombined: string, lessons: number[], isVideo: boolean): boolean {
  if (family !== 'fonoun' || isVideo) return false;
  if (/(?:تاریخ\s*ادبیات|سبک\s*(?:شناسی|خراسانی|عراقی|هندی|بازگشت))/.test(normCombined)) return true;
  return lessons.length > 0 && lessons.every((l) => FONOUN_STYLE_HISTORY_SET.has(l)) &&
    !/(?:عروض|قافیه|آرایه|ارایه|موسیقی)/.test(normCombined);
}

function isFirstHalfSplitCell(normCombined: string): boolean {
  return /(?:^|[^آ-ی])(?:تا\s*نیمه|نیمه\s*اول|نصف|بخش\s*اول|بخش\s*1|پارت\s*اول|پارت\s*1|قسمت\s*اول|قسمت\s*1|قلمرو\s*فکری)(?=$|[^آ-ی0-9])/.test(normCombined);
}

function isSecondHalfSplitCell(normCombined: string): boolean {
  return /(?:^|[^آ-ی])(?:تکمیل|نیمه\s*دوم|ادامه|بخش\s*دوم|بخش\s*2|پارت\s*دوم|پارت\s*2|قسمت\s*دوم|قسمت\s*2|تا\s*آخر\s*درس|(?:قلمرو\s*)?ادبی\s*و\s*زبانی|قلمرو\s*ادبی)(?=$|[^آ-ی0-9])/.test(normCombined);
}

function detectJalaliAcademicPhase(timeframe: string, academicYear: string): string | undefined {
  const combined = normFaH(`${timeframe} ${academicYear}`);
  if (!combined) return undefined;
  if (/خرداد/.test(combined)) return 'خرداد (ایام امتحانات نهایی و جمع‌بندی تورق سریع کنکور)';
  if (/اردیبهشت|اردی\s*بهشت/.test(combined)) return 'اردیبهشت (آمادگی فشرده امتحانات نهایی + آزمون‌های جامع کنکور)';
  if (/فروردین/.test(combined)) return 'فروردین (جمع‌بندی طلایی، مرور دروس پایه و دوازدهم و شروع آزمون‌های جامع)';
  if (/بهمن|اسفند/.test(combined)) return 'بهمن و اسفند (پیشروی نیم‌سال دوم دوازدهم + جمع‌بندی دروس پایه و تمرین تشریحی نهایی)';
  if (/دی(?=$|[^آ-ی])/.test(combined)) return 'دی‌ماه (ایام امتحانات نیم‌سال اول و جمع‌بندی نیم‌سال اول + حفظ ریتم پایه و تشریحی دوازدهم)';
  if (/مهر|آبان|ابان|آذر|اذر/.test(combined)) return 'پاییز (پیشروی منظم نیم‌سال اول پایه و دوازدهم + تثبیت مرورهای دوره‌ای)';
  if (/تیر|مرداد|امرداد|شهریور/.test(combined)) return 'تابستان (جمع‌بندی و پیشروی دروس پایه دهم و یازدهم + پیش‌خوانی سبک دوازدهم)';
  return undefined;
}

// Deterministically extracts actual counselor typing conventions from the open week so the model mirrors them verbatim.
export function extractHumanitiesTypingStyle(planner: {
  rowCount: number;
  hasNightRoutine: boolean;
  orderedDays: Array<{ key: string; label?: string }>;
  hiddenDays: string[];
  blocks: Array<Record<string, { topic: string; tests: string; rest?: boolean; hidden?: boolean }>>;
}): HumanitiesTypingStyleProfile | undefined {
  const hiddenSet = new Set(planner.hiddenDays || []);
  let filledCells = 0;
  let gradeWordsCount = 0;
  let gradeDigitsCount = 0;
  let lessonInTopicCount = 0;
  let lessonInTestsOnlyCount = 0;
  let halVerbCount = 0;
  let compactTestCount = 0;
  let edamehJalsehCount = 0;
  let nesfBracketCount = 0;
  let nesfDashVideoCount = 0;
  let taNimehCount = 0;
  let nesfDashLessonCount = 0;
  let usesUnderscoreInTopic = false;
  let usesBracketsInTests = false;
  let usesPipeChar = false;

  const studyRows = planner.hasNightRoutine ? Math.max(0, planner.rowCount - 1) : planner.rowCount;
  const digitGradeRe = /(?:فنون|عربی|جامعه|تاریخ|جغرافیا|جغرافی|فلسفه|ریاضی|فارسی|دینی|زبان)\s*(?:شناسی)?\s*(?:10|11|12)(?=$|[^0-9])/;
  const wordGradeRe = /(?:^|[^آ-ی])(?:دهم|یازدهم|دوازدهم)(?=$|[^آ-ی])/;
  const unitRe = /(?:^|[^آ-ی])(?:درس|دروس|مرور)\s*\d{1,2}/;

  for (const day of planner.orderedDays || []) {
    if (hiddenSet.has(day.key)) continue;
    for (let r = 0; r < planner.rowCount; r++) {
      const cell = planner.blocks[r]?.[day.key];
      if (!cell || cell.rest === true || cell.hidden === true) continue;
      const topic = (cell.topic || '').trim();
      const tests = (cell.tests || '').trim();
      if (!topic && !tests) continue;

      filledCells++;
      if (topic.includes('_')) usesUnderscoreInTopic = true;
      if (tests.includes('[') || tests.includes(']')) usesBracketsInTests = true;
      if (topic.includes('|') || tests.includes('|')) usesPipeChar = true;

      if (r >= studyRows) continue;

      const normTopic = normFaH(topic);
      const normTests = normFaH(tests);
      const normCombined = `${normTopic} ${normTests}`.trim();

      if (wordGradeRe.test(normTopic)) gradeWordsCount++;
      else if (digitGradeRe.test(normTopic)) gradeDigitsCount++;

      const hasUnitInTopic = unitRe.test(normTopic);
      const hasUnitInTests = unitRe.test(normTests);
      if (hasUnitInTopic) lessonInTopicCount++;
      else if (hasUnitInTests && !isVideoClassCell(normCombined)) lessonInTestsOnlyCount++;

      if (/(?:^|[^آ-ی])حل\s*\d{1,3}\s*(?:تست|سوال|سؤال)/.test(normTests)) {
        halVerbCount++;
      } else if (/(?:^|[^آ-ی])\d{1,3}\s*(?:تست|تمرین|سوال|سؤال)/.test(normTests)) {
        compactTestCount++;
      }

      if (/(?:^|[^آ-ی])ادامه\s*جلسه/.test(normCombined)) edamehJalsehCount++;
      if (/\[(?:نصف|تکمیل)\]/.test(tests)) nesfBracketCount++;
      if (/(?:^|[^آ-ی])جلسه\s*\d+\s*[-–—]\s*(?:نصف|تکمیل)/.test(normTests)) nesfDashVideoCount++;

      if (/(?:^|[^آ-ی])تا\s*نیمه/.test(normCombined)) taNimehCount++;
      if (!isVideoClassCell(normCombined) && /[-–—]\s*(?:نصف|تکمیل)(?=$|[^آ-ی])/.test(normTests)) {
        nesfDashLessonCount++;
      }
    }
  }

  if (filledCells === 0) return undefined;

  let gradeNotation: HumanitiesTypingStyleProfile['gradeNotation'];
  if (gradeWordsCount >= 2 && gradeDigitsCount === 0) gradeNotation = 'words';
  else if (gradeDigitsCount >= 2 && gradeWordsCount === 0) gradeNotation = 'digits';
  else if (gradeWordsCount >= 2 && gradeDigitsCount >= 2) {
    gradeNotation = gradeWordsCount >= gradeDigitsCount * 2
      ? 'words'
      : (gradeDigitsCount >= gradeWordsCount * 2 ? 'digits' : 'mixed');
  } else if (gradeWordsCount > gradeDigitsCount) gradeNotation = 'words';
  else if (gradeDigitsCount > gradeWordsCount) gradeNotation = 'digits';

  let lessonUnitField: HumanitiesTypingStyleProfile['lessonUnitField'];
  if (lessonInTopicCount > 0 || lessonInTestsOnlyCount > 0) {
    if (lessonInTopicCount >= lessonInTestsOnlyCount * 2) lessonUnitField = 'topic';
    else if (lessonInTestsOnlyCount >= lessonInTopicCount * 2) lessonUnitField = 'tests';
    else lessonUnitField = 'mixed';
  }

  let testWording: HumanitiesTypingStyleProfile['testWording'];
  if (halVerbCount > 0 || compactTestCount > 0) {
    testWording = halVerbCount >= compactTestCount ? 'with_hal_verb' : 'compact';
  }

  let videoPairWording: HumanitiesTypingStyleProfile['videoPairWording'];
  if (nesfBracketCount > 0 && nesfBracketCount >= edamehJalsehCount) videoPairWording = 'nesf_takmil_brackets';
  else if (edamehJalsehCount > 0) videoPairWording = 'edameh_jalseh';
  else if (nesfDashVideoCount > 0) videoPairWording = 'nesf_takmil_dash';

  let splitLessonWording: HumanitiesTypingStyleProfile['splitLessonWording'];
  if (taNimehCount > 0 && taNimehCount >= nesfDashLessonCount) splitLessonWording = 'ta_nimeh_takmil';
  else if (nesfDashLessonCount > 0) splitLessonWording = 'nesf_takmil_dash';

  return {
    filledCellsAnalyzed: filledCells,
    ...(gradeNotation ? { gradeNotation } : {}),
    ...(lessonUnitField ? { lessonUnitField } : {}),
    ...(testWording ? { testWording } : {}),
    ...(videoPairWording ? { videoPairWording } : {}),
    ...(splitLessonWording ? { splitLessonWording } : {}),
    usesUnderscoreInTopic,
    usesBracketsInTests,
    usesPipeChar,
  };
}

// Infers whether an open plan clearly follows admin vs diar conventions (e.g. when admin opens a diar student).
export function detectEffectiveHumanitiesCounselorStyle(
  planner: {
    rowCount: number;
    hasNightRoutine: boolean;
    orderedDays: Array<{ key: string; label?: string }>;
    hiddenDays: string[];
    blocks: Array<Record<string, { topic: string; tests: string; rest?: boolean; hidden?: boolean }>>;
  },
  callerCounselorKey: HumanitiesCounselorKey,
): HumanitiesCounselorKey {
  const hiddenSet = new Set(planner.hiddenDays || []);
  let adminScore = 0;
  let diarScore = 0;

  for (const day of planner.orderedDays || []) {
    if (hiddenSet.has(day.key)) continue;
    for (let r = 0; r < planner.rowCount; r++) {
      const cell = planner.blocks[r]?.[day.key];
      if (!cell || cell.rest === true || cell.hidden === true) continue;
      const topic = (cell.topic || '').trim();
      const tests = (cell.tests || '').trim();
      if (!topic && !tests) continue;

      const normTopic = normFaH(topic);
      const normTests = normFaH(tests);
      const normCombined = `${normTopic} ${normTests}`.trim();

      // Strong diar markers
      if (/\[(?:نصف|تکمیل|هر\s*درس|تدریس|با\s*درسنامه|ص\s*\d+)\]/.test(tests)) diarScore += 2;
      if (/(?:^|\s)_\s*(?:درسنامه|کتاب\s*درسی|بررسی\s*پیشرفته|سبک|کتاب\s*اصلی|حل\s*\d+)/.test(normCombined)) diarScore += 2;
      if (/(?:^|[^آ-ی])حل\s*\d{1,3}\s*(?:تست|سوال|سؤال)/.test(normTests)) diarScore += 1;
      if (/(?:^|[^آ-ی])(?:سماعی|دیجی\s*ماز|اختیار\s*زبانی|مرور\s*جزوه\s*جلسه)(?=$|[^آ-ی])/.test(normCombined)) diarScore += 2;

      // Strong admin markers
      if (/(?:^|[^آ-ی])ادامه\s*جلسه\s*\d+/.test(normTests)) adminScore += 2;
      if (/(?:^|[^آ-ی])تا\s*نیمه(?=$|[^آ-ی])/.test(normTests)) adminScore += 2;
      if (/(?:^|[^آ-ی])مرور\s*ج\s*\d+/.test(normTests)) adminScore += 2;
      if (/(?:^|[^آ-ی])قلمرو\s*(?:فکری|ادبی)/.test(normCombined)) adminScore += 2;
      if (/(?:^|[^آ-ی])(?:دهم|یازدهم|دوازدهم)\s+(?:درس|مرور)\s*\d+/.test(normTopic)) adminScore += 1;
      if (/(?:^|[^آ-ی])(?:10|15|20|30)\s*تست\s*(?:آموزشی|اموزشی|مروری|آ)(?=$|[^آ-ی])/.test(normTests) && !/حل\s*\d+/.test(normTests)) {
        adminScore += 1;
      }
    }
  }

  if (callerCounselorKey === 'admin' && diarScore >= 3 && diarScore >= adminScore * 2) {
    return 'diar';
  }
  if (callerCounselorKey === 'diar' && adminScore >= 3 && adminScore >= diarScore * 2) {
    return 'admin';
  }
  return callerCounselorKey;
}

// Computes Humanities-specific curriculum, split-lesson carryover, and video-cadence signals from the current week.
export function analyzeHumanitiesCurrentWeek(
  planner: {
    rowCount: number;
    hasNightRoutine: boolean;
    orderedDays: Array<{ key: string; label: string }>;
    hiddenDays: string[];
    blocks: Array<Record<string, { topic: string; tests: string; rest?: boolean; hidden?: boolean }>>;
  },
  options: {
    counselorKey: HumanitiesCounselorKey;
    timeframe?: string;
    academicYear?: string;
    instruction?: string;
    report?: {
      videoClasses?: Array<{ subject: string; source: string; progress: string }>;
      progress?: Array<{ gradeKey: string; subjectId: string; status: string }>;
    };
  },
): HumanitiesWeekInsights {
  const hiddenSet = new Set(planner.hiddenDays || []);
  const studyRows = planner.hasNightRoutine ? planner.rowCount - 1 : planner.rowCount;

  let schoolExamCells = 0;
  let usesFonounVideoClass = false;
  const fonounTextbookLessonsSeen = new Set<number>();
  const splitSubjectsSeen = new Set<string>();

  // Track last-seen textbook lesson per (family, grade) & open half-splits
  const maxLessonByBook = new Map<string, { family: string; grade: number; lesson: number; subjectLabel: string }>();
  const openHalfSplits = new Map<string, HumanitiesIncompleteSplitSignal>();

  const videoClasses = options.report?.videoClasses || [];
  for (const vc of videoClasses) {
    const vcNorm = normFaH(`${vc.subject} ${vc.source} ${vc.progress}`);
    if (/(?:فنون|عطری|قاضی)/.test(vcNorm)) {
      usesFonounVideoClass = true;
    }
  }

  for (let dIdx = 0; dIdx < planner.orderedDays.length; dIdx++) {
    const day = planner.orderedDays[dIdx];
    if (hiddenSet.has(day.key)) continue;

    for (let r = 0; r < studyRows; r++) {
      const cell = planner.blocks[r]?.[day.key];
      if (!cell || cell.rest === true || cell.hidden === true) continue;
      const topic = (cell.topic || '').trim();
      const tests = (cell.tests || '').trim();
      if (!topic && !tests) continue;

      const normTopic = normFaH(topic);
      const normCombined = normFaH(`${topic} ${tests}`);
      const family = detectHumanitiesFamily(normTopic) || detectHumanitiesFamily(normCombined);
      const grade = detectGradeNum(normCombined, family);

      if (/(?:امتحان\s*(?:دینی|عربی|تاریخ|جامعه|ریاضی|فلسفه|جغرافیا|فارسی|زبان|فنون|اقتصاد|منطق|روانشناسی)|مرور\s*شب\s*امتحان|مرور\s*قبل\s*از\s*امتحان)/.test(normCombined)) {
        schoolExamCells++;
      }

      if (family === 'fonoun' && isVideoClassCell(normCombined)) {
        usesFonounVideoClass = true;
      }

      const lessons = extractTextbookLessons(normCombined, family);
      const isVid = isVideoClassCell(normCombined);

      if (family === 'fonoun' && !isVid && lessons.length > 0) {
        for (const l of lessons) fonounTextbookLessonsSeen.add(l);
      }

      if (family && grade && lessons.length > 0 && !isVid) {
        const spec = getHumanitiesTextbookSpec(family, grade);
        if (spec) {
          const highest = Math.max(...lessons);
          const bookKey = `${family}:${grade}`;
          const prev = maxLessonByBook.get(bookKey);
          if (!prev || highest > prev.lesson) {
            maxLessonByBook.set(bookKey, {
              family,
              grade,
              lesson: highest,
              subjectLabel: spec.label,
            });
          }
        }
      }

      // Track half-split lessons ("تا نیمه" / "نصف") and clear once "تکمیل" / "ادامه" / "مرور" arrives
      if (family && !isVid) {
        const primaryLesson = lessons.length > 0 ? lessons[0] : null;
        const splitKey = `${family}:${grade ?? 'x'}:${primaryLesson ?? 'x'}`;
        const spec = getHumanitiesTextbookSpec(family, grade);
        const subjDisplay = spec ? spec.label : topic.slice(0, 32);

        if (isFirstHalfSplitCell(normCombined) && !isSecondHalfSplitCell(normCombined)) {
          splitSubjectsSeen.add(subjDisplay);
          openHalfSplits.set(splitKey, {
            dayKey: day.key,
            dayLabel: day.label,
            subject: subjDisplay,
            family,
            grade,
            lessonNum: primaryLesson,
            entry: tests ? `${topic} — ${tests}` : topic,
          });
        } else if (isSecondHalfSplitCell(normCombined) || isReviewOnlyCell(normCombined)) {
          if (isSecondHalfSplitCell(normCombined)) splitSubjectsSeen.add(subjDisplay);
          openHalfSplits.delete(splitKey);
          // Also clear wildcard match if lesson number was omitted in continuation
          if (primaryLesson !== null) {
            openHalfSplits.delete(`${family}:${grade ?? 'x'}:x`);
          }
        }
      }
    }
  }

  const usesFonounStyleHistoryCadence = Boolean(
    usesFonounVideoClass &&
    (fonounTextbookLessonsSeen.size === 0 ||
      Array.from(fonounTextbookLessonsSeen).every((l) => FONOUN_STYLE_HISTORY_SET.has(l))),
  );

  // Generate concrete curriculum boundary alerts for books near deleted units or end-of-book
  const bookBoundaryAlerts: HumanitiesBookBoundaryAlert[] = [];
  for (const entry of maxLessonByBook.values()) {
    const spec = getHumanitiesTextbookSpec(entry.family, entry.grade);
    if (!spec) continue;

    // Approaching empty/free unit (e.g. جامعه ۱۰ درس ۱۳ -> skip ۱۴ -> ۱۵; فارسی درس ۳ -> skip ۴ -> ۵)
    if (spec.emptyLessons && spec.emptyLessons.includes(entry.lesson + 1)) {
      const skipped = entry.lesson + 1;
      const nextValid = skipped + 1 <= spec.maxLessons ? skipped + 1 : null;
      bookBoundaryAlerts.push({
        subject: spec.label,
        family: entry.family,
        grade: entry.grade,
        currentLesson: entry.lesson,
        guidance: nextValid
          ? `${spec.label} تا درس ${toPersianDigitsH(entry.lesson)} رسید؛ درس ${toPersianDigitsH(skipped)} خالی/آزاد است ← مستقیماً به درس ${toPersianDigitsH(nextValid)} برو.`
          : `${spec.label} تا درس ${toPersianDigitsH(entry.lesson)} رسید و درس ${toPersianDigitsH(skipped)} خالی/آزاد است.`,
      });
    }

    // Reached end of book
    if (entry.lesson >= spec.maxLessons) {
      const nextGrade = entry.grade < 12 ? entry.grade + 1 : null;
      const nextSpec = nextGrade ? getHumanitiesTextbookSpec(entry.family, nextGrade) : null;
      bookBoundaryAlerts.push({
        subject: spec.label,
        family: entry.family,
        grade: entry.grade,
        currentLesson: entry.lesson,
        guidance: nextSpec
          ? `${spec.label} به آخرین درس خود (درس ${toPersianDigitsH(spec.maxLessons)}) رسیده است ← دیگر درس ${toPersianDigitsH(spec.maxLessons + 1)} نساز؛ به ${nextSpec.label} درس ۱ یا مرور جامع ${spec.label} برو.`
          : `${spec.label} به آخرین درس خود (درس ${toPersianDigitsH(spec.maxLessons)}) رسیده است ← درس جدیدی بعد از ${toPersianDigitsH(spec.maxLessons)} وجود ندارد؛ وارد مرور تجمیعی شو.`,
      });
    } else if (entry.family === 'fonoun' && usesFonounStyleHistoryCadence && FONOUN_STYLE_HISTORY_SET.has(entry.lesson)) {
      const idx = [1, 4, 7, 10].indexOf(entry.lesson);
      const nextStyleLesson = idx >= 0 && idx < 3 ? [1, 4, 7, 10][idx + 1] : null;
      const nextGradeSpec = entry.grade < 12 ? getHumanitiesTextbookSpec('fonoun', entry.grade + 1) : null;
      bookBoundaryAlerts.push({
        subject: spec.label,
        family: entry.family,
        grade: entry.grade,
        currentLesson: entry.lesson,
        guidance: nextStyleLesson
          ? `${spec.label} خودخوان روی الگوی تاریخ ادبیات/سبک‌شناسی (۱، ۴، ۷، ۱۰) است ← پس از درس ${toPersianDigitsH(entry.lesson)} مستقیماً درس ${toPersianDigitsH(nextStyleLesson)} را بچین (نه درس ${toPersianDigitsH(entry.lesson + 1)}).`
          : (nextGradeSpec
              ? `${spec.label} خودخوان به آخرین درس سبک‌شناسی (درس ۱۰) رسید ← در هفته بعد وارد ${nextGradeSpec.label} درس ۱ یا مرور دروس ۱، ۴، ۷، ۱۰ شو.`
              : `${spec.label} خودخوان به آخرین درس سبک‌شناسی (درس ۱۰) رسید ← وارد مرور جامع تاریخ ادبیات و سبک‌شناسی شو.`),
      });
    }
  }

  const instrNorm = normFaH(options.instruction || '');
  const schoolExamMode = schoolExamCells >= 2 ||
    /(?:امتحان\s*(?:مدرسه|نوبت|دی|ترم|دینی|عربی|تاریخ|جامعه|ریاضی|فلسفه|جغرافیا|فارسی)|شب\s*امتحان)/.test(instrNorm);

  const academicPhase = detectJalaliAcademicPhase(options.timeframe || '', options.academicYear || '');
  const typingStyle = extractHumanitiesTypingStyle(planner);
  const incompleteSplitLessons = Array.from(openHalfSplits.values()).slice(0, 6);
  const detectedHeavySplitSubjects = Array.from(splitSubjectsSeen).slice(0, 8);

  return {
    counselorStyle: options.counselorKey,
    ...(academicPhase ? { academicPhase } : {}),
    schoolExamMode,
    usesFonounVideoClass,
    usesFonounStyleHistoryCadence,
    ...(typingStyle ? { typingStyle } : {}),
    ...(incompleteSplitLessons.length > 0 ? { incompleteSplitLessons } : {}),
    ...(bookBoundaryAlerts.length > 0 ? { bookBoundaryAlerts: bookBoundaryAlerts.slice(0, 8) } : {}),
    ...(detectedHeavySplitSubjects.length > 0 ? { detectedHeavySplitSubjects } : {}),
  };
}

// Shared Humanities domain expertise prompt (100% static for KV prefix caching; strictly free of pipe separators)
export const HUMANITIES_EXPERT_KNOWLEDGE_PROMPT = [
  '',
  '=== دانش تخصصی انحصاری رشته ادبیات و علوم انسانی (الزامی) ===',
  'الف) مرز دقیق و غیرقابل‌تخطی کتب درسی انسانی (هرگز شماره درس خارج از کتاب نساز):',
  '- علوم و فنون ۱۰، ۱۱، ۱۲: هر پایه ۱۲ درس (۴ فصل × ۳ درس). نکته حیاتی: دروس «۱، ۴، ۷ و ۱۰» هر پایه تاریخ ادبیات و سبک‌شناسی (خودخوان کتاب درسی) هستند، دروس «۲، ۵، ۸، ۱۱» موسیقی شعر/عروض و قافیه، و «۳، ۶، ۹، ۱۲» آرایه‌اند. اگر دانش‌آموز برای فنون کلاس ویدیویی دارد، مطالعه خودخوان کتاب درسی فنون حتماً روی توالی «۱ ← ۴ ← ۷ ← ۱۰» حرکت می‌کند و پس از درس ۱۰ وارد درس ۱ پایه بعدی می‌شود (هرگز درس ۲/۳/۵/۶/۸/۹/۱۱/۱۲ را به اشتباه به‌عنوان درس خودخوان بعدی نچین مگر هفته قبل صراحتاً ترتیبی خوانده شده باشد).',
  '- عربی انسانی: دهم ۸ درس، یازدهم ۷ درس، دوازدهم ۵ درس.',
  '- جامعه‌شناسی: دهم ۱۶ درس (درس ۱۴ خالی/آزاد است ← پرش مستقیم ۱۳ به ۱۵ و پایان در ۱۶)، یازدهم ۱۵ درس، دوازدهم ۱۰ درس.',
  '- تاریخ: دهم ۱۶ درس، یازدهم ۱۶ درس، دوازدهم ۱۲ درس.',
  '- جغرافیا: دهم ۱۰ درس، یازدهم ۱۱ درس، دوازدهم فقط ۶ درس بسیار حجیم (هرگز جغرافیا دوازدهم درس ۷ به بعد نساز!).',
  '- دروس تک‌کتابی: منطق (دهم) ۱۰ درس، اقتصاد (دهم) ۱۴ درس، روان‌شناسی (یازدهم) ۸ درس.',
  '- فلسفه: یازدهم ۱۱ درس، دوازدهم ۱۲ درس.',
  '- ریاضی و آمار: دهم ۴ فصل (۱۲ درس)، یازدهم ۳ فصل (۶ تا ۷ درس)، دوازدهم ۳ فصل (۸ درس) — بیشتر با جلسه کلاس یا «فصل X درس Y» برنامه‌ریزی می‌شود.',
  '- دروس عمومی و نهایی: فارسی ۱۰/۱۱/۱۲ هر پایه ۱۸ درس (حذفی/آزاد: دهم ۴ و ۱۵؛ یازدهم ۴ و ۱۳؛ دوازدهم ۴ و ۱۵)؛ دینی دهم ۱۲، یازدهم ۱۲ و دوازدهم ۱۰ درس؛ زبان دهم ۴، یازدهم ۳ و دوازدهم ۳ درس؛ سلامت دوازدهم ۱۴ درس.',
  '- در صورت رسیدن یک کتاب به آخرین درس (طبق currentWeekAnalysis.humanitiesInsights.bookBoundaryAlerts)، هرگز شماره درس غیرواقعی ادامه نده؛ به پایه بعدی یا مرور جامع همان کتاب منتقل شو.',
  '',
  'ب) قانون تقسیم دروس حجیم و تکمیل دروس نصفه‌مانده (Lesson Splitting):',
  '- هر درس جدید «جغرافیا دوازدهم» بسیار حجیم است و حتماً باید در ۲ پارت مجزا (پارت اول نیمه/نصف، پارت دوم تکمیل + تست آموزشی) تقسیم شود (مگر در پارت مرور یا فشرده شب امتحان).',
  '- دروس جدید «روان‌شناسی»، «تاریخ دوازدهم»، «فلسفه دوازدهم» (مباحث سنگین) و «فارسی دوازدهم» نیز برای مطالعه اول معمولاً ۲-پارته هستند (دقیقاً با همان عبارت تقسیم‌کردنی که در هفته فعلی استفاده شده است).',
  '- اگر در currentWeekAnalysis.humanitiesInsights.incompleteSplitLessons درسی در پایان هفته قبل نصف/تا نیمه مانده و تکمیل نشده، حتماً در روز ۱ یا ۲ هفته بعد ابتدا پارت «تکمیل» همان درس را بگذار و سپس به درس بعدی یا مرور برو.',
  '',
  'ج) معماری عمودی روز و توازن شناختی ویژه انسانی (Cognitive Balance & Slot Banding):',
  '- چیدمان عمودی استاندارد از پارت ۱ تا آخر روز (مگر در روزهای امتحان مدرسه):',
  '  • پارت‌های ۱ و ۲ (اوج تمرکز): کلاس ویدیویی ۲پارته متوالی (فنون، عربی یا ریاضی) یا مرور جلسه روز قبل + ریاضی/فنون تحلیلی.',
  '  • پارت‌های ۳ و ۴ (میانی تحلیلی-مفهومی): جامعه‌شناسی، منطق یا فلسفه (و اقتصاد/مرور کلاس روز قبل).',
  '  • پارت‌های ۴ و ۵ (باند خواندنی/حفظی): تاریخ و جغرافیا (به‌صورت یک‌درمیان، نه انباشت دو درس جدید تاریخ و جغرافیا در یک روز) + اقتصاد/روان‌شناسی/فنون پایه.',
  '  • پارت‌های پایانی پیش از شبانه (پارت ۶/۷): دروس عمومی و امتحان نهایی دوازدهم (فارسی ۱۲ تشریحی، زبان ۱۲، دینی ۱۲) یا جبرانی/آزمونک.',
  '  • روتین شبانه: مهارت‌های کوتاه مستمر انسانی مطابق روتین همین دانش‌آموز در هفته فعلی.',
  '- خط قرمزهای توازن شناختی در یک روز عادی (غیر از روزهای فشرده امتحان مدرسه):',
  '  1. حداکثر «یک» کلاس ویدیویی ۲پارته در هر روز (هرگز دو کلاس ۲پارته متفاوت را در یک روز نچین).',
  '  2. «منطق» و «فلسفه» را در یک روز با هم انباشته نکن (در روزهای مختلف یک‌درمیان بچین).',
  '  3. حداکثر ۲ درس تحلیلی جدید (ریاضی، فلسفه، منطق، عربی، فنون) در یک روز؛ از انباشت ۳+ درس تحلیلی جدید در یک روز خودداری کن.',
  '  4. از چیدن هم‌زمان دو درس «جدید» تاریخ و جغرافیا در یک روز بپرهیز (اگر هر دو آمدند، حداقل یکی مرور باشد).',
  '  5. دو درس جدید از یک کتاب را در یک روز نچین (درس ۱ و ۲ در روزهای جدا، و مرور ترکیبی ۱و۲ در یک پارت جداگانه).',
  '  6. در برنامه‌های ۱۲ام (به ویژه از آذر به بعد و در دی/بهار طبق academicPhase)، سهم تمرین «تشریحی» برای فارسی ۱۲، دینی ۱۲، زبان ۱۲ و اختصاصی‌های دوازدهم را حفظ کن.',
].join('\n');

// Fallback style overlay: ADMIN (only when currentWeekPlanner lacks sufficient examples or adds an unseen subject)
export const ADMIN_HUMANITIES_STYLE_PROMPT = [
  '',
  '=== الگوی پیش‌فرض سبک مشاور (Admin — انسانی؛ فقط در نبود الگوی صریح در هفته فعلی) ===',
  '- اصل برتر: همیشه و بدون استثنا نگارش واقعی، تفکیک فیلدهای topic و tests، اختصارات، حجم تست و نام اساتید موجود در currentWeekPlanner همین دانش‌آموز بر این راهنما ارجح است. قواعد زیر فقط برای هفته خالی/کم‌پارت یا دروس تازه‌ای به‌کار روند که در هفته فعلی نمونه‌ای ندارند.',
  '- تفکیک تمیز topic و tests: هرگز topic و tests را در یک رشته ترکیب نکن و هرگز از علامت «|» استفاده نکن. در سبک پیش‌فرض ادمین، متن کوتاه، موجز و مناسب چاپ A4 است.',
  '- کلاس‌های ویدیویی ۲پارته (فقط در صورت وجود کلاس برای این دانش‌آموز): پارت ۱ با topic نام درس (مثلاً «علوم و فنون» یا «عربی») و tests نام استاد و جلسه (مثلاً «نام استاد جلسه X»)، و پارت ۲ با همان topic و tests برابر «ادامه جلسه X»؛ مرور ۱ تا ۲ روز بعد با tests مانند «مرور جX + ۱۵ تست مروری» یا «مرور جXوY + ۲۰ تست مروری».',
  '- دروس خواندنی و تقسیم دروس حجیم (جغرافیا ۱۲، تاریخ ۱۲، روان‌شناسی): در سبک پیش‌فرض، نام درس + پایه حروفی + شماره درس در topic (مثلاً topic: «جامعه دهم درس ۱۳»، tests: «۱۵ تست آموزشی»؛ یا برای مرور topic: «جامعه دهم مرور ۱۲و۱۳»، tests: «۳۰ تست مروری»). برای درس حجیم، پارت اول tests: «مطالعه درس تا نیمه» و پارت دوم tests: «تکمیل درس + ۱۵ تست آموزشی».',
  '- حجم تست پیش‌فرض (فقط اگر هفته فعلی حجم مشخصی ندارد): تست آموزشی حدود ۱۵ تست (فلسفه/ریاضی ۱۰ تا ۱۵)، مرور تک‌درس ۲۰ تست، مرور دو درس ۳۰ تست، و مرور روان‌شناسی/اقتصاد ۳۰ تا ۴۰ تست.',
  '- عمومی‌های دوازدهم (نهایی): در فارسی ۱۲ می‌توان قلمرو فکری را جدا از قلمرو ادبی و زبانی همراه تمرین تشریحی چید (مثلاً topic: «فارسی دوازدهم درس ۵ (قلمرو فکری)» و tests: «مطالعه + ۱۵ تمرین تشریحی»)؛ در زبان ۱۲ و دینی ۱۲ متناسب با منبع دانش‌آموز تمرین تشریحی لحاظ شود.',
  '- روتین شبانه (در نبود الگوی هفته فعلی): تناوب کوتاه با تفکیک topic و tests (مثلاً topic: «تست قرابت» و tests: «۵ تست + تحلیل»؛ یا topic: «لغات عربی» و tests: «درس X دهم/یازدهم»).',
  '- در حالت امتحان مدرسه: ۱ تا ۲ روز قبل از امتحان درس‌به‌درس با تمرین تشریحی (مثلاً topic: «دینی دوازدهم درس ۱»، tests: «۱۰ تمرین تشریحی»)، سپس مرور زوجی و «مرور شب امتحان» (در روز امتحان اگر توضیحی لازم نیست tests را خالی «""» بگذار).',
].join('\n');

// Fallback style overlay: DIAR (only when currentWeekPlanner lacks sufficient examples or adds an unseen subject)
export const DIAR_HUMANITIES_STYLE_PROMPT = [
  '',
  '=== الگوی پیش‌فرض سبک مشاور (Diar — انسانی؛ فقط در نبود الگوی صریح در هفته فعلی) ===',
  '- اصل برتر: همیشه و بدون استثنا نگارش واقعی، تفکیک فیلدهای topic و tests، اختصارات، حجم تست و نام اساتید موجود در currentWeekPlanner همین دانش‌آموز بر این راهنما ارجح است. قواعد زیر فقط برای هفته خالی/کم‌پارت یا دروس تازه‌ای به‌کار روند که در هفته فعلی نمونه‌ای ندارند.',
  '- تفکیک تمیز topic و tests: هرگز topic و tests را در یک رشته ترکیب نکن و هرگز علامت «|» نگذار؛ همچنین از علامت «_» یا «[...]» تنها زمانی استفاده کن که عین همان علامت در currentWeekPlanner همین دانش‌آموز وجود داشته باشد.',
  '- کلاس‌های ویدیویی ۲پارته در پارت ۱ و ۲ (فقط در صورت وجود کلاس برای این دانش‌آموز): در سبک پیش‌فرض، topic نام درس و استاد (مثلاً «ریاضی کرمی») و tests در پارت ۱ «جلسه X [نصف]» و در پارت ۲ «جلسه X [تکمیل]» (یا مطابق قالب هفته فعلی)؛ و روز بعد مرور جزوه همان جلسه همراه ۱۵ تا ۲۰ تست (برای عربی در صورت وجود در هفته فعلی + ۵ تست ترجمه).',
  '- دروس خواندنی و تقسیم دروس حجیم (جغرافیا ۱۲، تاریخ ۱۲، فنون ۱۲، فلسفه ۱۲، روان‌شناسی): در سبک پیش‌فرض، topic کوتاه با پایه عددی (مثلاً «جامعه ۱۰» یا «جغرافیا ۱۲») و tests شامل اقدام و شماره درس (مثلاً «مطالعه درس X + حل ۳۰ تست آموزشی» یا برای درس حجیم «مطالعه درس X - نصف» و «مطالعه درس X - تکمیل»).',
  '- سبک دو مرحله‌ای فلسفه (در صورت هم‌خوانی با هفته فعلی): مطالعه اول از درسنامه همراه تست آموزشی (و برای دوازدهم ۱۵ سوال تشریحی) و ۱ تا ۲ روز بعد مرور از کتاب درسی همراه تست مروری.',
  '- حجم تست پیش‌فرض (فقط اگر هفته فعلی حجم مشخصی ندارد): دروس تخصصی حدود ۲۵ تا ۳۰ تست آموزشی و مرورها ۳۰ تا ۳۵ تست مروری (در مرور دو درس حدود ۳۰ تست مروری؛ و برای دروس دوازدهم در کنار تست، تمرین/سوال تشریحی هم لحاظ شود).',
  '- باند پارت ۶ (عمومی‌های دوازدهم) و پارت ۷ (در برنامه‌های ۸پارته): پارت ۶ برای فارسی ۱۲، زبان ۱۲ و دینی ۱۲ مطابق منابع همین دانش‌آموز؛ پارت ۷ برای جبرانی، آزمونک یا استراحت (اگر توضیحی لازم نیست tests را خالی «""» بگذار).',
  '- روتین شبانه (در نبود الگوی هفته فعلی): پایه «عروض سماعی / تمرین سماعی» همراه با چرخش مهارت‌هایی که در هفته فعلی دیده شده (مثل اختیار زبانی، آزمون قرابت، لغات عربی یا واژگان زبان).',
].join('\n');

// Compact guard appended to Humanities refinement prompts (static per counselor)
export const HUMANITIES_REFINE_GUARD_PROMPT = [
  '',
  'قوانین تخصصی انسانی هنگام اصلاح (الزامی):',
  '- مرز دقیق کتب انسانی و دروس حذفی/آزاد رعایت شود (جغرافیا ۱۲ حداکثر ۶ درس و همیشه ۲پارته، روان‌شناسی ۸ درس، منطق ۱۰، عربی ۱۲ حداکثر ۵ درس، جامعه ۱۰ بدون درس ۱۴ و حداکثر ۱۶، فارسی ۱۰ بدون ۴ و ۱۵، فارسی ۱۱ بدون ۴ و ۱۳، فارسی ۱۲ بدون ۴ و ۱۵، اقتصاد ۱۴، فنون خودخوان با کلاس ویدیویی روی دروس ۱، ۴، ۷، ۱۰).',
  '- توازن شناختی حفظ شود: حداکثر ۱ کلاس ویدیویی ۲پارته در روز، منطق و فلسفه در یک روز نیایند، از انباشت ۳+ درس تحلیلی جدید در یک روز پرهیز شود و جفت کلاس ۲پارته یا پارت نصف/تکمیل از هم گسسته نشوند.',
].join('\n');

// Strictly anonymized, structured { i, topic, tests } fallback exemplars (used only when currentWeekPlanner is empty/sparse)
export const HUMANITIES_EXEMPLARS: readonly HumanitiesExemplar[] = [
  {
    id: 'admin_standard_7_8p',
    counselor: 'admin',
    archetype: 'دوازدهم و پایه کامل (۷-۸ پارت + روتین شبانه)',
    dayCount: 7,
    rowCount: 8,
    hasNightRoutine: true,
    description: 'نمونه کمکی پیش‌فرض ادمین (فقط در نبود الگوی کافی در هفته فعلی) با تفکیک دقیق topic و tests، کلاس ۲پارته در پ۱-۲، جامعه/منطق پ۳، تاریخ پ۴، جغرافیا/اقتصاد پ۵، فنون/روانشناسی پ۶، عمومی نهایی پ۷ و شبانه متناوب',
    days: [
      {
        day: 'روز ۱',
        parts: [
          { i: 0, topic: 'علوم و فنون', tests: 'عطری جلسه ۱۱' },
          { i: 1, topic: 'علوم و فنون', tests: 'ادامه جلسه ۱۱' },
          { i: 2, topic: 'جامعه دهم درس ۱۳', tests: '۱۵ تست آموزشی' },
          { i: 3, topic: 'تاریخ دهم درس ۱۳', tests: '۱۵ تست آموزشی' },
          { i: 4, topic: 'جغرافیا دهم مرور ۷و۸', tests: '۳۰ تست مروری' },
          { i: 5, topic: 'فنون دهم درس ۷', tests: '۱۵ تست آموزشی' },
          { i: 6, topic: 'فارسی دوازدهم درس ۵ (قلمرو ادبی و زبانی)', tests: 'مطالعه + ۱۵ تمرین' },
          { i: 7, night: true, topic: 'لغات عربی', tests: 'درس ۴ یازدهم' },
        ],
      },
      {
        day: 'روز ۲',
        parts: [
          { i: 0, topic: 'عربی', tests: 'فلاح جلسه ۱۱' },
          { i: 1, topic: 'عربی', tests: 'ادامه جلسه ۱۱' },
          { i: 2, topic: 'منطق', tests: 'جواهری جلسه ۱۲' },
          { i: 3, topic: 'تاریخ دهم درس ۱۴', tests: '۱۵ تست آموزشی' },
          { i: 4, topic: 'جغرافیا دهم درس ۹', tests: '۱۵ تست آموزشی' },
          { i: 5, topic: 'روانشناسی مرور ۳', tests: '۴۰ تست مروری' },
          { i: 6, topic: 'فارسی دوازدهم مرور درس ۳و۵', tests: '۲۰ تمرین' },
          { i: 7, night: true, topic: 'تست قرابت', tests: '۵ تست + تحلیل' },
        ],
      },
      {
        day: 'روز ۳',
        parts: [
          { i: 0, topic: 'علوم و فنون', tests: 'مرور ج۱۱ + ۱۵ تست مروری' },
          { i: 1, topic: 'ریاضی', tests: 'مرور دنباله‌ها + ۱۵ تست مروری' },
          { i: 2, topic: 'جامعه دهم مرور ۱۲و۱۳', tests: '۳۰ تست مروری' },
          { i: 3, topic: 'تاریخ دوازدهم درس ۵', tests: 'مطالعه درس تا نیمه' },
          { i: 4, topic: 'جغرافیا دهم درس ۱۰', tests: '۱۵ تست آموزشی' },
          { i: 5, topic: 'فنون دهم درس ۱۰', tests: '۱۵ تست آموزشی' },
          { i: 6, topic: 'زبان دوازدهم', tests: 'مرور ج۸و۹ + ۱۰ تمرین' },
          { i: 7, night: true, topic: 'لغات عربی', tests: 'درس ۵ یازدهم' },
        ],
      },
      {
        day: 'روز ۴',
        parts: [
          { i: 0, topic: 'عربی', tests: 'مرور ج۱۱ + ۱۵ تست مروری' },
          { i: 1, topic: 'منطق', tests: 'مرور ج۱۲ + ۲۰ تست مروری' },
          { i: 2, topic: 'جامعه دهم درس ۱۵', tests: '۱۵ تست آموزشی' },
          { i: 3, topic: 'تاریخ دوازدهم درس ۵', tests: 'تکمیل درس + ۱۵ تست آموزشی' },
          { i: 4, topic: 'جغرافیا دهم مرور ۹و۱۰', tests: '۳۰ تست مروری' },
          { i: 5, topic: 'فنون دهم مرور ۷و۱۰', tests: '۳۰ تست مروری' },
          { i: 6, topic: 'فارسی دوازدهم درس ۶ (قلمرو فکری)', tests: 'مطالعه + ۱۵ تمرین' },
          { i: 7, night: true, topic: 'تست قرابت', tests: '۵ تست + تحلیل' },
        ],
      },
    ],
  },
  {
    id: 'admin_compact_4_6p',
    counselor: 'admin',
    archetype: 'برنامه سبک/متوسط (۴-۶ پارت بدون شبانه یا ۶ پارت)',
    dayCount: 7,
    rowCount: 4,
    hasNightRoutine: false,
    description: 'نمونه کمکی پیش‌فرض ادمین برای ظرفیت کمتر با تفکیک دقیق topic و tests، حفظ پیوستگی ۲پارته کلاس‌ها و تقسیم روانشناسی/تاریخ ۱۲ به تا نیمه و تکمیل',
    days: [
      {
        day: 'روز ۱',
        parts: [
          { i: 0, topic: 'علوم و فنون', tests: 'قاضی جلسه ۱' },
          { i: 1, topic: 'علوم و فنون', tests: 'ادامه جلسه ۱' },
          { i: 2, topic: 'جامعه دهم مرور ۱و۲', tests: '۳۰ تست مروری' },
          { i: 3, topic: 'جغرافیا دهم درس ۱', tests: '۱۵ تست آموزشی' },
        ],
      },
      {
        day: 'روز ۲',
        parts: [
          { i: 0, topic: 'عربی', tests: 'واعظی جلسه ۱' },
          { i: 1, topic: 'ریاضی', tests: 'کرمی جلسه ۷' },
          { i: 2, topic: 'فلسفه دوازدهم درس ۱', tests: '۱۰ تمرین تشریحی' },
          { i: 3, topic: 'تاریخ دهم مرور ۱و۲', tests: '۳۰ تست مروری' },
        ],
      },
      {
        day: 'روز ۳',
        parts: [
          { i: 0, topic: 'علوم و فنون', tests: 'مرور جلسه ۱ + ۱۵ تست مروری' },
          { i: 1, topic: 'ریاضی', tests: 'مرور جلسه ۷ + ۱۵ تست مروری' },
          { i: 2, topic: 'روانشناسی درس ۱', tests: 'مطالعه درس ۱ تا نیمه' },
          { i: 3, topic: 'جغرافیا دهم درس ۲', tests: '۱۵ تست آموزشی' },
        ],
      },
      {
        day: 'روز ۴',
        parts: [
          { i: 0, topic: 'عربی', tests: 'مرور جلسه ۱ + ۱۵ تست مروری' },
          { i: 1, topic: 'جامعه دوازدهم درس ۱', tests: '۱۵ تست آموزشی' },
          { i: 2, topic: 'روانشناسی درس ۱', tests: 'تکمیل درس + ۱۵ تست آموزشی' },
          { i: 3, topic: 'جغرافیا دهم مرور ۱و۲', tests: '۳۰ تست مروری' },
        ],
      },
    ],
  },
  {
    id: 'admin_school_exam',
    counselor: 'admin',
    archetype: 'هفته دارای امتحان مدرسه/تشریحی دی‌ماه',
    dayCount: 7,
    rowCount: 6,
    hasNightRoutine: false,
    hasSchoolExam: true,
    description: 'نمونه کمکی پیش‌فرض ادمین در ایام امتحانات مدرسه با بلوک‌های تشریحی منظم، مرور زوجی و مرور شب امتحان',
    days: [
      {
        day: 'روز قبل امتحان',
        parts: [
          { i: 0, topic: 'دینی دوازدهم درس ۱', tests: '۱۰ تمرین تشریحی' },
          { i: 1, topic: 'دینی دوازدهم درس ۲', tests: '۱۰ تمرین تشریحی' },
          { i: 2, topic: 'دینی دوازدهم مرور ۱و۲', tests: '۲۰ تمرین تشریحی' },
          { i: 3, topic: 'دینی دوازدهم درس ۳', tests: '۱۰ تمرین تشریحی' },
          { i: 4, topic: 'دینی دوازدهم درس ۴', tests: '۱۰ تمرین تشریحی' },
          { i: 5, topic: 'دینی دوازدهم', tests: 'مرور شب امتحان' },
        ],
      },
      {
        day: 'روز امتحان',
        parts: [
          { i: 0, topic: 'امتحان دینی', tests: '' },
          { i: 1, topic: 'جغرافیا دوازدهم درس ۲', tests: 'مطالعه درس تا نیمه' },
          { i: 2, topic: 'جغرافیا دوازدهم درس ۲', tests: 'تکمیل درس + ۱۵ تست آموزشی' },
          { i: 3, topic: 'جامعه دوازدهم مرور ۳', tests: '۲۰ تست مروری' },
          { i: 4, topic: 'عربی دوازدهم درس ۱ (لغات و ترجمه)', tests: '۱۰ تمرین تشریحی' },
          { i: 5, topic: 'عربی دوازدهم درس ۱ (قواعد)', tests: '۱۰ تمرین تشریحی' },
        ],
      },
    ],
  },
  {
    id: 'diar_standard_7p',
    counselor: 'diar',
    archetype: 'دوازدهم و پایه کامل (۷ پارت + روتین شبانه سماعی)',
    dayCount: 7,
    rowCount: 7,
    hasNightRoutine: true,
    description: 'نمونه کمکی پیش‌فرض دیار (فقط در نبود الگوی کافی در هفته فعلی) با تفکیک دقیق topic و tests، نصف/تکمیل کلاس‌ها در پ۱-۲، مرور جزوه یا اقتصاد در پ۳، جامعه/فلسفه در پ۴، تاریخ/جغرافیا یک‌درمیان در پ۵، عمومی نهایی در پ۶ و سماعی در شب',
    days: [
      {
        day: 'روز ۱',
        parts: [
          { i: 0, topic: 'ریاضی کرمی', tests: 'جلسه ۲۴ [نصف]' },
          { i: 1, topic: 'ریاضی کرمی', tests: 'جلسه ۲۴ [تکمیل]' },
          { i: 2, topic: 'منطق', tests: 'مرور درس ۴ + حل ۳۵ تست مروری' },
          { i: 3, topic: 'جامعه ۱۰', tests: 'مطالعه درس ۱۶ + حل ۳۰ تست آموزشی' },
          { i: 4, topic: 'تاریخ ۱۰', tests: 'مرور درس ۱۳و۱۴ + حل ۳۰ تست مروری [هر درس ۱۵ تست]' },
          { i: 5, topic: 'زبان _ کتاب اصلی', tests: 'مرور درس ۱ [ص ۱۶ تا ۲۴]' },
          { i: 6, night: true, topic: 'سماعی + آزمون قرابت ۱', tests: 'تمرین سماعی + حل آزمون قرابت ۱ با تحلیل' },
        ],
      },
      {
        day: 'روز ۲',
        parts: [
          { i: 0, topic: 'فنون ۱۱ _ سبک هندی', tests: 'مطالعه درس ۱۰ + حل ۳۰ تست آموزشی' },
          { i: 1, topic: 'ریاضی کرمی', tests: 'مرور جزوه جلسه ۲۴ _ حل ۱۵ تست + تحلیل' },
          { i: 2, topic: 'جبرانی', tests: 'یا فنون حل ۲۰ تست از قافیه' },
          { i: 3, topic: 'جامعه ۱۰', tests: 'مرور درس ۱۶ + حل ۳۵ تست مروری' },
          { i: 4, topic: 'جغرافیا ۱۰', tests: 'مطالعه درس ۱۰ + حل ۳۰ تست آموزشی' },
          { i: 5, topic: 'زبان _ کتاب اصلی', tests: 'مرور درس ۱ [ص ۲۵ تا ۳۳]' },
          { i: 6, night: true, topic: 'سماعی + اختیار زبانی', tests: 'تمرین سماعی + حل ۱۰ تست اختیار زبانی' },
        ],
      },
      {
        day: 'روز ۳',
        parts: [
          { i: 0, topic: 'عربی فلاح', tests: 'جلسه ۱۲ [نصف]' },
          { i: 1, topic: 'عربی فلاح', tests: 'جلسه ۱۲ [تکمیل]' },
          { i: 2, topic: 'اقتصاد', tests: 'مطالعه درس ۷ + حل ۳۰ تست آموزشی' },
          { i: 3, topic: 'فلسفه ۱۲ _ درسنامه', tests: 'مطالعه درس ۶ + حل ۲۵ تست آموزشی + حل ۱۵ سوال تشریحی' },
          { i: 4, topic: 'جغرافیا ۱۰', tests: 'مرور درس ۹و۱۰ + حل ۳۰ تست مروری [هر درس ۱۵ تست]' },
          { i: 5, topic: 'فارسی ۱۲ _ بررسی پیشرفته', tests: 'جلسه ۵۹ [تدریس درس ۸] + مطالعه درس ۸' },
          { i: 6, night: true, topic: 'سماعی + آزمون قرابت ۲', tests: 'تمرین سماعی + حل آزمون قرابت ۲ با تحلیل' },
        ],
      },
      {
        day: 'روز ۴',
        parts: [
          { i: 0, topic: 'فنون ۱۱', tests: 'مرور درس ۱۰ + حل ۳۰ تست مروری' },
          { i: 1, topic: 'عربی فلاح', tests: 'مرور جزوه جلسه ۱۲ _ حل ۲۰ تست از بانک تست + ۵ تست ترجمه' },
          { i: 2, topic: 'اقتصاد', tests: 'مطالعه درس ۸ + حل ۳۰ تست آموزشی' },
          { i: 3, topic: 'فلسفه ۱۲ _ کتاب درسی', tests: 'مرور درس ۶ + حل ۳۰ تست مروری + حل ۱۵ سوال تشریحی' },
          { i: 4, topic: 'تاریخ ۱۰', tests: 'مطالعه درس ۱۵ + حل ۳۰ تست آموزشی' },
          { i: 5, topic: 'فارسی ۱۲', tests: 'مرور درس ۸ + حل ۲۵ سوال تشریحی از دیجی ماز' },
          { i: 6, night: true, topic: 'سماعی + اختیار زبانی', tests: 'تمرین سماعی + حل ۱۰ تست اختیار زبانی' },
        ],
      },
    ],
  },
  {
    id: 'diar_dense_8p_exam',
    counselor: 'diar',
    archetype: 'فشرده ۸پارت با جبرانی، آزمونک و تفکیک دروس حجیم دوازدهم',
    dayCount: 7,
    rowCount: 8,
    hasNightRoutine: true,
    hasRestSlots: true,
    description: 'نمونه کمکی پیش‌فرض ۸پارت دیار با جغرافیا ۱۲ و تاریخ ۱۲ به شکل نصف/تکمیل، پارت ۷ ویژه جبرانی یا آزمونک، و شبانه سماعی + عربی',
    days: [
      {
        day: 'روز ۱',
        parts: [
          { i: 0, topic: 'فنون عطری', tests: 'جلسه ۲۵ [نصف]' },
          { i: 1, topic: 'فنون عطری', tests: 'جلسه ۲۵ [تکمیل]' },
          { i: 2, topic: 'ریاضی کرمی', tests: 'مرور جزوه جلسه ۲۵ _ حل ۱۵ تست از کتاب تست' },
          { i: 3, topic: 'فلسفه ۱۲ _ کتاب درسی', tests: 'مرور درس ۵ + حل ۳۰ تست مروری + حل ۱۵ سوال تشریحی' },
          { i: 4, topic: 'تاریخ ۱۲', tests: 'مطالعه درس ۶ - نصف' },
          { i: 5, topic: 'فارسی ۱۲ _ بررسی پیشرفته', tests: 'جلسه ۶۲ [تدریس درس ۱۱] + مطالعه درس ۱۱ - نصف' },
          { i: 6, topic: 'جبرانی', tests: '' },
          { i: 7, night: true, topic: 'عروض سماعی + عربی ۱۱', tests: 'تمرین سماعی + مطالعه نصف درس ۷ [با درسنامه]' },
        ],
      },
      {
        day: 'روز ۲',
        parts: [
          { i: 0, topic: 'عربی فلاح', tests: 'جلسه ۱۶ [نصف]' },
          { i: 1, topic: 'عربی فلاح', tests: 'جلسه ۱۶ [تکمیل]' },
          { i: 2, topic: 'فنون عطری', tests: 'مرور جزوه جلسه ۲۵ _ حل ۱۵ تست از کتاب تست' },
          { i: 3, topic: 'جامعه ۱۱', tests: 'مطالعه درس ۱ + حل ۳۰ تست آموزشی' },
          { i: 4, topic: 'تاریخ ۱۲', tests: 'مطالعه درس ۶ - تکمیل + حل ۲۵ تست آموزشی' },
          { i: 5, topic: 'فارسی ۱۲ _ بررسی پیشرفته', tests: 'جلسه ۶۲ [تدریس درس ۱۱] + مطالعه درس ۱۱ - تکمیل' },
          { i: 6, topic: 'آزمون ۱ قرابت', tests: 'با تحلیل' },
          { i: 7, night: true, topic: 'عروض سماعی + عربی ۱۱', tests: 'تمرین سماعی + تکمیل درس ۷ [با درسنامه]' },
        ],
      },
      {
        day: 'روز ۳',
        parts: [
          { i: 0, topic: 'ریاضی کرمی', tests: 'جلسه ۲۶ [نصف]' },
          { i: 1, topic: 'ریاضی کرمی', tests: 'جلسه ۲۶ [تکمیل]' },
          { i: 2, topic: 'عربی فلاح', tests: 'مرور جزوه جلسه ۱۶ _ حل ۲۰ تست از بانک تست + ۵ تست ترجمه' },
          { i: 3, topic: 'جامعه ۱۱', tests: 'مطالعه درس ۲ + حل ۳۰ تست آموزشی' },
          { i: 4, topic: 'جغرافیا ۱۲', tests: 'مطالعه درس ۴ - نصف + حل ۲۵ تست آموزشی + ۱۵ سوال تشریحی' },
          { i: 5, topic: 'فارسی ۱۲', tests: 'مرور درس ۱۱ + حل ۳۰ سوال تشریحی از دیجی ماز' },
          { i: 6, topic: 'جبرانی', tests: '' },
          { i: 7, night: true, topic: 'عروض سماعی', tests: 'تمرین سماعی' },
        ],
      },
    ],
  },
];

export function selectHumanitiesExemplar(options: {
  counselorKey: HumanitiesCounselorKey;
  rowCount: number;
  hasNightRoutine: boolean;
  schoolExamMode?: boolean;
}): HumanitiesExemplar {
  const candidates = HUMANITIES_EXEMPLARS.filter((e) => e.counselor === options.counselorKey);
  if (candidates.length === 0) return HUMANITIES_EXEMPLARS[0];

  if (options.counselorKey === 'admin') {
    if (options.schoolExamMode) {
      return candidates.find((c) => c.id === 'admin_school_exam') || candidates[0];
    }
    if (options.rowCount <= 5 || !options.hasNightRoutine) {
      return candidates.find((c) => c.id === 'admin_compact_4_6p') || candidates[0];
    }
    return candidates.find((c) => c.id === 'admin_standard_7_8p') || candidates[0];
  }

  // diar
  if (options.rowCount >= 8) {
    return candidates.find((c) => c.id === 'diar_dense_8p_exam') || candidates[0];
  }
  return candidates.find((c) => c.id === 'diar_standard_7p') || candidates[0];
}

export function buildHumanitiesPlanSystemPrompt(
  baseStaticPrompt: string,
  counselorKey: HumanitiesCounselorKey,
): string {
  const styleBlock = counselorKey === 'diar'
    ? DIAR_HUMANITIES_STYLE_PROMPT
    : ADMIN_HUMANITIES_STYLE_PROMPT;
  return `${baseStaticPrompt}\n${HUMANITIES_EXPERT_KNOWLEDGE_PROMPT}\n${styleBlock}`;
}

export function buildHumanitiesRefineSystemPrompt(
  baseRefinePrompt: string,
  counselorKey: HumanitiesCounselorKey,
): string {
  const styleLine = counselorKey === 'diar'
    ? '- سبک نگارش، تفکیک فیلدهای topic و tests، نوع پایه و حجم تست دقیقاً مطابق سلول‌های موجود در currentDraft.days حفظ شود (و فقط برای موارد تازه‌ای که نمونه‌ای در پیش‌نویس ندارند از سبک پیش‌فرض Diar پیروی کن). هرگز علامت «|» یا جداکننده ساختگی به topic یا tests اضافه نکن.'
    : '- سبک نگارش، تفکیک فیلدهای topic و tests، نوع پایه و حجم تست دقیقاً مطابق سلول‌های موجود در currentDraft.days حفظ شود (و فقط برای موارد تازه‌ای که نمونه‌ای در پیش‌نویس ندارند از سبک پیش‌فرض Admin پیروی کن). هرگز علامت «|» یا جداکننده ساختگی به topic یا tests اضافه نکن.';
  return `${baseRefinePrompt}\n${HUMANITIES_REFINE_GUARD_PROMPT}\n${styleLine}`;
}

// Deterministic post-generation quality validator for Humanities plans (admin & diar)
export function validateHumanitiesPlanDraft(
  resolved: {
    plannerSettings: {
      dayCount: number;
      rowCount: number;
      startDay: string;
      hasNightRoutine: boolean;
      hiddenDays: string[];
    };
    blocks: Array<Record<string, { topic: string; tests: string; rest?: boolean }>>;
    planBlueprint?: Array<{ subject?: string; nextWeekGoal?: string; targetParts?: number }>;
  },
  context: {
    orderedDays: Array<{ key: string; label: string }>;
    insights: HumanitiesWeekInsights;
    lateWeekNewTopics?: Array<{ dayKey: string; subject: string; entry: string }>;
    instruction?: string;
  },
): HumanitiesQualityWarning[] {
  const warnings: HumanitiesQualityWarning[] = [];
  const seenKeys = new Set<string>();
  const pushWarn = (w: HumanitiesQualityWarning) => {
    const key = `${w.code}:${w.dayKey || ''}:${w.partIndex ?? ''}:${w.message.slice(0, 40)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    warnings.push(w);
  };

  const ps = resolved.plannerSettings;
  const hiddenSet = new Set(ps.hiddenDays || []);
  const studyRows = ps.hasNightRoutine ? ps.rowCount - 1 : ps.rowCount;
  const instrNorm = normFaH(context.instruction || '');

  // Detect if generated plan itself is in school-exam sprint mode (skip balance/split checks on exam days)
  const examSprintDayKeys = new Set<string>();
  for (const day of context.orderedDays) {
    if (hiddenSet.has(day.key)) continue;
    let examCues = 0;
    const famsOnDay = new Map<string, number>();
    for (let r = 0; r < studyRows; r++) {
      const c = resolved.blocks[r]?.[day.key];
      if (!c || c.rest) continue;
      const norm = normFaH(`${c.topic || ''} ${c.tests || ''}`);
      if (/(?:امتحان\s+|شب\s*امتحان|قبل\s*از\s*امتحان)/.test(norm)) examCues++;
      const fam = detectHumanitiesFamily(normFaH(c.topic || '')) || detectHumanitiesFamily(norm);
      if (fam) famsOnDay.set(fam, (famsOnDay.get(fam) || 0) + 1);
    }
    const maxSameFam = Math.max(0, ...famsOnDay.values());
    if (examCues > 0 || (context.insights.schoolExamMode && maxSameFam >= 4)) {
      examSprintDayKeys.add(day.key);
    }
  }

  // Track generated lessons across the week for cross-day checks (splits, blueprint, late-week reviews)
  const generatedCells: Array<{
    dayIdx: number;
    dayKey: string;
    dayLabel: string;
    rowIndex: number;
    topic: string;
    tests: string;
    normCombined: string;
    family: string;
    grade: number | null;
    lessons: number[];
    isVideo: boolean;
    isReview: boolean;
    isFirstHalf: boolean;
    isSecondHalf: boolean;
  }> = [];

  for (let dIdx = 0; dIdx < context.orderedDays.length; dIdx++) {
    const day = context.orderedDays[dIdx];
    if (hiddenSet.has(day.key)) continue;
    const isExamDay = examSprintDayKeys.has(day.key);

    const dayCells: typeof generatedCells = [];
    const distinctNewAnalytical = new Set<string>();
    const pairedVideoFamiliesOnDay = new Set<string>();
    let hasMantegh = false;
    let hasFalsafeh = false;
    let hasNewTarikh = false;
    let hasNewJoghrafa = false;
    let firstAnalyticalRow = -1;
    let firstGeneralRow = -1;

    for (let r = 0; r < ps.rowCount; r++) {
      const c = resolved.blocks[r]?.[day.key];
      if (!c || c.rest === true) continue;
      const topic = (c.topic || '').trim();
      const tests = (c.tests || '').trim();
      if (!topic && !tests) continue;

      const isNight = ps.hasNightRoutine && r === ps.rowCount - 1;
      const normTopic = normFaH(topic);
      const normCombined = normFaH(`${topic} ${tests}`);
      const family = detectHumanitiesFamily(normTopic) || detectHumanitiesFamily(normCombined);
      const grade = detectGradeNum(normCombined, family);
      const lessons = extractTextbookLessons(normCombined, family);
      const isExamCell = isExamOrQuizCell(normCombined);
      const isVideo = isVideoClassCell(normCombined);
      const isReview = isReviewOnlyCell(normCombined);
      const isFirstHalf = isFirstHalfSplitCell(normCombined);
      const isSecondHalf = isSecondHalfSplitCell(normCombined);

      // 1. Validate textbook lesson boundaries & empty/deleted units (all slots including night routine!)
      if (family && lessons.length > 0 && !isVideo) {
        const spec = getHumanitiesTextbookSpec(family, grade);
        if (spec) {
          for (const lessonNum of lessons) {
            if (spec.emptyLessons && spec.emptyLessons.includes(lessonNum)) {
              pushWarn({
                severity: 'error',
                code: 'invalid_textbook_unit',
                dayKey: day.key,
                dayLabel: day.label,
                partIndex: r,
                message: `${day.label} پارت ${toPersianDigitsH(r + 1)}: ${spec.label} درس ${toPersianDigitsH(lessonNum)} جزو دروس خالی/آزاد کتاب است و نباید برنامه‌ریزی شود.`,
              });
            } else if (lessonNum > spec.maxLessons) {
              pushWarn({
                severity: 'error',
                code: 'invalid_textbook_unit',
                dayKey: day.key,
                dayLabel: day.label,
                partIndex: r,
                message: `${day.label} پارت ${toPersianDigitsH(r + 1)}: ${spec.label} فقط ${toPersianDigitsH(spec.maxLessons)} درس دارد؛ درس ${toPersianDigitsH(lessonNum)} وجود ندارد.`,
              });
            }
          }

          // 2. Fonoun self-study style/history cadence guard (1, 4, 7, 10) when paired with video class
          if (
            !isNight &&
            family === 'fonoun' &&
            context.insights.usesFonounStyleHistoryCadence &&
            !/(?:عروض|قافیه|آرایه|ارایه|موسیقی|قرابت|کارگاه)/.test(normCombined) &&
            !/(?:درس\s*[235689]|درس\s*1[12])/.test(instrNorm)
          ) {
            const nonStyleLessons = lessons.filter((l) => !FONOUN_STYLE_HISTORY_SET.has(l) && l <= 12);
            if (nonStyleLessons.length > 0) {
              pushWarn({
                severity: 'error',
                code: 'fonoun_non_history_lesson',
                dayKey: day.key,
                dayLabel: day.label,
                partIndex: r,
                message: `${day.label} پارت ${toPersianDigitsH(r + 1)}: در ${spec.label} (همراه کلاس ویدیویی)، دروس خودخوان تاریخ ادبیات/سبک‌شناسی فقط ۱، ۴، ۷ و ۱۰ هستند نه درس ${nonStyleLessons.map(toPersianDigitsH).join(' و ')}.`,
              });
            }
          }
        }
      }

      if (isNight) continue;

      const entry = {
        dayIdx: dIdx,
        dayKey: day.key,
        dayLabel: day.label,
        rowIndex: r,
        topic,
        tests,
        normCombined,
        family,
        grade,
        lessons,
        isVideo,
        isReview,
        isFirstHalf,
        isSecondHalf,
      };
      dayCells.push(entry);
      generatedCells.push(entry);

      if (!isExamDay && !isExamCell && family) {
        const isLightDrill = isPureDrillOrHomeworkCell(normCombined);
        const isFonounReading = isFonounStyleHistoryReading(family, normCombined, lessons, isVideo);
        if (ANALYTICAL_HUMANITIES_FAMILIES.has(family) && !isReview && !isLightDrill && !isFonounReading) {
          distinctNewAnalytical.add(family);
        }
        if (family === 'mantegh' && !isReview && !isLightDrill) hasMantegh = true;
        if (family === 'falsafeh' && !isReview && !isLightDrill) hasFalsafeh = true;
        if (family === 'tarikh' && !isReview && !isVideo) hasNewTarikh = true;
        if (family === 'joghrafa' && !isReview && !isVideo) hasNewJoghrafa = true;

        if ((isVideo || (ANALYTICAL_HUMANITIES_FAMILIES.has(family) && !isFonounReading)) && firstAnalyticalRow === -1) {
          firstAnalyticalRow = r;
        }
        if (GENERAL_FINAL_FAMILIES.has(family) && firstGeneralRow === -1) {
          firstGeneralRow = r;
        }
      }
    }

    if (isExamDay) continue;

    // 3. Detect paired consecutive same-day video classes & orphan split video blocks (fonoun/arabi/riyazi)
    for (let i = 0; i < dayCells.length; i++) {
      const cur = dayCells[i];
      if (!cur.isVideo || !SAME_DAY_PAIRED_VIDEO_FAMILIES.has(cur.family)) continue;
      const prev = i > 0 ? dayCells[i - 1] : null;
      const next = i + 1 < dayCells.length ? dayCells[i + 1] : null;
      const pairedWithPrev = Boolean(prev && prev.rowIndex === cur.rowIndex - 1 && prev.family === cur.family && prev.isVideo);
      const pairedWithNext = Boolean(next && next.rowIndex === cur.rowIndex + 1 && next.family === cur.family && next.isVideo);

      if (pairedWithPrev || pairedWithNext) {
        pairedVideoFamiliesOnDay.add(cur.family);
      } else if (/(?:^|[^آ-ی])(?:ادامه\s*جلسه|جلسه\s*\d+[\s\-_[\]()،]*(?:نصف|تکمیل)(?=$|[^آ-ی]))/.test(cur.normCombined)) {
        pushWarn({
          severity: 'error',
          code: 'orphan_paired_block',
          dayKey: day.key,
          dayLabel: day.label,
          partIndex: cur.rowIndex,
          message: `${day.label} پارت ${toPersianDigitsH(cur.rowIndex + 1)}: پارت دوگانه کلاس «${cur.topic}» بدون پارت جفت متوالی خود قرار گرفته است.`,
        });
      }
    }

    if (pairedVideoFamiliesOnDay.size >= 2) {
      pushWarn({
        severity: 'error',
        code: 'multi_video_class_same_day',
        dayKey: day.key,
        dayLabel: day.label,
        message: `${day.label}: دو کلاس ویدیویی ۲پارته متفاوت در یک روز چیده شده‌اند؛ حداکثر ۱ کلاس ۲پارته در روز مجاز است.`,
      });
    }

    // 4. Mantegh + Falsafeh same day
    if (hasMantegh && hasFalsafeh && !/(?:منطق\s*و\s*فلسفه.*یک\s*روز)/.test(instrNorm)) {
      pushWarn({
        severity: 'error',
        code: 'mantegh_falsafeh_same_day',
        dayKey: day.key,
        dayLabel: day.label,
        message: `${day.label}: «منطق» و «فلسفه» هم‌زمان در یک روز قرار گرفته‌اند؛ بهتر است یک‌درمیان در روزهای جدا چیده شوند.`,
      });
    }

    // 5. Heavy analytical overload (3+ distinct NEW analytical subjects in one day on ≤ 7 study rows; 4+ on 8+ study rows)
    const maxAllowedNewAnalytical = studyRows >= 8 ? 3 : 2;
    if (distinctNewAnalytical.size > maxAllowedNewAnalytical) {
      pushWarn({
        severity: 'error',
        code: 'heavy_analytical_overload',
        dayKey: day.key,
        dayLabel: day.label,
        message: `${day.label}: ${toPersianDigitsH(distinctNewAnalytical.size)} درس تحلیلی جدید هم‌زمان در یک روز انباشته شده است (توازن شناختی).`,
      });
    }

    // 6. Double new reading lessons (Tarikh + Joghrafa both new on same day)
    if (hasNewTarikh && hasNewJoghrafa && studyRows <= 7) {
      pushWarn({
        severity: 'warning',
        code: 'tarikh_joghrafa_double_new',
        dayKey: day.key,
        dayLabel: day.label,
        message: `${day.label}: دو درس جدید تاریخ و جغرافیا هم‌زمان در یک روز آمده‌اند؛ یک‌درمیان کردن آن‌ها بازدهی حفظیات را بالا می‌برد.`,
      });
    }

    // 7. Vertical slot inversion: general subject in Part 1 while analytical/video class sits in late slot (≥ Part 5)
    if (studyRows >= 5 && firstGeneralRow === 0 && dayCells.some((c) => c.rowIndex >= studyRows - 1 && (c.isVideo || ANALYTICAL_HUMANITIES_FAMILIES.has(c.family)) && !c.isReview)) {
      pushWarn({
        severity: 'warning',
        code: 'vertical_slot_inversion',
        dayKey: day.key,
        dayLabel: day.label,
        partIndex: 0,
        message: `${day.label}: درس عمومی در پارت ۱ و درس تحلیلی/کلاسی در پارت آخر قرار گرفته است؛ بهتر است دروس سنگین در پارت‌های ابتدایی باشند.`,
      });
    }
  }

  // 8. Heavy lesson splitting check: جغرافیا دوازدهم new study lessons MUST be split across 2 parts
  const jogh12NewLessonCounts = new Map<number, Array<(typeof generatedCells)[number]>>();
  for (const cell of generatedCells) {
    if (examSprintDayKeys.has(cell.dayKey)) continue;
    if (cell.family === 'joghrafa' && cell.grade === 12 && !cell.isReview && !cell.isVideo && cell.lessons.length === 1) {
      const l = cell.lessons[0];
      if (l >= 1 && l <= 6) {
        const list = jogh12NewLessonCounts.get(l) || [];
        list.push(cell);
        jogh12NewLessonCounts.set(l, list);
      }
    }
  }
  const incompleteJogh12Lessons = new Set(
    (context.insights.incompleteSplitLessons || [])
      .filter((s) => s.family === 'joghrafa' && s.grade === 12 && s.lessonNum !== null)
      .map((s) => s.lessonNum as number),
  );
  for (const [lessonNum, cells] of jogh12NewLessonCounts.entries()) {
    if (cells.length === 1 && !incompleteJogh12Lessons.has(lessonNum)) {
      const only = cells[0];
      // Allow single-part if it is clearly an intentional "تا نیمه/نصف" start on the last 2 days of the week
      const isLateWeekFirstHalf = only.isFirstHalf && only.dayIdx >= context.orderedDays.length - 2;
      if (!isLateWeekFirstHalf && !only.isFirstHalf && !only.isSecondHalf) {
        pushWarn({
          severity: 'error',
          code: 'heavy_lesson_unsplit',
          dayKey: only.dayKey,
          dayLabel: only.dayLabel,
          partIndex: only.rowIndex,
          message: `${only.dayLabel} پارت ${toPersianDigitsH(only.rowIndex + 1)}: جغرافیا دوازدهم درس ${toPersianDigitsH(lessonNum)} بسیار حجیم است و باید در ۲ پارت (نصف/تا نیمه + تکمیل) تقسیم شود.`,
        });
      }
    }
  }

  // 9. Unfinished half-split carryover check from previous week
  for (const openSplit of context.insights.incompleteSplitLessons || []) {
    const completedInNextWeek = generatedCells.some((c) => {
      if (c.family !== openSplit.family) return false;
      if (openSplit.grade !== null && c.grade !== null && c.grade !== openSplit.grade) return false;
      if (openSplit.lessonNum !== null && c.lessons.length > 0 && !c.lessons.includes(openSplit.lessonNum)) return false;
      return c.isSecondHalf || c.isReview || (openSplit.lessonNum !== null && c.lessons.includes(openSplit.lessonNum));
    });
    const jumpedAhead = openSplit.lessonNum !== null && generatedCells.some((c) => (
      c.family === openSplit.family &&
      (openSplit.grade === null || c.grade === null || c.grade === openSplit.grade) &&
      c.lessons.some((l) => l > (openSplit.lessonNum as number))
    ));
    if (!completedInNextWeek && jumpedAhead) {
      pushWarn({
        severity: 'error',
        code: 'unfinished_split_ignored',
        message: `درس نیمه‌تمام هفته قبل (${openSplit.entry}) قبل از رفتن به درس بعدی تکمیل نشده است.`,
      });
    }
  }

  // 10. Blueprint targetParts vs actual grid count consistency (warning if drift >= 2)
  if (Array.isArray(resolved.planBlueprint) && resolved.planBlueprint.length > 0) {
    const familyCounts = new Map<string, number>();
    for (const c of generatedCells) {
      if (!c.family) continue;
      familyCounts.set(c.family, (familyCounts.get(c.family) || 0) + 1);
    }
    const bpFamilyTotals = new Map<string, { target: number; label: string }>();
    for (const bp of resolved.planBlueprint) {
      const subj = String(bp.subject || '').trim();
      const target = Number(bp.targetParts) || 0;
      if (!subj || target <= 0) continue;
      const fam = detectHumanitiesFamily(normFaH(subj));
      if (!fam || fam === 'exam' || fam === 'catchup') continue;
      const prev = bpFamilyTotals.get(fam);
      bpFamilyTotals.set(fam, { target: (prev ? prev.target : 0) + target, label: prev ? prev.label : subj });
    }
    for (const [fam, info] of bpFamilyTotals.entries()) {
      const actual = familyCounts.get(fam) || 0;
      if (Math.abs(actual - info.target) >= 3) {
        pushWarn({
          severity: 'warning',
          code: 'blueprint_grid_mismatch',
          message: `تعداد پارت واقعی «${info.label}» در جدول (${toPersianDigitsH(actual)}) با بودجه طرح اولیه (${toPersianDigitsH(info.target)}) فاصله دارد.`,
        });
      }
    }
  }

  // 11. Late-week new topic review coverage in Days 1-3 (warning)
  const earlyCells = generatedCells.filter((c) => c.dayIdx <= 2);
  let missedLateCount = 0;
  for (const late of context.lateWeekNewTopics || []) {
    const lateFam = detectHumanitiesFamily(normFaH(`${late.subject} ${late.entry}`));
    if (!lateFam || GENERAL_FINAL_FAMILIES.has(lateFam)) continue;
    const hasEarlyFollowup = earlyCells.some((c) => c.family === lateFam && (c.isReview || c.isSecondHalf));
    if (!hasEarlyFollowup) {
      missedLateCount++;
    }
  }
  if (missedLateCount >= 3 && context.orderedDays.length >= 5) {
    pushWarn({
      severity: 'warning',
      code: 'missed_late_week_review',
      message: `${toPersianDigitsH(missedLateCount)} مبحث جدیدِ پایان هفته قبل هنوز در روزهای اول تا سوم هفته بعد پارت مرور دریافت نکرده‌اند.`,
    });
  }

  return warnings.slice(0, 10);
}

// Formats hard violations into a compact Persian surgical-repair instruction for the micro-repair pass
export function buildHumanitiesRepairInstruction(
  violations: HumanitiesQualityWarning[],
  counselorKey: HumanitiesCounselorKey,
  typingStyle?: HumanitiesTypingStyleProfile,
): string {
  const errors = violations.filter((v) => v.severity === 'error');
  const list = (errors.length > 0 ? errors : violations).slice(0, 6);
  const usesDashSplit = typingStyle?.splitLessonWording
    ? typingStyle.splitLessonWording === 'nesf_takmil_dash'
    : counselorKey === 'diar';
  const splitPhrase = usesDashSplit
    ? '«مطالعه درس X - نصف» و «مطالعه درس X - تکمیل»'
    : '«مطالعه درس تا نیمه» و «تکمیل درس + ۱۵ تست آموزشی»';
  return [
    'لطفاً فقط خطاهای تخصصی زیر را با کمترین تغییر (cellPatches) در پیش‌نویس اصلاح کن و بقیه پارت‌های سالم را دست‌نخورده نگه دار:',
    ...list.map((v, i) => `${toPersianDigitsH(i + 1)}. ${v.message}`),
    `نکته: سبک نگارش و تفکیک topic و tests را دقیقاً مطابق بقیه سلول‌های currentDraft.days حفظ کن (برای تقسیم درس حجیم اگر الگویی در پیش‌نویس نیست از ${splitPhrase} استفاده کن)، توازن شناختی روزها را نگه دار و هرگز علامت «|» نگذار.`,
  ].join('\n');
}
