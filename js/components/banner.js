/* Sub-page forest banner shared by non-home views. */
import { escapeHtml } from '../core/dom.js';

export function renderBanner({ title, subtitle = '', actionHtml = '' }) {
  return `
    <header class="page-banner">
      <div class="container">
        <div class="page-banner-copy">
          <h1 data-banner-title>${escapeHtml(title)}</h1>
          ${subtitle ? `<p class="page-banner-sub">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        ${actionHtml ? `<div class="page-banner-actions">${actionHtml}</div>` : ''}
      </div>
    </header>`;
}
