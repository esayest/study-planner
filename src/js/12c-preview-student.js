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

  const NOTE_BULLET_RX = /^(?:[۰-۹0-9]+(?:[.)](?![۰-۹0-9])|-(?![۰-۹0-9]))\s*|[•—–]\s*|[-*]\s+)/;
  const NOTE_SENTENCE_PUNCT_RX = /[.!?؟؛]/;
  const NOTE_SENTENCE_BOUNDARY_RX = /([.!?؟؛])(\s+)/g;

  function partitionStudentNotes(notesText, maxFirstPageH = null, maxContinuationPageH = 580) {
    if (!notesText) {
      return [[]];
    }
    const textHasHighlight = hasHighlightMarkup(notesText);
    if (!textHasHighlight && !String(notesText).trim()) {
      return [[]];
    }
    if (textHasHighlight && !stripHighlightMarkup(notesText).trim()) {
      return [[]];
    }

    let rawLines;
    if (!textHasHighlight) {
      const splitLines = String(notesText).split(/\r?\n/);
      rawLines = [];
      for (let i = 0; i < splitLines.length; i++) {
        const trimmed = splitLines[i].trim();
        if (trimmed) rawLines.push(trimmed);
      }
    } else {
      rawLines = splitHighlightedByLines(notesText)
        .map(l => trimHighlightedText(l))
        .filter(l => stripHighlightMarkup(l).length > 0);
    }
    if (rawLines.length === 0) {
      return [[]];
    }

    const notes = [];
    for (let li = 0; li < rawLines.length; li++) {
      const raw = rawLines[li];
      const cleaned = textHasHighlight
        ? stripBulletPreservingHighlight(raw, NOTE_BULLET_RX)
        : (raw.replace(NOTE_BULLET_RX, '').trim() || raw);
      const cleanedPlain = textHasHighlight ? stripHighlightMarkup(cleaned) : cleaned;
      if (cleanedPlain.length > 350) {
        if (NOTE_SENTENCE_PUNCT_RX.test(cleanedPlain)) {
          // تفکیک جملات بر اساس آفست‌های متن مرئی تا هایلایت‌ها دقیقاً حفظ شوند (بدون lookbehind برای سازگاری Safari < 16.4)
          const sentenceRanges = [];
          NOTE_SENTENCE_BOUNDARY_RX.lastIndex = 0;
          let lastIdx = 0;
          let m;
          while ((m = NOTE_SENTENCE_BOUNDARY_RX.exec(cleanedPlain)) !== null) {
            const splitEnd = m.index + m[1].length;
            if (splitEnd > lastIdx) {
              sentenceRanges.push([lastIdx, splitEnd]);
            }
            lastIdx = m.index + m[0].length;
          }
          if (lastIdx < cleanedPlain.length) {
            sentenceRanges.push([lastIdx, cleanedPlain.length]);
          }
          const sentences = [];
          for (let si = 0; si < sentenceRanges.length; si++) {
            const [a, b] = sentenceRanges[si];
            const piece = textHasHighlight
              ? trimHighlightedText(sliceHighlightedByVisibleRange(cleaned, a, b))
              : cleanedPlain.slice(a, b).trim();
            if (piece && (!textHasHighlight || stripHighlightMarkup(piece).length > 0)) {
              sentences.push(piece);
            }
          }

          let sentenceChunk = '';
          let chunkLen = 0;
          for (let si = 0; si < sentences.length; si++) {
            const s = sentences[si];
            const sLen = textHasHighlight ? getVisibleTextLength(s) : s.length;
            if (sLen > 350) {
              if (sentenceChunk) {
                notes.push(sentenceChunk);
                sentenceChunk = '';
                chunkLen = 0;
              }
              notes.push(...splitTextAtWordBoundaries(s, 350));
            } else if (!sentenceChunk) {
              sentenceChunk = s;
              chunkLen = sLen;
            } else if (chunkLen + 1 + sLen <= 350) {
              sentenceChunk += ' ' + s;
              chunkLen += 1 + sLen;
            } else {
              notes.push(sentenceChunk);
              sentenceChunk = s;
              chunkLen = sLen;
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

    // پیش‌محاسبه ارتفاع تک‌تک نکات و پیمایش خطی O(N) به‌جای بازمحاسبه O(N^2) در هر تکرار
    const noteHeights = new Array(notes.length);
    for (let i = 0; i < notes.length; i++) {
      noteHeights[i] = estimateNoteItemHeight(notes[i], false, true);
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
      while (splitGuard++ < 10 && (noteHeights[startIndex] + 10) > limit && getVisibleTextLength(notes[startIndex]) > 40) {
        const splitResult = splitNoteToFitBudget(notes[startIndex], limit);
        if (!stripHighlightMarkup(splitResult.part1) || !stripHighlightMarkup(splitResult.part2)) break;
        notes.splice(startIndex, 1, splitResult.part1, splitResult.part2);
        noteHeights.splice(
          startIndex,
          1,
          estimateNoteItemHeight(splitResult.part1, false, true),
          estimateNoteItemHeight(splitResult.part2, false, true)
        );
      }

      // جمع خطی ارتفاع ردیف‌های دوستونه: هر زوج (2k, 2k+1) ارتفاع max(h1, h2) + 10 دارد
      let count = 1;
      let accHeight = noteHeights[startIndex] + 10;
      let pairFirstH = noteHeights[startIndex];
      const maxCount = notes.length - startIndex;

      while (count < maxCount) {
        const nextH = noteHeights[startIndex + count];
        let nextTotalH;
        if ((count & 1) === 1) {
          // تکمیل جفت فعلی (ستون دوم ردیف جاری)
          nextTotalH = accHeight + (nextH > pairFirstH ? (nextH - pairFirstH) : 0);
        } else {
          // شروع ردیف جدید (ستون اول ردیف بعدی)
          nextTotalH = accHeight + nextH + 10;
        }
        if (nextTotalH > limit) break;
        accHeight = nextTotalH;
        if ((count & 1) === 0) {
          pairFirstH = nextH;
        }
        count++;
      }

      pages.push(notes.slice(startIndex, startIndex + count));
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
            <div class="${colSpanClass} counselor-note-card flex items-start gap-2.5 ${paddingClass} rounded-lg ${cfg.noteCardBg} border ${cfg.noteCardBorder} shadow-2xs">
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

  let lastStudentNotesPartitionStats = null;

  function renderStudentPreviewPage(state) {
    const s = (state && state.student) || {};
    const student = s;
    const fullName = getStudentFullName(s);
    const themeName = normalizeThemeName(state.meta && state.meta.theme);
    const cfg = getThemeConfig(themeName);
    const dc = cfg.dossierCards;
    const notesText = s.extraNotes || '';
    const pages = partitionStudentNotes(notesText, (pageIdx) => getStudentPageBudget(pageIdx));
    const totalStudentPages = pages.length;
    let totalRenderedCards = 0;
    for (let i = 0; i < pages.length; i++) {
      if (Array.isArray(pages[i])) totalRenderedCards += pages[i].length;
    }
    lastStudentNotesPartitionStats = {
      text: notesText,
      budgetVersion: studentBudgetVersion,
      pageCount: totalStudentPages,
      totalRenderedCards,
    };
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
                <div data-preview-field="fullName" data-preview-title="raw" class="dossier-card-value text-[13px] font-bold ${dc.fullName.value} truncate" title="${sanitizeHtml(fullName)}">${sanitizeHtml(fullName) || '-'}</div>
              </div>

              <!-- ۲. رشته تحصیلی (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.fieldOfStudy.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.fieldOfStudy.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.fieldOfStudy.dot} shrink-0"></span>
                  رشته تحصیلی:
                </div>
                <div data-preview-field="fieldOfStudy" class="dossier-card-value text-[13px] font-bold ${dc.fieldOfStudy.value} truncate">${sanitizeHtml(toPersianDigits(s.fieldOfStudy)) || '-'}</div>
              </div>

              <!-- ۳. نام مدرسه (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.schoolName.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.schoolName.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.schoolName.dot} shrink-0"></span>
                  نام مدرسه:
                </div>
                <div data-preview-field="schoolName" data-preview-title="display" class="dossier-card-value text-[13px] font-bold ${dc.schoolName.value} truncate" title="${s.schoolName ? sanitizeHtml(toPersianDigits(s.schoolName)) : '-'}">${s.schoolName ? sanitizeHtml(toPersianDigits(s.schoolName)) : '-'}</div>
              </div>

              <!-- ۴. هفته (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.weeksPassed.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.weeksPassed.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.weeksPassed.dot} shrink-0"></span>
                  هفته:
                </div>
                <div data-preview-field="weeksPassed" class="dossier-card-value text-[13px] font-bold ${dc.weeksPassed.value}">${sanitizeHtml(formatWeekDisplay(s.weeksPassed))}</div>
              </div>

              <!-- ۵. شماره تماس (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.phone.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.phone.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.phone.dot} shrink-0"></span>
                  شماره تماس:
                </div>
                <div data-preview-field="phone" class="dossier-card-value text-[13px] font-bold ${dc.phone.value}">${s.phone ? sanitizeHtml(toPersianDigits(s.phone)) : '-'}</div>
              </div>

              <!-- ۶. مشاور ناظر (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.supervisorCounselor.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.supervisorCounselor.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.supervisorCounselor.dot} shrink-0"></span>
                  مشاور ناظر:
                </div>
                <div data-preview-field="supervisorCounselor" data-preview-title="raw" class="dossier-card-value text-[13px] font-bold ${dc.supervisorCounselor.value} truncate" title="${sanitizeHtml(s.supervisorCounselor || '')}">${sanitizeHtml(s.supervisorCounselor) || '-'}</div>
              </div>

              <!-- ۷. مشاور (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.counselorName.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.counselorName.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.counselorName.dot} shrink-0"></span>
                  مشاور:
                </div>
                <div data-preview-field="counselorName" data-preview-title="raw" class="dossier-card-value text-[13px] font-bold ${dc.counselorName.value} truncate" title="${sanitizeHtml(s.counselorName || '')}">${sanitizeHtml(s.counselorName) || '-'}</div>
              </div>

              <!-- ۸. آزمون‌های آزمایشی (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.exams.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.exams.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.exams.dot} shrink-0"></span>
                  آزمون‌های آزمایشی:
                </div>
                <div data-preview-field="exams" data-preview-title="display" class="dossier-card-value text-[13px] font-bold ${dc.exams.value} truncate" title="${s.exams ? sanitizeHtml(toPersianDigits(s.exams)) : '-'}">${s.exams ? sanitizeHtml(toPersianDigits(s.exams)) : '-'}</div>
              </div>

              <!-- ۹. بازه زمانی (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.timeframe.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.timeframe.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.timeframe.dot} shrink-0"></span>
                  بازه زمانی:
                </div>
                <div data-preview-field="timeframe" data-preview-title="display" class="dossier-card-value text-[13px] font-bold ${dc.timeframe.value} truncate" title="${sanitizeHtml(toPersianDigits(s.timeframe)) || '-'}">${sanitizeHtml(toPersianDigits(s.timeframe)) || '-'}</div>
              </div>
            </div>

            <!-- کادر توصیه‌های استراتژیک مشاور با طراحی منظم و رنگ هماهنگ -->
            <div class="${cfg.notesBoxBorder}">
              <div class="flex items-center gap-2 ${cfg.notesHeaderBorder} pb-2 mb-2 shrink-0">
                <span class="w-5 h-5 rounded-md ${cfg.notesDiamond} flex items-center justify-center text-[10px] font-bold">◆</span>
                <h3 class="text-xs font-bold ${cfg.pageTitleText}">توضیحات تکمیلی و نکات مهم</h3>
              </div>
              <div class="flex-1 min-h-0" data-student-notes-grid="0">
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
                <span class="page-header-meta-pill text-[10.5px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">دانش‌آموز: <strong data-preview-field="fullName" class="${cfg.pagePillText} font-bold">${sanitizeHtml(fullName) || '-'}</strong></span>
                <span class="page-header-meta-pill text-[10px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">مشاور: <strong data-preview-field="counselorName" class="${cfg.pagePillText}">${sanitizeHtml(s.counselorName) || '-'}</strong></span>
                <span data-preview-field="weeksPassed" class="page-header-meta-pill text-[9.5px] font-bold border ${cfg.pageHeaderWeekPill} px-2 py-1 rounded-md">${sanitizeHtml(formatWeekDisplay(s.weeksPassed))}</span>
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

