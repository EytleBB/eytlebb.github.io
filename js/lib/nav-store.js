/* State, URL normalization, filtering, lunar calendar and JSON backup logic for Eytle Nav. */
import {
  DEFAULT_CATEGORIES,
  DEFAULT_FAVORITES,
  DEFAULT_LINKS,
  NAV_SCHEMA_VERSION,
  SEARCH_ENGINES,
} from '../data/nav-data.js';

export const STORAGE_KEYS = Object.freeze({
  state: 'eytle.nav.state.v1',
  engine: 'eytle.nav.engine.v1',
  alarms: 'eytle.nav.alarms.v1',
});

export const VALID_TONES = Object.freeze(['amber', 'sage', 'slate', 'ochre', 'teal', 'birch']);
const MAX_HISTORY = 12;

const LAN_IPV4_RE = /^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|1\.1\.1\.2)$/;
const CAMPUS_LAN_HOSTS = new Set([
  'a.stu.edu.cn',
  'wifi.stu.edu.cn',
  'netms.stu.edu.cn',
  'captiveportal-login.stu.edu.cn',
]);
const HTTP_DEFAULT_HOSTS = new Set([
  'a.stu.edu.cn',
  'oa.stu.edu.cn',
  'd.stulip.org',
]);

const LUNAR_DAYS = [
  '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

const LUNAR_MONTH_ALIAS = {
  '十一月': '冬月',
  '十二月': '腊月',
  '闰十一月': '闰冬月',
  '闰十二月': '闰腊月',
};

export function cloneDefaults() {
  return {
    version: NAV_SCHEMA_VERSION,
    categories: DEFAULT_CATEGORIES.map(c => ({ ...c })),
    links: DEFAULT_LINKS.map(l => ({ ...l })),
    favorites: [...DEFAULT_FAVORITES],
    history: [],
  };
}

export function isCampusLanUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return LAN_IPV4_RE.test(host) || CAMPUS_LAN_HOSTS.has(host);
  } catch {
    return false;
  }
}

export function normalizeUrl(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { ok: false, error: '请输入网址' };
  if (/^[\s\u0000-\u001f]*(?:javascript|data|vbscript|file):/i.test(trimmed)) {
    return { ok: false, error: '仅支持 http 或 https 网址' };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(candidate)) {
    const hostPart = candidate.split(/[/?#]/)[0].split(':')[0].toLowerCase();
    const useHttp = LAN_IPV4_RE.test(hostPart) || HTTP_DEFAULT_HOSTS.has(hostPart);
    candidate = `${useHttp ? 'http' : 'https'}://${candidate}`;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: '网址格式无效，请检查后重试' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: '仅支持 http 或 https 协议' };
  }
  if (!parsed.hostname) {
    return { ok: false, error: '网址缺少有效主机名' };
  }

  return { ok: true, url: parsed.href };
}

export function formatHost(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '');
    return parsed.port ? `${host}:${parsed.port}` : host;
  } catch {
    return String(rawUrl ?? '');
  }
}

export function deriveBadge(name, url = '') {
  const clean = String(name ?? '').trim();
  if (clean) {
    const cjk = clean.match(/[\u4e00-\u9fff]/);
    if (cjk && /^[\u4e00-\u9fff]/.test(clean)) return cjk[0];
    const words = clean.split(/[\s\-_/.·]+/).filter(Boolean);
    if (words.length >= 2) {
      const a = words[0][0] || '';
      const b = words[1][0] || '';
      const pair = `${a}${b}`;
      if (/^[A-Za-z0-9]{2}$/.test(pair)) return pair.toUpperCase();
    }
    const ascii = clean.replace(/[^A-Za-z0-9]/g, '');
    if (ascii.length >= 2) {
      return ascii.length <= 2 ? ascii.toUpperCase() : `${ascii[0].toUpperCase()}${ascii[1]}`;
    }
    if (ascii.length === 1) return ascii.toUpperCase();
    if (cjk) return cjk[0];
    return [...clean][0].toUpperCase();
  }
  const host = formatHost(url);
  return host ? host.slice(0, 2).toUpperCase() : '↗';
}

export function sanitizeBadge(rawBadge, name, url) {
  const clean = String(rawBadge ?? '').trim();
  if (!clean) return deriveBadge(name, url);
  const chars = [...clean];
  return chars.slice(0, /^[\u4e00-\u9fff]+$/.test(clean) ? 1 : 2).join('');
}

export function formatLunarDate(date = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const parts = fmt.formatToParts(date);
    const yearName = parts.find(p => p.type === 'yearName')?.value || '';
    const rawMonth = parts.find(p => p.type === 'month')?.value || '';
    const dayNum = Number(parts.find(p => p.type === 'day')?.value || 0);
    const month = LUNAR_MONTH_ALIAS[rawMonth] || rawMonth;
    const day = LUNAR_DAYS[dayNum] || (dayNum ? `${dayNum}日` : '');
    if (!month || !day) return '';
    return yearName ? `农历${yearName}年 ${month}${day}` : `农历 ${month}${day}`;
  } catch {
    return '';
  }
}

export function slugifyId(prefix, text, existingIds) {
  const base = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20) || 'item';
  let id = `${prefix}-${base}`;
  let idx = 2;
  while (existingIds.has(id)) {
    id = `${prefix}-${base}-${idx++}`;
  }
  return id;
}

export function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object') return cloneDefaults();

  const rawCategories = Array.isArray(raw.categories) ? raw.categories : [];
  const catIds = new Set();
  const categories = [];
  for (const item of rawCategories) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name ?? '').trim().slice(0, 24);
    if (!name) continue;
    const rawId = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : '';
    const id = rawId && !catIds.has(rawId) ? rawId : slugifyId('cat', name, catIds);
    catIds.add(id);
    const tone = VALID_TONES.includes(item.tone)
      ? item.tone
      : VALID_TONES[categories.length % VALID_TONES.length];
    categories.push({ id, name, tone });
  }
  if (!categories.length) {
    return cloneDefaults();
  }

  const fallbackCat = categories[0].id;
  const linkIds = new Set();
  const links = [];
  const rawLinks = Array.isArray(raw.links) ? raw.links : [];
  for (const item of rawLinks) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name ?? '').trim().slice(0, 48);
    const normalized = normalizeUrl(item.url);
    if (!name || !normalized.ok) continue;
    const rawId = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 60) : '';
    const id = rawId && !linkIds.has(rawId) ? rawId : slugifyId('link', name, linkIds);
    linkIds.add(id);
    const category = catIds.has(item.category) ? item.category : fallbackCat;
    const note = String(item.note ?? '').trim().slice(0, 80);
    const badge = sanitizeBadge(item.badge, name, normalized.url);
    const lan = typeof item.lan === 'boolean' ? item.lan : isCampusLanUrl(normalized.url);
    links.push({ id, category, name, url: normalized.url, note, badge, lan });
  }

  const favorites = [];
  const favSeen = new Set();
  if (Array.isArray(raw.favorites)) {
    for (const id of raw.favorites) {
      if (typeof id === 'string' && linkIds.has(id) && !favSeen.has(id)) {
        favSeen.add(id);
        favorites.push(id);
      }
    }
  }

  const history = [];
  const histSeen = new Set();
  if (Array.isArray(raw.history)) {
    for (const entry of raw.history) {
      if (!entry || typeof entry !== 'object') continue;
      if (typeof entry.id !== 'string' || !linkIds.has(entry.id) || histSeen.has(entry.id)) continue;
      histSeen.add(entry.id);
      history.push({
        id: entry.id,
        count: Math.max(1, Math.floor(Number(entry.count) || 1)),
        at: Number(entry.at) || Date.now(),
      });
      if (history.length >= MAX_HISTORY) break;
    }
  }

  return {
    version: NAV_SCHEMA_VERSION,
    categories,
    links,
    favorites,
    history,
  };
}

export function loadNavState(storage) {
  try {
    const raw = storage?.getItem(STORAGE_KEYS.state);
    if (!raw) return cloneDefaults();
    return sanitizeState(JSON.parse(raw));
  } catch {
    return cloneDefaults();
  }
}

export function saveNavState(state, storage) {
  try {
    storage?.setItem(STORAGE_KEYS.state, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function toggleFavorite(state, linkId) {
  if (!state.links.some(l => l.id === linkId)) return state;
  const exists = state.favorites.includes(linkId);
  const favorites = exists
    ? state.favorites.filter(id => id !== linkId)
    : [...state.favorites, linkId];
  return { ...state, favorites };
}

export function recordVisit(state, linkId, now = Date.now()) {
  if (!state.links.some(l => l.id === linkId)) return state;
  const prev = state.history.find(h => h.id === linkId);
  const nextEntry = { id: linkId, count: (prev?.count || 0) + 1, at: now };
  const rest = state.history.filter(h => h.id !== linkId);
  return {
    ...state,
    history: [nextEntry, ...rest].slice(0, MAX_HISTORY),
  };
}

export function clearHistory(state) {
  return { ...state, history: [] };
}

export function upsertLink(state, payload) {
  const name = String(payload?.name ?? '').trim().slice(0, 48);
  if (!name) return { ok: false, error: '请输入网站名称' };

  const normalized = normalizeUrl(payload?.url);
  if (!normalized.ok) return { ok: false, error: normalized.error };

  const catIds = new Set(state.categories.map(c => c.id));
  const category = catIds.has(payload.category) ? payload.category : state.categories[0]?.id;
  if (!category) return { ok: false, error: '请先创建一个分类' };

  const note = String(payload?.note ?? '').trim().slice(0, 80);
  const badge = sanitizeBadge(payload?.badge, name, normalized.url);
  const lan = typeof payload?.lan === 'boolean' ? payload.lan : isCampusLanUrl(normalized.url);

  const existingIds = new Set(state.links.map(l => l.id));
  const isEdit = Boolean(payload.id && existingIds.has(payload.id));
  const id = isEdit ? payload.id : slugifyId('link', name, existingIds);

  const link = { id, category, name, url: normalized.url, note, badge, lan };
  const links = isEdit
    ? state.links.map(item => (item.id === id ? link : item))
    : [...state.links, link];

  let favorites = state.favorites;
  if (typeof payload.favorite === 'boolean') {
    const hasFav = favorites.includes(id);
    if (payload.favorite && !hasFav) favorites = [...favorites, id];
    if (!payload.favorite && hasFav) favorites = favorites.filter(fid => fid !== id);
  }

  return { ok: true, id, state: { ...state, links, favorites } };
}

export function deleteLink(state, linkId) {
  return {
    ...state,
    links: state.links.filter(l => l.id !== linkId),
    favorites: state.favorites.filter(id => id !== linkId),
    history: state.history.filter(h => h.id !== linkId),
  };
}

export function addCategory(state, rawName, tone) {
  const name = String(rawName ?? '').trim().slice(0, 24);
  if (!name) return { ok: false, error: '请输入分类名称' };
  if (state.categories.some(c => c.name === name)) {
    return { ok: false, error: '已有同名分类' };
  }
  const existingIds = new Set(state.categories.map(c => c.id));
  const id = slugifyId('cat', name, existingIds);
  const nextTone = VALID_TONES.includes(tone)
    ? tone
    : VALID_TONES[state.categories.length % VALID_TONES.length];
  return {
    ok: true,
    id,
    state: {
      ...state,
      categories: [...state.categories, { id, name, tone: nextTone }],
    },
  };
}

export function renameCategory(state, catId, rawName) {
  const name = String(rawName ?? '').trim().slice(0, 24);
  if (!name) return { ok: false, error: '分类名称不能为空' };
  if (!state.categories.some(c => c.id === catId)) return { ok: false, error: '未找到该分类' };
  if (state.categories.some(c => c.id !== catId && c.name === name)) {
    return { ok: false, error: '已有同名分类' };
  }
  return {
    ok: true,
    state: {
      ...state,
      categories: state.categories.map(c => (c.id === catId ? { ...c, name } : c)),
    },
  };
}

export function deleteCategory(state, catId) {
  if (state.categories.length <= 1) {
    return { ok: false, error: '至少保留一个分类' };
  }
  if (!state.categories.some(c => c.id === catId)) {
    return { ok: false, error: '未找到该分类' };
  }
  const categories = state.categories.filter(c => c.id !== catId);
  const removedLinkIds = new Set(state.links.filter(l => l.category === catId).map(l => l.id));
  return {
    ok: true,
    state: {
      ...state,
      categories,
      links: state.links.filter(l => l.category !== catId),
      favorites: state.favorites.filter(id => !removedLinkIds.has(id)),
      history: state.history.filter(h => !removedLinkIds.has(h.id)),
    },
  };
}

export function filterLinks(state, query, categoryId = 'all') {
  const q = String(query ?? '').trim().toLowerCase();
  const catNames = new Map(state.categories.map(c => [c.id, c.name.toLowerCase()]));

  return state.links.filter(link => {
    if (categoryId && categoryId !== 'all' && link.category !== categoryId) return false;
    if (!q) return true;
    const haystack = [
      link.name,
      link.note,
      link.url,
      formatHost(link.url),
      link.badge,
      catNames.get(link.category) || '',
      link.lan ? '校内网 lan 内网 校园网' : '',
    ].join(' ').toLowerCase();
    return q.split(/\s+/).every(term => haystack.includes(term));
  });
}

export function exportNavPayload(state) {
  return JSON.stringify({
    version: NAV_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    categories: state.categories,
    links: state.links,
    favorites: state.favorites,
  }, null, 2);
}

export function importNavPayload(currentState, rawJson, mode = 'replace') {
  let parsed;
  try {
    parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  } catch {
    return { ok: false, error: 'JSON 解析失败，请检查格式' };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.links)) {
    return { ok: false, error: '导入文件缺少有效的 links 列表' };
  }

  const incoming = sanitizeState({
    categories: Array.isArray(parsed.categories) && parsed.categories.length
      ? parsed.categories
      : currentState.categories,
    links: parsed.links,
    favorites: parsed.favorites || [],
    history: mode === 'replace' ? currentState.history : currentState.history,
  });

  if (!incoming.links.length) {
    return { ok: false, error: '未发现有效的网址条目' };
  }

  if (mode === 'replace') {
    return {
      ok: true,
      added: incoming.links.length,
      state: {
        ...incoming,
        history: currentState.history.filter(h => incoming.links.some(l => l.id === h.id)),
      },
    };
  }

  // Merge mode: add missing categories and links (deduplicated by normalized URL)
  const categories = [...currentState.categories];
  const catById = new Map(categories.map(c => [c.id, c]));
  const catByName = new Map(categories.map(c => [c.name, c]));
  const incomingCatMap = new Map();

  for (const cat of incoming.categories) {
    if (catById.has(cat.id)) {
      incomingCatMap.set(cat.id, cat.id);
    } else if (catByName.has(cat.name)) {
      incomingCatMap.set(cat.id, catByName.get(cat.name).id);
    } else {
      const existingIds = new Set(categories.map(c => c.id));
      const nextId = existingIds.has(cat.id) ? slugifyId('cat', cat.name, existingIds) : cat.id;
      const nextCat = { ...cat, id: nextId };
      categories.push(nextCat);
      catById.set(nextId, nextCat);
      catByName.set(nextCat.name, nextCat);
      incomingCatMap.set(cat.id, nextId);
    }
  }

  const existingUrls = new Set(currentState.links.map(l => l.url));
  const existingLinkIds = new Set(currentState.links.map(l => l.id));
  const links = [...currentState.links];
  const favorites = [...currentState.favorites];
  const incomingFavSet = new Set(incoming.favorites);
  let added = 0;

  for (const link of incoming.links) {
    if (existingUrls.has(link.url)) continue;
    const id = existingLinkIds.has(link.id) ? slugifyId('link', link.name, existingLinkIds) : link.id;
    existingLinkIds.add(id);
    existingUrls.add(link.url);
    const mappedCat = incomingCatMap.get(link.category) || categories[0].id;
    links.push({ ...link, id, category: mappedCat });
    if (incomingFavSet.has(link.id) && !favorites.includes(id)) {
      favorites.push(id);
    }
    added += 1;
  }

  return {
    ok: true,
    added,
    state: {
      ...currentState,
      categories,
      links,
      favorites,
    },
  };
}

export function getSearchEngine(engineId) {
  return SEARCH_ENGINES.find(e => e.id === engineId) || SEARCH_ENGINES[0];
}
