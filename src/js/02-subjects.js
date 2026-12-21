  // ماتریس دروس رشته ادبیات و علوم انسانی (صفحه ۴)
  const HUMANITIES_SUBJECTS = {
    grade10: [
      { id: 'fonoun', name: 'فنون ۱۰' },
      { id: 'arabi', name: 'عربی ۱۰' },
      { id: 'jameeh', name: 'جامعه ۱۰' },
      { id: 'tarikh', name: 'تاریخ ۱۰' },
      { id: 'joghrafa', name: 'جغرافیا ۱۰' },
      { id: 'mantegh', name: 'منطق' },
      { id: 'eghtesad', name: 'اقتصاد' },
      { id: 'riyazi', name: 'ریاضی ۱۰' },
      { id: 'zaban', name: 'زبان ۱۰' },
      { id: 'farsi', name: 'فارسی ۱۰' },
      { id: 'dini', name: 'دینی ۱۰' },
    ],
    grade11: [
      { id: 'fonoun', name: 'فنون ۱۱' },
      { id: 'arabi', name: 'عربی ۱۱' },
      { id: 'jameeh', name: 'جامعه ۱۱' },
      { id: 'tarikh', name: 'تاریخ ۱۱' },
      { id: 'joghrafa', name: 'جغرافیا ۱۱' },
      { id: 'falsafeh', name: 'فلسفه ۱۱' },
      { id: 'ravanshenasi', name: 'روانشناسی' },
      { id: 'riyazi', name: 'ریاضی ۱۱' },
      { id: 'zaban', name: 'زبان ۱۱' },
      { id: 'farsi', name: 'فارسی ۱۱' },
      { id: 'dini', name: 'دینی ۱۱' },
    ],
    grade12: [
      { id: 'fonoun', name: 'فنون ۱۲' },
      { id: 'arabi', name: 'عربی ۱۲' },
      { id: 'jameeh', name: 'جامعه ۱۲' },
      { id: 'tarikh', name: 'تاریخ ۱۲' },
      { id: 'joghrafa', name: 'جغرافیا ۱۲' },
      { id: 'falsafeh', name: 'فلسفه ۱۲' },
      { id: 'salamat', name: 'سلامت' },
      { id: 'riyazi', name: 'ریاضی ۱۲' },
      { id: 'zaban', name: 'زبان ۱۲' },
      { id: 'farsi', name: 'فارسی ۱۲' },
      { id: 'dini', name: 'دینی ۱۲' },
    ],
    farhangian: [
      { id: 'hoosh', name: 'هوش' },
      { id: 'maharat', name: 'مهارت' },
      { id: 'dini10', name: 'دینی دهم' },
      { id: 'dini11', name: 'دینی یازدهم' },
    ],
  };

  const PROGRESS_ROWS = [
    { key: 'status', label: 'وضعیت' },
    { key: 'r1', label: 'مرور ۱' },
    { key: 'r2', label: 'مرور ۲' },
    { key: 'r3', label: 'مرور ۳' },
  ];

  function createInitialProgressMatrix(subjectsMap) {
    const progress = {};
    Object.keys(subjectsMap).forEach(gradeKey => {
      progress[gradeKey] = {};
      subjectsMap[gradeKey].forEach(subj => {
        progress[gradeKey][subj.id] = {
          status: '',
          r1: '',
          r2: '',
          r3: '',
        };
      });
    });
    return progress;
  }

  function getInitialHumanitiesProgress() {
    return createInitialProgressMatrix(HUMANITIES_SUBJECTS);
  }


  // ماتریس دروس رشته علوم تجربی (صفحه ۴)
  const TAJROBI_SUBJECTS = {
    grade10: [
      { id: 'zist10', name: 'زیست ۱۰' },
      { id: 'shimi10', name: 'شیمی ۱۰' },
      { id: 'fizik10', name: 'فیزیک ۱۰' },
      { id: 'riyazi10', name: 'ریاضی ۱۰' },
      { id: 'arabi10', name: 'عربی ۱۰' },
      { id: 'zaban10', name: 'زبان ۱۰' },
      { id: 'farsi10', name: 'فارسی ۱۰' },
      { id: 'dini10', name: 'دینی ۱۰' },
    ],
    grade11: [
      { id: 'zist11', name: 'زیست ۱۱' },
      { id: 'shimi11', name: 'شیمی ۱۱' },
      { id: 'fizik11', name: 'فیزیک ۱۱' },
      { id: 'riyazi11', name: 'ریاضی ۱۱' },
      { id: 'zamin', name: 'زمین' },
      { id: 'arabi11', name: 'عربی ۱۱' },
      { id: 'zaban11', name: 'زبان ۱۱' },
      { id: 'farsi11', name: 'فارسی ۱۱' },
      { id: 'dini11', name: 'دینی ۱۱' },
    ],
    grade12: [
      { id: 'zist12', name: 'زیست ۱۲' },
      { id: 'shimi12', name: 'شیمی ۱۲' },
      { id: 'fizik12', name: 'فیزیک ۱۲' },
      { id: 'riyazi12', name: 'ریاضی ۱۲' },
      { id: 'salamat', name: 'سلامت' },
      { id: 'hoviat', name: 'هویت' },
      { id: 'arabi12', name: 'عربی ۱۲' },
      { id: 'zaban12', name: 'زبان ۱۲' },
      { id: 'farsi12', name: 'فارسی ۱۲' },
      { id: 'dini12', name: 'دینی ۱۲' },
    ],
    farhangian: [
      { id: 'hoosh', name: 'هوش' },
      { id: 'maharat', name: 'مهارت' },
      { id: 'dini10', name: 'دینی دهم' },
      { id: 'dini11', name: 'دینی یازدهم' },
    ],
  };

  function getInitialTajrobiProgress() {
    return createInitialProgressMatrix(TAJROBI_SUBJECTS);
  }

  function isTajrobiField(state) {
    const field = (state && state.student && state.student.fieldOfStudy) ? String(state.student.fieldOfStudy).trim() : '';
    return field === 'علوم تجربی' || field.includes('تجربی');
  }

  // ماتریس دروس رشته ریاضی و فیزیک (صفحه ۴)
  const RIYAZI_SUBJECTS = {
    grade10: [
      { id: 'shimi10', name: 'شیمی ۱۰' },
      { id: 'fizik10', name: 'فیزیک ۱۰' },
      { id: 'riyazi10', name: 'ریاضی ۱۰' },
      { id: 'hendeseh10', name: 'هندسه ۱۰' },
      { id: 'arabi10', name: 'عربی ۱۰' },
      { id: 'zaban10', name: 'زبان ۱۰' },
      { id: 'farsi10', name: 'فارسی ۱۰' },
      { id: 'dini10', name: 'دینی ۱۰' },
    ],
    grade11: [
      { id: 'shimi11', name: 'شیمی ۱۱' },
      { id: 'fizik11', name: 'فیزیک ۱۱' },
      { id: 'hesaban11', name: 'حسابان ۱۱' },
      { id: 'hendeseh11', name: 'هندسه ۱۱' },
      { id: 'amar', name: 'آمار و احتمال' },
      { id: 'zamin', name: 'زمین' },
      { id: 'arabi11', name: 'عربی ۱۱' },
      { id: 'zaban11', name: 'زبان ۱۱' },
      { id: 'farsi11', name: 'فارسی ۱۱' },
      { id: 'dini11', name: 'دینی ۱۱' },
    ],
    grade12: [
      { id: 'shimi12', name: 'شیمی ۱۲' },
      { id: 'fizik12', name: 'فیزیک ۱۲' },
      { id: 'hesaban12', name: 'حسابان ۱۲' },
      { id: 'hendeseh12', name: 'هندسه ۱۲' },
      { id: 'gosasteh', name: 'گسسته' },
      { id: 'hoviat', name: 'هویت' },
      { id: 'salamat', name: 'سلامت' },
      { id: 'arabi12', name: 'عربی ۱۲' },
      { id: 'zaban12', name: 'زبان ۱۲' },
      { id: 'farsi12', name: 'فارسی ۱۲' },
      { id: 'dini12', name: 'دینی ۱۲' },
    ],
    farhangian: [
      { id: 'hoosh', name: 'هوش' },
      { id: 'maharat', name: 'مهارت' },
      { id: 'dini10', name: 'دینی دهم' },
      { id: 'dini11', name: 'دینی یازدهم' },
    ],
  };

  function getInitialRiyaziProgress() {
    return createInitialProgressMatrix(RIYAZI_SUBJECTS);
  }

  function isRiyaziField(state) {
    const field = (state && state.student && state.student.fieldOfStudy) ? String(state.student.fieldOfStudy).trim() : '';
    return field === 'ریاضی و فیزیک' || field === 'ریاضی فیزیک' || field.includes('ریاضی');
  }


  function isHumanitiesField(state) {
    const field = (state && state.student && state.student.fieldOfStudy) ? String(state.student.fieldOfStudy).trim() : '';
    return field === 'ادبیات و علوم انسانی' || field.includes('انسانی');
  }

  // ماتریس دروس رشته تیزهوشان (صفحه ۴)
  const TIZHOOSHAN_SUBJECTS = {
    tahsili: [
      { id: 'riyazi', name: 'ریاضی' },
      { id: 'oloom', name: 'علوم' },
      { id: 'motaleat', name: 'مطالعات' },
      { id: 'farsi', name: 'فارسی' },
      { id: 'arabi', name: 'عربی' },
      { id: 'zaban', name: 'زبان' },
      { id: 'payamha', name: 'پیامها' },
      { id: 'quran', name: 'قرآن' },
    ],
    tahlili: [
      { id: 'hoosh_kalami', name: 'هوش کلامی' },
      { id: 'hoosh_manteghi', name: 'هوش منطقی' },
      { id: 'hoosh_tasviri', name: 'هوش تصویری' },
      { id: 'hoosh_riyazi', name: 'هوش ریاضی' },
    ],
  };

  function getInitialTizhooshanProgress() {
    return createInitialProgressMatrix(TIZHOOSHAN_SUBJECTS);
  }

  function isTizhooshanField(state) {
    const field = (state && state.student && state.student.fieldOfStudy) ? String(state.student.fieldOfStudy).trim() : '';
    return field === 'تیزهوشان' || field.includes('تیزهوشان') || /سمپاد/i.test(field);
  }

  // ماتریس دروس رشته علوم و معارف اسلامی (صفحه ۴)
  const MAAREF_SUBJECTS = {
    grade10: [
      { id: 'fonoun', name: 'فنون ۱۰' },
      { id: 'arabi', name: 'عربی ۱۰' },
      { id: 'jameeh', name: 'جامعه ۱۰' },
      { id: 'tarikh', name: 'تاریخ ۱۰' },
      { id: 'joghrafa', name: 'جغرافیا ۱۰' },
      { id: 'mantegh', name: 'منطق' },
      { id: 'eghtesad', name: 'اقتصاد' },
      { id: 'riyazi', name: 'ریاضی ۱۰' },
      { id: 'zaban', name: 'زبان ۱۰' },
      { id: 'ahkam', name: 'احکام ۱۰' },
      { id: 'osool', name: 'اصول و عقاید ۱۰' },
      { id: 'oloom_qurani', name: 'علوم قرآنی ۱۰' },
      { id: 'akhlagh', name: 'اخلاق ۱۰' },
      { id: 'farsi', name: 'فارسی ۱۰' },
    ],
    grade11: [
      { id: 'fonoun', name: 'فنون ۱۱' },
      { id: 'arabi', name: 'عربی ۱۱' },
      { id: 'jameeh', name: 'جامعه ۱۱' },
      { id: 'tarikh', name: 'تاریخ ۱۱' },
      { id: 'joghrafa', name: 'جغرافیا ۱۱' },
      { id: 'falsafeh', name: 'فلسفه ۱۱' },
      { id: 'ravanshenasi', name: 'روانشناسی' },
      { id: 'riyazi', name: 'ریاضی ۱۱' },
      { id: 'zaban', name: 'زبان ۱۱' },
      { id: 'ahkam', name: 'احکام ۱۱' },
      { id: 'osool', name: 'اصول و عقاید ۱۱' },
      { id: 'oloom_qurani', name: 'علوم قرآنی ۱۱' },
      { id: 'akhlagh', name: 'اخلاق ۱۱' },
      { id: 'farsi', name: 'فارسی ۱۱' },
    ],
    grade12: [
      { id: 'fonoun', name: 'فنون ۱۲' },
      { id: 'arabi', name: 'عربی ۱۲' },
      { id: 'jameeh', name: 'جامعه ۱۲' },
      { id: 'tarikh', name: 'تاریخ ۱۲' },
      { id: 'joghrafa', name: 'جغرافیا ۱۲' },
      { id: 'falsafeh', name: 'فلسفه ۱۲' },
      { id: 'salamat', name: 'سلامت' },
      { id: 'riyazi', name: 'ریاضی ۱۲' },
      { id: 'zaban', name: 'زبان ۱۲' },
      { id: 'ahkam', name: 'احکام ۱۲' },
      { id: 'osool', name: 'اصول و عقاید ۱۲' },
      { id: 'oloom_qurani', name: 'علوم قرآنی ۱۲' },
      { id: 'akhlagh', name: 'اخلاق ۱۲' },
      { id: 'farsi', name: 'فارسی ۱۲' },
    ],
    farhangian: [
      { id: 'hoosh', name: 'هوش' },
      { id: 'maharat', name: 'مهارت' },
      { id: 'dini10', name: 'دینی دهم' },
      { id: 'dini11', name: 'دینی یازدهم' },
    ],
  };

  function getInitialMaarefProgress() {
    return createInitialProgressMatrix(MAAREF_SUBJECTS);
  }

  function isMaarefField(state) {
    const field = (state && state.student && state.student.fieldOfStudy) ? String(state.student.fieldOfStudy).trim() : '';
    return field === 'علوم و معارف اسلامی' || field.includes('معارف');
  }

  const REPORT_STREAM_ORDER = ['tizhooshan', 'maaref', 'humanities', 'tajrobi', 'riyazi'];

  const STREAM_PREVIEW_STYLE_SLOTS = {
    g10: {
      thead: 'humanitiesG10Thead',
      thText: 'humanitiesG10ThText',
      statusRow: 'humanitiesStatusRow',
      statusHeader: 'humanitiesStatusHeader',
      statusCell: 'humanitiesStatusCell',
    },
    g11: {
      thead: 'humanitiesG11Thead',
      thText: 'humanitiesG11ThText',
      statusRow: 'humanitiesG11StatusRow',
      statusHeader: 'humanitiesG11StatusHeader',
      statusCell: 'humanitiesG11StatusCell',
    },
    g12: {
      thead: 'humanitiesG12Thead',
      thText: 'humanitiesG12ThText',
      statusRow: 'humanitiesG12StatusRow',
      statusHeader: 'humanitiesG12StatusHeader',
      statusCell: 'humanitiesG12StatusCell',
    },
  };

  const REPORT_STREAM_CONFIGS = {
    tajrobi: {
      key: 'tajrobi',
      commentLabel: 'تجربی',
      progressKey: 'tajrobiProgress',
      subjectsMap: TAJROBI_SUBJECTS,
      getInitialProgress: getInitialTajrobiProgress,
      matchField: isTajrobiField,
      allowFarhangian: true,
      allowGradeToggles: true,
      defaultActiveGrade: 'grade10',
      tableClass: 'tajrobi-editor-table',
      inputClass: 'tajrobi-progress-input',
      tabClass: 'btn-tajrobi-grade-tab',
      editorMinWidth: 'min-w-[880px]',
      editorColMinWClass: 'min-w-[76px] sm:min-w-[84px]',
      charsPerLine: 12,
      heightOffset: 0,
      separateGradeBoxes: false,
      gradeKeys: ['grade10', 'grade11', 'grade12'],
      grades: {
        grade10: { title: 'پایه دهم', badgeColor: 'bg-sky-400', styleSlot: 'g10', previewColWidth: 'w-[11.25%]' },
        grade11: { title: 'پایه یازدهم', badgeColor: 'bg-sky-400', styleSlot: 'g11', previewColWidth: 'w-[10%]' },
        grade12: { title: 'پایه دوازدهم', badgeColor: 'bg-sky-400', styleSlot: 'g12', previewColWidth: 'w-[9%]' },
        farhangian: { title: 'کنکور فرهنگیان', badgeColor: 'bg-emerald-400' },
      },
    },
    riyazi: {
      key: 'riyazi',
      commentLabel: 'ریاضی و فیزیک',
      progressKey: 'riyaziProgress',
      subjectsMap: RIYAZI_SUBJECTS,
      getInitialProgress: getInitialRiyaziProgress,
      matchField: isRiyaziField,
      allowFarhangian: true,
      allowGradeToggles: true,
      defaultActiveGrade: 'grade10',
      tableClass: 'riyazi-editor-table',
      inputClass: 'riyazi-progress-input',
      tabClass: 'btn-riyazi-grade-tab',
      editorMinWidth: 'min-w-[1040px]',
      editorColMinWClass: 'min-w-[76px] sm:min-w-[84px]',
      charsPerLine: (grade) => (grade === 'grade10' ? 14 : (grade === 'grade11' ? 12 : 11)),
      heightOffset: 0,
      separateGradeBoxes: false,
      gradeKeys: ['grade10', 'grade11', 'grade12'],
      grades: {
        grade10: { title: 'پایه دهم', badgeColor: 'bg-sky-400', styleSlot: 'g10', previewColWidth: 'w-[11.25%]' },
        grade11: { title: 'پایه یازدهم', badgeColor: 'bg-sky-400', styleSlot: 'g11', previewColWidth: 'w-[9%]' },
        grade12: { title: 'پایه دوازدهم', badgeColor: 'bg-sky-400', styleSlot: 'g12', previewColWidth: 'w-[8.18%]' },
        farhangian: { title: 'کنکور فرهنگیان', badgeColor: 'bg-emerald-400' },
      },
    },
    tizhooshan: {
      key: 'tizhooshan',
      commentLabel: 'تیزهوشان',
      progressKey: 'tizhooshanProgress',
      subjectsMap: TIZHOOSHAN_SUBJECTS,
      getInitialProgress: getInitialTizhooshanProgress,
      matchField: isTizhooshanField,
      allowFarhangian: false,
      allowGradeToggles: false,
      defaultActiveGrade: 'tahsili',
      tableClass: 'tizhooshan-editor-table',
      inputClass: 'tizhooshan-progress-input',
      tabClass: 'btn-tizhooshan-grade-tab',
      editorMinWidth: (gradeKey) => (gradeKey === 'tahlili' ? 'min-w-[540px]' : 'min-w-[880px]'),
      editorColMinWClass: 'min-w-[80px] sm:min-w-[88px]',
      charsPerLine: (grade) => (grade === 'tahlili' ? 22 : 12),
      heightOffset: 0,
      separateGradeBoxes: true,
      previewFirstColWidth: 'w-[12%]',
      gradeKeys: ['tahsili', 'tahlili'],
      grades: {
        tahsili: { title: 'استعداد تحصیلی', badgeColor: 'bg-amber-400', styleSlot: 'g10', previewColWidth: 'w-[11%]' },
        tahlili: { title: 'استعداد تحلیلی', badgeColor: 'bg-purple-400', styleSlot: 'g11', previewColWidth: 'w-[22%]' },
      },
    },
    humanities: {
      key: 'humanities',
      commentLabel: 'انسانی',
      progressKey: 'humanitiesProgress',
      subjectsMap: HUMANITIES_SUBJECTS,
      getInitialProgress: getInitialHumanitiesProgress,
      matchField: isHumanitiesField,
      allowFarhangian: true,
      allowGradeToggles: true,
      defaultActiveGrade: 'grade10',
      tableClass: 'humanities-editor-table',
      inputClass: 'humanities-progress-input',
      tabClass: 'btn-humanities-grade-tab',
      editorMinWidth: 'min-w-[1040px]',
      editorColMinWClass: 'min-w-[80px] sm:min-w-[88px]',
      charsPerLine: 11,
      heightOffset: 0,
      separateGradeBoxes: false,
      gradeKeys: ['grade10', 'grade11', 'grade12'],
      grades: {
        grade10: { title: 'پایه دهم', badgeColor: 'bg-sky-400', styleSlot: 'g10', previewColWidth: 'w-[8.18%]' },
        grade11: { title: 'پایه یازدهم', badgeColor: 'bg-sky-400', styleSlot: 'g11', previewColWidth: 'w-[8.18%]' },
        grade12: { title: 'پایه دوازدهم', badgeColor: 'bg-sky-400', styleSlot: 'g12', previewColWidth: 'w-[8.18%]' },
        farhangian: { title: 'کنکور فرهنگیان', badgeColor: 'bg-emerald-400' },
      },
    },
    maaref: {
      key: 'maaref',
      commentLabel: 'علوم و معارف اسلامی',
      progressKey: 'maarefProgress',
      subjectsMap: MAAREF_SUBJECTS,
      getInitialProgress: getInitialMaarefProgress,
      matchField: isMaarefField,
      allowFarhangian: true,
      allowGradeToggles: true,
      defaultActiveGrade: 'grade10',
      tableClass: 'maaref-editor-table',
      inputClass: 'maaref-progress-input',
      tabClass: 'btn-maaref-grade-tab',
      editorMinWidth: 'min-w-[1300px]',
      editorColMinWClass: 'min-w-[80px] sm:min-w-[86px]',
      charsPerLine: 8,
      heightOffset: 8,
      separateGradeBoxes: false,
      previewFirstColWidth: 'w-[9%]',
      previewHeaderTextClass: 'text-[10.5px]',
      previewSubjectHeaderClass: 'text-[9.5px] leading-tight whitespace-normal break-words align-middle',
      previewRowTextClass: 'text-[10.5px] leading-snug',
      previewCellPaddingClass: 'py-1.5 px-0.5',
      previewCellValTextClass: 'text-[10.5px]',
      gradeKeys: ['grade10', 'grade11', 'grade12'],
      grades: {
        grade10: { title: 'پایه دهم', badgeColor: 'bg-sky-400', styleSlot: 'g10', previewColWidth: 'w-[6.5%]' },
        grade11: { title: 'پایه یازدهم', badgeColor: 'bg-sky-400', styleSlot: 'g11', previewColWidth: 'w-[6.5%]' },
        grade12: { title: 'پایه دوازدهم', badgeColor: 'bg-sky-400', styleSlot: 'g12', previewColWidth: 'w-[6.5%]' },
        farhangian: { title: 'کنکور فرهنگیان', badgeColor: 'bg-emerald-400' },
      },
    },
  };

  const REPORT_EDITOR_TABLE_SELECTOR = REPORT_STREAM_ORDER
    .map(key => `.${REPORT_STREAM_CONFIGS[key].tableClass}`)
    .join(', ');

  const REPORT_PROGRESS_INPUT_SELECTOR = REPORT_STREAM_ORDER
    .map(key => `.${REPORT_STREAM_CONFIGS[key].inputClass}`)
    .join(', ');

  const streamEditorActiveGrades = {};

  function resetStreamEditorActiveGrades() {
    REPORT_STREAM_ORDER.forEach((streamKey) => {
      streamEditorActiveGrades[streamKey] = REPORT_STREAM_CONFIGS[streamKey].defaultActiveGrade;
    });
  }
  resetStreamEditorActiveGrades();

  function getActiveStreamKey(state) {
    for (let i = 0; i < REPORT_STREAM_ORDER.length; i++) {
      const key = REPORT_STREAM_ORDER[i];
      if (REPORT_STREAM_CONFIGS[key].matchField(state)) {
        return key;
      }
    }
    return null;
  }

  function getActiveStreamConfig(state) {
    const key = getActiveStreamKey(state);
    return key ? REPORT_STREAM_CONFIGS[key] : null;
  }

  const REPORT_GRADE_VISIBILITY_PROPS = Object.freeze({
    grade10: 'showGrade10',
    grade11: 'showGrade11',
    grade12: 'showGrade12',
  });

  function isReportGradeEnabled(state, gradeKey) {
    const prop = REPORT_GRADE_VISIBILITY_PROPS[gradeKey];
    if (!prop) return true;
    if (isTizhooshanField(state)) return true;
    return !(state && state.report && state.report[prop] === false);
  }

  function getEnabledStreamGradeKeys(streamKey, state) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return [];
    const allKeys = Array.isArray(streamCfg.gradeKeys) ? streamCfg.gradeKeys : [];
    if (!streamCfg.allowGradeToggles) return allKeys.slice();
    return allKeys.filter((gradeKey) => isReportGradeEnabled(state, gradeKey));
  }

  const ORDERED_DAYS_CACHE = new Map();

  function getOrderedDays(startDayKey = 'sat', dayCount = 7) {
    const key = startDayKey || 'sat';
    const count = Math.max(2, Math.min(14, parseInt(dayCount, 10) || 7));
    const startIndex = DAYS_OF_WEEK.findIndex(d => d.key === key);
    const validStartIndex = startIndex >= 0 ? startIndex : 0;
    const cacheKey = `${validStartIndex}:${count}`;
    const cached = ORDERED_DAYS_CACHE.get(cacheKey);
    if (cached) return cached;

    const result = [];
    for (let i = 0; i < count; i++) {
      const dayIndex = (validStartIndex + i) % 7;
      const baseDay = DAYS_OF_WEEK[dayIndex];
      const cycle = Math.floor(i / 7) + 1; // ۱ برای روزهای اول تا هفتم، ۲ برای روزهای هشتم تا چهاردهم
      const dayKey = cycle === 1 ? baseDay.key : (baseDay.key + '_2');
      const dayLabel = cycle === 1 ? baseDay.label : `${baseDay.label} (هفته ${toPersianDigits(cycle)})`;

      result.push(Object.freeze({
        key: dayKey,
        dayOfWeekKey: baseDay.key,
        label: dayLabel,
        baseLabel: baseDay.label,
        dayIndex: i,
        dayNumber: i + 1,
        cycle: cycle,
      }));
    }
    const frozen = Object.freeze(result);
    ORDERED_DAYS_CACHE.set(cacheKey, frozen);
    return frozen;
  }
