/**
 * The zone pane's Earth: the one drawing the loaded toolbar (Toolbar.tsx's ZoneGlobe) and the first-load splash's toolbar layout
 * (splash/markup.ts, which React cannot come into) both draw. It is the inside of a 16-unit `<svg>`, as a string, so swapping the
 * drawing is a change to this file alone. Original work by the owner (drawn in Inkscape), with the editor's metadata stripped.
 *
 * Its blues and greens are the drawing's own gradients, so they are literals and not toolbar tokens; the outline is the black
 * token with a hex fallback, which markup.test.ts keeps equal to the token's value in tokens.css. Its ids carry a `kb-zg-` prefix so
 * they cannot meet another drawing's in the page, and the splash and the toolbar may be in the page together at the hand-off.
 */
export const ZONE_GLOBE_INNER =
  '<defs>' +
  '<linearGradient id="kb-zg-sea"><stop offset="0" stop-color="#16ecff"/><stop offset="1" stop-color="#001d96"/></linearGradient>' +
  '<linearGradient id="kb-zg-land"><stop offset="0" stop-color="#98ff99"/><stop offset="1" stop-color="#378255"/></linearGradient>' +
  '<radialGradient id="kb-zg-sea-fill" href="#kb-zg-sea" cx="5.6683192" cy="4.4870524" fx="5.6683192" fy="4.4870524" r="8.4338841" gradientUnits="userSpaceOnUse" gradientTransform="matrix(0.94590645,0,0,0.95062049,0.45121032,0.40148717)"/>' +
  '<radialGradient id="kb-zg-land-fill" href="#kb-zg-land" cx="8.0142918" cy="7.8953972" fx="8.0142918" fy="7.8953972" r="7.5047121" gradientTransform="matrix(1,0,0,0.98962742,0,0.08189565)" gradientUnits="userSpaceOnUse"/>' +
  '<mask id="kb-zg-clip" maskUnits="userSpaceOnUse"><ellipse cx="8.0142918" cy="8.0106411" rx="7.5047121" ry="7.5421128" fill="#fff"/></mask>' +
  '</defs>' +
  '<ellipse cx="8.0142918" cy="8.0106411" rx="7.5047121" ry="7.5421128" fill="url(#kb-zg-sea-fill)" stroke="var(--kb-tb-black, #000)" stroke-width="0.94826"/>' +
  '<path fill="url(#kb-zg-land-fill)" mask="url(#kb-zg-clip)" transform="matrix(0.93117655,0,0,0.93117655,0.55157122,0.54338849)" ' +
  'd="m 12.367188,-0.38671875 c -1.935345,-3.7704e-4 -4.4510358,0.90413301 -4.4506045,2.76716035 6.893e-4,1.8622645 2.5160525,3.9773573 4.4506045,3.9769803 1.934552,3.765e-4 3.503217,-1.5088295 3.503906,-3.3710938 4.31e-4,-1.863027 -1.568562,-3.37342347 -3.503906,-3.37304685 z M 1.9246708,5.9561298 C 0.23111335,5.9563886 -0.06243671,8.1614269 -0.0625,9.9238281 -0.06243655,11.686229 2.067707,14.724361 3.7612644,14.72462 5.4555845,14.725484 6.0722023,11.687023 6.0722656,9.9238281 6.0722025,8.1606329 3.618991,5.9552658 1.9246708,5.9561298 Z M 12.853516,9.5 c -1.528182,4.24e-5 -1.025201,1.548953 -3.2787948,3.610712 -2.8974673,2.838815 1.7498868,2.211512 3.2787948,2.211554 1.528908,-4.2e-5 2.76815,-1.304002 2.767578,-2.91211 C 15.62064,10.802811 14.381698,9.5000424 12.853516,9.5 Z"/>';
