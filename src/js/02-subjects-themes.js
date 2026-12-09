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
        grade10: { title: 'پایه دهم', badgeColor: 'bg-amber-400', styleSlot: 'g10', previewColWidth: 'w-[11.25%]' },
        grade11: { title: 'پایه یازدهم', badgeColor: 'bg-purple-400', styleSlot: 'g11', previewColWidth: 'w-[10%]' },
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
        grade10: { title: 'پایه دهم', badgeColor: 'bg-amber-400', styleSlot: 'g10', previewColWidth: 'w-[11.25%]' },
        grade11: { title: 'پایه یازدهم', badgeColor: 'bg-purple-400', styleSlot: 'g11', previewColWidth: 'w-[9%]' },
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
        grade10: { title: 'پایه دهم', badgeColor: 'bg-amber-400', styleSlot: 'g10', previewColWidth: 'w-[8.18%]' },
        grade11: { title: 'پایه یازدهم', badgeColor: 'bg-purple-400', styleSlot: 'g11', previewColWidth: 'w-[8.18%]' },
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
        grade10: { title: 'پایه دهم', badgeColor: 'bg-amber-400', styleSlot: 'g10', previewColWidth: 'w-[6.5%]' },
        grade11: { title: 'پایه یازدهم', badgeColor: 'bg-purple-400', styleSlot: 'g11', previewColWidth: 'w-[6.5%]' },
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

  function getOrderedDays(startDayKey = 'sat', dayCount = 7) {
    const key = startDayKey || 'sat';
    const count = Math.max(2, Math.min(14, parseInt(dayCount, 10) || 7));
    const startIndex = DAYS_OF_WEEK.findIndex(d => d.key === key);
    const validStartIndex = startIndex >= 0 ? startIndex : 0;

    const result = [];
    for (let i = 0; i < count; i++) {
      const dayIndex = (validStartIndex + i) % 7;
      const baseDay = DAYS_OF_WEEK[dayIndex];
      const cycle = Math.floor(i / 7) + 1; // ۱ برای روزهای اول تا هفتم، ۲ برای روزهای هشتم تا چهاردهم
      const dayKey = cycle === 1 ? baseDay.key : (baseDay.key + '_2');
      const dayLabel = cycle === 1 ? baseDay.label : `${baseDay.label} (هفته ${toPersianDigits(cycle)})`;

      result.push({
        key: dayKey,
        dayOfWeekKey: baseDay.key,
        label: dayLabel,
        baseLabel: baseDay.label,
        dayIndex: i,
        dayNumber: i + 1,
        cycle: cycle,
      });
    }
    return result;
  }

  // پالت رنگارنگ، متنوع و زنده ایام هفته با رنگ‌های خالص و باکنتراست (بدون گرادینت تارکننده)
  const DAY_THEMES = {
    sat: {
      key: 'sat',
      label: 'شنبه',
      badge: 'bg-blue-600 text-white font-bold shadow-xs',
      rowBg: 'bg-blue-50/45',
      cardBg: 'bg-white/95 hover:bg-blue-50/60',
      border: 'border-blue-200/90',
      testBadge: 'bg-blue-100 text-blue-900 border-blue-300',
      editorBadge: 'bg-blue-600 text-white font-bold',
    },
    sun: {
      key: 'sun',
      label: 'یکشنبه',
      badge: 'bg-purple-600 text-white font-bold shadow-xs',
      rowBg: 'bg-purple-50/45',
      cardBg: 'bg-white/95 hover:bg-purple-50/60',
      border: 'border-purple-200/90',
      testBadge: 'bg-purple-100 text-purple-900 border-purple-300',
      editorBadge: 'bg-purple-600 text-white font-bold',
    },
    mon: {
      key: 'mon',
      label: 'دوشنبه',
      badge: 'bg-emerald-600 text-white font-bold shadow-xs',
      rowBg: 'bg-emerald-50/45',
      cardBg: 'bg-white/95 hover:bg-emerald-50/60',
      border: 'border-emerald-300/80',
      testBadge: 'bg-emerald-100 text-emerald-950 border-emerald-300 font-bold',
      editorBadge: 'bg-emerald-600 text-white font-bold',
    },
    tue: {
      key: 'tue',
      label: 'سه‌شنبه',
      badge: 'bg-amber-600 text-white font-bold shadow-xs',
      rowBg: 'bg-amber-50/45',
      cardBg: 'bg-white/95 hover:bg-amber-50/60',
      border: 'border-amber-200/90',
      testBadge: 'bg-amber-100 text-amber-950 border-amber-300 font-bold',
      editorBadge: 'bg-amber-600 text-white font-bold',
    },
    wed: {
      key: 'wed',
      label: 'چهارشنبه',
      badge: 'bg-sky-600 text-white font-bold shadow-xs',
      rowBg: 'bg-sky-50/50',
      cardBg: 'bg-white/95 hover:bg-sky-50/65',
      border: 'border-sky-300/80',
      testBadge: 'bg-sky-100 text-sky-950 border-sky-300 font-bold',
      editorBadge: 'bg-sky-600 text-white font-bold',
    },
    thu: {
      key: 'thu',
      label: 'پنج‌شنبه',
      badge: 'bg-fuchsia-600 text-white font-bold shadow-xs',
      rowBg: 'bg-fuchsia-50/45',
      cardBg: 'bg-white/95 hover:bg-fuchsia-50/60',
      border: 'border-fuchsia-200/90',
      testBadge: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300',
      editorBadge: 'bg-fuchsia-600 text-white font-bold',
    },
    fri: {
      key: 'fri',
      label: 'جمعه',
      badge: 'bg-rose-600 text-white font-bold shadow-xs',
      rowBg: 'bg-rose-50/55',
      cardBg: 'bg-white/95 hover:bg-rose-50/70',
      border: 'border-rose-200/90',
      testBadge: 'bg-rose-100 text-rose-950 border-rose-300 font-bold',
      editorBadge: 'bg-rose-600 text-white font-bold',
    },
  };

  const AUTUMN_DAY_THEMES = {
    sat: {
      key: 'sat',
      label: 'شنبه',
      badge: 'bg-[#446282] text-white font-bold shadow-xs',
      rowBg: 'bg-[#eef3f8]/65',
      cardBg: 'bg-[#fffdf8]/95 hover:bg-[#eef3f8]/65',
      border: 'border-[#b5c7db]',
      testBadge: 'bg-[#e3ecf5] text-[#22354a] border-[#9eb5cf]',
      editorBadge: 'bg-[#446282] text-white font-bold',
    },
    sun: {
      key: 'sun',
      label: 'یکشنبه',
      badge: 'bg-[#b33b20] text-white font-bold shadow-xs',
      rowBg: 'bg-[#fdf1ed]/65',
      cardBg: 'bg-[#fffdf8]/95 hover:bg-[#fdf1ed]/65',
      border: 'border-[#e3b5a7]',
      testBadge: 'bg-[#fae4dd] text-[#661d0d] border-[#db9d8b] font-bold',
      editorBadge: 'bg-[#b33b20] text-white font-bold',
    },
    mon: {
      key: 'mon',
      label: 'دوشنبه',
      badge: 'bg-[#536b36] text-white font-bold shadow-xs',
      rowBg: 'bg-[#eff4e8]/65',
      cardBg: 'bg-[#fffdf8]/95 hover:bg-[#eff4e8]/65',
      border: 'border-[#bdcca6]',
      testBadge: 'bg-[#e4edd7] text-[#2a3818] border-[#a4b886] font-bold',
      editorBadge: 'bg-[#536b36] text-white font-bold',
    },
    tue: {
      key: 'tue',
      label: 'سه‌شنبه',
      badge: 'bg-[#9c475c] text-white font-bold shadow-xs',
      rowBg: 'bg-[#faf0f3]/65',
      cardBg: 'bg-[#fffdf8]/95 hover:bg-[#faf0f3]/65',
      border: 'border-[#deb4bf]',
      testBadge: 'bg-[#f4e2e7] text-[#57202e] border-[#ce97a5] font-bold',
      editorBadge: 'bg-[#9c475c] text-white font-bold',
    },
    wed: {
      key: 'wed',
      label: 'چهارشنبه',
      badge: 'bg-[#a45322] text-white font-bold shadow-xs',
      rowBg: 'bg-[#fcf2eb]/65',
      cardBg: 'bg-[#fffdf8]/95 hover:bg-[#fcf2eb]/65',
      border: 'border-[#e2bc9f]',
      testBadge: 'bg-[#f7e6d9] text-[#5b290c] border-[#d4a07d] font-bold',
      editorBadge: 'bg-[#a45322] text-white font-bold',
    },
    thu: {
      key: 'thu',
      label: 'پنج‌شنبه',
      badge: 'bg-[#6b3d54] text-white font-bold shadow-xs',
      rowBg: 'bg-[#f6eff3]/65',
      cardBg: 'bg-[#fffdf8]/95 hover:bg-[#f6eff3]/65',
      border: 'border-[#cfb4c1]',
      testBadge: 'bg-[#ece0e7] text-[#3c1d2d] border-[#bb96a9] font-bold',
      editorBadge: 'bg-[#6b3d54] text-white font-bold',
    },
    fri: {
      key: 'fri',
      label: 'جمعه',
      badge: 'bg-[#b57916] text-white font-bold shadow-xs',
      rowBg: 'bg-[#fcf5e5]/65',
      cardBg: 'bg-[#fffdf8]/95 hover:bg-[#fcf5e5]/65',
      border: 'border-[#e3c688]',
      testBadge: 'bg-[#f8e9c6] text-[#5c3b06] border-[#d3ad5b] font-bold',
      editorBadge: 'bg-[#b57916] text-white font-bold',
    },
  };

  // نگاشت خودکار تم‌های روزهای هفته دوم به همان رنگ‌های پایه
  ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'].forEach(k => {
    DAY_THEMES[k + '_2'] = DAY_THEMES[k];
    AUTUMN_DAY_THEMES[k + '_2'] = AUTUMN_DAY_THEMES[k];
  });

  function getDayTheme(keyOrDay, themeName = 'navy') {
    const palette = normalizeThemeName(themeName) === 'autumn' ? AUTUMN_DAY_THEMES : DAY_THEMES;
    if (!keyOrDay) return palette.sat;
    if (typeof keyOrDay === 'object') {
      const k = keyOrDay.dayOfWeekKey || keyOrDay.key || 'sat';
      const baseKey = String(k).replace(/_2$/, '');
      return palette[baseKey] || palette.sat;
    }
    const baseKey = String(keyOrDay).replace(/_2$/, '');
    return palette[baseKey] || palette.sat;
  }

  const PART_HEADER_COLORS = [
    'text-sky-300',
    'text-purple-300',
    'text-emerald-300',
    'text-amber-300',
    'text-teal-300',
    'text-fuchsia-300',
    'text-rose-300',
    'text-cyan-300',
    'text-yellow-300',
  ];

  function getThemeConfig(theme) {
    const t = normalizeThemeName(theme);
    const isPink = t === 'pink';
    const isAutumn = t === 'autumn';
    const pick = (navy, pink, autumn) => (isPink ? pink : (isAutumn ? autumn : navy));

    return {
      name: t,
      isPink: isPink,
      isAutumn: isAutumn,
      // Page 1 (Cover)
      coverBg: pick(
        'bg-gradient-to-br from-[#020617] via-[#0b1a3d] to-[#1c1236]',
        'bg-gradient-to-br from-[#270c1d] via-[#3a112a] to-[#1c0614]',
        'bg-[#efe2c6]'
      ),
      coverBorder: pick(
        'border-amber-400/30',
        'border-pink-400/40 shadow-[0_0_25px_rgba(244,114,182,0.15)_inset]',
        'border-[#8c5a32]/50'
      ),
      coverTitle: pick(
        'text-amber-400 drop-shadow-xs',
        'text-[#fce7f3] drop-shadow-[0_2px_12px_rgba(244,114,182,0.45)]',
        'text-[#2b1a0e]'
      ),
      coverSubtitle: pick(
        'text-sky-300',
        'text-[#f472b6]',
        'text-[#9b3b21]'
      ),
      coverDivider: pick(
        'bg-amber-400',
        'bg-gradient-to-r from-pink-400 via-rose-300 to-pink-500',
        'bg-[#e5dac6]'
      ),
      coverPill: pick(
        'border-amber-400/50 bg-amber-400/15 text-amber-300',
        'border-pink-400/50 bg-pink-500/20 text-pink-200',
        'text-[#6f5a46]'
      ),
      coverCardBg: pick(
        'bg-[#121f3f] border border-amber-400/40 shadow-xl',
        'bg-[#3b1229]/90 border border-pink-400/40 shadow-2xl',
        'cover-autumn-folio'
      ),
      coverCardSubtitle: pick(
        'text-amber-300',
        'text-[#f9a8d4]',
        'text-[#8a5136]'
      ),
      coverCardDiamond: pick(
        'text-amber-400',
        'text-[#fb7185]',
        'text-[#9b3b21]'
      ),
      coverCardBrand: pick(
        'text-sky-300',
        'text-[#f472b6]',
        'text-[#6f5a46]'
      ),
      coverNameBorder: pick(
        'border-amber-400',
        'border-[#fb7185]',
        'border-[#d6c7af]'
      ),
      coverBottomBar: pick(
        'background: #1e70bf; background: linear-gradient(90deg, #1e70bf, #f59e0b, #1e70bf);',
        'background: #fb7185; background: linear-gradient(90deg, #f43f5e, #fb7185, #f472b6);',
        'background: #b33b20; background: linear-gradient(90deg, #446282 0%, #b33b20 35%, #c98929 68%, #556b38 100%);'
      ),
      // Cover mini cards
      coverFieldCard: pick(
        'bg-emerald-950/70 border-emerald-500/50 text-emerald-300',
        'bg-[#500724]/80 border-rose-400/50 text-rose-300',
        'border-[#ece2d0] text-[#7c6650]'
      ),
      coverFieldText: pick('text-emerald-100', 'text-rose-100', 'text-[#2b1d12]'),
      coverCounselorCard: pick(
        'bg-amber-950/70 border-amber-500/50 text-amber-300',
        'bg-[#4c0519]/80 border-pink-400/50 text-pink-300',
        'border-[#ece2d0] text-[#7c6650]'
      ),
      coverCounselorText: pick('text-amber-100', 'text-pink-100', 'text-[#2b1d12]'),
      coverTimeframeCard: pick(
        'bg-sky-950/70 border-sky-500/50 text-sky-300',
        'bg-[#480c27]/85 border-pink-400/45 text-pink-300',
        'border-[#ece2d0] text-[#7c6650]'
      ),
      coverTimeframeText: pick('text-sky-100', 'text-pink-100', 'text-[#2b1d12]'),
      coverSchoolCard: pick(
        'bg-purple-950/70 border-purple-500/50 text-purple-300',
        'bg-[#380e28]/90 border-pink-400/45 text-pink-300',
        'border-[#ece2d0] text-[#7c6650]'
      ),
      coverSchoolText: pick('text-purple-100', 'text-pink-100', 'text-[#2b1d12]'),
      // Cover motivational quote
      coverQuoteWrap: pick(
        'cover-quote-navy',
        'cover-quote-pink',
        'cover-quote-autumn'
      ),
      coverQuoteIcon: pick(
        'text-amber-400/80',
        'text-pink-300/85',
        'text-[#9b3b21]/85'
      ),
      coverQuoteText: pick(
        'text-amber-50/95',
        'text-pink-50/95',
        'text-[#331e10]'
      ),
      coverQuoteAuthor: pick(
        'text-amber-300/95',
        'text-pink-300/95',
        'text-[#8a5136]'
      ),
      coverQuoteRule: pick(
        'bg-amber-400/40',
        'bg-pink-400/45',
        'bg-[#cbbda5]'
      ),

      // Page 2 (Planner Table & Header Pills)
      plannerHeaderPills: isAutumn
        ? {
            student: { wrap: 'bg-[#eef3f8] border-[#b2c4d8] text-[#22354a]', label: 'text-[#425f80]' },
            field: { wrap: 'bg-[#eff3e8] border-[#bcc9a2] text-[#2c3a1a]', label: 'text-[#4f6432]' },
            timeframe: { wrap: 'bg-[#f8edf1] border-[#dab4c1] text-[#4a1e2e]', label: 'text-[#853f56]' },
            counselor: { wrap: 'bg-[#fbf0ea] border-[#e2b6a1] text-[#541e0e]', label: 'text-[#9c3a1d]' },
          }
        : {
            student: { wrap: 'bg-blue-50 border-blue-200 text-blue-950', label: 'text-blue-700' },
            field: { wrap: 'bg-emerald-50 border-emerald-200 text-emerald-950', label: 'text-emerald-700' },
            timeframe: { wrap: 'bg-purple-50 border-purple-200 text-purple-950', label: 'text-purple-700' },
            counselor: { wrap: 'bg-amber-50 border-amber-200 text-amber-950', label: 'text-amber-800' },
          },
      plannerTheadRow: pick(
        'bg-indigo-950 text-white font-bold text-center divide-x divide-x-reverse divide-indigo-800',
        'bg-[#4c0519] text-white font-bold text-center divide-x divide-x-reverse divide-[#831843]',
        'bg-[#592b16] text-[#fdf6e8] font-bold text-center divide-x divide-x-reverse divide-[#82462b]'
      ),
      plannerDayColTh: pick(
        'py-2 bg-indigo-950 text-white text-xs font-bold',
        'py-2 bg-[#4c0519] text-white text-xs font-bold',
        'py-2 bg-[#592b16] text-[#fdf6e8] text-xs font-bold'
      ),
      plannerNormalTh: pick(
        'py-2 px-1 text-center bg-indigo-950 text-white font-bold',
        'py-2 px-1 text-center bg-[#4c0519] text-white font-bold',
        'py-2 px-1 text-center bg-[#592b16] text-[#fdf6e8] font-bold'
      ),
      plannerNightTh: pick(
        'py-2 px-1 text-center bg-[#131d3b] text-white font-bold',
        'py-2 px-1 text-center bg-[#330411] text-white font-bold',
        'py-2 px-1 text-center bg-[#2c3f52] text-[#f3f6fa] font-bold'
      ),
      plannerNightMoon: pick('text-amber-300', 'text-amber-300', 'text-[#f0c575]'),
      plannerNightCard: pick(
        'bg-indigo-50/70 border border-indigo-300/90 shadow-2xs',
        'bg-rose-50/80 border border-rose-300/90 shadow-2xs',
        'bg-[#eef3f8]/90 border border-[#9cb1c9] shadow-2xs'
      ),
      plannerNightTestBadge: pick(
        'bg-indigo-100/90 text-indigo-950 border border-indigo-300 font-bold',
        'bg-rose-100/90 text-rose-950 border border-rose-300 font-bold',
        'bg-[#dde7f2] text-[#21354a] border border-[#9cb1c9] font-bold'
      ),
      plannerDayColCellBg: pick('bg-slate-100/90', 'bg-slate-100/90', 'bg-[#f7f0e2]/90'),
      plannerTableDivide: pick('divide-slate-200', 'divide-slate-200', 'divide-[#e4d7c1]'),

      // Page 3 & Page 4 Headings
      pageHeaderBorder: pick(
        'border-b-2 border-indigo-950',
        'border-b-2 border-[#831843]',
        'border-b-2 border-[#6b341b]'
      ),
      pageBadge: pick(
        'bg-indigo-950 text-white',
        'bg-[#831843] text-white',
        'bg-[#6b341b] text-[#fdf6e8]'
      ),
      pageTitleText: pick('text-indigo-950', 'text-[#831843]', 'text-[#4a2511]'),
      pagePillText: pick('text-indigo-950', 'text-[#831843]', 'text-[#6b341b]'),
      pageHeaderMetaPill: pick(
        'text-slate-600 bg-slate-50 border-slate-200',
        'text-slate-600 bg-slate-50 border-slate-200',
        'text-[#573824] bg-[#faf3e6] border-[#dfcfb4]'
      ),
      pageHeaderWeekPill: pick(
        'bg-amber-50 text-amber-900 border-amber-200',
        'bg-amber-50 text-amber-900 border-amber-200',
        'bg-[#faeee8] text-[#7a2c17] border-[#e2b4a3]'
      ),

      // Page 3 Dossier Cards
      dossierCards: isAutumn
        ? {
            fullName: { wrap: 'border-[#a9bfd4] bg-[#eef3f8]/80', label: 'text-[#3b5573]', dot: 'bg-[#446282]', value: 'text-[#1f3247]' },
            fieldOfStudy: { wrap: 'border-[#b8c79d] bg-[#eff3e8]/80', label: 'text-[#485c2d]', dot: 'bg-[#556b38]', value: 'text-[#2c3a1a]' },
            schoolName: { wrap: 'border-[#cfb5c2] bg-[#f6eff3]/80', label: 'text-[#6b3d54]', dot: 'bg-[#6b3d54]', value: 'text-[#3d1e2e]' },
            weeksPassed: { wrap: 'border-[#e3c685] bg-[#fdf6e6]/80', label: 'text-[#8f5b0d]', dot: 'bg-[#b87b14]', value: 'text-[#593806]' },
            phone: { wrap: 'border-[#a7c5c2] bg-[#ebf3f2]/80', label: 'text-[#2f5d59]', dot: 'bg-[#3d6e6a]', value: 'text-[#1b3a37]' },
            supervisorCounselor: { wrap: 'border-[#e0b99e] bg-[#fcf2eb]/80', label: 'text-[#8c4319]', dot: 'bg-[#a65523]', value: 'text-[#52240a]' },
            counselorName: { wrap: 'border-[#dab2bd] bg-[#faf0f3]/80', label: 'text-[#82364a]', dot: 'bg-[#9d495d]', value: 'text-[#4d1b28]' },
            exams: { wrap: 'border-[#e3b2a3] bg-[#fdf1ed]/80', label: 'text-[#962d16]', dot: 'bg-[#b33b20]', value: 'text-[#59180a]' },
            timeframe: { wrap: 'border-[#adbcd1] bg-[#edf1f7]/80', label: 'text-[#3d526b]', dot: 'bg-[#4a607a]', value: 'text-[#1f2c3d]' },
          }
        : {
            fullName: { wrap: 'border-sky-300 bg-sky-50/70', label: 'text-sky-800', dot: 'bg-sky-600', value: 'text-sky-950' },
            fieldOfStudy: { wrap: 'border-emerald-300 bg-emerald-50/70', label: 'text-emerald-800', dot: 'bg-emerald-600', value: 'text-emerald-950' },
            schoolName: { wrap: 'border-purple-300 bg-purple-50/70', label: 'text-purple-800', dot: 'bg-purple-600', value: 'text-purple-950' },
            weeksPassed: { wrap: 'border-amber-300 bg-amber-50/70', label: 'text-amber-800', dot: 'bg-amber-600', value: 'text-amber-950' },
            phone: { wrap: 'border-cyan-300 bg-cyan-50/70', label: 'text-cyan-800', dot: 'bg-cyan-600', value: 'text-cyan-950' },
            supervisorCounselor: { wrap: 'border-indigo-300 bg-indigo-50/70', label: 'text-indigo-800', dot: 'bg-indigo-600', value: 'text-indigo-950' },
            counselorName: { wrap: 'border-amber-300 bg-amber-50/70', label: 'text-amber-800', dot: 'bg-amber-600', value: 'text-amber-950' },
            exams: { wrap: 'border-rose-300 bg-rose-50/70', label: 'text-rose-800', dot: 'bg-rose-600', value: 'text-rose-950' },
            timeframe: { wrap: 'border-fuchsia-300 bg-fuchsia-50/70', label: 'text-fuchsia-800', dot: 'bg-fuchsia-600', value: 'text-fuchsia-950' },
          },

      // Page 3 Counselor Notes
      notesBoxBorder: pick(
        'border border-indigo-200 rounded-xl p-3 bg-indigo-50/30 shadow-2xs flex-1 min-h-0 flex flex-col justify-start',
        'border border-rose-200 rounded-xl p-3 bg-rose-50/25 shadow-2xs flex-1 min-h-0 flex flex-col justify-start',
        'border border-[#dcc8a8] rounded-xl p-3 bg-[#fbf6ec]/75 shadow-2xs flex-1 min-h-0 flex flex-col justify-start'
      ),
      notesBoxBorderContinuation: pick(
        'border border-indigo-200 rounded-xl p-3.5 bg-indigo-50/30 shadow-2xs flex-1 min-h-0 flex flex-col justify-start',
        'border border-rose-200 rounded-xl p-3.5 bg-rose-50/25 shadow-2xs flex-1 min-h-0 flex flex-col justify-start',
        'border border-[#dcc8a8] rounded-xl p-3.5 bg-[#fbf6ec]/75 shadow-2xs flex-1 min-h-0 flex flex-col justify-start'
      ),
      notesHeaderBorder: pick('border-b border-indigo-200', 'border-b border-rose-200', 'border-b border-[#dcc8a8]'),
      notesDiamond: pick('bg-indigo-950 text-amber-400', 'bg-[#831843] text-pink-300', 'bg-[#6b341b] text-[#f2c478]'),
      noteCardBorder: pick(
        'border-indigo-100 hover:border-indigo-300',
        'border-rose-100 hover:border-rose-300',
        'border-[#e1d1b5] hover:border-[#c9a97d]'
      ),
      noteCardBg: pick('bg-white', 'bg-white', 'bg-[#fffdf9]'),
      noteCardNum: pick(
        'bg-indigo-50 border-indigo-200 text-indigo-900',
        'bg-pink-50 border-pink-200 text-pink-900',
        'bg-[#f5ead8] border-[#d6bd99] text-[#592b16]'
      ),

      // Page 4 Report
      reportTableBorder: pick(
        'border border-indigo-950/70',
        'border border-[#831843]/70',
        'border border-[#6b341b]/70'
      ),
      reportThead: pick(
        'bg-indigo-950 text-white font-bold divide-x divide-x-reverse divide-indigo-800 text-[11px]',
        'bg-[#831843] text-white font-bold divide-x divide-x-reverse divide-[#9d174d] text-[11px]',
        'bg-[#6b341b] text-[#fdf6e8] font-bold divide-x divide-x-reverse divide-[#8c4b2d] text-[11px]'
      ),
      reportTheadThText: pick('text-indigo-100', 'text-pink-100', 'text-[#faece0]'),
      reportBookName: pick('text-indigo-950', 'text-[#831843]', 'text-[#592b16]'),
      reportRowAlt: pick('bg-slate-50/65', 'bg-slate-50/65', 'bg-[#faf5ea]/75'),
      reportRowLabelBg: pick('bg-slate-100/90 text-slate-700', 'bg-slate-100/90 text-slate-700', 'bg-[#f4ecdc]/90 text-[#4f301d]'),
      reportTableDivide: pick('divide-slate-200', 'divide-slate-200', 'divide-[#e4d8c2]'),
      reportActiveCellBg: pick('bg-amber-50/60', 'bg-amber-50/60', 'bg-[#fdf5ea]/75'),
      videoClassesTitleBar: pick(
        'bg-indigo-50 text-indigo-950 border-indigo-200',
        'bg-rose-50 text-rose-950 border-rose-200',
        'bg-[#f8edf1] text-[#592032] border-[#deb6c3]'
      ),

      // Page 4 Stream Matrices (G10 / G11 / G12 / Farhangian)
      humanitiesG10Thead: pick(
        'bg-indigo-950 text-white font-bold divide-x divide-x-reverse divide-indigo-800 text-[11px]',
        'bg-[#831843] text-white font-bold divide-x divide-x-reverse divide-[#9d174d] text-[11px]',
        'bg-[#6b341b] text-[#fdf6e8] font-bold divide-x divide-x-reverse divide-[#8c4b2d] text-[11px]'
      ),
      humanitiesG10ThText: pick('text-indigo-100', 'text-pink-100', 'text-[#faece0]'),
      humanitiesG11Thead: pick(
        'bg-indigo-900 text-white font-bold divide-x divide-x-reverse divide-indigo-800 text-[11px]',
        'bg-[#701a75] text-white font-bold divide-x divide-x-reverse divide-[#86198f] text-[11px]',
        'bg-[#3c5775] text-[#f3f7fb] font-bold divide-x divide-x-reverse divide-[#547396] text-[11px]'
      ),
      humanitiesG11ThText: pick('text-purple-100', 'text-purple-100', 'text-[#eef4fa]'),
      humanitiesG11StatusRow: pick('bg-purple-50/40', 'bg-purple-50/40', 'bg-[#eef3f8]/75'),
      humanitiesG11StatusHeader: pick('bg-purple-100/85 text-purple-950', 'bg-purple-100/85 text-purple-950', 'bg-[#dce6f1] text-[#21354a]'),
      humanitiesG11StatusCell: pick('text-purple-950', 'text-purple-950', 'text-[#21354a]'),
      humanitiesG12Thead: pick(
        'bg-indigo-950 text-white font-bold divide-x divide-x-reverse divide-indigo-800 text-[11px]',
        'bg-[#500724] text-white font-bold divide-x divide-x-reverse divide-[#831843] text-[11px]',
        'bg-[#8c2d19] text-[#fdf4f1] font-bold divide-x divide-x-reverse divide-[#aa432c] text-[11px]'
      ),
      humanitiesG12ThText: pick('text-sky-100', 'text-rose-100', 'text-[#fdece7]'),
      humanitiesStatusRow: pick('bg-indigo-50/45', 'bg-rose-50/45', 'bg-[#faf0ea]/70'),
      humanitiesStatusHeader: pick('bg-indigo-100/85 text-indigo-950', 'bg-rose-100/85 text-rose-950', 'bg-[#f2ded2] text-[#4f210e]'),
      humanitiesStatusCell: pick('text-indigo-950', 'text-rose-950', 'text-[#4f210e]'),
      humanitiesG12StatusRow: pick('bg-sky-50/40', 'bg-pink-50/45', 'bg-[#fbede9]/70'),
      humanitiesG12StatusHeader: pick('bg-sky-100/85 text-sky-950', 'bg-pink-100/85 text-pink-950', 'bg-[#f5d8d0] text-[#54180b]'),
      humanitiesG12StatusCell: pick('text-sky-950', 'text-pink-950', 'text-[#54180b]'),
      humanitiesFarhangianBorder: pick(
        'border border-emerald-950/70',
        'border border-[#701a75]/70',
        'border border-[#43572a]/75'
      ),
      humanitiesFarhangianThead: pick(
        'bg-emerald-950 text-white font-bold divide-x divide-x-reverse divide-emerald-800 text-[11px]',
        'bg-[#701a75] text-white font-bold divide-x divide-x-reverse divide-[#86198f] text-[11px]',
        'bg-[#43572a] text-[#f3f7ed] font-bold divide-x divide-x-reverse divide-[#5b733c] text-[11px]'
      ),
      humanitiesFarhangianThText: pick('text-emerald-100', 'text-fuchsia-100', 'text-[#eff4e8]'),
      humanitiesFarhangianTbodyDivide: pick('divide-emerald-100', 'divide-fuchsia-100', 'divide-[#dce6cf]'),
      humanitiesFarhangianRowDivide: pick('divide-emerald-100', 'divide-fuchsia-100', 'divide-[#dce6cf]'),
      humanitiesFarhangianStatusRow: pick('bg-emerald-50/70', 'bg-fuchsia-50/60', 'bg-[#eff4e8]/75'),
      humanitiesFarhangianRowAlt: pick('bg-emerald-50/30', 'bg-fuchsia-50/25', 'bg-[#f7faf2]/50'),
      humanitiesFarhangianStatusHeader: pick(
        'bg-emerald-100/90 text-emerald-950',
        'bg-fuchsia-100/90 text-fuchsia-950',
        'bg-[#dfe8d2] text-[#283617]'
      ),
      humanitiesFarhangianCellActive: pick(
        'text-emerald-950 bg-emerald-100/70',
        'text-fuchsia-950 bg-fuchsia-100/70',
        'text-[#283617] bg-[#e5edd9]/75'
      ),
    };
  }

  function createEmptyBlock() {
    const block = {};
    ALL_PLANNER_DAY_KEYS.forEach(key => {
      block[key] = { topic: '', tests: '' };
    });
    return block;
  }

