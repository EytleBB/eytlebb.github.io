/* Quiet SVG state changes, progressively enhanced with Morphicons 1.7.1.
   Paths are site-owned, on a shared 24 × 24 grid; no icon-font dependency. */
(() => {
  const paths = Object.freeze({
    sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.93 4.93l1.42 1.42 M17.65 17.65l1.42 1.42 M4.93 19.07l1.42-1.42 M17.65 6.35l1.42-1.42',
    moon: 'M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z',
    snowflake: 'M12 3v18 M4.2 7.5l15.6 9 M19.8 7.5l-15.6 9 M9.8 5 12 6.3 14.2 5 M9.8 19 12 17.7 14.2 19 M17 6.6 16.9 9.2 19.2 10.4 M4.8 13.6 7.1 14.8 7 17.4 M19.2 13.6 16.9 14.8 17 17.4 M4.8 10.4 7.1 9.2 7 6.6',
    globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20Z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z',
    'chevron-left': 'M15 6l-6 6 6 6',
    'chevron-right': 'M9 6l6 6-6 6',
    'chevron-down': 'M6 9l6 6 6-6',
    'arrow-left': 'M20 12H4 M10 6l-6 6 6 6',
    'arrow-right': 'M4 12h16 M14 6l6 6-6 6',
    'arrow-down': 'M12 4v16 M6 14l6 6 6-6',
    'arrow-up-right': 'M6 18 18 6 M6 6h12v12',
    external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6 M15 3h6v6 M10 14 21 3',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
    plane: 'm22 2-7 20-4-8-8-4Z M22 2 11 14',
    calendar: 'M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1Z M7 3v4m10-4v4M3 10h18M7 14h1m3 0h1m3 0h1M7 17h1m3 0h1',
    expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
    check: 'M5 12l4 4L19 6',
    retry: 'M20 7v5h-5 M20 12a8 8 0 1 0-2 5',
    close: 'M6 6l12 12 M6 18 18 6',
    windows: 'M3 5.5 11 4.4V11.5H3V5.5Z M12.5 4.2 21 3V11.5H12.5V4.2Z M3 12.5H11V19.6L3 18.5V12.5Z M12.5 12.5H21V21L12.5 19.8V12.5Z',
    android: 'M7 10v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-7H7Z M7 10a5 5 0 0 1 10 0 M9 4l1.2 2 M15 4l-1.2 2 M4 11v4 M20 11v4 M10 18v3 M14 18v3',
    archive: 'M3 7h18v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Z M2 4h20v3H2V4Z M10 12h4',
    cloud: 'M7 18h10a4 4 0 0 0 .9-7.9A5.5 5.5 0 0 0 7.2 8.7 3.8 3.8 0 0 0 7 18Z',
  });
  const instances = new Map();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Critically damped: a soft landing without a playful bounce.
  const spring = { stiffness: 300, damping: 35 };
  let createMorph;

  function markup(name, className = '', hover = '') {
    if (!paths[name]) return '';
    return `<svg class="site-icon ${className}" data-icon="${name}"${paths[hover] ? ` data-icon-rest="${name}" data-icon-hover="${hover}"` : ''} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${paths[name]}"></path></svg>`;
  }

  function set(svg, name, animate = true) {
    const target = paths[name];
    const path = svg?.querySelector('path');
    if (!target || !path || !svg.isConnected) return;
    let state = instances.get(svg);
    if (!state) {
      state = { path, target: path.getAttribute('d'), driver: null };
      instances.set(svg, state);
    }
    if (!state.driver && createMorph) {
      state.driver = createMorph(path, state.target, { reducedMotion: 'user' });
    }
    state.target = target;
    svg.dataset.icon = name;
    if (!state.driver) path.setAttribute('d', target);
    else if (animate && !document.hidden && !reducedMotion.matches) state.driver.morphTo(target, spring);
    else state.driver.set(target);
  }

  function settle() {
    for (const state of instances.values()) state.driver?.set(state.target);
  }

  function prune() {
    for (const [svg, state] of instances) {
      if (svg.isConnected) continue;
      state.driver?.destroy();
      instances.delete(svg);
    }
  }

  // Hover and keyboard focus share the same short directional cue.
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  function interaction(event) {
    const control = event.target.closest?.('button, a');
    if (!control || control.contains(event.relatedTarget)) return;
    const svg = control.querySelector('[data-icon-hover]');
    if (!svg) return;
    const focused = event.type === 'focusin' || (event.type !== 'focusout' && control.contains(document.activeElement));
    const hovered = finePointer.matches && (event.type === 'pointerover' || (event.type !== 'pointerout' && control.matches(':hover')));
    set(svg, focused || hovered ? svg.dataset.iconHover : svg.dataset.iconRest);
  }
  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) {
    document.addEventListener(event, interaction);
  }
  new MutationObserver(records => {
    if (records.some(record => record.removedNodes.length)) prune();
  }).observe(document.body, { childList: true, subtree: true });
  reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) settle(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });
  window.addEventListener('pagehide', settle);

  window.EytleIcons = Object.freeze({ markup, set });
  import('./vendor/morphicons-1.7.1/dom.js').then(module => {
    createMorph = module.createMorph;
    // Upgrade at the current endpoint, never replay an earlier click on load.
    prune();
    for (const state of instances.values()) {
      state.driver = createMorph(state.path, state.target, { reducedMotion: 'user' });
    }
  }).catch(() => {
    // Static SVGs and all controls remain usable if the enhancement cannot load.
  });
})();
