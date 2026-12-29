const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('patchlog-index helpers validate, sort, and group log dates accurately', async () => {
  const mod = await import('../js/lib/patchlog-index.js');
  const dates = mod.getLogDates(['2026-10-01', 'invalid', '2026-02-30', '2026-11-10', '2026-10-01', '2025-12-31']);
  assert.deepEqual(dates, ['2026-11-10', '2026-10-01', '2025-12-31']);

  const index = mod.buildPatchlogIndex(dates);
  assert.equal(index.length, 2);
  assert.equal(index[0].year, 2026);
  assert.equal(index[0].count, 2);
  assert.deepEqual(index[0].months.map(m => m.month), [10, 9]);
  assert.equal(mod.formatDot('2026-11-10'), '2026.11.10');
  assert.equal(mod.normalizeLogBody('  indent preserved  \n\n'), '  indent preserved');
  assert.equal(mod.firstLine('\n  \n  first line  \nsecond'), 'first line');
});

test('waterfall splitIntoColumns balances columns by aspect ratio and falls back cleanly for 1 photo', async () => {
  const { splitIntoColumns } = await import('../js/components/waterfall.js');
  const single = splitIntoColumns([{ index: 0, width: 100, height: 100 }]);
  assert.equal(single[0].length, 1);
  assert.equal(single[1].length, 1);

  const balanced = splitIntoColumns([
    { index: 0, width: 100, height: 300 },
    { index: 1, width: 100, height: 100 },
    { index: 2, width: 100, height: 100 },
    { index: 3, width: 100, height: 100 },
  ]);
  assert.deepEqual(balanced[0].map(p => p.index), [0]);
  assert.deepEqual(balanced[1].map(p => p.index), [1, 2, 3]);
});

test('hero-lens oppositeTheme flips day and night cleanly', async () => {
  const { oppositeTheme } = await import('../js/components/hero-lens.js');
  assert.equal(oppositeTheme('day'), 'night');
  assert.equal(oppositeTheme('night'), 'day');
  assert.equal(oppositeTheme('unknown'), 'day');
});

test('site-data keeps Eye_of_Ender scoped to tools and defines expected collections', async () => {
  const { DATA, MSG_CONFIG } = await import('../js/data/site-data.js');
  assert.equal(DATA.projects.length, 3);
  assert.equal(DATA.tools.length, 3);
  assert.equal(DATA.tools[1].pixelated, true);
  assert.match(DATA.tools[1].icon, /Eye_of_Ender\.png$/);
  assert.equal(DATA.tools[2].url, '/nav');
  assert.equal(DATA.tools[2].external, false);
  assert.equal(DATA.downloads.length, 5);
  assert.equal(typeof MSG_CONFIG.web3formsKey, 'string');
});

test('index.html wires redesigned modules, navigation order, and synchronous horror head script', () => {
  const html = read('index.html');
  assert.match(html, /<script type="module" src="js\/app\.js\?v=[^"]+"><\/script>/);
  assert.doesNotMatch(html, /placeholder\.(js|css)/);
  const navOrder = [...html.matchAll(/class="nav-link"[^>]*data-nav="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(navOrder, ['about', 'patchlog', 'gallery', 'projects', 'tools', 'downloads']);
  const mobileOrder = [...html.matchAll(/class="mobile-nav-link"[^>]*data-nav="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(mobileOrder, navOrder);
});

test('site-horror presentation and CSS include redesigned waterfall cards', () => {
  const horrorJs = read('js/site-horror.js');
  const horrorCss = read('css/site-horror.css');
  assert.match(horrorJs, /\.waterfall-card img/);
  assert.match(horrorCss, /\.waterfall-card/);
  assert.match(horrorCss, /--paper-0:/);
});
