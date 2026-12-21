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

  const WINTER_DAY_THEMES = {
    sat: {
      key: 'sat',
      label: 'شنبه',
      badge: 'bg-[#355c82] text-white font-bold shadow-xs',
      rowBg: 'bg-[#edf4fa]/65',
      cardBg: 'bg-[#fafdff]/95 hover:bg-[#edf4fa]/65',
      border: 'border-[#aec7df]',
      testBadge: 'bg-[#deebf6] text-[#183552] border-[#91b3d4] font-bold',
      editorBadge: 'bg-[#355c82] text-white font-bold',
    },
    sun: {
      key: 'sun',
      label: 'یکشنبه',
      badge: 'bg-[#5c608f] text-white font-bold shadow-xs',
      rowBg: 'bg-[#f1f2f9]/65',
      cardBg: 'bg-[#fafdff]/95 hover:bg-[#f1f2f9]/65',
      border: 'border-[#c2c5df]',
      testBadge: 'bg-[#e4e6f5] text-[#292c52] border-[#a6abd1] font-bold',
      editorBadge: 'bg-[#5c608f] text-white font-bold',
    },
    mon: {
      key: 'mon',
      label: 'دوشنبه',
      badge: 'bg-[#2f6159] text-white font-bold shadow-xs',
      rowBg: 'bg-[#ecf6f4]/65',
      cardBg: 'bg-[#fafdff]/95 hover:bg-[#ecf6f4]/65',
      border: 'border-[#a6cfc8]',
      testBadge: 'bg-[#dbedea] text-[#163a35] border-[#88bdb4] font-bold',
      editorBadge: 'bg-[#2f6159] text-white font-bold',
    },
    tue: {
      key: 'tue',
      label: 'سه‌شنبه',
      badge: 'bg-[#b85458] text-white font-bold shadow-xs',
      rowBg: 'bg-[#fcf1f1]/65',
      cardBg: 'bg-[#fafdff]/95 hover:bg-[#fcf1f1]/65',
      border: 'border-[#e3b5b7]',
      testBadge: 'bg-[#f7e1e2] text-[#612023] border-[#d4989b] font-bold',
      editorBadge: 'bg-[#b85458] text-white font-bold',
    },
    wed: {
      key: 'wed',
      label: 'چهارشنبه',
      badge: 'bg-[#2b718c] text-white font-bold shadow-xs',
      rowBg: 'bg-[#ecf7fa]/65',
      cardBg: 'bg-[#fafdff]/95 hover:bg-[#ecf7fa]/65',
      border: 'border-[#a4d0df]',
      testBadge: 'bg-[#daeef5] text-[#133f52] border-[#84bed2] font-bold',
      editorBadge: 'bg-[#2b718c] text-white font-bold',
    },
    thu: {
      key: 'thu',
      label: 'پنج‌شنبه',
      badge: 'bg-[#7b5848] text-white font-bold shadow-xs',
      rowBg: 'bg-[#f7f2ef]/65',
      cardBg: 'bg-[#fafdff]/95 hover:bg-[#f7f2ef]/65',
      border: 'border-[#d4bfb5]',
      testBadge: 'bg-[#ede3de] text-[#422b20] border-[#bfa396] font-bold',
      editorBadge: 'bg-[#7b5848] text-white font-bold',
    },
    fri: {
      key: 'fri',
      label: 'جمعه',
      badge: 'bg-[#bf6c26] text-white font-bold shadow-xs',
      rowBg: 'bg-[#fdf4eb]/65',
      cardBg: 'bg-[#fafdff]/95 hover:bg-[#fdf4eb]/65',
      border: 'border-[#e6c29f]',
      testBadge: 'bg-[#fae8d5] text-[#63340c] border-[#d9a779] font-bold',
      editorBadge: 'bg-[#bf6c26] text-white font-bold',
    },
  };

  // نگاشت خودکار تم‌های روزهای هفته دوم به همان رنگ‌های پایه
  ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'].forEach(k => {
    DAY_THEMES[k + '_2'] = DAY_THEMES[k];
    AUTUMN_DAY_THEMES[k + '_2'] = AUTUMN_DAY_THEMES[k];
    WINTER_DAY_THEMES[k + '_2'] = WINTER_DAY_THEMES[k];
  });

  function getDayTheme(keyOrDay, themeName = 'navy') {
    const normalized = normalizeThemeName(themeName);
    const palette = normalized === 'autumn'
      ? AUTUMN_DAY_THEMES
      : (normalized === 'winter' ? WINTER_DAY_THEMES : DAY_THEMES);
    if (!keyOrDay) return palette.sat;
    const rawKey = typeof keyOrDay === 'object'
      ? (keyOrDay.dayOfWeekKey || keyOrDay.key || 'sat')
      : keyOrDay;
    if (palette[rawKey]) return palette[rawKey];
    const baseKey = String(rawKey).replace(/_2$/, '');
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

  const THEME_CONFIG_CACHE = Object.create(null);

  function getThemeConfig(theme) {
    const t = normalizeThemeName(theme);
    if (THEME_CONFIG_CACHE[t]) return THEME_CONFIG_CACHE[t];
    const isPink = t === 'pink';
    const isAutumn = t === 'autumn';
    const isWinter = t === 'winter';
    const pick = (navy, pink, autumn, winter) => (
      isPink ? pink : (isAutumn ? autumn : (isWinter ? winter : navy))
    );

    const config = {
      name: t,
      isPink: isPink,
      isAutumn: isAutumn,
      isWinter: isWinter,
      // Page 1 (Cover)
      coverBg: pick(
        'bg-gradient-to-br from-[#020617] via-[#0b1a3d] to-[#1c1236]',
        'bg-gradient-to-br from-[#270c1d] via-[#3a112a] to-[#1c0614]',
        'bg-[#efe2c6]',
        'bg-[#e4ecf5]'
      ),
      coverBorder: pick(
        'border-amber-400/30',
        'border-pink-400/40 shadow-[0_0_25px_rgba(244,114,182,0.15)_inset]',
        'border-[#8c5a32]/50',
        'border-[#48688c]/45'
      ),
      coverTitle: pick(
        'text-amber-400 drop-shadow-xs',
        'text-[#fce7f3] drop-shadow-[0_2px_12px_rgba(244,114,182,0.45)]',
        'text-[#2b1a0e]',
        'text-[#1b3148]'
      ),
      coverSubtitle: pick(
        'text-sky-300',
        'text-[#f472b6]',
        'text-[#9b3b21]',
        'text-[#c25947]'
      ),
      coverDivider: pick(
        'bg-amber-400',
        'bg-gradient-to-r from-pink-400 via-rose-300 to-pink-500',
        'bg-[#e5dac6]',
        'bg-[#d8e3ef]'
      ),
      coverPill: pick(
        'border-amber-400/50 bg-amber-400/15 text-amber-300',
        'border-pink-400/50 bg-pink-500/20 text-pink-200',
        'text-[#6f5a46]',
        'text-[#526882]'
      ),
      coverCardBg: pick(
        'bg-[#121f3f] border border-amber-400/40 shadow-xl',
        'bg-[#3b1229]/90 border border-pink-400/40 shadow-2xl',
        'cover-autumn-folio',
        'cover-winter-folio'
      ),
      coverCardSubtitle: pick(
        'text-amber-300',
        'text-[#f9a8d4]',
        'text-[#8a5136]',
        'text-[#48688a]'
      ),
      coverCardDiamond: pick(
        'text-amber-400',
        'text-[#fb7185]',
        'text-[#9b3b21]',
        'text-[#c25947]'
      ),
      coverCardBrand: pick(
        'text-sky-300',
        'text-[#f472b6]',
        'text-[#6f5a46]',
        'text-[#526882]'
      ),
      coverNameBorder: pick(
        'border-amber-400',
        'border-[#fb7185]',
        'border-[#d6c7af]',
        'border-[#cddbe9]'
      ),
      coverBottomBar: pick(
        'background: #1e70bf; background: linear-gradient(90deg, #1e70bf, #f59e0b, #1e70bf);',
        'background: #fb7185; background: linear-gradient(90deg, #f43f5e, #fb7185, #f472b6);',
        'background: #b33b20; background: linear-gradient(90deg, #446282 0%, #b33b20 35%, #c98929 68%, #556b38 100%);',
        'background: #2b4c6f; background: linear-gradient(90deg, #2b4c6f 0%, #5c6e99 34%, #d67663 68%, #e8a454 100%);'
      ),
      // Cover mini cards
      coverFieldCard: pick(
        'bg-emerald-950/70 border-emerald-500/50 text-emerald-300',
        'bg-[#500724]/80 border-rose-400/50 text-rose-300',
        'border-[#ece2d0] text-[#7c6650]',
        'border-[#e1eaf3] text-[#576d87]'
      ),
      coverFieldText: pick('text-emerald-100', 'text-rose-100', 'text-[#2b1d12]', 'text-[#1b3148]'),
      coverCounselorCard: pick(
        'bg-amber-950/70 border-amber-500/50 text-amber-300',
        'bg-[#4c0519]/80 border-pink-400/50 text-pink-300',
        'border-[#ece2d0] text-[#7c6650]',
        'border-[#e1eaf3] text-[#576d87]'
      ),
      coverCounselorText: pick('text-amber-100', 'text-pink-100', 'text-[#2b1d12]', 'text-[#1b3148]'),
      coverTimeframeCard: pick(
        'bg-sky-950/70 border-sky-500/50 text-sky-300',
        'bg-[#480c27]/85 border-pink-400/45 text-pink-300',
        'border-[#ece2d0] text-[#7c6650]',
        'border-[#e1eaf3] text-[#576d87]'
      ),
      coverTimeframeText: pick('text-sky-100', 'text-pink-100', 'text-[#2b1d12]', 'text-[#1b3148]'),
      coverSchoolCard: pick(
        'bg-purple-950/70 border-purple-500/50 text-purple-300',
        'bg-[#380e28]/90 border-pink-400/45 text-pink-300',
        'border-[#ece2d0] text-[#7c6650]',
        'border-[#e1eaf3] text-[#576d87]'
      ),
      coverSchoolText: pick('text-purple-100', 'text-pink-100', 'text-[#2b1d12]', 'text-[#1b3148]'),
      // Cover motivational quote
      coverQuoteWrap: pick(
        'cover-quote-navy',
        'cover-quote-pink',
        'cover-quote-autumn',
        'cover-quote-winter'
      ),
      coverQuoteIcon: pick(
        'text-amber-400/80',
        'text-pink-300/85',
        'text-[#9b3b21]/85',
        'text-[#c25947]/85'
      ),
      coverQuoteText: pick(
        'text-amber-50/95',
        'text-pink-50/95',
        'text-[#331e10]',
        'text-[#1e344d]'
      ),
      coverQuoteAuthor: pick(
        'text-amber-300/95',
        'text-pink-300/95',
        'text-[#8a5136]',
        'text-[#48688a]'
      ),
      coverQuoteRule: pick(
        'bg-amber-400/40',
        'bg-pink-400/45',
        'bg-[#cbbda5]',
        'bg-[#bdd0e3]'
      ),

      // Page 2 (Planner Table & Header Pills)
      plannerHeaderPills: isAutumn
        ? {
            student: { wrap: 'bg-[#eef3f8] border-[#b2c4d8] text-[#22354a]', label: 'text-[#425f80]' },
            field: { wrap: 'bg-[#eff3e8] border-[#bcc9a2] text-[#2c3a1a]', label: 'text-[#4f6432]' },
            timeframe: { wrap: 'bg-[#f8edf1] border-[#dab4c1] text-[#4a1e2e]', label: 'text-[#853f56]' },
            counselor: { wrap: 'bg-[#fbf0ea] border-[#e2b6a1] text-[#541e0e]', label: 'text-[#9c3a1d]' },
          }
        : isWinter
          ? {
              student: { wrap: 'bg-[#edf4fa] border-[#aec7df] text-[#183552]', label: 'text-[#355c82]' },
              field: { wrap: 'bg-[#ecf6f4] border-[#a6cfc8] text-[#163a35]', label: 'text-[#2f6159]' },
              timeframe: { wrap: 'bg-[#f1f2f9] border-[#c2c5df] text-[#292c52]', label: 'text-[#5c608f]' },
              counselor: { wrap: 'bg-[#fcf1f1] border-[#e3b5b7] text-[#612023]', label: 'text-[#b85458]' },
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
        'bg-[#592b16] text-[#fdf6e8] font-bold text-center divide-x divide-x-reverse divide-[#82462b]',
        'bg-[#2b4c6f] text-[#f4f8fc] font-bold text-center divide-x divide-x-reverse divide-[#43678e]'
      ),
      plannerDayColTh: pick(
        'py-2 bg-indigo-950 text-white text-xs font-bold',
        'py-2 bg-[#4c0519] text-white text-xs font-bold',
        'py-2 bg-[#592b16] text-[#fdf6e8] text-xs font-bold',
        'py-2 bg-[#2b4c6f] text-[#f4f8fc] text-xs font-bold'
      ),
      plannerNormalTh: pick(
        'py-2 px-1 text-center bg-indigo-950 text-white font-bold',
        'py-2 px-1 text-center bg-[#4c0519] text-white font-bold',
        'py-2 px-1 text-center bg-[#592b16] text-[#fdf6e8] font-bold',
        'py-2 px-1 text-center bg-[#2b4c6f] text-[#f4f8fc] font-bold'
      ),
      plannerNightTh: pick(
        'py-2 px-1 text-center bg-[#131d3b] text-white font-bold',
        'py-2 px-1 text-center bg-[#330411] text-white font-bold',
        'py-2 px-1 text-center bg-[#2c3f52] text-[#f3f6fa] font-bold',
        'py-2 px-1 text-center bg-[#3f466e] text-[#f4f5fb] font-bold'
      ),
      plannerNightMoon: pick('text-amber-300', 'text-amber-300', 'text-[#f0c575]', 'text-[#f4be72]'),
      plannerNightCard: pick(
        'bg-indigo-50/70 border border-indigo-300/90 shadow-2xs',
        'bg-rose-50/80 border border-rose-300/90 shadow-2xs',
        'bg-[#eef3f8]/90 border border-[#9cb1c9] shadow-2xs',
        'bg-[#f1f2f9]/90 border border-[#b8bedc] shadow-2xs'
      ),
      plannerNightTestBadge: pick(
        'bg-indigo-100/90 text-indigo-950 border border-indigo-300 font-bold',
        'bg-rose-100/90 text-rose-950 border border-rose-300 font-bold',
        'bg-[#dde7f2] text-[#21354a] border border-[#9cb1c9] font-bold',
        'bg-[#e2e5f5] text-[#262b52] border border-[#b0b7d9] font-bold'
      ),
      plannerDayColCellBg: pick('bg-slate-100/90', 'bg-slate-100/90', 'bg-[#f7f0e2]/90', 'bg-[#eef4fa]/90'),
      plannerTableDivide: pick('divide-slate-200', 'divide-slate-200', 'divide-[#e4d7c1]', 'divide-[#d7e2ee]'),

      // Page 3 & Page 4 Headings
      pageHeaderBorder: pick(
        'border-b-2 border-indigo-950',
        'border-b-2 border-[#831843]',
        'border-b-2 border-[#6b341b]',
        'border-b-2 border-[#2b4c6f]'
      ),
      pageBadge: pick(
        'bg-indigo-950 text-white',
        'bg-[#831843] text-white',
        'bg-[#6b341b] text-[#fdf6e8]',
        'bg-[#2b4c6f] text-[#f4f8fc]'
      ),
      pageTitleText: pick('text-indigo-950', 'text-[#831843]', 'text-[#4a2511]', 'text-[#1b3148]'),
      pagePillText: pick('text-indigo-950', 'text-[#831843]', 'text-[#6b341b]', 'text-[#2b4c6f]'),
      pageHeaderMetaPill: pick(
        'text-slate-600 bg-slate-50 border-slate-200',
        'text-slate-600 bg-slate-50 border-slate-200',
        'text-[#573824] bg-[#faf3e6] border-[#dfcfb4]',
        'text-[#2e4866] bg-[#f1f6fb] border-[#cddbe9]'
      ),
      pageHeaderWeekPill: pick(
        'bg-amber-50 text-amber-900 border-amber-200',
        'bg-amber-50 text-amber-900 border-amber-200',
        'bg-[#faeee8] text-[#7a2c17] border-[#e2b4a3]',
        'bg-[#fcf1ee] text-[#943e30] border-[#e6bfb7]'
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
        : isWinter
          ? {
              fullName: { wrap: 'border-[#aec7df] bg-[#edf4fa]/80', label: 'text-[#2c5073]', dot: 'bg-[#355c82]', value: 'text-[#183552]' },
              fieldOfStudy: { wrap: 'border-[#a6cfc8] bg-[#ecf6f4]/80', label: 'text-[#25544d]', dot: 'bg-[#2f6159]', value: 'text-[#163a35]' },
              schoolName: { wrap: 'border-[#c2c5df] bg-[#f1f2f9]/80', label: 'text-[#4b4f7d]', dot: 'bg-[#5c608f]', value: 'text-[#292c52]' },
              weeksPassed: { wrap: 'border-[#e6c29f] bg-[#fdf4eb]/80', label: 'text-[#965018]', dot: 'bg-[#bf6c26]', value: 'text-[#63340c]' },
              phone: { wrap: 'border-[#a4d0df] bg-[#ecf7fa]/80', label: 'text-[#215f78]', dot: 'bg-[#2b718c]', value: 'text-[#133f52]' },
              supervisorCounselor: { wrap: 'border-[#d4bfb5] bg-[#f7f2ef]/80', label: 'text-[#694839]', dot: 'bg-[#7b5848]', value: 'text-[#422b20]' },
              counselorName: { wrap: 'border-[#e3b5b7] bg-[#fcf1f1]/80', label: 'text-[#994145]', dot: 'bg-[#b85458]', value: 'text-[#612023]' },
              exams: { wrap: 'border-[#dabbc9] bg-[#f9f1f5]/80', label: 'text-[#7d425c]', dot: 'bg-[#94526e]', value: 'text-[#4d2034]' },
              timeframe: { wrap: 'border-[#b4c6dc] bg-[#eff4f9]/80', label: 'text-[#365170]', dot: 'bg-[#426285]', value: 'text-[#1c3147]' },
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
        'border border-[#dcc8a8] rounded-xl p-3 bg-[#fbf6ec]/75 shadow-2xs flex-1 min-h-0 flex flex-col justify-start',
        'border border-[#c9d8e8] rounded-xl p-3 bg-[#f3f8fc]/80 shadow-2xs flex-1 min-h-0 flex flex-col justify-start'
      ),
      notesBoxBorderContinuation: pick(
        'border border-indigo-200 rounded-xl p-3.5 bg-indigo-50/30 shadow-2xs flex-1 min-h-0 flex flex-col justify-start',
        'border border-rose-200 rounded-xl p-3.5 bg-rose-50/25 shadow-2xs flex-1 min-h-0 flex flex-col justify-start',
        'border border-[#dcc8a8] rounded-xl p-3.5 bg-[#fbf6ec]/75 shadow-2xs flex-1 min-h-0 flex flex-col justify-start',
        'border border-[#c9d8e8] rounded-xl p-3.5 bg-[#f3f8fc]/80 shadow-2xs flex-1 min-h-0 flex flex-col justify-start'
      ),
      notesHeaderBorder: pick('border-b border-indigo-200', 'border-b border-rose-200', 'border-b border-[#dcc8a8]', 'border-b border-[#c9d8e8]'),
      notesDiamond: pick('bg-indigo-950 text-amber-400', 'bg-[#831843] text-pink-300', 'bg-[#6b341b] text-[#f2c478]', 'bg-[#2b4c6f] text-[#f4be72]'),
      noteCardBorder: pick(
        'border-indigo-100 hover:border-indigo-300',
        'border-rose-100 hover:border-rose-300',
        'border-[#e1d1b5] hover:border-[#c9a97d]',
        'border-[#d6e2ef] hover:border-[#9ebad6]'
      ),
      noteCardBg: pick('bg-white', 'bg-white', 'bg-[#fffdf9]', 'bg-[#fbfdff]'),
      noteCardNum: pick(
        'bg-indigo-50 border-indigo-200 text-indigo-900',
        'bg-pink-50 border-pink-200 text-pink-900',
        'bg-[#f5ead8] border-[#d6bd99] text-[#592b16]',
        'bg-[#e8f1fa] border-[#bdd2e8] text-[#2b4c6f]'
      ),

      // Page 4 Report
      reportTableBorder: pick(
        'border border-indigo-950/70',
        'border border-[#831843]/70',
        'border border-[#6b341b]/70',
        'border border-[#2b4c6f]/70'
      ),
      reportThead: pick(
        'bg-indigo-950 text-white font-bold divide-x divide-x-reverse divide-indigo-800 text-[11px]',
        'bg-[#831843] text-white font-bold divide-x divide-x-reverse divide-[#9d174d] text-[11px]',
        'bg-[#6b341b] text-[#fdf6e8] font-bold divide-x divide-x-reverse divide-[#8c4b2d] text-[11px]',
        'bg-[#2b4c6f] text-[#f4f8fc] font-bold divide-x divide-x-reverse divide-[#43678e] text-[11px]'
      ),
      reportTheadThText: pick('text-indigo-100', 'text-pink-100', 'text-[#faece0]', 'text-[#e2eef8]'),
      reportBookName: pick('text-indigo-950', 'text-[#831843]', 'text-[#592b16]', 'text-[#2b4c6f]'),
      reportRowAlt: pick('bg-slate-50/65', 'bg-slate-50/65', 'bg-[#faf5ea]/75', 'bg-[#f3f8fc]/80'),
      reportRowLabelBg: pick('bg-slate-100/90 text-slate-700', 'bg-slate-100/90 text-slate-700', 'bg-[#f4ecdc]/90 text-[#4f301d]', 'bg-[#eaf1f9]/90 text-[#2b4c6f]'),
      reportTableDivide: pick('divide-slate-200', 'divide-slate-200', 'divide-[#e4d8c2]', 'divide-[#d7e2ee]'),
      reportActiveCellBg: pick('bg-amber-50/60', 'bg-amber-50/60', 'bg-[#fdf5ea]/75', 'bg-[#fdf5ec]/80'),
      videoClassesTitleBar: pick(
        'bg-indigo-50 text-indigo-950 border-indigo-200',
        'bg-rose-50 text-rose-950 border-rose-200',
        'bg-[#f8edf1] text-[#592032] border-[#deb6c3]',
        'bg-[#f1f2f9] text-[#2f345c] border-[#c2c5df]'
      ),

      // Page 4 Stream Matrices (G10 / G11 / G12 / Farhangian)
      humanitiesG10Thead: pick(
        'bg-indigo-950 text-white font-bold divide-x divide-x-reverse divide-indigo-800 text-[11px]',
        'bg-[#831843] text-white font-bold divide-x divide-x-reverse divide-[#9d174d] text-[11px]',
        'bg-[#6b341b] text-[#fdf6e8] font-bold divide-x divide-x-reverse divide-[#8c4b2d] text-[11px]',
        'bg-[#2b4c6f] text-[#f4f8fc] font-bold divide-x divide-x-reverse divide-[#43678e] text-[11px]'
      ),
      humanitiesG10ThText: pick('text-indigo-100', 'text-pink-100', 'text-[#faece0]', 'text-[#e2eef8]'),
      humanitiesG11Thead: pick(
        'bg-indigo-900 text-white font-bold divide-x divide-x-reverse divide-indigo-800 text-[11px]',
        'bg-[#701a75] text-white font-bold divide-x divide-x-reverse divide-[#86198f] text-[11px]',
        'bg-[#3c5775] text-[#f3f7fb] font-bold divide-x divide-x-reverse divide-[#547396] text-[11px]',
        'bg-[#4c5380] text-[#f4f5fb] font-bold divide-x divide-x-reverse divide-[#666e9e] text-[11px]'
      ),
      humanitiesG11ThText: pick('text-purple-100', 'text-purple-100', 'text-[#eef4fa]', 'text-[#eceef9]'),
      humanitiesG11StatusRow: pick('bg-purple-50/40', 'bg-purple-50/40', 'bg-[#eef3f8]/75', 'bg-[#f1f2f9]/75'),
      humanitiesG11StatusHeader: pick('bg-purple-100/85 text-purple-950', 'bg-purple-100/85 text-purple-950', 'bg-[#dce6f1] text-[#21354a]', 'bg-[#e3e5f4] text-[#292c52]'),
      humanitiesG11StatusCell: pick('text-purple-950', 'text-purple-950', 'text-[#21354a]', 'text-[#292c52]'),
      humanitiesG12Thead: pick(
        'bg-indigo-950 text-white font-bold divide-x divide-x-reverse divide-indigo-800 text-[11px]',
        'bg-[#500724] text-white font-bold divide-x divide-x-reverse divide-[#831843] text-[11px]',
        'bg-[#8c2d19] text-[#fdf4f1] font-bold divide-x divide-x-reverse divide-[#aa432c] text-[11px]',
        'bg-[#99434a] text-[#fdf4f4] font-bold divide-x divide-x-reverse divide-[#b55c63] text-[11px]'
      ),
      humanitiesG12ThText: pick('text-sky-100', 'text-rose-100', 'text-[#fdece7]', 'text-[#fceaea]'),
      humanitiesStatusRow: pick('bg-indigo-50/45', 'bg-rose-50/45', 'bg-[#faf0ea]/70', 'bg-[#edf4fa]/75'),
      humanitiesStatusHeader: pick('bg-indigo-100/85 text-indigo-950', 'bg-rose-100/85 text-rose-950', 'bg-[#f2ded2] text-[#4f210e]', 'bg-[#dce9f5] text-[#183552]'),
      humanitiesStatusCell: pick('text-indigo-950', 'text-rose-950', 'text-[#4f210e]', 'text-[#183552]'),
      humanitiesG12StatusRow: pick('bg-sky-50/40', 'bg-pink-50/45', 'bg-[#fbede9]/70', 'bg-[#fcf1f1]/75'),
      humanitiesG12StatusHeader: pick('bg-sky-100/85 text-sky-950', 'bg-pink-100/85 text-pink-950', 'bg-[#f5d8d0] text-[#54180b]', 'bg-[#f6dfdf] text-[#612023]'),
      humanitiesG12StatusCell: pick('text-sky-950', 'text-pink-950', 'text-[#54180b]', 'text-[#612023]'),
      humanitiesFarhangianBorder: pick(
        'border border-emerald-950/70',
        'border border-[#701a75]/70',
        'border border-[#43572a]/75',
        'border border-[#295952]/75'
      ),
      humanitiesFarhangianThead: pick(
        'bg-emerald-950 text-white font-bold divide-x divide-x-reverse divide-emerald-800 text-[11px]',
        'bg-[#701a75] text-white font-bold divide-x divide-x-reverse divide-[#86198f] text-[11px]',
        'bg-[#43572a] text-[#f3f7ed] font-bold divide-x divide-x-reverse divide-[#5b733c] text-[11px]',
        'bg-[#295952] text-[#eef7f6] font-bold divide-x divide-x-reverse divide-[#3d756d] text-[11px]'
      ),
      humanitiesFarhangianThText: pick('text-emerald-100', 'text-fuchsia-100', 'text-[#eff4e8]', 'text-[#e3f3f0]'),
      humanitiesFarhangianTbodyDivide: pick('divide-emerald-100', 'divide-fuchsia-100', 'divide-[#dce6cf]', 'divide-[#cde4e0]'),
      humanitiesFarhangianRowDivide: pick('divide-emerald-100', 'divide-fuchsia-100', 'divide-[#dce6cf]', 'divide-[#cde4e0]'),
      humanitiesFarhangianStatusRow: pick('bg-emerald-50/70', 'bg-fuchsia-50/60', 'bg-[#eff4e8]/75', 'bg-[#ecf6f4]/75'),
      humanitiesFarhangianRowAlt: pick('bg-emerald-50/30', 'bg-fuchsia-50/25', 'bg-[#f7faf2]/50', 'bg-[#f4fbf9]/55'),
      humanitiesFarhangianStatusHeader: pick(
        'bg-emerald-100/90 text-emerald-950',
        'bg-fuchsia-100/90 text-fuchsia-950',
        'bg-[#dfe8d2] text-[#283617]',
        'bg-[#d8ece9] text-[#163a35]'
      ),
      humanitiesFarhangianCellActive: pick(
        'text-emerald-950 bg-emerald-100/70',
        'text-fuchsia-950 bg-fuchsia-100/70',
        'text-[#283617] bg-[#e5edd9]/75',
        'text-[#163a35] bg-[#dfefec]/80'
      ),
    };
    THEME_CONFIG_CACHE[t] = config;
    return config;
  }

  function createEmptyBlock() {
    const block = {};
    ALL_PLANNER_DAY_KEYS.forEach(key => {
      block[key] = { topic: '', tests: '' };
    });
    return block;
  }

