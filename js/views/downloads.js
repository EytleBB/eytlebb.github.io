/* Downloads view (/downloads): clean rows with uniform site-icons, split tags, and explicit Download / Open Drive actions. */
import { DATA } from '../data/site-data.js';
import { renderBanner } from '../components/banner.js';
import { pick, t, tr } from '../core/i18n.js';
import { escapeHtml, icon } from '../core/dom.js';
import { observeReveals } from '../motion/reveal.js';

function resolveTags(item) {
  if (Array.isArray(item.tags) && item.tags.length) return item.tags;
  const raw = pick(item, 'meta') || item.meta || '';
  return raw
    .split(/\s*·\s*/)
    .map(part => part.replace(/^Updated:\s*/i, '').trim())
    .filter(Boolean);
}

function resolveIconName(item) {
  if (item.iconName) return item.iconName;
  const meta = `${item.meta || ''} ${item.url || ''}`.toLowerCase();
  if (meta.includes('windows')) return 'windows';
  if (meta.includes('android')) return 'android';
  if (meta.includes('quark') || meta.includes('pan.')) return 'cloud';
  return 'archive';
}

function isDriveLink(item) {
  return item.actionType === 'drive' || /pan\.quark\.cn|drive\.google\.com|pan\.baidu\.com/i.test(item.url || '');
}

function renderRow(item, animate) {
  const drive = isDriveLink(item);
  const actionType = drive ? 'drive' : 'download';
  const actionLabel = drive
    ? t('前往网盘', 'Open Drive', '드라이브 열기')
    : t('下载', 'Download', '다운로드');
  const actionIcon = drive ? 'arrow-up-right' : 'download';
  const tagsHtml = resolveTags(item)
    .map(tag => `<span class="tag">${escapeHtml(tag)}</span>`)
    .join('');
  const attrs = item.download ? ' download target="_blank" rel="noopener"' : ' target="_blank" rel="noopener"';
  const reveal = animate ? ' data-reveal' : '';

  return `
    <li>
      <a class="dl-row" href="${escapeHtml(item.url)}" data-action="${actionType}"${attrs}${reveal}>
        <span class="dl-icon-box" aria-hidden="true">${icon(resolveIconName(item))}</span>
        <span class="dl-info">
          <span class="dl-name">${escapeHtml(pick(item, 'name'))}</span>
          ${tagsHtml ? `<span class="dl-tags">${tagsHtml}</span>` : ''}
        </span>
        <span class="dl-cta">
          <span>${escapeHtml(actionLabel)}</span>
          ${icon(actionIcon)}
        </span>
      </a>
    </li>`;
}

export function renderDownloads(stage) {
  let stopReveals = null;

  function draw(animate = false) {
    stopReveals?.();
    const rows = DATA.downloads.map(item => renderRow(item, animate)).join('');
    stage.innerHTML = `
      ${renderBanner({
        title: tr('nav.downloads'),
        subtitle: t(
          '软件安装包和其他文件。',
          'Software downloads and other files.',
          '프로그램 설치 파일과 기타 파일입니다.'
        ),
      })}
      <div class="page-body collection-body">
        <div class="container">
          ${rows
            ? `<ul class="downloads-list">${rows}</ul>`
            : `<p class="placeholder-text">${escapeHtml(t('暂无下载', 'No downloads yet', '다운로드 없음'))}</p>`}
        </div>
      </div>`;
    stopReveals = animate ? observeReveals(stage) : null;
  }

  draw(true);

  return {
    updateLang() { draw(false); },
    destroy() { stopReveals?.(); },
  };
}
