  function getDayContentSignature(dKey, planner) {
    if (!planner || !planner.blocks) return '';
    const parts = [];
    const count = planner.rowCount || 6;
    let hasRestOnDay = false;
    for (let r = 0; r < count; r++) {
      const item = (planner.blocks[r] && planner.blocks[r][dKey]) || {};
      const specialType = getPlannerCellSpecialType(item);
      if (specialType === 'rest') {
        hasRestOnDay = true;
        parts.push('R');
      } else {
        const topicStr = (item.topic !== undefined && item.topic !== null) ? String(item.topic) : '';
        const testsStr = (item.tests !== undefined && item.tests !== null) ? String(item.tests) : '';
        parts.push(`${topicStr}\x00${testsStr}`);
      }
    }
    const restMeta = hasRestOnDay
      ? `|R:${planner.restTitle ?? ''}\x00${planner.restSubtitle ?? ''}`
      : '';
    return `${count}|${planner.hasNightRoutine ? 1 : 0}|${parts.join('\x01')}${restMeta}`;
  }

  let activeOverflowRenderOverride = null;
  let isAdjustingPlannerDom = false;
  let measuredPlannerBodyBudget = 684;
  let lastMeasuredPlannerHeaderH = 0;
  let persistMeasuredHeightsTimer = null;

  function cancelPendingMeasuredHeightsSave() {
    if (persistMeasuredHeightsTimer) {
      clearTimeout(persistMeasuredHeightsTimer);
      persistMeasuredHeightsTimer = null;
    }
  }

  function schedulePersistMeasuredHeights(delay = 600) {
    if (persistMeasuredHeightsTimer) {
      clearTimeout(persistMeasuredHeightsTimer);
    }
    persistMeasuredHeightsTimer = setTimeout(() => {
      persistMeasuredHeightsTimer = null;
      try {
        localStorage.setItem(STORAGE_KEY_MEASURED_HEIGHTS, JSON.stringify(cachedMeasuredHeights));
      } catch (e) {}
    }, delay);
  }

  const verifiedOverflowSections = {
    planner: false,
    student: false,
    report: false,
  };

  function invalidateOverflowVerification(section = null) {
    if (!section) {
      verifiedOverflowSections.planner = false;
      verifiedOverflowSections.student = false;
      verifiedOverflowSections.report = false;
      return;
    }
    if (Object.prototype.hasOwnProperty.call(verifiedOverflowSections, section)) {
      verifiedOverflowSections[section] = false;
    }
  }

  function resetPlannerBudgets() {
    cancelPendingMeasuredHeightsSave();
    measuredPlannerBodyBudget = 684;
    lastMeasuredPlannerHeaderH = 0;
    verifiedOverflowSections.planner = false;
  }
  function checkAndFixPlannerDomOverflow(pass = 0, accumulatedSplits = null, budgetOverride = null, skipZoom = false) {
    if (isAdjustingPlannerDom) return false;
    if (typeof document === 'undefined') return false;
    const ov = activeOverflowRenderOverride;
    const targetState = (ov && ov.state) ? ov.state : appState;
    const container = (ov && ov.container) ? ov.container : document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;

    const plannerPages = Array.from(container.querySelectorAll('.page-planner'));
    if (!plannerPages.length) return false;

    // Skip DOM measurement when preview panel is hidden (e.g. mobile editor view)
    if (!ov) {
      const previewWrapper = document.getElementById('preview-panel-wrapper');
      if (previewWrapper && (previewWrapper.offsetParent === null || previewWrapper.style.display === 'none')) {
        return false;
      }
    }
    if (plannerPages[0].offsetHeight === 0) return false;

    if (pass === 0 && typeof budgetOverride !== 'number') {
      const firstWrapper = plannerPages[0].querySelector('.planner-table-wrapper');
      const firstHeader = firstWrapper && firstWrapper.previousElementSibling;
      const firstHeaderH = firstHeader ? (firstHeader.offsetHeight || 0) : 0;
      if (firstHeaderH > 0 && lastMeasuredPlannerHeaderH > 0 && firstHeaderH < lastMeasuredPlannerHeaderH - 4) {
        measuredPlannerBodyBudget = 684;
        lastMeasuredPlannerHeaderH = firstHeaderH;
      }
    }

    const rowCount = (targetState.planner && targetState.planner.rowCount) || 6;
    if (!isPlainObject(cachedMeasuredHeights)) {
      cachedMeasuredHeights = {};
    }
    if (!isPlainObject(cachedMeasuredHeights[rowCount])) {
      cachedMeasuredHeights[rowCount] = {};
    }

    let effectiveBodyBudget = (typeof budgetOverride === 'number' && budgetOverride > 0)
      ? budgetOverride
      : measuredPlannerBodyBudget;
    let anyMeasurementChanged = false;
    let anyOverflowDetected = false;
    const splitBeforeDays = new Set(accumulatedSplits || []);
    const overflowingPagesInfo = [];

    const pageRowsByPage = new Array(plannerPages.length);

    plannerPages.forEach((page, pageIndex) => {
      const pageRows = Array.from(page.querySelectorAll('tbody tr[data-day]'));
      pageRowsByPage[pageIndex] = pageRows;
      for (let i = 0; i < pageRows.length; i++) {
        const tr = pageRows[i];
        const dKey = tr.getAttribute('data-day');
        const rawOffsetH = tr.offsetHeight || 0;
        if (rawOffsetH <= 0) continue;

        const minRowFloor = rowCount >= 10 ? 80 : 88;
        const domH = Math.max(minRowFloor, Math.ceil(rawOffsetH));
        if (dKey && domH > 0) {
          const sig = getDayContentSignature(dKey, targetState.planner);
          const oldEntry = cachedMeasuredHeights[rowCount][dKey];
          const oldH = (isPlainObject(oldEntry) && typeof oldEntry.height === 'number' && Number.isFinite(oldEntry.height))
            ? oldEntry.height
            : (typeof oldEntry === 'number' && Number.isFinite(oldEntry) ? oldEntry : 0);
          const oldSig = isPlainObject(oldEntry) ? oldEntry.sig : null;
          if (oldSig !== sig || Math.abs(domH - oldH) >= 2) {
            cachedMeasuredHeights[rowCount][dKey] = { sig, height: domH };
            anyMeasurementChanged = true;
          }
        }
      }

      if (pageRows.length > 1) {
        const tbody = page.querySelector('tbody');
        const tbodyH = tbody ? Math.max(tbody.offsetHeight || 0, tbody.scrollHeight || 0) : 0;
        const tableWrapper = page.querySelector('.planner-table-wrapper');
        const tableWrapperH = tableWrapper ? Math.max(tableWrapper.offsetHeight || 0, tableWrapper.scrollHeight || 0) : 0;

        if (page.scrollHeight > 797 || tbodyH > 684 || tableWrapperH > 720) {
          anyOverflowDetected = true;
          if (tbodyH > 0) {
            let tightenedBudget = effectiveBodyBudget;
            if (page.scrollHeight > 797) {
              tightenedBudget = Math.min(tightenedBudget, Math.max(200, tbodyH - (page.scrollHeight - 794) - 4));
            }
            if (tableWrapperH > 720) {
              tightenedBudget = Math.min(tightenedBudget, Math.max(200, tbodyH - (tableWrapperH - 720) - 4));
            }
            if (tbodyH > 684) {
              tightenedBudget = Math.min(tightenedBudget, 684);
            }
            effectiveBodyBudget = Math.max(200, tightenedBudget);
            measuredPlannerBodyBudget = Math.min(measuredPlannerBodyBudget, effectiveBodyBudget);
            const headerEl = tableWrapper && tableWrapper.previousElementSibling;
            const headerH = headerEl ? (headerEl.offsetHeight || 0) : 0;
            if (headerH > 0) {
              lastMeasuredPlannerHeaderH = Math.max(lastMeasuredPlannerHeaderH, headerH);
            }
          }
          const lastTr = pageRows[pageRows.length - 1];
          const lastDayKey = lastTr.getAttribute('data-day');
          if (lastDayKey) {
            overflowingPagesInfo.push({
              pageIndex,
              currentKeys: pageRows.map(tr => tr.getAttribute('data-day')).filter(Boolean),
              lastDayKey,
            });
          }
        }
      }
    });

    // Pull-back next page day if real DOM space is available
    let canPullBackAnyDay = false;
    const pullBackBudget = Math.min(676, effectiveBodyBudget - 8);
    if (!anyOverflowDetected && plannerPages.length > 1 && pullBackBudget > 0) {
      for (let i = 0; i < plannerPages.length - 1; i++) {
        const pCurrent = plannerPages[i];
        const nextRows = pageRowsByPage[i + 1];
        const nextFirstRow = nextRows && nextRows.length > 0 ? nextRows[0] : null;
        if (!nextFirstRow) continue;
        const nextDayKey = nextFirstRow.getAttribute('data-day');
        if (nextDayKey && splitBeforeDays.has(nextDayKey)) continue;
        const nextRowH = nextFirstRow.offsetHeight || 0;
        if (nextRowH <= 0) continue;

        const currentTbody = pCurrent.querySelector('tbody');
        const currentTbodyH = currentTbody ? currentTbody.offsetHeight : 0;
        if (currentTbodyH <= 0) continue;

        const currentRows = pageRowsByPage[i] || [];
        if (currentRows.length < 7 && currentTbodyH + nextRowH <= pullBackBudget) {
          canPullBackAnyDay = true;
          break;
        }
      }
    }

    if (anyMeasurementChanged || anyOverflowDetected || splitBeforeDays.size > 0 || canPullBackAnyDay) {
      if (anyMeasurementChanged && !(ov && ov.skipPersist)) {
        schedulePersistMeasuredHeights();
      }

      const startDayKey = (targetState.planner && targetState.planner.startDay) || 'sat';
      const dayCount = (targetState.planner && targetState.planner.dayCount) || 7;
      const orderedDays = getOrderedDays(startDayKey, dayCount);
      const hiddenDays = Array.isArray(targetState.planner && targetState.planner.hiddenDays) ? targetState.planner.hiddenDays : [];
      const visibleDays = orderedDays.filter(d => !hiddenDays.includes(d.key));
      const daysToRender = visibleDays.length > 0 ? visibleDays : orderedDays;
      let partitions = partitionPlannerDays(
        daysToRender,
        targetState.planner,
        rowCount,
        splitBeforeDays.size > 0 ? splitBeforeDays : null,
        effectiveBodyBudget
      );

      if (overflowingPagesInfo.length > 0) {
        let splitsChanged = false;
        const removeSplitsAfterKey = (boundaryKey) => {
          const boundaryIdx = daysToRender.findIndex(d => d.key === boundaryKey);
          if (boundaryIdx === -1) return;
          for (let k = boundaryIdx + 1; k < daysToRender.length; k++) {
            if (splitBeforeDays.delete(daysToRender[k].key)) {
              splitsChanged = true;
            }
          }
        };

        overflowingPagesInfo.forEach(info => {
          const newPageDays = partitions[info.pageIndex] || [];
          const newKeys = newPageDays.map(d => d.key);
          const didNotShedRow =
            newKeys.length >= info.currentKeys.length &&
            info.currentKeys.every((k, idx) => newKeys[idx] === k);
          if (didNotShedRow && info.lastDayKey && !splitBeforeDays.has(info.lastDayKey)) {
            removeSplitsAfterKey(info.lastDayKey);
            splitBeforeDays.add(info.lastDayKey);
            splitsChanged = true;
          } else if (!didNotShedRow && newKeys.length > 0) {
            removeSplitsAfterKey(newKeys[newKeys.length - 1]);
          }
        });
        if (splitsChanged) {
          partitions = partitionPlannerDays(
            daysToRender,
            targetState.planner,
            rowCount,
            splitBeforeDays.size > 0 ? splitBeforeDays : null,
            effectiveBodyBudget
          );
        }
      }

      const currentDayDistribution = pageRowsByPage.map(rows =>
        rows.map(tr => tr.getAttribute('data-day')).join(',')
      ).join('|');
      const newDayDistribution = partitions.map(p => p.map(d => d.key).join(',')).join('|');

      if (currentDayDistribution !== newDayDistribution) {
        isAdjustingPlannerDom = true;
        try {
          const existingPages = Array.from(container.querySelectorAll('.page-planner'));
          if (existingPages.length > 0) {
            const newHtml = partitions.map((pageDays, pageIndex) => 
              renderSinglePlannerPageHtml(pageDays, pageIndex, partitions.length, targetState)
            ).join('\n');
            const temp = document.createElement('div');
            temp.innerHTML = newHtml;
            const newPages = Array.from(temp.children);
            if (newPages.length > 0) {
              const firstExisting = existingPages[0];
              newPages.forEach(newPage => {
                container.insertBefore(newPage, firstExisting);
              });
              existingPages.forEach(el => el.remove());
              if (!ov) invalidatePreviewDomCache('planner');
            }
          }
        } finally {
          isAdjustingPlannerDom = false;
        }

        if (pass < 8) {
          checkAndFixPlannerDomOverflow(pass + 1, splitBeforeDays, effectiveBodyBudget, true);
        }
        if (!ov) verifiedOverflowSections.planner = true;
        if (pass === 0 && !skipZoom && !ov) {
          setZoom(currentZoom);
        }
        return true;
      }
    }
    if (!ov) verifiedOverflowSections.planner = true;
    return false;
  }

