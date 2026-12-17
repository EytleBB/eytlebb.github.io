/* Lightweight, fail-silent page visit beacon for the self-hosted site API. */
let lastReported = '';
let lastReportedAt = 0;

export function reportVisit(rawPath) {
  if (typeof window === 'undefined' || !/^https?:$/.test(location.protocol)) return;
  const path = typeof rawPath === 'string' && rawPath.startsWith('/') ? rawPath.slice(0, 160) : '/';
  const now = Date.now();
  if (path === lastReported && now - lastReportedAt < 1500) return;
  lastReported = path;
  lastReportedAt = now;
  try {
    fetch('/api/museum/v1/visit', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }).catch(() => {});
  } catch { /* Static-only previews ignore visit beacons */ }
}

if (typeof document !== 'undefined') {
  const auto = document.querySelector('script[type="module"][src*="lib/visit.js"][data-auto-visit]');
  if (auto) reportVisit(location.pathname);
}
