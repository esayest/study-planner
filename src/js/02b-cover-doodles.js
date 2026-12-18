  // ==========================================
  // الگوهای وکتور پس‌زمینه اختصاصی هر رشته تحصیلی روی صفحه جلد (سبک والپیپر دودل)
  // ==========================================

  const COVER_DOODLE_TILE_SIZE = 260;
  const COVER_DOODLE_WRAP_MARGIN = 28;

  // ۱۲ جایگاه شبکه‌ای نامتقارن با فواصل متعادل (حدود ۷۸ تا ۸۸ پیکسل) و تکرار بدون درز در لبه‌ها
  const COVER_DOODLE_SLOTS = [
    { x: 36, y: 30, rot: -14, scale: 1.28 },
    { x: 124, y: 38, rot: 12, scale: 1.18 },
    { x: 212, y: 26, rot: -9, scale: 1.32 },
    { x: 80, y: 96, rot: 15, scale: 1.22 },
    { x: 168, y: 92, rot: -16, scale: 1.30 },
    { x: 254, y: 100, rot: 10, scale: 1.20 },
    { x: 34, y: 162, rot: 13, scale: 1.24 },
    { x: 122, y: 158, rot: -12, scale: 1.32 },
    { x: 210, y: 166, rot: 16, scale: 1.18 },
    { x: 78, y: 228, rot: -15, scale: 1.26 },
    { x: 166, y: 224, rot: 9, scale: 1.20 },
    { x: 252, y: 230, rot: -11, scale: 1.28 },
  ];

  // تزئینات ریز تکمیل‌کننده فضای خالی (ستاره چهارپر، نقطه، دایره توخالی، به‌علاوه)
  const COVER_DOODLE_ACCENTS = [
    '<path d="M80 56v6M77 59h6" stroke-width="1.2"/>',
    '<circle cx="168" cy="54" r="1.7" fill="currentColor" stroke="none"/>',
    '<circle cx="242" cy="60" r="2.6" stroke-width="1.15"/>',
    '<path d="M36 125l1.6 3.4 3.4 1.6-3.4 1.6-1.6 3.4-1.6-3.4-3.4-1.6 3.4-1.6z" stroke-width="1.05"/>',
    '<circle cx="124" cy="124" r="2.2" stroke-width="1.15"/>',
    '<path d="M210 128v6M207 131h6" stroke-width="1.2"/>',
    '<circle cx="80" cy="190" r="1.6" fill="currentColor" stroke="none"/>',
    '<path d="M168 186l1.5 3.2 3.2 1.5-3.2 1.5-1.5 3.2-1.5-3.2-3.2-1.5 3.2-1.5z" stroke-width="1.05"/>',
    '<circle cx="244" cy="196" r="2.4" stroke-width="1.15"/>',
    '<path d="M34 252v6M31 255h6" stroke-width="1.2"/>',
    '<circle cx="122" cy="252" r="1.6" fill="currentColor" stroke="none"/>',
    '<circle cx="208" cy="250" r="2.2" stroke-width="1.15"/>',
  ].join('');

  // کتابخانه آیکون‌های خطی ۲۴×۲۴ برای هر رشته تحصیلی
  const COVER_DOODLE_SETS = {
    // ۱. علوم تجربی (زیست، شیمی، پزشکی)
    tajrobi: {
      label: 'علوم تجربی',
      icons: [
        // مارپیچ DNA
        '<path d="M7 3c0 4.5 10 4.5 10 9s-10 4.5-10 9"/><path d="M17 3c0 4.5-10 4.5-10 9s10 4.5 10 9"/><path d="M8.5 6h7M9 9h6M9 15h6M8.5 18h7"/>',
        // ارلن آزمایشگاهی
        '<path d="M9 3h6M10 3v5.5L5.2 17.8A2 2 0 0 0 7 20.5h10a2 2 0 0 0 1.8-2.7L14 8.5V3"/><path d="M7.5 14.5h9"/><circle cx="10.5" cy="17.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="14" cy="16.5" r="0.8" fill="currentColor" stroke="none"/>',
        // میکروسکوپ
        '<path d="M6 20h12M9 20v-2h6v2"/><path d="M12 4l2.5 1.5-3 5.2-2.5-1.5z"/><path d="M13 10.5a5 5 0 0 1-1 7.5"/><path d="M7.5 14h6"/>',
        // گوشی پزشکی (استتوسکوپ)
        '<path d="M6 3v5a4 4 0 0 0 8 0V3"/><path d="M10 12v4a4 4 0 0 0 8 0v-2"/><circle cx="18" cy="12" r="2"/>',
        // قلب و نوار قلب
        '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/><path d="M7.5 11.5h2.2l1.2-2.5 1.8 4.2 1.2-1.7h2.6"/>',
        // مولکول شیمیایی
        '<circle cx="12" cy="12" r="2.4"/><circle cx="5.5" cy="7.5" r="1.8"/><circle cx="18.5" cy="7.5" r="1.8"/><circle cx="12" cy="19.5" r="1.8"/><path d="M10 10.6L7 8.6M14 10.6l3-2M12 14.4v3.3"/>',
        // لوله آزمایش
        '<path d="M14.5 3.5l6 6M16 5L6.5 14.5a3 3 0 0 0 4.2 4.2L20.2 9.2"/><path d="M8.5 13h5.5"/>',
        // برگ گیاه‌شناسی
        '<path d="M19 5C12 5 6 9.5 6 17c7.5 0 13-5 13-12z"/><path d="M6 17c3.5-3.5 7-6.5 11-9.5M10 14.5v-3M13.5 12h-2.8"/>',
        // حلقه بنزن
        '<polygon points="12,3 19.5,7.3 19.5,16.7 12,21 4.5,16.7 4.5,7.3"/><circle cx="12" cy="12" r="4.2"/>',
        // سلول زیستی
        '<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/><circle cx="10.5" cy="11.5" r="2.6"/><circle cx="16" cy="10.5" r="0.9" fill="currentColor" stroke="none"/><path d="M14.5 14.5c1 .5 2 .3 2.5-.4"/>',
        // کپسول دارویی
        '<rect x="7" y="4" width="10" height="16" rx="5" transform="rotate(35 12 12)"/><path d="M8.2 9.3l7.6 5.4"/>',
        // نوار ECG
        '<path d="M3 12h4l2-6 3 12 2.5-8 1.5 2h5"/>',
      ],
    },

    // ۲. ریاضی و فیزیک
    riyazi: {
      label: 'ریاضی و فیزیک',
      icons: [
        // عدد پی π
        '<path d="M5 7h14M9 7v11M15 7v8.5c0 1.5.9 2.5 2.2 2.5.7 0 1.2-.2 1.8-.6"/>',
        // سیگما ∑
        '<path d="M17.5 5H6.5l6 7-6 7h11"/>',
        // انتگرال ∫
        '<path d="M15.5 4.5c-1.5-1-3-.5-3.5 1.5l-2 12c-.5 2-2 2.5-3.5 1.5"/><path d="M15 11.5h4.5M17.2 9.3v4.4"/>',
        // گونیا و زاویه قائمه
        '<polygon points="4.5,19.5 4.5,4.5 19.5,19.5"/><polygon points="8,16 8,11.2 12.8,16"/><path d="M4.5 10h1.8M4.5 13h1.8M4.5 16h1.8"/>',
        // پرگار مهندسی
        '<circle cx="12" cy="5.5" r="1.8"/><path d="M12 3v.7M11 7.2L6.5 20M13 7.2L17.5 20M7.8 14.5h8.4"/>',
        // نمودار سهمی و محور مختصات
        '<path d="M4 19.5h16M4.5 4.5v15"/><path d="M7.5 17.5C9.5 8 14.5 8 17.5 17.5"/>',
        // اتم فیزیک
        '<circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(30 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-30 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(90 12 12)"/>',
        // مکعب سه‌بعدی
        '<polygon points="12,3.5 19.5,7.8 19.5,16.2 12,20.5 4.5,16.2 4.5,7.8"/><path d="M4.5 7.8L12 12l7.5-4.2M12 12v8.5"/>',
        // منشور نور
        '<polygon points="12,4 20,18.5 4,18.5"/><path d="M2.5 12.5l5-1.2M16 11.5l5.5-2M16.8 13l5-.4M17.4 14.5l4.4 1.3"/>',
        // موج سینوسی
        '<path d="M3 12h18" stroke-dasharray="2 2" stroke-width="1"/><path d="M3 12c2.2-6.5 4.8-6.5 7 0s4.8 6.5 7 0c.8-2.2 1.8-3.8 3-4.5"/>',
        // آهنربا
        '<path d="M6.5 4.5v8.5a5.5 5.5 0 0 0 11 0V4.5"/><path d="M6.5 4.5h3.5v8.5a2 2 0 0 0 4 0V4.5h3.5"/><path d="M6.5 8h3.5M14 8h3.5"/>',
        // نقاله
        '<path d="M3.5 17.5a8.5 8.5 0 0 1 17 0z"/><path d="M7.5 17.5a4.5 4.5 0 0 1 9 0"/><path d="M12 9v2M7.5 11l1.2 1.4M16.5 11l-1.2 1.4"/>',
      ],
    },

    // ۳. ادبیات و علوم انسانی
    humanities: {
      label: 'ادبیات و علوم انسانی',
      icons: [
        // قلم پر
        '<path d="M19.5 4.5C13 4.5 8 9.5 6 18l-1.5 2.5"/><path d="M6 18c6.5-1 12-5.5 13.5-13.5"/><path d="M10.5 13.5l4-4M9 15.5l2.5-.5"/>',
        // کتاب باز
        '<path d="M12 6.5C10 5 6.8 4.8 4 5.8v12.4c2.8-1 6-.8 8 .8 2-1.6 5.2-1.8 8-.8V5.8c-2.8-1-6-.8-8 .7z"/><path d="M12 6.5V19"/>',
        // ترازوی عدالت
        '<path d="M12 4v15M8 19h8M5 8h14"/><path d="M5 8l-2.2 5.5h4.4zM19 8l-2.2 5.5h4.4z"/><path d="M2.8 13.5a2.4 2.4 0 0 0 4.4 0M16.8 13.5a2.4 2.4 0 0 0 4.4 0"/>',
        // ساعت شنی
        '<path d="M6.5 4h11M6.5 20h11M8 4v3.2c0 1.8 1.5 3.3 4 4.8 2.5-1.5 4-3 4-4.8V4"/><path d="M8 20v-3.2c0-1.8 1.5-3.3 4-4.8 2.5 1.5 4 3 4 4.8V20"/>',
        // طومار تاریخ و ادب
        '<path d="M7 5h10a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4z"/><path d="M7 9v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-1"/><path d="M10 13h5M10 16.5h4"/>',
        // ستون کلاسیک
        '<path d="M6 5h12M7.5 7.5h9M7.5 17.5h9M6 20h12"/><path d="M9 7.5v10M12 7.5v10M15 7.5v10"/>',
        // کره جغرافیا
        '<circle cx="12" cy="10.5" r="6"/><path d="M6 10.5h12M12 4.5c2 2 2 10 0 12M12 4.5c-2 2-2 10 0 12"/><path d="M8 18.5h8M12 16.5v2"/>',
        // نوک قلم‌نویس
        '<path d="M12 3l6 8.5-3 8.5H9l-3-8.5z"/><path d="M12 3v8.5"/><circle cx="12" cy="12.5" r="1.4"/>',
        // نماد فلسفه و اندیشه (چراغ ذهن)
        '<path d="M9.5 17.5h5M10.2 20h3.6"/><path d="M12 4a5.5 5.5 0 0 0-3.5 9.7c.7.6 1 1.3 1 2.3h5c0-1 .3-1.7 1-2.3A5.5 5.5 0 0 0 12 4z"/>',
        // دوات جوهر
        '<path d="M9 5h6M10 5v2.5L7 10.5v7.5a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-7.5l-3-3V5"/><path d="M7.5 14h9"/>',
        // گلبرگ/قطب‌نمای جغرافیا
        '<circle cx="12" cy="12" r="8"/><polygon points="12,6.2 13.8,10.2 17.8,12 13.8,13.8 12,17.8 10.2,13.8 6.2,12 10.2,10.2"/>',
        // شمع مطالعه
        '<rect x="9" y="11" width="6" height="9" rx="1"/><path d="M7 20h10"/><path d="M12 4.5c1.8 2 1.8 4 0 5-1.8-1-1.8-3 0-5z"/>',
      ],
    },

    // ۴. علوم و معارف اسلامی
    maaref: {
      label: 'علوم و معارف اسلامی',
      icons: [
        // ستاره هشت‌پر اسلامی (ربع حزب)
        '<rect x="6" y="6" width="12" height="12"/><rect x="6" y="6" width="12" height="12" transform="rotate(45 12 12)"/><circle cx="12" cy="12" r="2.2"/>',
        // فانوس سنتی
        '<path d="M12 3v2M9 5h6l1.5 3v8.5L15 19H9l-1.5-2.5V8z"/><path d="M7.5 8h9M7.5 16.5h9M10 19v1.8h4V19"/><path d="M12 10.2c1 1.4 1 2.8 0 3.6-1-.8-1-2.2 0-3.6z"/>',
        // هلال ماه و ستاره
        '<path d="M16.5 15.8A6.8 6.8 0 0 1 9.2 5.5a7.2 7.2 0 1 0 9.3 9.3 6.8 6.8 0 0 1-2 1z"/><path d="M16.5 6.5l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z"/>',
        // قرآن روی رحل (ایستاده و بدون کج‌شدگی)
        {
          svg: '<path d="M4.5 9.5l7.5 4 7.5-4M6.5 6.5l5.5 3.2 5.5-3.2"/><path d="M7 19l5-5.5 5 5.5"/>',
          upright: true,
        },
        // طاق و محراب
        '<path d="M5.5 20V11.5C5.5 7.5 12 4 12 4s6.5 3.5 6.5 7.5V20z"/><path d="M8.5 20v-7.2C8.5 10.2 12 8 12 8s3.5 2.2 3.5 4.8V20"/>',
        // قلم نی خوشنویسی
        '<path d="M18.5 4.5l-10 10-3 5 5-3 10-10z"/><path d="M14.5 8.5l2 2M5.5 19.5l2-2"/>',
        // گنبد ایرانی
        '<path d="M12 3v2.5M6 15.5c0-4.5 2.2-7.5 6-10 3.8 2.5 6 5.5 6 10"/><path d="M4.5 15.5h15M6 15.5v4.5h12v-4.5"/>',
        // تسبیح
        '<circle cx="12" cy="5.5" r="1.4"/><circle cx="16.5" cy="7.5" r="1.4"/><circle cx="18" cy="12" r="1.4"/><circle cx="15.5" cy="16" r="1.4"/><circle cx="8.5" cy="16" r="1.4"/><circle cx="6" cy="12" r="1.4"/><circle cx="7.5" cy="7.5" r="1.4"/><path d="M12 16.5v4M10.5 19.5l1.5 1 1.5-1"/>',
        // شمسه هندسی
        '<circle cx="12" cy="12" r="7.5"/><polygon points="12,5 14,9.5 19,12 14,14.5 12,19 10,14.5 5,12 10,9.5"/>',
        // قرآن جلددار با ترنج مرکزی (ایستاده و بدون کج‌شدگی)
        {
          svg: '<rect x="6" y="4" width="12" height="16" rx="1.5"/><path d="M9 4v16"/><polygon points="13.5,9.5 15.5,12 13.5,14.5 11.5,12"/>',
          upright: true,
        },
        // طاق‌نمای هندسی گره‌چینی
        '<polygon points="12,3.5 20.5,12 12,20.5 3.5,12"/><polygon points="12,7.5 16.5,12 12,16.5 7.5,12"/>',
        // مناره و هلال
        '<path d="M10 20V9.5h4V20M9 9.5h6M10.5 9.5C10.5 7.2 12 5.8 12 5.8s1.5 1.4 1.5 3.7M12 3.5v2.3M7.5 20h9"/>',
      ],
    },

    // ۵. منحصرا زبان
    language: {
      label: 'منحصرا زبان',
      icons: [
        // حباب‌های گفتگو
        '<path d="M4.5 6.5h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9l-3.5 3v-3H4.5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z"/><path d="M16.5 10h3a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-.8v2.4L16 18h-3.5"/>',
        // کره زمین بین‌المللی
        '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.6 2.4 2.6 13.6 0 16M12 4c-2.6 2.4-2.6 13.6 0 16"/>',
        // هدفون لیسنینگ
        '<path d="M5 13v-1a7 7 0 0 1 14 0v1"/><rect x="4" y="13" width="3.5" height="6" rx="1.5"/><rect x="16.5" y="13" width="3.5" height="6" rx="1.5"/>',
        // حروف Aa
        '<path d="M4.5 17.5L8.2 7h.6l3.7 10.5M5.8 14h5.4"/><circle cx="16.8" cy="14.6" r="2.6"/><path d="M19.4 12v5.5"/>',
        // دیکشنری
        '<path d="M6 4h11a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 17 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8 4v16M11 8.5h5M11 12h4"/>',
        // میکروفون اسپیکینگ
        '<rect x="9" y="4" width="6" height="9.5" rx="3"/><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3M9 20h6"/>',
        // موشک کاغذی
        '<path d="M20 4.5L3.5 11l6.2 2.4L12 19.8z"/><path d="M9.7 13.4L20 4.5"/>',
        // گیومه نقل‌قول
        '<path d="M6 10.5h4v4.5H6zM14 10.5h4v4.5h-4z"/><path d="M10 10.5c0-2.5-1.5-4-3.8-4.5M18 10.5c0-2.5-1.5-4-3.8-4.5"/>',
        // فلش‌های ترجمه
        '<rect x="3.5" y="4.5" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="12" width="7.5" height="7.5" rx="1.5"/><path d="M14 6.5h4v3M10 17.5H6v-3"/>',
        // موج صوتی تلفظ
        '<path d="M4 11.2v1.6M7.5 9v6M11 6v12M14.5 8v8M18 10v4M21 11.2v1.6"/>',
        // صفحه نگارش رایتینگ
        '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5"/>',
        // کتاب باز مطالعه
        '<path d="M12 7c-2-1.5-5-1.8-7.5-.8v11.6c2.5-1 5.5-.7 7.5.8 2-1.5 5-1.8 7.5-.8V6.2c-2.5-1-5.5-.7-7.5.8z"/><path d="M12 7v11.6"/>',
      ],
    },

    // ۶. هنر
    art: {
      label: 'هنر',
      icons: [
        // پالت نقاشی
        '<path d="M12 4a8 8 0 1 0 0 16c1.4 0 2.2-.8 2.2-1.9 0-.7-.3-1.2-.3-1.7 0-.9.8-1.5 1.8-1.5h1.8A2.5 2.5 0 0 0 20 12.4 8.2 8.2 0 0 0 12 4z"/><circle cx="8.2" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="11.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.2" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="14" r="1" fill="currentColor" stroke="none"/>',
        // قلم‌مو
        '<path d="M18.5 4.5l-8.5 8.5 2 2 8.5-8.5z"/><path d="M10 13c-2.2.2-3.5 1.8-3.8 4-.3 1.4-1.2 2-2.2 2.2 2.2.8 5.2.5 6.8-1.2 1-1 1.3-2.2 1.2-3"/>',
        // دوربین عکاسی
        '<path d="M4 8.5h3l1.5-2.5h7L17 8.5h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5z"/><circle cx="12" cy="14" r="3.2"/>',
        // نت موسیقی
        '<path d="M9 17.5V7l10-2v10.5"/><circle cx="6.8" cy="17.5" r="2.2"/><circle cx="16.8" cy="15.5" r="2.2"/><path d="M9 10.5l10-2"/>',
        // ابزار قلم و منحنی بزیه
        '<path d="M12 4l5.5 8-2.5 7H9l-2.5-7z"/><path d="M12 4v7.5"/><circle cx="12" cy="12.5" r="1.2"/>',
        // نوار فیلم سینما
        '<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4"/>',
        // قاب تابلو نقاشی
        '<rect x="4.5" y="5" width="15" height="14" rx="1.5"/><path d="M5.5 16.5l4-4.5 3.2 3.2 2.3-2.2 3.5 3.5"/><circle cx="9.2" cy="9.2" r="1.3"/>',
        // قیچی طراحی
        '<circle cx="7" cy="7.5" r="2.3"/><circle cx="7" cy="16.5" r="2.3"/><path d="M9 8.8l9.5 7.2M9 15.2L18.5 8"/>',
        // مداد طراحی
        '<path d="M16.5 4.5l3 3L9 18l-4.5 1.5L6 15z"/><path d="M14.2 6.8l3 3"/>',
        // الماس اوریگامی
        '<polygon points="12,3.5 19.5,9.5 12,20.5 4.5,9.5"/><path d="M4.5 9.5h15M12 3.5l-3 6 3 11 3-11z"/>',
        // اسپیرال طلایی
        '<path d="M12 12a1.5 1.5 0 0 1 1.5-1.5A2.5 2.5 0 0 1 16 13a4 4 0 0 1-4 4 5.5 5.5 0 0 1-5.5-5.5A7 7 0 0 1 13.5 4.5 8.5 8.5 0 0 1 20 13"/>',
        // ستاره خلاقیت
        '<path d="M12 3.5l2.2 5.3 5.8.5-4.4 3.8 1.3 5.6L12 15.8 7.1 18.7l1.3-5.6L4 9.3l5.8-.5z"/>',
      ],
    },

    // ۷. تیزهوشان
    tizhooshan: {
      label: 'تیزهوشان',
      icons: [
        // لامپ ایده
        '<path d="M9.5 17.5h5M10.2 20h3.6"/><path d="M12 4.5a5.2 5.2 0 0 0-3.2 9.3c.7.6 1 1.3 1 2.2h4.4c0-.9.3-1.6 1-2.2A5.2 5.2 0 0 0 12 4.5z"/><path d="M12 1.8v1.2M4.8 6l1 1M19.2 6l-1 1"/>',
        // قطعه پازل
        '<path d="M7 5h3.2a1.8 1.8 0 1 1 3.6 0H17v3.2a1.8 1.8 0 1 1 0 3.6V17h-3.2a1.8 1.8 0 1 0-3.6 0H7v-3.2a1.8 1.8 0 1 0 0-3.6z"/>',
        // مهره اسب شطرنج
        '<path d="M6.5 19.5h11M8 19.5l1.2-5.5c-2-.5-2.7-2.2-1.5-4.2L10.5 6l1-1.5 2 1c2.8 1.2 4 3.8 3.5 7.5l-.8 6.5"/><circle cx="11.2" cy="8.5" r="0.8" fill="currentColor" stroke="none"/>',
        // مکعب روبیک
        '<rect x="5" y="5" width="14" height="14" rx="1.5"/><path d="M9.7 5v14M14.3 5v14M5 9.7h14M5 14.3h14"/>',
        // ذره‌بین تحلیلی
        '<circle cx="10.5" cy="10.5" r="5.8"/><path d="M15 15l4.8 4.8M8.5 8.5a2.8 2.8 0 0 1 3.2-.6"/>',
        // چرخ‌دنده منطق
        '<circle cx="12" cy="12" r="3.2"/><path d="M12 4v2.2M12 17.8V20M4 12h2.2M17.8 12H20M6.3 6.3l1.6 1.6M16.1 16.1l1.6 1.6M17.7 6.3l-1.6 1.6M7.9 16.1l-1.6 1.6"/><circle cx="12" cy="12" r="5.8"/>',
        // مغز و هوش
        '<path d="M12 5.5c-2.2-.8-4.8.3-5.2 2.6-1.6.7-2.2 2.8-1.3 4.4-.7 1.7.2 3.8 2 4.3.7 1.7 3 2.2 4.5 1.2"/><path d="M12 5.5c2.2-.8 4.8.3 5.2 2.6 1.6.7 2.2 2.8 1.3 4.4.7 1.7-.2 3.8-2 4.3-.7 1.7-3 2.2-4.5 1.2"/><path d="M12 5.5V18"/>',
        // تانگرام هندسی
        '<rect x="5" y="5" width="14" height="14"/><path d="M5 5l14 14M19 5l-7 7M12 12v7M5 19l7-7"/>',
        // سیبل هدف
        '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
        // نمودار ون منطقی
        '<circle cx="9.5" cy="12" r="5.2"/><circle cx="14.5" cy="12" r="5.2"/>',
        // جام قهرمانی
        '<path d="M7.5 5h9v4.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6.5H5a2 2 0 0 0 0 4h2.5M16.5 6.5H19a2 2 0 0 1 0 4h-2.5M12 14v5M8.5 19h7"/>',
        // کلید حل مسئله
        '<circle cx="8.5" cy="12" r="3.8"/><path d="M12.3 12H20M17 12v3M19.5 12v2.2"/>',
      ],
    },

    // ۸. ماده ۲۸ (آزمون استخدامی آموزش و پرورش)
    made28: {
      label: 'ماده ۲۸',
      icons: [
        // تخته کلاس روی پایه
        '<rect x="4" y="4.5" width="16" height="10.5" rx="1.2"/><path d="M7.5 8.5h6M7.5 11.5h8.5M12 15v5M8 20l2-5M16 20l-2-5"/>',
        // کلاه فارغ‌التحصیلی
        '<polygon points="12,5 21,9.5 12,14 3,9.5"/><path d="M6.5 11.5v4.8c0 1.4 2.5 2.7 5.5 2.7s5.5-1.3 5.5-2.7v-4.8M20 10.5v5.5"/>',
        // سیب معلم
        '<path d="M12 7.5c-2.5-1.2-5.5.8-5.5 4.5 0 4 2.5 7 5.5 7s5.5-3 5.5-7c0-3.7-3-5.7-5.5-4.5z"/><path d="M12 7.5c0-2 1-3.2 2.5-3.5"/>',
        // تخته چک‌لیست طرح درس
        '<rect x="5.5" y="4.5" width="13" height="16" rx="1.8"/><path d="M9 4.5h6v2H9zM8.5 10.5l1.2 1.2 2-2.2M13 10.8h3M8.5 15l1.2 1.2 2-2.2M13 15.3h3"/>',
        // زنگ مدرسه
        '<path d="M12 4v1.5M7 15.5V11a5 5 0 0 1 10 0v4.5l1.8 2H5.2z"/><path d="M10 17.5a2 2 0 0 0 4 0"/>',
        // دسته کتاب
        '<rect x="5" y="5" width="14" height="4" rx="1"/><rect x="6" y="10" width="13" height="4" rx="1"/><rect x="4.5" y="15" width="14.5" height="4" rx="1"/>',
        // لوح و گواهی
        '<rect x="4" y="5.5" width="16" height="12" rx="1.5"/><path d="M7.5 9.5h9M7.5 13h5"/><circle cx="15.8" cy="14" r="2.2"/><path d="M15 16l-.5 3.5 1.3-1 1.3 1-.5-3.5"/>',
        // ساعت مطالعه‌سنج
        '<circle cx="12" cy="13" r="6.8"/><path d="M12 9.5V13l2.6 1.6M5.5 5.5l2.5 2M18.5 5.5l-2.5 2M10 4h4"/>',
        // نمودار پیشرفت
        '<path d="M4.5 19.5h15"/><rect x="6" y="13" width="2.8" height="6.5"/><rect x="10.6" y="9.5" width="2.8" height="10"/><rect x="15.2" y="6" width="2.8" height="13.5"/>',
        // مدال افتخار
        '<circle cx="12" cy="9.5" r="4.8"/><path d="M9.5 13.8L8 20l4-2 4 2-1.5-6.2"/>',
        // دفتر و مداد
        '<rect x="5" y="4.5" width="12" height="15" rx="1.5"/><path d="M8 8.5h6M8 12h6M8 15.5h4"/><path d="M19.5 7v10"/>',
        // لامپ آموزش
        '<path d="M9.5 17.5h5M10.2 20h3.6"/><path d="M12 4.5a5.2 5.2 0 0 0-3.2 9.3c.7.6 1 1.3 1 2.2h4.4c0-.9.3-1.6 1-2.2A5.2 5.2 0 0 0 12 4.5z"/>',
      ],
    },

    // ۹. پیش‌فرض / عمومی (هنگام خالی بودن یا رشته سفارشی)
    general: {
      label: 'عمومی مطالعاتی',
      icons: [
        // کتاب باز
        '<path d="M12 6.5C10 5 6.8 4.8 4 5.8v12.4c2.8-1 6-.8 8 .8 2-1.6 5.2-1.8 8-.8V5.8c-2.8-1-6-.8-8 .7z"/><path d="M12 6.5V19"/>',
        // مداد
        '<path d="M16.5 4.5l3 3L9 18l-4.5 1.5L6 15z"/><path d="M14.2 6.8l3 3"/>',
        // کلاه فارغ‌التحصیلی
        '<polygon points="12,5 21,9.5 12,14 3,9.5"/><path d="M6.5 11.5v4.8c0 1.4 2.5 2.7 5.5 2.7s5.5-1.3 5.5-2.7v-4.8M20 10.5v5.5"/>',
        // لامپ ایده
        '<path d="M9.5 17.5h5M10.2 20h3.6"/><path d="M12 4.5a5.2 5.2 0 0 0-3.2 9.3c.7.6 1 1.3 1 2.2h4.4c0-.9.3-1.6 1-2.2A5.2 5.2 0 0 0 12 4.5z"/>',
        // ساعت مطالعه
        '<circle cx="12" cy="12" r="7.5"/><path d="M12 7.5V12l3.2 2"/>',
        // دفترچه برنامه‌ریزی
        '<rect x="5.5" y="4" width="13" height="16" rx="1.8"/><path d="M9 4v16M12 8.5h4M12 12h4M12 15.5h3"/>',
        // ستاره موفقیت
        '<path d="M12 4l2.2 5 5.3.6-4 3.6 1.2 5.3L12 15.8 7.3 18.5l1.2-5.3-4-3.6 5.3-.6z"/>',
        // تقویم هفتگی
        '<rect x="4.5" y="5.5" width="15" height="14" rx="1.8"/><path d="M4.5 10h15M8.5 3.5v3.5M15.5 3.5v3.5M8.5 14h2M13.5 14h2"/>',
        // پرچم هدف
        '<path d="M6.5 4.5v15.5"/><path d="M6.5 5.5h11l-2.5 3.8 2.5 3.7h-11"/>',
        // نشانک بوک‌مارک
        '<path d="M7 4.5h10v15.5l-5-3.5-5 3.5z"/>',
        // فنجان مطالعه
        '<path d="M5 10h10v5.5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M15 11.5h2a2 2 0 0 1 0 4h-2M8 7c0-1 .8-1.5.8-2.5M11.5 7c0-1 .8-1.5.8-2.5"/>',
        // قطب‌نمای مسیر
        '<circle cx="12" cy="12" r="8"/><polygon points="15.2,8.8 13.4,13.4 8.8,15.2 10.6,10.6"/>',
      ],
    },
  };

  function getCoverDoodleKeyForField(fieldOfStudy) {
    const raw = typeof fieldOfStudy === 'string' ? fieldOfStudy : '';
    const field = raw
      .replace(/[\u064A\u0649]/g, '\u06CC')
      .replace(/\u0643/g, '\u06A9')
      .replace(/[\u200C\u200B\uFEFF]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!field) return 'general';
    if (/تیزهوشان|سمپاد/i.test(field)) return 'tizhooshan';
    if (/معارف/.test(field)) return 'maaref';
    if (/انسانی|ادبیات/.test(field)) return 'humanities';
    if (/تجربی/.test(field)) return 'tajrobi';
    if (/ریاضی|فیزیک/.test(field)) return 'riyazi';
    if (/زبان/.test(field)) return 'language';
    if (/(?:^|\s)هنر(?:\s|$)|هنرستان/.test(field)) return 'art';
    if (/ماده\s*[2۲٢][8۸٨]/i.test(field)) return 'made28';
    return 'general';
  }

  function getCoverDoodleInfo(state) {
    const field = state && state.student ? state.student.fieldOfStudy : '';
    const key = getCoverDoodleKeyForField(field);
    const set = COVER_DOODLE_SETS[key] || COVER_DOODLE_SETS.general;
    return {
      key,
      label: set.label,
      icons: set.icons,
    };
  }

  function isCoverDoodlesEnabled(state) {
    if (!state || !state.meta) return true;
    return state.meta.showCoverDoodles !== false;
  }

  const coverDoodleTileCache = {};

  function buildCoverDoodleTileMarkup(doodleKey) {
    const key = COVER_DOODLE_SETS[doodleKey] ? doodleKey : 'general';
    if (coverDoodleTileCache[key]) {
      return coverDoodleTileCache[key];
    }

    const icons = COVER_DOODLE_SETS[key].icons;
    const size = COVER_DOODLE_TILE_SIZE;
    const margin = COVER_DOODLE_WRAP_MARGIN;
    const parts = [];

    COVER_DOODLE_SLOTS.forEach((slot, idx) => {
      const iconEntry = icons[idx % icons.length];
      const iconBody = typeof iconEntry === 'string' ? iconEntry : iconEntry.svg;
      const rot = (iconEntry && typeof iconEntry === 'object' && iconEntry.upright) ? 0 : slot.rot;
      const xOffsets = [0];
      const yOffsets = [0];
      if (slot.x < margin) xOffsets.push(size);
      else if (slot.x > size - margin) xOffsets.push(-size);
      if (slot.y < margin) yOffsets.push(size);
      else if (slot.y > size - margin) yOffsets.push(-size);

      xOffsets.forEach((dx) => {
        yOffsets.forEach((dy) => {
          const cx = slot.x + dx;
          const cy = slot.y + dy;
          parts.push(
            `<g transform="translate(${cx} ${cy}) rotate(${rot}) scale(${slot.scale}) translate(-12 -12)">${iconBody}</g>`
          );
        });
      });
    });

    const markup = `<g fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}${COVER_DOODLE_ACCENTS}</g>`;
    coverDoodleTileCache[key] = markup;
    return markup;
  }

  function renderCoverDoodleLayerHtml(state, themeName) {
    if (!isCoverDoodlesEnabled(state)) return '';
    const info = getCoverDoodleInfo(state);
    const isSeasonalFolio = themeName === 'autumn' || themeName === 'winter';
    const patternId = `cover-doodle-${info.key}-${themeName}`;
    const patternTransform = isSeasonalFolio ? ' patternTransform="scale(0.76)"' : '';
    const extraClass = themeName === 'autumn'
      ? ' cover-doodle-layer-autumn'
      : (themeName === 'winter' ? ' cover-doodle-layer-winter' : '');
    const tileMarkup = buildCoverDoodleTileMarkup(info.key);

    return `
      <svg class="cover-doodle-layer${extraClass}" width="100%" height="100%" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="${patternId}" width="${COVER_DOODLE_TILE_SIZE}" height="${COVER_DOODLE_TILE_SIZE}" patternUnits="userSpaceOnUse"${patternTransform}>
            ${tileMarkup}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#${patternId})" />
      </svg>
    `;
  }
