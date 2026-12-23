  const HL_OPEN = '[[hl]]';
  const HL_CLOSE = '[[/hl]]';
  const HL_MARKERS_GLOBAL_RE = /\[\[\/?hl\]\]/g;
  const HL_CLIPBOARD_MIME = 'application/x-study-planner-hl';

  function hasHighlightMarkup(str) {
    if (typeof str !== 'string' || str.indexOf('[[') === -1) return false;
    return str.indexOf(HL_OPEN) !== -1 || str.indexOf(HL_CLOSE) !== -1;
  }

  function stripHighlightMarkup(str) {
    if (str === null || str === undefined) return '';
    const s = typeof str === 'string' ? str : String(str);
    if (s.indexOf('[[') === -1) return s;
    if (s.indexOf(HL_OPEN) === -1 && s.indexOf(HL_CLOSE) === -1) return s;
    return s.replace(HL_MARKERS_GLOBAL_RE, '');
  }

  function getVisibleTextLength(str) {
    return stripHighlightMarkup(str).length;
  }

  function parseHighlightSegments(raw) {
    if (raw === null || raw === undefined) return [];
    const str = String(raw);
    if (!str) return [];
    if (str.indexOf('[[') === -1 || (str.indexOf(HL_OPEN) === -1 && str.indexOf(HL_CLOSE) === -1)) {
      return [{ text: str, highlighted: false }];
    }

    const segments = [];
    const pushSegment = (text, highlighted) => {
      if (!text) return;
      const last = segments.length > 0 ? segments[segments.length - 1] : null;
      if (last && last.highlighted === highlighted) {
        last.text += text;
      } else {
        segments.push({ text, highlighted });
      }
    };

    let idx = 0;
    let isHighlighted = false;
    while (idx < str.length) {
      const nextOpen = str.indexOf(HL_OPEN, idx);
      const nextClose = str.indexOf(HL_CLOSE, idx);
      let nextPos = -1;
      let nextType = null;

      if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
        nextPos = nextOpen;
        nextType = 'open';
      } else if (nextClose !== -1) {
        nextPos = nextClose;
        nextType = 'close';
      }

      if (nextPos === -1) {
        pushSegment(str.slice(idx), isHighlighted);
        break;
      }

      if (nextPos > idx) {
        pushSegment(str.slice(idx, nextPos), isHighlighted);
      }

      if (nextType === 'open') {
        isHighlighted = true;
        idx = nextPos + HL_OPEN.length;
      } else {
        isHighlighted = false;
        idx = nextPos + HL_CLOSE.length;
      }
    }

    return segments;
  }

  function serializeHighlightSegments(segments) {
    if (!Array.isArray(segments) || segments.length === 0) return '';
    const merged = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || !seg.text) continue;
      const hl = Boolean(seg.highlighted);
      const last = merged.length > 0 ? merged[merged.length - 1] : null;
      if (last && last.highlighted === hl) {
        last.text += seg.text;
      } else {
        merged.push({ text: seg.text, highlighted: hl });
      }
    }

    let out = '';
    for (let i = 0; i < merged.length; i++) {
      const seg = merged[i];
      if (seg.highlighted) {
        out += HL_OPEN + seg.text + HL_CLOSE;
      } else {
        out += seg.text;
      }
    }
    return out;
  }

  function sliceHighlightedByVisibleRange(raw, startVis, endVis) {
    const segments = parseHighlightSegments(raw);
    if (segments.length === 0) return '';
    const s = Math.max(0, Number(startVis) || 0);
    const e = (endVis === undefined || endVis === null) ? Infinity : Math.max(s, Number(endVis) || 0);
    if (s >= e) return '';

    const out = [];
    let cursor = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const segStart = cursor;
      const segEnd = cursor + seg.text.length;
      cursor = segEnd;

      if (segEnd <= s) continue;
      if (segStart >= e) break;

      const localStart = Math.max(0, s - segStart);
      const localEnd = Math.min(seg.text.length, e - segStart);
      if (localEnd > localStart) {
        out.push({ text: seg.text.slice(localStart, localEnd), highlighted: seg.highlighted });
      }
    }
    return serializeHighlightSegments(out);
  }

  function trimHighlightedText(raw) {
    const plain = stripHighlightMarkup(raw);
    if (!plain) return '';
    const leadingMatch = plain.match(/^\s*/);
    const trailingMatch = plain.match(/\s*$/);
    const lead = leadingMatch ? leadingMatch[0].length : 0;
    const trail = trailingMatch ? trailingMatch[0].length : 0;
    const end = Math.max(lead, plain.length - trail);
    if (lead >= end) return '';
    if (lead === 0 && end === plain.length) return serializeHighlightSegments(parseHighlightSegments(raw));
    return sliceHighlightedByVisibleRange(raw, lead, end);
  }

  function splitHighlightedByLines(raw) {
    const segments = parseHighlightSegments(raw);
    if (segments.length === 0) return [];
    const lines = [[]];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const parts = seg.text.split(/\r?\n/);
      for (let p = 0; p < parts.length; p++) {
        if (p > 0) lines.push([]);
        if (parts[p]) {
          lines[lines.length - 1].push({ text: parts[p], highlighted: seg.highlighted });
        }
      }
    }
    return lines.map(segs => serializeHighlightSegments(segs));
  }

  function truncateHighlightedText(raw, maxLen) {
    if (raw === null || raw === undefined) return '';
    const str = String(raw);
    if (!Number.isFinite(maxLen)) return str;
    if (maxLen <= 0) return '';
    if (!hasHighlightMarkup(str)) {
      return str.length > maxLen ? str.slice(0, maxLen) : str;
    }
    const plain = stripHighlightMarkup(str);
    if (plain.length <= maxLen) return str;
    return sliceHighlightedByVisibleRange(str, 0, maxLen);
  }

  function stripBulletPreservingHighlight(raw, rxBullet) {
    const plain = stripHighlightMarkup(raw);
    const match = plain.match(rxBullet);
    if (!match || !match[0]) return raw;
    const cut = match[0].length;
    const rest = trimHighlightedText(sliceHighlightedByVisibleRange(raw, cut, plain.length));
    return rest || raw;
  }

  function renderPreviewHighlightedHtml(raw, options = {}) {
    const preserveUrls = options.preserveUrls !== false;
    const convertNewlines = options.convertNewlines !== false;
    if (raw === null || raw === undefined) return '';
    const str = String(raw);
    if (!str) return '';

    if (str.indexOf('[[') === -1 || (str.indexOf(HL_OPEN) === -1 && str.indexOf(HL_CLOSE) === -1)) {
      const escaped = sanitizeHtml(toPersianDigits(str, preserveUrls));
      return convertNewlines ? escaped.replace(/\r?\n/g, '<br>') : escaped;
    }

    const segments = parseHighlightSegments(str);
    let html = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const converted = toPersianDigits(seg.text, preserveUrls);
      if (!seg.highlighted) {
        const escaped = sanitizeHtml(converted);
        html += convertNewlines ? escaped.replace(/\r?\n/g, '<br>') : escaped;
      } else if (convertNewlines) {
        const lines = converted.split(/\r?\n/);
        html += lines.map(line => {
          if (!line) return '';
          return `<mark class="marker-hl">${sanitizeHtml(line)}</mark>`;
        }).join('<br>');
      } else {
        html += `<mark class="marker-hl">${sanitizeHtml(converted)}</mark>`;
      }
    }

    return html;
  }

  function renderEditorHighlightedHtml(raw, options = {}) {
    const singleLine = Boolean(options && options.singleLine);
    if (raw === null || raw === undefined) return '';
    let str = String(raw);
    if (str.indexOf('\r') !== -1) {
      str = str.replace(/\r\n?/g, '\n');
    }
    if (singleLine && str.indexOf('\n') !== -1) {
      str = str.replace(/\n+/g, ' ');
    }
    if (!str) return '';

    if (str.indexOf('[[') === -1 || (str.indexOf(HL_OPEN) === -1 && str.indexOf(HL_CLOSE) === -1)) {
      const html = sanitizeHtml(str);
      return (!singleLine && str.endsWith('\n')) ? (html + '<br data-hl-trailing="1">') : html;
    }

    const segments = parseHighlightSegments(str);
    let html = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg.highlighted) {
        html += sanitizeHtml(seg.text);
      } else {
        const lines = seg.text.split('\n');
        html += lines.map(line => {
          if (!line) return '';
          return `<mark class="marker-hl">${sanitizeHtml(line)}</mark>`;
        }).join('\n');
      }
    }

    if (!singleLine && str.endsWith('\n')) {
      html += '<br data-hl-trailing="1">';
    }

    return html;
  }

