/* Original pen lines and a single luminous trail over the site's birch canopy. */
export const flight = `
<svg class="pl-flight" viewBox="0 0 590 190" fill="none" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="pl-ink">
      <stop stop-color="currentColor" stop-opacity="0"/>
      <stop offset=".44" stop-color="currentColor" stop-opacity=".52"/>
      <stop offset="1" stop-color="currentColor"/>
    </linearGradient>
    <radialGradient id="pl-light">
      <stop stop-color="currentColor" stop-opacity=".52"/>
      <stop offset=".26" stop-color="currentColor" stop-opacity=".18"/>
      <stop offset="1" stop-color="currentColor" stop-opacity="0"/>
    </radialGradient>
    <path id="pl-wing" d="M1 -3 C7 -20 21 -37 32 -35 C44 -33 24 -10 1 -3Z"/>
    <g id="pl-pair" stroke="currentColor" stroke-width=".85" stroke-linejoin="round">
      <use href="#pl-wing" fill="currentColor" fill-opacity=".13"/>
      <path d="M2 -4 Q21 -28 34 -34 M10 -13 L15 -26 M17 -20 L30 -21 M23 -25 L27 -34" opacity=".7"/>
      <path d="M2 -3 Q27 -14 31 -7 Q35 3 2 -3Z" fill="currentColor" fill-opacity=".17"/>
    </g>
    <g id="pl-glint">
      <circle r="18" fill="url(#pl-light)"/>
      <path d="M0 -7Q.4 -.6 5 0Q.4 .6 0 7Q-.4 .6 -5 0Q-.4 -.6 0 -7" fill="currentColor"/>
    </g>
  </defs>
  <path stroke="url(#pl-ink)" stroke-width=".7" stroke-dasharray="2 5" stroke-linecap="round"
    d="M5 135C130 151 178 60 285 71C361 78 319 151 276 121C240 95 350 37 465 86"/>
  <path class="pl-trail" pathLength="1" stroke="url(#pl-ink)" stroke-width="1.1"
    d="M5 140C135 150 186 53 286 75C350 89 322 143 282 125C232 102 340 30 467 85"/>
  <g fill="currentColor">
    <circle cx="129" cy="128" r="1.3"/><circle cx="153" cy="103" r="1"/>
    <circle cx="208" cy="94" r="1.6"/><circle cx="238" cy="55" r="1.4"/>
    <circle cx="301" cy="145" r="1.4"/><circle cx="341" cy="113" r="1.2"/>
    <circle cx="359" cy="57" r="1.5"/><circle cx="421" cy="82" r="1.5"/>
    <circle cx="440" cy="48" r="1.4"/><circle cx="503" cy="112" r="1.6"/>
    <circle cx="536" cy="69" r="1.5"/><circle cx="553" cy="85" r="1"/>
  </g>
  <use href="#pl-glint" transform="translate(183 99) scale(.8)"/>
  <use href="#pl-glint" transform="translate(315 121) scale(.85)"/>
  <use href="#pl-glint" transform="translate(389 68)"/>
  <use href="#pl-glint" transform="translate(526 46) scale(.7)"/>
  <g class="pl-firefly">
    <g transform="translate(480 73) rotate(48)">
      <circle cy="16" r="69" fill="url(#pl-light)" opacity=".52"/>
      <circle cy="16" r="26" fill="url(#pl-light)"/>
      <use href="#pl-pair"/><use href="#pl-pair" transform="scale(-1 1)"/>
      <path d="M-2 -8Q-4 -15 -9 -16 M2 -8Q4 -15 9 -16 M-2 0L-9 3L-11 10 M2 0L9 3L11 10" stroke="currentColor"/>
      <ellipse rx="3" ry="8" cy="-2" stroke="currentColor" fill="var(--paper-0)"/>
      <path d="M-3 5 Q-5 20 0 21 Q5 20 3 5Z" fill="currentColor"/>
      <ellipse cy="16" rx="3.2" ry="5" fill="var(--text-1)"/>
    </g>
  </g>
</svg>`;
