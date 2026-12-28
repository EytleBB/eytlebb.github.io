/* Patch Log diary: pure data helpers (no DOM). Importable from node:test.
   The diary is read chronologically: page 1 is the oldest entry. */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day written as YYYY-MM-DD. */
export function isDiaryDate(value) {
  const match = DATE_RE.exec(String(value));
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

/** Unique valid dates, oldest first (the order pages are bound in). */
export function bindPages(dates) {
  if (!Array.isArray(dates)) return [];
  return [...new Set(dates.filter(isDiaryDate))].sort();
}

export function dateParts(date) {
  const [y, m, d] = date.split('-').map(Number);
  return { year: y, month: m, day: d };
}

/** Written characters of an entry: every code point that is not whitespace. */
export function inkCount(text) {
  if (typeof text !== 'string') return 0;
  return Array.from(text.replace(/\s+/gu, '')).length;
}

/** Years that own at least one page, ascending. */
export function diaryYears(pages) {
  return [...new Set(pages.map(date => dateParts(date).year))];
}

/**
 * The months drawn as trunks for one year. A year normally has twelve; the
 * year the diary began starts at its first month (2026 begins in March).
 */
export function trunkMonths(year, pages) {
  const first = pages[0];
  const start = first && dateParts(first).year === year ? dateParts(first).month : 1;
  return Array.from({ length: 13 - start }, (_, index) => start + index);
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Patch width as a share of the trunk: never invisible, full width for the longest day. */
export function patchSpan(count, maxCount) {
  if (!(maxCount > 0)) return 0.28;
  const share = Math.min(Math.max(count, 0), maxCount) / maxCount;
  return 0.22 + 0.78 * Math.pow(share, 0.52);
}

/** Stable pseudo-random numbers so each patch keeps its shape between visits. */
export function seededRandom(seed) {
  let hash = 2166136261;
  for (const char of String(seed)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function stamp(date) {
  return date.replaceAll('-', '.');
}

const WEEKDAYS = {
  zh: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ko: ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'],
};

export function weekdayName(date, lang) {
  const { year, month, day } = dateParts(date);
  const index = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (WEEKDAYS[lang] || WEEKDAYS.en)[index];
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthName(month, lang) {
  if (lang === 'zh') return `${month}月`;
  if (lang === 'ko') return `${month}월`;
  return MONTHS_EN[month - 1];
}

/** First written line, trimmed for previews. */
export function openingLine(text, limit = 30) {
  if (typeof text !== 'string') return '';
  const line = text.split(/\r?\n/).map(part => part.trim()).find(Boolean) || '';
  const chars = Array.from(line);
  return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : line;
}

/** Split raw entry text into trimmed paragraphs, collapsing blank gaps to ''. */
export function splitParagraphs(text) {
  if (typeof text !== 'string') return [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (line) out.push(line);
    else if (out.length && out[out.length - 1] !== '') out.push('');
  }
  if (out[out.length - 1] === '') out.pop();
  return out;
}

/** A page date to land on: deep link first, then the reader's bookmark, else the cover. */
export function landingPage(pages, { requested = null, bookmark = null } = {}) {
  if (requested && pages.includes(requested)) return requested;
  if (bookmark && pages.includes(bookmark)) return bookmark;
  return null;
}
