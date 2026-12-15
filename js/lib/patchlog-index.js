/* Patch log index helpers (pure; no DOM). */

export function formatDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function formatDot(dateStr) {
  return String(dateStr).replace(/-/g, '.');
}

/** Valid, unique YYYY-MM-DD strings, newest first. */
export function getLogDates(dates = []) {
  if (!Array.isArray(dates)) return [];
  return [...new Set(dates.filter(date => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(`${date}T12:00:00`);
    return !Number.isNaN(parsed.getTime()) && formatDate(parsed) === date;
  }))].sort().reverse();
}

/** [{ year, count, months: [{ month (0-11), dates: [...] }] }], newest first. */
export function buildPatchlogIndex(dates = []) {
  const years = new Map();
  for (const date of getLogDates(dates)) {
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7)) - 1;
    if (!years.has(year)) years.set(year, new Map());
    const months = years.get(year);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(date);
  }
  return [...years.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, months]) => ({
      year,
      count: [...months.values()].reduce((total, list) => total + list.length, 0),
      months: [...months.entries()]
        .sort(([a], [b]) => b - a)
        .map(([month, list]) => ({ month, dates: [...list].sort().reverse() })),
    }));
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(dateStr) {
  const day = new Date(`${dateStr}T12:00:00`).getDay();
  return (day + 6) % 7;
}

/** Keep the author's indentation; drop trailing whitespace. */
export function normalizeLogBody(text) {
  return String(text ?? '').trimEnd();
}

/** First non-empty line, trimmed, for compact list rows. */
export function firstLine(text) {
  const line = String(text ?? '').split(/\r?\n/).find(row => row.trim());
  return line ? line.trim() : '';
}
