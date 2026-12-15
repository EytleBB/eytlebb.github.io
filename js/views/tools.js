/* Tools view (/tools): large dual tiles with enlarged pixelated Eye of Ender, platform tags, and Open action. */
import { DATA } from '../data/site-data.js';
import { renderBanner } from '../components/banner.js';
import { pick, t, tr } from '../core/i18n.js';
import { escapeHtml, icon } from '../core/dom.js';
import { observeReveals } from '../motion/reveal.js';

function displayDestination(url, isExternal) {
  if (!isExternal) return url;
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function renderTile(tool, animate) {
  const isExternal = tool.external !== false;
  const name = escapeHtml(pick(tool, 'name'));
  const url = escapeHtml(tool.url);
  const host = escapeHtml(displayDestination(tool.url, isExternal));
  const openLabel = escapeHtml(t('打开', 'Open', '열기'));
  const tags = Array.isArray(tool.tags) ? tool.tags : [];
  const tagsHtml = tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
  const attrs = isExternal ? ' target="_blank" rel="noopener"' : '';
  const iconCls = tool.pixelated ? 'tool-ico is-pixelated' : 'tool-ico';
  const reveal = animate ? ' data-reveal' : '';

  return `
    <a class="tool-tile" href="${url}" data-internal="${isExternal ? 'false' : 'true'}"${attrs}${reveal}>
      <div class="tool-head">
        <span class="tool-thumb">
          ${tool.icon ? `<img class="${iconCls}" src="${escapeHtml(tool.icon)}" alt="" />` : ''}
        </span>
        ${tagsHtml ? `<div class="tool-tags">${tagsHtml}</div>` : ''}
      </div>
      <div class="tool-main">
        <h2 class="tool-name">${name}</h2>
      </div>
      <div class="tool-foot">
        <span class="tool-host">${host}</span>
        <span class="tool-open">
          <span>${openLabel}</span>
          ${icon(isExternal ? 'arrow-up-right' : 'arrow-right')}
        </span>
      </div>
    </a>`;
}

export function renderTools(stage) {
  let stopReveals = null;

  function draw(animate = false) {
    stopReveals?.();
    const tiles = DATA.tools.map(tool => renderTile(tool, animate)).join('');
    stage.innerHTML = `
      ${renderBanner({
        title: tr('nav.tools'),
        subtitle: t('体验在线工具。', 'Try out the online tools.', '온라인 도구를 이용해 보세요.'),
      })}
      <div class="page-body collection-body">
        <div class="container">
          ${tiles
            ? `<div class="tools-grid">${tiles}</div>`
            : `<p class="placeholder-text">${escapeHtml(t('暂无工具', 'No tools yet', '도구 없음'))}</p>`}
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
