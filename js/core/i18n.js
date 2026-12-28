/* Trilingual copy. Pure helpers are importable from node:test. */
import { state } from './state.js';

export const LANGS = Object.freeze(['zh', 'en', 'ko']);
export const LANG_SHORT = Object.freeze({ zh: '中文', en: 'EN', ko: '한국어' });

/** Saved choice wins; otherwise zh* → zh, ko* → ko, anything else → en. */
export function detectLang(saved, preferred = []) {
  if (LANGS.includes(saved)) return saved;
  const first = String(preferred[0] || '').toLowerCase();
  if (first.startsWith('zh')) return 'zh';
  if (first.startsWith('ko')) return 'ko';
  return 'en';
}

export function translate(lang, zh, en, ko) {
  if (lang === 'zh') return zh;
  if (lang === 'ko') return ko || en || zh;
  return en || zh;
}
export function t(zh, en, ko) { return translate(state.lang, zh, en, ko); }

/** Localized field from a DATA entry: name / nameEn / nameKo. */
export function pick(entry, base) {
  if (!entry) return '';
  if (state.lang === 'zh') return entry[base];
  if (state.lang === 'ko') return entry[`${base}Ko`] || entry[`${base}En`] || entry[base];
  return entry[`${base}En`] || entry[base];
}

/* Static shell copy, referenced by data-i18n keys in index.html. */
export const COPY = Object.freeze({
  'nav.about': ['首页', 'Home', '홈'],
  'nav.projects': ['项目', 'Projects', '프로젝트'],
  'nav.tools': ['工具', 'Tools', '도구'],
  'nav.patchlog': ['斑驳日志', 'Patch Log', '패치 로그'],
  'nav.gallery': ['图画展览会', 'Pictures At An Exhibition', '전람회의 그림'],
  'nav.downloads': ['下载', 'Downloads', '다운로드'],
  'nav.label': ['主导航', 'Main navigation', '주 탐색'],
  email: ['邮箱', 'Email', '이메일'],
  menu: ['菜单', 'Menu', '메뉴'],
  skip: ['跳到正文', 'Skip to content', '본문으로 건너뛰기'],
  language: ['语言', 'Language', '언어'],
  lightsOn: ['开灯', 'Lights on', '불 켜기'],
  lightsOff: ['关灯', 'Lights off', '불 끄기'],
  winterTheme: ['冬季主题', 'Winter theme', '겨울 테마'],
  winterOn: ['开启冬季主题', 'Enable winter theme', '겨울 테마 켜기'],
  winterOff: ['关闭冬季主题', 'Disable winter theme', '겨울 테마 끄기'],
});
export function tr(key) {
  const entry = COPY[key];
  return entry ? t(...entry) : key;
}
