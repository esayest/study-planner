  // -------------------------------------------------------------
  // صفحه ۳ پیش‌نمایش: اطلاعات تحصیلی و پرونده دانش‌آموز (با چیدمان هوشمند و صفحه‌بندی ضد سرریز)
  // -------------------------------------------------------------
  function estimateNoteItemHeight(text, isCompact = false, useTwoColumns = true) {
    const plainLen = stripHighlightMarkup(text).length;
    if (!plainLen) return isCompact ? 36 : 44;
    const charsPerLine = useTwoColumns ? 77 : 155;
    const lines = Math.max(1, Math.ceil(plainLen / charsPerLine));
    const baseH = isCompact ? 36 : 44;
    const lineH = isCompact ? 16 : 19;
    return baseH + (lines - 1) * lineH;
  }

  function clampSurrogateSplit(str, splitIdx) {
    if (!str || splitIdx <= 0 || splitIdx >= str.length) return splitIdx;
    const prevCode = str.charCodeAt(splitIdx - 1);
    const nextCode = str.charCodeAt(splitIdx);
    if (prevCode >= 0xD800 && prevCode <= 0xDBFF && nextCode >= 0xDC00 && nextCode <= 0xDFFF) {
      return splitIdx > 1 ? splitIdx - 1 : Math.min(str.length, splitIdx + 1);
    }
    return splitIdx;
  }

  function splitTextAtWordBoundaries(text, maxChars = 350) {
    const plain = stripHighlightMarkup(text);
    if (!plain || plain.length <= maxChars) return [text];
    const safeMaxChars = Math.max(1, maxChars);
    const hasHl = hasHighlightMarkup(text);

    if (!hasHl) {
      const words = plain.split(/\s+/);
      const chunks = [];
      let current = '';

      for (const w of words) {
        if (!w) continue;
        if (w.length > safeMaxChars) {
          if (current) {
            chunks.push(current);
            current = '';
          }
          let idx = 0;
          while (idx < w.length) {
            let end = Math.min(w.length, idx + safeMaxChars);
            if (end < w.length) {
              end = clampSurrogateSplit(w, end);
              if (end <= idx) {
                end = Math.min(w.length, idx + 2);
              }
            }
            const piece = w.slice(idx, end);
            idx = end;
            if (idx < w.length) {
              chunks.push(piece);
            } else {
              current = piece;
            }
          }
        } else if (!current) {
          current = w;
        } else if (current.length + 1 + w.length <= safeMaxChars) {
          current += ' ' + w;
        } else {
          chunks.push(current);
          current = w;
        }
      }
      if (current) chunks.push(current);
      return chunks.length > 0 ? chunks : [text];
    }

    // تقسیم هوشمند با حفظ دقیق تگ‌های هایلایت در مرز کلمات
    const chunks = [];
    let start = 0;
    while (start < plain.length) {
      while (start < plain.length && /\s/.test(plain[start])) start++;
      if (start >= plain.length) break;
      if (plain.length - start <= safeMaxChars) {
        const piece = trimHighlightedText(sliceHighlightedByVisibleRange(text, start, plain.length));
        if (piece) chunks.push(piece);
        break;
      }
      let end = start + safeMaxChars;
      const lastSpace = plain.lastIndexOf(' ', end);
      if (lastSpace > start) {
        end = lastSpace;
      } else {
        end = clampSurrogateSplit(plain, end);
        if (end <= start) end = Math.min(plain.length, start + 2);
      }
      const piece = trimHighlightedText(sliceHighlightedByVisibleRange(text, start, end));
      if (piece) chunks.push(piece);
      start = end;
    }
    return chunks.length > 0 ? chunks : [text];
  }

  function splitNoteToFitBudget(text, budget) {
    const plain = stripHighlightMarkup(text);
    if (!plain || plain.length <= 40) return { part1: text, part2: '' };
    const availableH = Math.max(44, budget - 10);
    const maxLines = Math.max(1, Math.floor((availableH - 44) / 19) + 1);
    let targetChars = maxLines * 77;
    if (targetChars >= plain.length) {
      targetChars = Math.floor(plain.length / 2);
    }
    targetChars = Math.max(20, Math.min(targetChars, plain.length - 20));

    let splitIdx = plain.lastIndexOf(' ', targetChars);
    if (splitIdx <= 0 || splitIdx < targetChars * 0.4) {
      splitIdx = clampSurrogateSplit(plain, targetChars);
    }
    if (splitIdx <= 0 || splitIdx >= plain.length) {
      splitIdx = clampSurrogateSplit(plain, Math.floor(plain.length / 2));
    }

    const part1 = trimHighlightedText(sliceHighlightedByVisibleRange(text, 0, splitIdx));
    const part2 = trimHighlightedText(sliceHighlightedByVisibleRange(text, splitIdx, plain.length));
    if (!stripHighlightMarkup(part1)) return { part1: text, part2: '' };
    return { part1, part2 };
  }

  function estimatePageNotesHeight(slice) {
    if (!slice || slice.length === 0) return 0;
    const useTwoColumns = true;
    const isCompact = false;

    if (!useTwoColumns) {
      let total = 0;
      for (const n of slice) {
        total += estimateNoteItemHeight(n, isCompact, false) + 10;
      }
      return total;
    }

    let total = 0;
    let i = 0;
    while (i < slice.length) {
      const n1 = slice[i];
      const n2 = (i + 1 < slice.length) ? slice[i + 1] : null;
      if (n2) {
        const h1 = estimateNoteItemHeight(n1, isCompact, true);
        const h2 = estimateNoteItemHeight(n2, isCompact, true);
        total += Math.max(h1, h2) + 10;
        i += 2;
      } else {
        total += estimateNoteItemHeight(n1, isCompact, true) + 10;
        i += 1;
      }
    }
    return total;
  }

  function partitionStudentNotes(notesText, maxFirstPageH = null, maxContinuationPageH = 580) {
    if (!notesText || !stripHighlightMarkup(notesText).trim()) {
      return [[]];
    }

    const rawLines = splitHighlightedByLines(notesText)
      .map(l => trimHighlightedText(l))
      .filter(l => stripHighlightMarkup(l).length > 0);
    if (rawLines.length === 0) {
      return [[]];
    }

    const notes = [];
    const rxBullet = /^(?:[۰-۹0-9]+(?:[.)](?![۰-۹0-9])|-(?![۰-۹0-9]))\s*|[•—–]\s*|[-*]\s+)/;
    for (const raw of rawLines) {
      const cleaned = stripBulletPreservingHighlight(raw, rxBullet);
      const cleanedPlain = stripHighlightMarkup(cleaned);
      if (cleanedPlain.length > 350) {
        if (/[.!?؟؛]/.test(cleanedPlain)) {
          // تفکیک جملات بر اساس آفست‌های متن مرئی تا هایلایت‌ها دقیقاً حفظ شوند (بدون lookbehind برای سازگاری Safari < 16.4)
          const sentenceRanges = [];
          const sentenceBoundaryRx = /([.!?؟؛])(\s+)/g;
          let lastIdx = 0;
          let m;
          while ((m = sentenceBoundaryRx.exec(cleanedPlain)) !== null) {
            const splitEnd = m.index + m[1].length;
            if (splitEnd > lastIdx) {
              sentenceRanges.push([lastIdx, splitEnd]);
            }
            lastIdx = m.index + m[0].length;
          }
          if (lastIdx < cleanedPlain.length) {
            sentenceRanges.push([lastIdx, cleanedPlain.length]);
          }
          const sentences = sentenceRanges
            .map(([a, b]) => trimHighlightedText(sliceHighlightedByVisibleRange(cleaned, a, b)))
            .filter(s => stripHighlightMarkup(s).length > 0);

          let sentenceChunk = '';
          for (const s of sentences) {
            const sLen = getVisibleTextLength(s);
            const chunkLen = getVisibleTextLength(sentenceChunk);
            if (sLen > 350) {
              if (sentenceChunk) {
                notes.push(sentenceChunk);
                sentenceChunk = '';
              }
              notes.push(...splitTextAtWordBoundaries(s, 350));
            } else if (!sentenceChunk) {
              sentenceChunk = s;
            } else if (chunkLen + 1 + sLen <= 350) {
              sentenceChunk += ' ' + s;
            } else {
              notes.push(sentenceChunk);
              sentenceChunk = s;
            }
          }
          if (sentenceChunk) {
            notes.push(sentenceChunk);
          }
        } else {
          notes.push(...splitTextAtWordBoundaries(cleaned, 350));
        }
      } else if (cleanedPlain) {
        notes.push(cleaned);
      }
    }

    if (notes.length === 0) {
      return [[]];
    }

    const pages = [];
    let startIndex = 0;
    let pageIndex = 0;

    const getBudget = (pIdx) => {
      if (typeof maxFirstPageH === 'function') {
        return maxFirstPageH(pIdx);
      }
      return pIdx === 0 ? (maxFirstPageH || 430) : (studentPageBudgets[pIdx] || maxContinuationPageH);
    };

    while (startIndex < notes.length) {
      const limit = getBudget(pageIndex);

      // اگر اولین یادداشت باقیمانده به تنهایی از بودجه صفحه بیشتر باشد، شکستن آن در لایه نمایشی انجام می‌شود
      let splitGuard = 0;
      while (splitGuard++ < 10 && estimatePageNotesHeight([notes[startIndex]]) > limit && getVisibleTextLength(notes[startIndex]) > 40) {
        const splitResult = splitNoteToFitBudget(notes[startIndex], limit);
        if (!stripHighlightMarkup(splitResult.part1) || !stripHighlightMarkup(splitResult.part2)) break;
        notes.splice(startIndex, 1, splitResult.part1, splitResult.part2);
      }

      const remaining = notes.slice(startIndex);

      if (estimatePageNotesHeight(remaining) <= limit) {
        pages.push(remaining);
        break;
      }

      let count = 1;
      while (count < remaining.length && estimatePageNotesHeight(remaining.slice(0, count + 1)) <= limit) {
        count++;
      }

      pages.push(remaining.slice(0, count));
      startIndex += count;
      pageIndex++;
    }

    return pages.length > 0 ? pages : [[]];
  }

  function renderStrategicNotesGrid(notes, isContinuation = false, themeName = 'navy', startOffset = 0) {
    if (!notes || notes.length === 0) {
      return `
        <div class="py-5 text-center text-slate-400 text-xs font-medium">
          توضیحات تکمیلی و نکات مهم ثبت نشده است.
        </div>
      `;
    }

    const cfg = getThemeConfig(themeName);
    const useTwoColumns = true;
    const paddingClass = 'p-2.5 px-3';
    const fontClass = 'text-xs leading-relaxed';
    const gridColsClass = 'grid grid-cols-2 gap-2.5';

    return `
      <div class="${gridColsClass}">
        ${notes.map((note, idx) => {
          const colSpanClass = '';
          return `
            <div class="${colSpanClass} counselor-note-card flex items-start gap-2.5 ${paddingClass} rounded-lg ${cfg.noteCardBg} border ${cfg.noteCardBorder} shadow-2xs transition">
              <span class="counselor-note-num w-5 h-5 rounded-md ${cfg.noteCardNum} border text-[10px] font-bold shrink-0 mt-0.5" dir="ltr">${toPersianDigits(startOffset + idx + 1)}</span>
              <p class="${fontClass} font-medium text-slate-800 flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
                ${renderPreviewHighlightedHtml(note, { preserveUrls: true, convertNewlines: false })}
              </p>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderStudentPreviewPage(state) {
    const s = (state && state.student) || {};
    const student = s;
    const fullName = getStudentFullName(s);
    const themeName = normalizeThemeName(state.meta && state.meta.theme);
    const cfg = getThemeConfig(themeName);
    const dc = cfg.dossierCards;
    const pages = partitionStudentNotes(s.extraNotes || '', (pageIdx) => getStudentPageBudget(pageIdx));
    const totalStudentPages = pages.length;
    let noteOffset = 0;

    return pages.map((pageNotes, pageIndex) => {
      const pageStart = noteOffset;
      noteOffset += (pageNotes ? pageNotes.length : 0);
      const pageId = pageIndex === 0 ? 'pdf-page-3' : ('pdf-page-3-part-' + (pageIndex + 1));
      const badgeLabel = totalStudentPages > 1 ? toPersianDigits('3.' + (pageIndex + 1)) : '۳';
      const pageTitle = totalStudentPages === 1
        ? 'اطلاعات تحصیلی و پرونده دانش‌آموز'
        : ('اطلاعات تحصیلی و پرونده دانش‌آموز (بخش ' + toPersianDigits(pageIndex + 1) + ' از ' + toPersianDigits(totalStudentPages) + ')');

      if (pageIndex === 0) {
        return `
          <div class="a4-page page-student theme-${themeName} flex flex-col justify-start bg-white text-slate-900 relative" id="${pageId}">
            <!-- سربرگ رسمی و شکیل صفحه ۳ -->
            <div class="flex items-center justify-between ${cfg.pageHeaderBorder} pb-2 mb-3 shrink-0">
              <div class="flex items-center gap-2.5">
                <div class="page-badge-num w-7 h-7 rounded-lg ${cfg.pageBadge} flex items-center justify-center font-bold ${totalStudentPages > 1 ? 'text-xs' : 'text-sm'} shadow-2xs" dir="ltr">${badgeLabel}</div>
                <div>
                  <h2 class="text-base font-bold ${cfg.pageTitleText} leading-tight">${pageTitle}</h2>
                </div>
              </div>
            </div>

            <!-- شبکه کارت‌های مشخصات ۱۲ ستونه با رنگ‌های زنده و خالص -->
            <div class="grid grid-cols-12 gap-2.5 mb-3 shrink-0">
              <!-- ۱. نام و نام خانوادگی (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.fullName.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.fullName.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.fullName.dot} shrink-0"></span>
                  نام و نام خانوادگی:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.fullName.value} truncate" title="${sanitizeHtml(fullName)}">${sanitizeHtml(fullName) || '-'}</div>
              </div>

              <!-- ۲. رشته تحصیلی (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.fieldOfStudy.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.fieldOfStudy.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.fieldOfStudy.dot} shrink-0"></span>
                  رشته تحصیلی:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.fieldOfStudy.value} truncate">${sanitizeHtml(toPersianDigits(s.fieldOfStudy)) || '-'}</div>
              </div>

              <!-- ۳. نام مدرسه (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.schoolName.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.schoolName.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.schoolName.dot} shrink-0"></span>
                  نام مدرسه:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.schoolName.value} truncate" title="${s.schoolName ? sanitizeHtml(toPersianDigits(s.schoolName)) : '-'}">${s.schoolName ? sanitizeHtml(toPersianDigits(s.schoolName)) : '-'}</div>
              </div>

              <!-- ۴. هفته (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.weeksPassed.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.weeksPassed.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.weeksPassed.dot} shrink-0"></span>
                  هفته:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.weeksPassed.value}">${sanitizeHtml(formatWeekDisplay(s.weeksPassed))}</div>
              </div>

              <!-- ۵. شماره تماس (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.phone.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.phone.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.phone.dot} shrink-0"></span>
                  شماره تماس:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.phone.value}">${s.phone ? sanitizeHtml(toPersianDigits(s.phone)) : '-'}</div>
              </div>

              <!-- ۶. مشاور ناظر (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.supervisorCounselor.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.supervisorCounselor.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.supervisorCounselor.dot} shrink-0"></span>
                  مشاور ناظر:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.supervisorCounselor.value} truncate" title="${sanitizeHtml(s.supervisorCounselor || '')}">${sanitizeHtml(s.supervisorCounselor) || '-'}</div>
              </div>

              <!-- ۷. مشاور (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.counselorName.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.counselorName.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.counselorName.dot} shrink-0"></span>
                  مشاور:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.counselorName.value} truncate" title="${sanitizeHtml(s.counselorName || '')}">${sanitizeHtml(s.counselorName) || '-'}</div>
              </div>

              <!-- ۸. آزمون‌های آزمایشی (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.exams.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.exams.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.exams.dot} shrink-0"></span>
                  آزمون‌های آزمایشی:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.exams.value} truncate" title="${s.exams ? sanitizeHtml(toPersianDigits(s.exams)) : '-'}">${s.exams ? sanitizeHtml(toPersianDigits(s.exams)) : '-'}</div>
              </div>

              <!-- ۹. بازه زمانی (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.timeframe.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.timeframe.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.timeframe.dot} shrink-0"></span>
                  بازه زمانی:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.timeframe.value} truncate" title="${sanitizeHtml(toPersianDigits(s.timeframe)) || '-'}">${sanitizeHtml(toPersianDigits(s.timeframe)) || '-'}</div>
              </div>
            </div>

            <!-- کادر توصیه‌های استراتژیک مشاور با طراحی منظم و رنگ هماهنگ -->
            <div class="${cfg.notesBoxBorder}">
              <div class="flex items-center gap-2 ${cfg.notesHeaderBorder} pb-2 mb-2 shrink-0">
                <span class="w-5 h-5 rounded-md ${cfg.notesDiamond} flex items-center justify-center text-[10px] font-bold">◆</span>
                <h3 class="text-xs font-bold ${cfg.pageTitleText}">توضیحات تکمیلی و نکات مهم</h3>
              </div>
              <div class="flex-1 min-h-0">
                ${renderStrategicNotesGrid(pageNotes, false, themeName, pageStart)}
              </div>
            </div>
          </div>
        `;
      } else {
        return `
          <div class="a4-page page-student theme-${themeName} flex flex-col justify-start bg-white text-slate-900 relative" id="${pageId}">
            <!-- سربرگ رسمی صفحه ادامه پرونده -->
            <div class="flex items-center justify-between ${cfg.pageHeaderBorder} pb-2 mb-3.5 shrink-0">
              <div class="flex items-center gap-2.5">
                <div class="page-badge-num w-7 h-7 rounded-lg ${cfg.pageBadge} flex items-center justify-center font-bold text-xs shadow-2xs" dir="ltr">${badgeLabel}</div>
                <div>
                  <h2 class="text-base font-bold ${cfg.pageTitleText} leading-tight">${pageTitle}</h2>
                </div>
              </div>
              <div class="flex items-center gap-2 text-xs">
                <span class="page-header-meta-pill text-[10.5px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">دانش‌آموز: <strong class="${cfg.pagePillText} font-bold">${sanitizeHtml(fullName) || '-'}</strong></span>
                <span class="page-header-meta-pill text-[10px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">مشاور: <strong class="${cfg.pagePillText}">${sanitizeHtml(s.counselorName) || '-'}</strong></span>
                <span class="page-header-meta-pill text-[9.5px] font-bold border ${cfg.pageHeaderWeekPill} px-2 py-1 rounded-md">${sanitizeHtml(formatWeekDisplay(s.weeksPassed))}</span>
              </div>
            </div>

            <!-- کادر توصیه‌های استراتژیک مشاور -->
            <div class="${cfg.notesBoxBorderContinuation}">
              <div class="flex items-center gap-2 ${cfg.notesHeaderBorder} pb-2 mb-3 shrink-0">
                <span class="w-5 h-5 rounded-md ${cfg.notesDiamond} flex items-center justify-center text-[10px] font-bold">◆</span>
                <h3 class="text-xs font-bold ${cfg.pageTitleText}">ادامه نکات و توصیه‌های راهبردی مشاور</h3>
              </div>
              <div class="flex-1 min-h-0">
                ${renderStrategicNotesGrid(pageNotes, true, themeName, pageStart)}
              </div>
            </div>
          </div>
        `;
      }
    }).join('\n');
  }

