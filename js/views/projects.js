/* Projects view (/projects): minimalist collapsible accordion groups.
   Matches the live structure (all collapsed by default, single-open accordion,
   clean sub-project rows with name + GitHub external link icon only). */
import { DATA } from '../data/site-data.js';
import { renderBanner } from '../components/banner.js';
import { pick, t, tr } from '../core/i18n.js';
import { escapeHtml, icon } from '../core/dom.js';
import { observeReveals } from '../motion/reveal.js';

function renderGroup(proj, openId, animate) {
  const hasSub = Array.isArray(proj.sub) && proj.sub.length > 0;
  const isOpen = hasSub && openId === proj.id;
  const title = escapeHtml(pick(proj, 'name'));
  const countText = escapeHtml(`${proj.sub?.length || 0} ${t('子项目', 'sub', '하위')}`);
  const revealAttr = animate ? ' data-reveal' : '';

  if (!hasSub) {
    return `
      <div class="project-group" data-proj-group="${escapeHtml(proj.id)}"${revealAttr}>
        <a class="project-trigger" href="${escapeHtml(proj.github)}" target="_blank" rel="noopener">
          <span class="project-name">${title}</span>
          <span class="project-meta">${icon('arrow-up-right', 'project-ext')}</span>
        </a>
      </div>`;
  }

  const subId = `proj-sub-${proj.id}`;
  const subRows = proj.sub.map(sub => `
    <li>
      <a class="project-sub-row" href="${escapeHtml(sub.github)}" target="_blank" rel="noopener">
        <span class="project-sub-label">${escapeHtml(pick(sub, 'name'))}</span>
        ${icon('arrow-up-right', 'project-ext')}
      </a>
    </li>`).join('');

  return `
    <div class="project-group${isOpen ? ' is-open' : ''}" data-proj-group="${escapeHtml(proj.id)}"${revealAttr}>
      <button
        type="button"
        class="project-trigger"
        data-proj-toggle="${escapeHtml(proj.id)}"
        aria-expanded="${isOpen ? 'true' : 'false'}"
        aria-controls="${escapeHtml(subId)}"
      >
        <span class="project-name">${title}</span>
        <span class="project-meta">
          <span class="project-count">${countText}</span>
          ${icon('chevron-right', 'project-chev')}
        </span>
      </button>
      <div class="project-sub-wrap" id="${escapeHtml(subId)}" aria-hidden="${isOpen ? 'false' : 'true'}"${isOpen ? '' : ' inert'}>
        <div class="project-sub-clip">
          <div class="project-sub">
            <div class="project-sub-eyebrow">${title} · ${escapeHtml(t('子项目', 'Sub-projects', '하위 프로젝트'))}</div>
            <ul class="project-sub-list">${subRows}</ul>
          </div>
        </div>
      </div>
    </div>`;
}

export function renderProjects(stage, navData = null) {
  let openId = navData?.project && DATA.projects.some(p => p.id === navData.project && p.sub?.length)
    ? navData.project
    : null;
  let stopReveals = null;

  function syncOpen() {
    stage.querySelectorAll('.project-group[data-proj-group]').forEach(group => {
      const id = group.dataset.projGroup;
      const open = id === openId;
      group.classList.toggle('is-open', open);
      const btn = group.querySelector('[data-proj-toggle]');
      const wrap = group.querySelector('.project-sub-wrap');
      if (btn) btn.setAttribute('aria-expanded', String(open));
      if (wrap) {
        wrap.setAttribute('aria-hidden', String(!open));
        wrap.inert = !open;
      }
    });
  }

  function onClick(event) {
    const btn = event.target.closest?.('[data-proj-toggle]');
    if (!btn || !stage.contains(btn)) return;
    const id = btn.dataset.projToggle;
    openId = openId === id ? null : id;
    syncOpen();
  }

  function draw(animate = false) {
    stopReveals?.();
    const groupsHtml = DATA.projects.map(proj => renderGroup(proj, openId, animate)).join('');
    stage.innerHTML = `
      ${renderBanner({
        title: tr('nav.projects'),
        subtitle: t(
          '查看项目及 GitHub 源码。',
          'View projects and their source code on GitHub.',
          '프로젝트와 GitHub 소스 코드를 확인할 수 있습니다.'
        ),
      })}
      <div class="page-body projects-body">
        <div class="container">
          <div class="projects-list">
            ${groupsHtml || `<p class="placeholder-text">${escapeHtml(t('暂无项目', 'No projects yet', '프로젝트 없음'))}</p>`}
          </div>
        </div>
      </div>`;
    stopReveals = animate ? observeReveals(stage) : null;
  }

  stage.addEventListener('click', onClick);
  draw(true);

  return {
    updateLang() { draw(false); },
    destroy() {
      stopReveals?.();
      stage.removeEventListener('click', onClick);
    },
  };
}
