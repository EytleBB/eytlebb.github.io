const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('default nav dataset is well-formed, unique, and free of local debug or private admin URLs', async () => {
  const { DEFAULT_CATEGORIES, DEFAULT_LINKS, DEFAULT_FAVORITES, SEARCH_ENGINES } =
    await import('../js/data/nav-data.js');

  assert.ok(SEARCH_ENGINES.some(e => e.id === 'google' && typeof e.buildUrl === 'function'));
  assert.ok(SEARCH_ENGINES.some(e => e.id === 'local' && e.buildUrl === null));
  assert.equal(DEFAULT_CATEGORIES.length, 6);
  assert.ok(DEFAULT_LINKS.length >= 45 && DEFAULT_LINKS.length <= 65);

  const catIds = new Set(DEFAULT_CATEGORIES.map(c => c.id));
  const linkIds = new Set();
  const urls = new Set();

  for (const link of DEFAULT_LINKS) {
    assert.ok(catIds.has(link.category), `unknown category ${link.category} on ${link.id}`);
    assert.ok(!linkIds.has(link.id), `duplicate link id ${link.id}`);
    linkIds.add(link.id);
    const parsed = new URL(link.url);
    assert.ok(parsed.protocol === 'http:' || parsed.protocol === 'https:');
    assert.ok(!urls.has(parsed.href), `duplicate url ${parsed.href}`);
    urls.add(parsed.href);
    assert.doesNotMatch(parsed.hostname, /^(127\.0\.0\.1|localhost)$/i);
    assert.doesNotMatch(parsed.pathname, /^\/admin\b/i);
  }

  for (const favId of DEFAULT_FAVORITES) {
    assert.ok(linkIds.has(favId), `default favorite ${favId} must exist in DEFAULT_LINKS`);
  }
});

test('URL normalization, XSS rejection, campus LAN detection, and badge derivation work accurately', async () => {
  const store = await import('../js/lib/nav-store.js');

  assert.deepEqual(store.normalizeUrl('github.com/EytleBB'), { ok: true, url: 'https://github.com/EytleBB' });
  assert.deepEqual(store.normalizeUrl('192.168.70.28:7104'), { ok: true, url: 'http://192.168.70.28:7104/' });
  assert.deepEqual(store.normalizeUrl('1.1.1.2'), { ok: true, url: 'http://1.1.1.2/' });
  assert.deepEqual(store.normalizeUrl('a.stu.edu.cn'), { ok: true, url: 'http://a.stu.edu.cn/' });
  assert.equal(store.normalizeUrl('javascript:alert(1)').ok, false);
  assert.equal(store.normalizeUrl('data:text/html,hi').ok, false);
  assert.equal(store.normalizeUrl('file:///etc/passwd').ok, false);
  assert.equal(store.normalizeUrl('').ok, false);

  assert.equal(store.isCampusLanUrl('http://192.168.70.28:7104/'), true);
  assert.equal(store.isCampusLanUrl('http://192.168.13.48/'), true);
  assert.equal(store.isCampusLanUrl('http://1.1.1.2/'), true);
  assert.equal(store.isCampusLanUrl('http://a.stu.edu.cn/'), true);
  assert.equal(store.isCampusLanUrl('https://github.com/'), false);

  assert.equal(store.formatHost('https://www.bilibili.com/video/1'), 'bilibili.com');
  assert.equal(store.formatHost('http://192.168.70.28:7104/'), '192.168.70.28:7104');

  assert.equal(store.deriveBadge('汕大图书馆'), '汕');
  assert.equal(store.deriveBadge('Google Drive'), 'GD');
  assert.equal(store.deriveBadge('GitHub'), 'Gi');
  assert.equal(store.deriveBadge('X'), 'X');
});

test('Chinese lunar date formats day 20 cleanly without undefined regressions', async () => {
  const { formatLunarDate } = await import('../js/lib/nav-store.js');
  const dec28 = formatLunarDate(new Date('2026-12-28T12:00:00+08:00'));
  assert.match(dec28, /^农历丙午年 冬月二十$/);
  assert.doesNotMatch(dec28, /undefined|NaN/i);

  const feb17 = formatLunarDate(new Date('2026-02-17T12:00:00+08:00'));
  assert.match(feb17, /^农历丙午年 正月初一$/);
});

test('CRUD, favorites, history tracking, filtering, and JSON import/export preserve integrity', async () => {
  const store = await import('../js/lib/nav-store.js');
  let state = store.cloneDefaults();

  // Add category
  const catAdd = store.addCategory(state, '课程资料', 'sage');
  assert.equal(catAdd.ok, true);
  state = catAdd.state;
  assert.equal(store.addCategory(state, '课程资料').ok, false);

  // Add link
  const added = store.upsertLink(state, {
    name: '汕大图书馆',
    url: 'lib.stu.edu.cn',
    category: catAdd.id,
    note: '馆藏检索与数据库',
    favorite: true,
  });
  assert.equal(added.ok, true);
  state = added.state;
  const created = state.links.find(l => l.id === added.id);
  assert.equal(created.url, 'https://lib.stu.edu.cn/');
  assert.equal(created.badge, '汕');
  assert.ok(state.favorites.includes(added.id));

  // Record visit twice and verify recency & count
  state = store.recordVisit(state, added.id, 1000);
  state = store.recordVisit(state, 'dev-github', 2000);
  state = store.recordVisit(state, added.id, 3000);
  assert.equal(state.history[0].id, added.id);
  assert.equal(state.history[0].count, 2);
  assert.equal(state.history[1].id, 'dev-github');

  // Search filtering supports name, host, note, category, and 校内网 keyword
  assert.ok(store.filterLinks(state, '7104').some(l => l.id === 'stu-phy-rep'));
  assert.ok(store.filterLinks(state, '校内网').every(l => l.lan));
  assert.ok(store.filterLinks(state, '馆藏').some(l => l.id === added.id));

  // Export & merge import deduplicates existing URLs while bringing in new ones
  const exported = store.exportNavPayload(state);
  const fresh = store.cloneDefaults();
  const merged = store.importNavPayload(fresh, exported, 'merge');
  assert.equal(merged.ok, true);
  assert.equal(merged.added, 1);
  assert.ok(merged.state.links.some(l => l.url === 'https://lib.stu.edu.cn/'));

  // Replace import rejects malicious URLs while keeping valid ones
  const replaced = store.importNavPayload(fresh, JSON.stringify({
    categories: [{ id: 'custom', name: '自定义', tone: 'amber' }],
    links: [
      { name: 'Bad', url: 'javascript:alert(1)', category: 'custom' },
      { name: 'Good', url: 'example.com', category: 'custom' },
    ],
    favorites: [],
  }), 'replace');
  assert.equal(replaced.ok, true);
  assert.equal(replaced.state.links.length, 1);
  assert.equal(replaced.state.links[0].url, 'https://example.com/');

  // Delete category removes its links and cleans favorites/history
  const deletedCat = store.deleteCategory(state, catAdd.id);
  assert.equal(deletedCat.ok, true);
  assert.ok(!deletedCat.state.links.some(l => l.id === added.id));
  assert.ok(!deletedCat.state.favorites.includes(added.id));
  assert.ok(!deletedCat.state.history.some(h => h.id === added.id));
});

test('nav.html wires clean page routes, visit beacon, and site theme tokens', () => {
  const html = read('nav.html');
  assert.match(html, /href="css\/tokens\.css\?v=[^"]+"/);
  assert.match(html, /href="css\/nav\.css\?v=[^"]+"/);
  assert.match(html, /<script type="module" src="js\/nav\.js\?v=[^"]+"><\/script>/);
  assert.match(html, /<script type="module" src="js\/lib\/visit\.js\?v=[^"]+" data-auto-visit><\/script>/);
  assert.doesNotMatch(html, /s2\/favicons|favicon\.ico/i);

  const preview = read('scripts/preview.py');
  assert.match(preview, /'\/nav': '\/nav\.html'/);
  assert.match(preview, /'\/nav\.html': '\/nav'/);

  const nginx = read('scripts/production/site-routes.conf');
  assert.match(nginx, /location = \/nav \{[^}]*try_files \/nav\.html =404;/);
  assert.match(nginx, /location = \/nav\.html \{ return 301 \/nav\$is_args\$args; \}/);
  assert.match(nginx, /mc-calc\|nav\)\/\$/);
});
