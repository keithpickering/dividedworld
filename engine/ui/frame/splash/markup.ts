/**
 * The first-load splash's static markup: the plugin puts it in <body> before #root, as a sibling, so createRoot never clears it.
 * No style attribute, <style> or <script> here: the page's policy would block them, so the look is splash.css and the work is the
 * splash script. The progressbar has no value: it says the page is loading, never how far.
 *
 * It holds two layouts, and splash.css shows one: the centered meter, and the toolbar's, with the title bar above it (div.kb-splash-titlebar, then div.kb-splash-tb, shown under
 * html.kb-splash-board, docs/plans/2026-12-06-browser-toolbar-design.md, section 4), drawn in the real toolbar's place and size so
 * nothing moves at the hand-off. Its parts are spans, not buttons: nothing in it takes focus, and all of it but the meter is
 * `aria-hidden`. Its icons are copied from engine/ui/frame/Toolbar.tsx's ICON, and its zone globe is zone-globe.ts's, the toolbar's own (React cannot come into this file, which
 * the plugin reads without it), and the engine's globe from engine/ui/frame/Throbber.tsx; the instance's own strip is the plugin's.
 */
import { ZONE_GLOBE_INNER } from '../zone-globe.ts';

const svg = (children: string, cls = ''): string =>
  `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 16 16" aria-hidden="true" focusable="false">${children}</svg>`;

const ICON = {
  back: svg('<circle cx="8" cy="8" r="7.5" fill="#1b5e20"/><circle cx="8" cy="8" r="6.5" fill="#2f9e3a"/><path d="M2.91 6.92A5.2 5.2 0 0 1 7.28 2.85" fill="none" stroke="#7ed36f" stroke-width="1.4" stroke-linecap="round"/><path d="M3.5 8 8 3.8v2.7h4.5v3H8v2.7z" fill="#fff" stroke="#1b5e20" stroke-width=".6" stroke-linejoin="round"/>'),
  forward: svg('<circle cx="8" cy="8" r="7.5" fill="#1b5e20"/><circle cx="8" cy="8" r="6.5" fill="#2f9e3a"/><path d="M2.91 6.92A5.2 5.2 0 0 1 7.28 2.85" fill="none" stroke="#7ed36f" stroke-width="1.4" stroke-linecap="round"/><path d="M3.5 8 8 3.8v2.7h4.5v3H8v2.7z" transform="matrix(-1 0 0 1 16 0)" fill="#fff" stroke="#1b5e20" stroke-width=".6" stroke-linejoin="round"/>'),
  stop: svg('<path d="M5.2 1.5h5.6l3.7 3.7v5.6l-3.7 3.7H5.2l-3.7-3.7V5.2z" fill="#d23a2a" stroke="#7a1a10"/><path d="M2.6 5.6 5.6 2.6h4.6" fill="none" stroke="#f28a74"/><path d="m5.2 5.2 5.6 5.6m0-5.6-5.6 5.6" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'),
  refresh: svg('<path d="M2.5 1.5h7l3 3v10h-10z" fill="#fff" stroke="#555"/><path d="M9.5 1.5v3h3" fill="#ddd" stroke="#555"/><path d="M5.2 8.8A2.3 2.3 0 0 1 8.82 6.92" fill="none" stroke="#2f9e3a" stroke-width="1.3"/><path d="M9.74 5.61L10.38 8.01L7.9 8.23z" fill="#2f9e3a"/><path d="M9.8 8.8A2.3 2.3 0 0 1 6.18 10.68" fill="none" stroke="#2a7ad2" stroke-width="1.3"/><path d="M5.26 11.99L4.62 9.59L7.1 9.37z" fill="#2a7ad2"/>'),
  full: svg('<rect x="4.5" y="4.5" width="7" height="7" fill="#cfe6ff" stroke="#2a5a92"/><path d="M1.5 5v-3.5H5M11 1.5h3.5V5M14.5 11v3.5H11M5 14.5H1.5V11" fill="none" stroke="#2a5a92" stroke-width="1.6"/>'),
  home: svg('<path d="M10.5 1.5h2v5h-2z" fill="#c8452f" stroke="#7a1a10" stroke-width=".8"/><path d="M3.5 14.5V8.2L8 3.7l4.5 4.5v6.3z" fill="#f4e7b8" stroke="#7a5a10"/><path d="M6.5 10.5h3v4h-3z" fill="#7a5a10"/><path d="M.6 8.7 8 1.3l7.4 7.4h-2.6L8 3.9 3.2 8.7z" fill="#c8452f" stroke="#7a1a10" stroke-linejoin="round"/><path d="M2.4 7.6 8 2.2" stroke="#f28a74" stroke-width=".9" stroke-linecap="round"/>'),
  search: svg('<path d="m10.2 10.2 4.3 4.3" stroke="#7a5a10" stroke-width="3" stroke-linecap="round"/><path d="m10.6 10.6 3.4 3.4" stroke="#e8b23a" stroke-width="1.2" stroke-linecap="round"/><circle cx="6.5" cy="6.5" r="5" fill="#cfe6ff" stroke="#555" stroke-width="1.6"/><path d="M3.8 6.6a2.8 2.8 0 0 1 2.7-2.8" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>'),
  page: svg('<path d="M3 1.5h7l3 3v10H3z" fill="#fff" stroke="#555"/><path d="M10 1.5v3h3" fill="#ddd" stroke="#555"/><path d="M5 7h6M5 9h6M5 11h4" stroke="#2a5a92"/>'),
  go: svg('<rect x="1" y="1" width="14" height="14" rx="2" fill="#1b5e20"/><rect x="2" y="2" width="12" height="12" rx="1.5" fill="#2f9e3a"/><path d="M3 6V4a1 1 0 0 1 1-1h7" fill="none" stroke="#7ed36f" stroke-width="1.2" stroke-linecap="round"/><path d="M3.5 8 8 3.8v2.7h4.5v3H8v2.7z" transform="matrix(-1 0 0 1 16 0)" fill="#fff" stroke="#1b5e20" stroke-width=".6" stroke-linejoin="round"/>'),
  zone: svg(ZONE_GLOBE_INNER),
};

/* The Address's ▼, drawn as AddressField's DROP is, so it is the same size on every device. */
const DROP = '<svg class="kb-splash-tb-drop-arrow" viewBox="0 0 7 4" aria-hidden="true" focusable="false"><path d="M0 0h7L3.5 4z" fill="currentColor"/></svg>';

/** The engine's own throbber (Throbber.tsx's globe), its ring turned by splash.css as the toolbar's turns while busy: drawn only where the instance has no strip. */
const GLOBE =
  '<svg class="kb-splash-globe" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<circle cx="12" cy="12" r="7" fill="#1f5fae"/>' +
  '<ellipse cx="12" cy="12" rx="3.2" ry="7" fill="none" stroke="#8fd0ff" stroke-width="1.2"/>' +
  '<path d="M5 12h14M6.2 8.5h11.6M6.2 15.5h11.6" stroke="#8fd0ff" stroke-width="1"/>' +
  '<g class="kb-splash-globe-ring"><ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="#ffcc33" stroke-width="1.6" transform="rotate(-25 12 12)"/>' +
  '<circle cx="2.6" cy="15.5" r="1.6" fill="#fff"/></g></svg>';

/* The title bar's caption glyphs, TitleBar.tsx's own paths in black (currentColor). */
const CAPTION = {
  minimize: svg('<path d="M4 11h6v2H4z" fill="currentColor"/>'),
  maximize: svg('<path d="M3 2h10v10H3zm1 2v7h8V4z" fill="currentColor" fill-rule="evenodd"/>'),
  close: svg('<path d="M3 3h2l3 3 3-3h2v1l-3 3 3 3v1h-2L8 8l-3 3H3v-1l3-3-3-3z" fill="currentColor"/>'),
};
const caption = (glyph: string, extra = ''): string => `<span class="kb-splash-titlebar-btn${extra}" aria-hidden="true">${glyph}</span>`;

const btn = (icon: string, extra = '', label = ''): string =>
  `<span class="kb-splash-tb-btn${extra}" aria-hidden="true">${icon}${label ? `<span class="kb-splash-tb-label">${label}</span>` : ''}</span>`;

/**
 * The splash's markup. `globe` draws the engine's own throbber in the corner; an instance with a strip passes false, and the
 * stylesheet steps through its frames.
 */
export function splashHtml(globe: boolean): string {
  return `<div id="kb-splash" class="kb-splash">
  <p id="kb-splash-text" class="kb-splash-text"></p>
  <span class="kb-splash-meter" role="progressbar" aria-label="Loading the page"><span class="kb-splash-fill"></span></span>
  <div class="kb-splash-window" aria-hidden="true"></div>
  <div class="kb-splash-wsb" aria-hidden="true"><span class="kb-splash-wsb-arrow kb-splash-wsb-up"></span><span class="kb-splash-wsb-track"></span><span class="kb-splash-wsb-arrow kb-splash-wsb-down"></span></div>
  <div class="kb-splash-titlebar" aria-hidden="true">
    <img id="kb-splash-titlebar-icon" class="kb-splash-titlebar-icon" alt="" width="16" height="16" hidden>
    <span id="kb-splash-titlebar-title" class="kb-splash-titlebar-title"></span>
    <span class="kb-splash-titlebar-buttons">${caption(CAPTION.minimize, ' kb-splash-titlebar-off')}${caption(CAPTION.maximize, ' kb-splash-titlebar-fs')}${caption(CAPTION.close)}</span>
  </div>
  <div class="kb-splash-tb">
    <span class="kb-splash-tb-grip kb-splash-tb-hide-sm" aria-hidden="true"></span>
    ${btn(ICON.back, '', 'Back')}
    ${btn(ICON.forward, ' kb-splash-tb-hide-sm')}
    ${btn(ICON.stop, ' kb-splash-tb-hide-md')}
    ${btn(ICON.refresh, ' kb-splash-tb-hide-sm')}
    ${btn(ICON.home, ' kb-splash-tb-hide-sm')}
    ${btn(ICON.full, ' kb-splash-tb-fs')}
    ${btn(ICON.search, ' kb-splash-tb-hide-md', 'Search')}
    <span class="kb-splash-tb-sep kb-splash-tb-hide-sm" aria-hidden="true"></span>
    <span class="kb-splash-tb-addr-label kb-splash-tb-hide-md" aria-hidden="true">Address</span>
    <span class="kb-splash-tb-addr kb-splash-tb-well" aria-hidden="true">${ICON.page}<span id="kb-splash-tb-addr" class="kb-splash-tb-addr-text"></span><span class="kb-splash-tb-drop">${DROP}</span></span>
    ${btn(ICON.go, ' kb-splash-tb-hide-sm kb-splash-tb-go', 'Go')}
    <span class="kb-splash-tb-sep kb-splash-tb-hide-sm" aria-hidden="true"></span>
    <span class="kb-splash-tb-status kb-splash-tb-well"><span class="kb-splash-tb-status-text" aria-hidden="true">Opening page …</span><span class="kb-splash-tb-meter" role="progressbar" aria-label="Loading the page"><span class="kb-splash-fill"></span></span></span>
    <span class="kb-splash-tb-zone kb-splash-tb-well" aria-hidden="true">${ICON.zone}<span id="kb-splash-tb-zone-text">Internet zone</span></span>
    <span class="kb-splash-throbber" aria-hidden="true"><span class="kb-splash-throbber-strip"></span>${globe ? GLOBE : ''}</span>
  </div>
</div>
<noscript><p class="kb-splash-noscript">This site needs JavaScript to run.</p></noscript>`;
}

/** The markup with the engine's own throbber, which is what an instance with no strip gets. */
export const SPLASH_HTML = splashHtml(true);
