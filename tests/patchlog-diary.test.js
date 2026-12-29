const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('bindPages validates, deduplicates and orders diary pages oldest first', async () => {
  const { bindPages, isDiaryDate } = await import('../js/patchlog/diary-data.js');
  assert.equal(isDiaryDate('2024-02-29'), true);
  assert.equal(isDiaryDate('2026-02-29'), false);
  assert.equal(isDiaryDate('2026-3-17'), false);
  assert.equal(isDiaryDate('example'), false);

  const raw = ['2026-12-09', '2026-03-17', '2026-02-30', '2026-03-17', 'bad', '2027-01-05'];
  assert.deepEqual(bindPages(raw), ['2026-03-17', '2026-12-09', '2027-01-05']);
  assert.deepEqual(bindPages(null), []);
});

test('trunkMonths starts the opening year at its first entry month and gives full years 12 trunks', async () => {
  const { diaryYears, trunkMonths, daysInMonth } = await import('../js/patchlog/diary-data.js');
  const pages = ['2026-03-17', '2026-12-09', '2027-02-14'];
  assert.deepEqual(diaryYears(pages), [2026, 2027]);
  assert.deepEqual(trunkMonths(2026, pages), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(trunkMonths(2027, pages), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(daysInMonth(2026, 2), 28);
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2026, 3), 31);
});

test('inkCount ignores whitespace and handles astral code points; patchSpan rises monotonically', async () => {
  const { inkCount, patchSpan } = await import('../js/patchlog/diary-data.js');
  assert.equal(inkCount('    hello   世界\n\t😀  '), 8);
  assert.equal(inkCount('   \n '), 0);
  assert.equal(inkCount(null), 0);

  const empty = patchSpan(0, 600);
  const tiny = patchSpan(3, 600);
  const mid = patchSpan(150, 600);
  const full = patchSpan(600, 600);
  assert.ok(empty > 0 && empty < tiny);
  assert.ok(tiny < mid && mid < full);
  assert.equal(full, 1);
  assert.equal(patchSpan(10, 0), 0.28);
});

test('landingPage shows the cover to new readers, honors bookmarks and prefers valid deep links', async () => {
  const { landingPage } = await import('../js/patchlog/diary-data.js');
  const pages = ['2026-03-17', '2026-04-02', '2026-05-18'];
  assert.equal(landingPage(pages), null);
  assert.equal(landingPage(pages, { bookmark: '2026-04-02' }), '2026-04-02');
  assert.equal(landingPage(pages, { requested: '2026-05-18', bookmark: '2026-04-02' }), '2026-05-18');
  assert.equal(landingPage(pages, { requested: '2026-99-99', bookmark: '2026-04-02' }), '2026-04-02');
  assert.equal(landingPage(pages, { requested: '2026-01-01' }), null);
});

test('formatting helpers localize weekdays, compact month labels and split paragraphs cleanly', async () => {
  const { monthName, openingLine, splitParagraphs, stamp, weekdayName } = await import('../js/patchlog/diary-data.js');
  assert.equal(stamp('2026-03-17'), '2026.03.17');
  assert.equal(weekdayName('2026-03-17', 'zh'), '星期二');
  assert.equal(weekdayName('2026-03-17', 'en'), 'Tuesday');
  assert.equal(weekdayName('2026-03-17', 'ko'), '화요일');
  assert.equal(monthName(12, 'zh'), '12月');
  assert.equal(monthName(12, 'en'), 'Dec');
  assert.equal(monthName(12, 'ko'), '12월');
  assert.equal(openingLine('\n   First line\nSecond line', 20), 'First line');
  assert.equal(openingLine('abcdefghij', 5), 'abcde…');
  assert.deepEqual(splitParagraphs('        first\r\n  second\n\n\n    third   \n'), ['first', 'second', '', 'third']);
  assert.deepEqual(splitParagraphs('   \n '), []);
  assert.deepEqual(splitParagraphs(null), []);
});

test('groveMarkup emits deterministic trunks, one hotspot per entry, and wider patches for longer days', async () => {
  const { groveMarkup, patchShape, trunkForm } = await import('../js/patchlog/grove.js');
  const counts = new Map([['2026-03-17', 40], ['2026-03-22', 420], ['2026-12-09', 12]]);
  const opts = { year: 2026, months: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], counts, maxCount: 420, monthLabel: m => `${m}月` };
  const a = groveMarkup(opts);
  const b = groveMarkup(opts);
  assert.equal(a.svg, b.svg);
  assert.equal((a.svg.match(/class="pl-trunk"/g) || []).length, 10);
  assert.deepEqual(a.hotspots.map(h => h.date), ['2026-03-17', '2026-03-22', '2026-12-09']);
  for (const spot of a.hotspots) {
    assert.ok(spot.left >= 0 && spot.left + spot.width <= 100.01);
    assert.ok(spot.top >= 0 && spot.top + spot.height <= 100.01);
  }

  const form = trunkForm('2026-3', 100, 22);
  const shortPatch = patchShape('2026-03-10', form, 10, 500);
  const midPatch = patchShape('2026-03-10', form, 180, 500);
  const longPatch = patchShape('2026-03-10', form, 500, 500);
  assert.ok(shortPatch.width < midPatch.width);
  assert.ok(midPatch.width < longPatch.width);

  const fullYear = groveMarkup({ year: 2027, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], counts: new Map(), maxCount: 0, monthLabel: m => `${m}月` });
  assert.equal((fullYear.svg.match(/class="pl-trunk"/g) || []).length, 12);
});

test('patchlog assets, PageFlip reader wiring, seamless textures and standalone modules are clean', () => {
  assert.ok(fs.existsSync(path.join(root, 'images/patchlog/cover-day.webp')));
  assert.ok(fs.existsSync(path.join(root, 'images/patchlog/cover-night.webp')));
  assert.ok(fs.existsSync(path.join(root, 'js/patchlog/page-flip.js')));
  assert.equal(fs.existsSync(path.join(root, 'js/patchlog/notebook.js')), false);
  assert.equal(fs.existsSync(path.join(root, 'js/components/patchlog-archive.js')), false);
  assert.equal(fs.existsSync(path.join(root, 'js/components/patchlog-flight.js')), false);

  const css = read('css/pages/patchlog.css');
  assert.match(css, /cover-day\.webp/);
  assert.match(css, /cover-night\.webp/);
  assert.match(css, /\.pf\b[\s\S]*?--pf-font:\s*var\(--font-log\)/);
  assert.match(css, /\.pf-book\b/);
  assert.match(css, /\.pf-clip\b/);
  assert.match(css, /\.pf\[data-mode="single"\] \.pf-clip\b/);
  assert.match(css, /\.pf-page\.right\b/);
  assert.match(css, /\.pf-page\.is-cover\b/);
  assert.match(css, /stitchTiles='stitch'/);
  assert.match(css, /html\[data-section="patchlog"\] \.bg\b/);
  assert.match(css, /html\[data-section="patchlog"\] \.site-footer[\s\S]*?background:\s*transparent/);
  assert.match(css, /\.pf\b[\s\S]*?overflow:\s*visible/);
  assert.match(css, /\.pf\.is-turning\b[\s\S]*?z-index:/);
  assert.match(css, /\.pv-sheet\.pl-index\b/);
  assert.match(css, /\.pv-sheet\.pl-index\.is-corner\b/);
  assert.match(css, /\.pv-edge\b/);
  assert.match(css, /\.pv-defs\b/);
  assert.doesNotMatch(css, /\.pl-coil\b|\.pl-turns\b|\.pl-label\b|\.pl-open\b|\.pv-bar\b|\.pv-tab\b/);

  const view = read('js/views/patchlog.js');
  assert.match(view, /import \{ PageFlip \} from '\.\.\/patchlog\/page-flip\.js(?:\?v=[^']+)?'/);
  assert.match(view, /keyboard:\s*false/);
  assert.match(view, /goToDate\(/);
  assert.match(view, /setEndpaper\(/);
  assert.match(view, /pv-sheet/);
  assert.match(view, /pv-defs/);
  assert.match(view, /is-corner/);
  assert.doesNotMatch(view, /pv-bar|pv-tab/);
  assert.doesNotMatch(view, /patchlog-archive|patchlog-flight|patchlog-index|components\/reader|notebook\.js/);
  assert.doesNotMatch(view, /pl-turns|pl-book|pl-grip|pl-curl|pl-stamp|pl-kicker|pl-epigraph|pl-tally|pl-legend|pl-weekday|pl-folio|pl-ink|pl-label|pl-open/);
  assert.doesNotMatch(view, /向上拖起翻页|已至末页|向下翻回|Lift to turn/);
  assert.doesNotMatch(view, /PATCH\s*·\s*LOG/);

  const pageFlip = read('js/patchlog/page-flip.js');
  assert.match(pageFlip, /export class PageFlip/);
  assert.match(pageFlip, /stitchTiles="stitch"/);
  assert.match(pageFlip, /ResizeObserver/);
  assert.match(pageFlip, /goToDate\(/);
  assert.match(pageFlip, /setChapters\(/);
  assert.match(pageFlip, /setEndpaper\(/);
  assert.match(pageFlip, /drawCoverFlip\(/);
  assert.match(pageFlip, /const SINGLE_PEEK\b/);
  assert.match(pageFlip, /leftSlotFor\(/);
  assert.match(pageFlip, /const isCoverTurn = this\.hasCover && Math\.min\(fromK, toK\) === 0/);
  assert.match(pageFlip, /const singleBack = isCoverTurn/);
  assert.match(pageFlip, /startDates/);
  assert.match(pageFlip, /startContinuation/);
});
