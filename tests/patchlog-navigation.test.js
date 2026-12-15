const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');

test('patch log preserves leading paragraph indentation', () => {
  assert.match(main, /function normalizeLogBody\(text\) \{ return text\.trimEnd\(\); \}/);
  assert.equal((main.match(/normalizeLogBody\(await r\.text\(\)\)/g) || []).length, 2);
  assert.match(css, /\.plog-card \.txt \{[\s\S]*?white-space:pre-wrap;[\s\S]*?\}/);
});

test('patch log content bypasses stale browser caches', () => {
  const loaders = fs.readFileSync(path.join(root, 'js/data/loaders.js'), 'utf8');
  assert.match(loaders, /fetch\(LOG_INDEX, \{ cache: 'no-store' \}\)/);
  assert.match(loaders, /fetch\(`\.\/logs\/\$\{date\}\.txt`, \{ cache: 'no-store', signal \}\)/);
  assert.match(html, /<script\s+type="module"\s+src="js\/app\.js\?v=[^"\s]+"/);
});

test('day-mode patch log cards use a light frosted surface', () => {
  assert.match(css, /\[data-theme="day"\] \.patch-index-card \{ background:rgba\(248,252,255,\.52\); \}/);
  assert.match(css, /\[data-theme="day"\] \.patch-index-card:hover \{ background:rgba\(255,246,224,\.64\); \}/);
  assert.match(css, /\[data-theme="day"\] \.patch-calendar-card \{ background:rgba\(248,252,255,\.52\); \}/);
});

test('patch log uses data-driven year, month, and day levels', () => {
  assert.match(main, /function buildPatchlogIndex\(\)/);
  assert.match(main, /data-log-year=/);
  assert.match(main, /data-log-month=/);
  assert.match(main, /data-log-years/);
  assert.match(main, /data-log-year-crumb/);
});

test('patch log no longer renders every month from a fixed start date', () => {
  assert.doesNotMatch(main, /let y = 2026, m = 2/);
  assert.doesNotMatch(main, /while \(y < endY/);
});

test('log entry days are keyboard-accessible buttons', () => {
  assert.match(main, /<button class="\$\{cls\}" data-date="\$\{ds\}" aria-label="\$\{ds\}"/);
});

test('patch log layout avoids duplicated archive labels', () => {
  assert.match(main, /class="patchlog-surface/);
  assert.match(main, /patchlog-surface-calendar/);
  assert.doesNotMatch(main, /patch-index-number/);
  assert.doesNotMatch(main, /patch-entry-list/);
  assert.doesNotMatch(main, /cal-month-label/);
  assert.doesNotMatch(main, /按年份、月份和日期逐级浏览/);
});

test('patch log navigation is localized', () => {
  const i18n = fs.readFileSync(path.join(root, 'js/core/i18n.js'), 'utf8');
  assert.match(html, /data-nav="patchlog"\s+data-i18n="nav\.patchlog"/);
  assert.match(i18n, /'nav\.patchlog':\s*\['斑驳日志',\s*'Patch Log',\s*'패치 로그'\]/);
});

test('pending page loads cannot overwrite a newer navigation or language render', async () => {
  for (const name of ['renderAbout', 'renderPatchlog', 'renderGallery']) {
    let finishLoad;
    const pending = new Promise(resolve => { finishLoad = resolve; });
    const stage = { innerHTML: '', querySelectorAll: () => [] };
    let staleDomReads = 0;
    const context = vm.createContext({
      stage,
      stageRenderEpoch: 1,
      t: zh => zh,
      siteIcon() { return ''; },
      enhanceMotion() {},
      wireMessageForm() {},
      loadLogs: () => pending,
      loadGallery: () => pending,
      renderPatchlogLevel() { stage.innerHTML = 'stale patch log'; },
      document: { getElementById() { staleDomReads++; return { addEventListener() {} }; } }
    });
    const source = main.match(new RegExp(`async function ${name}\\(\\) \\{[\\s\\S]*?\\n\\}`));
    assert.ok(source, `${name} exists`);
    if (name === 'renderAbout') {
      for (const helper of ['renderHomeLog', 'renderHomeGallery']) {
        vm.runInContext(main.match(new RegExp(`async function ${helper}\\(epoch\\) \\{[\\s\\S]*?\\n\\}`))[0], context);
      }
    }
    vm.runInContext(source[0], context);
    const render = context[name]();
    context.stageRenderEpoch++;
    stage.innerHTML = 'new page';
    staleDomReads = 0;
    finishLoad();
    await render;
    assert.equal(stage.innerHTML, 'new page', `${name} preserves the current page`);
    assert.equal(staleDomReads, 0, `${name} leaves current DOM nodes alone`);
  }
});

test('the current patch log render still completes after loading', async () => {
  let rendered = false;
  const context = vm.createContext({
    stageRenderEpoch: 1,
    loadLogs: async () => {},
    renderPatchlogLevel() { rendered = true; }
  });
  vm.runInContext(main.match(/async function renderPatchlog\(\) \{[\s\S]*?\n\}/)[0], context);
  await context.renderPatchlog();
  assert.equal(rendered, true);
});
