const test = require('node:test');
const assert = require('node:assert/strict');

// Exercise the modules actually imported by index.html. Content fixtures stay synthetic.
test('single-entry links replace the date, keep other parameters and can return to the timeline', async () => {
  const { sectionUrl } = await import('../js/core/router.js');
  const query = '?source=home&date=2026-10-09';
  assert.equal(sectionUrl('patchlog', query, '2026-10-01'), '/patchlog?source=home&date=2026-10-01');
  assert.equal(sectionUrl('patchlog', query), '/patchlog?source=home');
  assert.equal(sectionUrl('patchlog'), '/patchlog');
  assert.equal(sectionUrl('about', '?source=home'), '/?source=home');
});

test('month navigation uses real dates and readable weekdays in each language', async () => {
  const { state } = await import('../js/core/state.js');
  const { buildPatchlogIndex } = await import('../js/lib/patchlog-index.js');
  const { archiveMarkup, weekday, entryCount } = await import('../js/components/patchlog-archive.js');
  const months = buildPatchlogIndex(['2024-02-29', '2024-02-27', '2023-12-01'])
    .flatMap(group => group.months.map(m => ({ year: group.year, ...m })));
  for (const [lang, day, label, count] of [
    ['zh', '星期四', '2024 年 二月', '1 篇'],
    ['en', 'Thursday', 'February 2024', '1 entry'],
    ['ko', '목요일', '2024년 2월', '1편'],
  ]) {
    state.lang = lang;
    assert.equal(weekday('2024-02-29'), day);
    assert.equal(entryCount(1), count);
    const markup = archiveMarkup(months);
    assert.ok(markup.includes(label));
    assert.deepEqual([...markup.matchAll(/<option value="([^"]+)"/g)].map(m => m[1]), ['2024-02-29', '2023-12-01']);
  }
});

test('concurrent readers share a request, keep original indentation and cancel independently', async t => {
  const { loadLogText, cachedLogText } = await import('../js/data/loaders.js');
  const deferred = Promise.withResolvers();
  let transport;
  const fetch = t.mock.method(globalThis, 'fetch', (_url, { signal }) => {
    transport = signal;
    return deferred.promise;
  });
  const reader = new AbortController();
  const date = '2024-02-29';
  const opening = loadLogText(date, { signal: reader.signal });
  const timeline = loadLogText(date);
  reader.abort();
  assert.equal(transport.aborted, false);
  deferred.resolve(new Response('    first\n\n  second   \n'));
  await assert.rejects(opening, { name: 'AbortError' });
  assert.equal(await timeline, '    first\n\n  second');
  assert.equal(cachedLogText(date), await loadLogText(date));
  assert.equal(fetch.mock.callCount(), 1);
});

test('leaving the last consumer aborts the transfer and permits a new request', async t => {
  const { loadLogText } = await import('../js/data/loaders.js');
  const first = new AbortController();
  const second = new AbortController();
  let transport;
  t.mock.method(globalThis, 'fetch', (_url, { signal }) => {
    if (transport) return Promise.resolve(new Response('retried'));
    transport = signal;
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  });
  const date = '2024-03-01';
  const a = loadLogText(date, { signal: first.signal });
  const b = loadLogText(date, { signal: second.signal });
  first.abort();
  assert.equal(transport.aborted, false);
  second.abort();
  assert.equal(transport.aborted, true);
  const retry = loadLogText(date);
  await Promise.all([assert.rejects(a, { name: 'AbortError' }), assert.rejects(b, { name: 'AbortError' })]);
  assert.equal(await retry, 'retried');
});

test('a failed refresh or a stale index cannot discard the newer archive', async t => {
  const { loadLogDates, cachedLogDates } = await import('../js/data/loaders.js');
  const slow = Promise.withResolvers();
  const results = [slow.promise, Response.json(['2024-03-04']), Response.json({}), new Response('', { status: 503 })];
  t.mock.method(globalThis, 'fetch', () => results.shift());
  const old = loadLogDates({ refresh: true });
  const latest = await loadLogDates({ refresh: true });
  slow.resolve(Response.json(['2023-11-03']));
  await old;
  assert.equal(await loadLogDates({ refresh: true }), null);
  assert.equal(await loadLogDates({ refresh: true }), null);
  assert.deepEqual(cachedLogDates(), ['2024-03-04']);
  assert.equal(await loadLogDates(), latest);
});
