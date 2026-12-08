/*
 * Record, written 2026-12-06. A mock, injected into the running app (never built into engine/): an IE4/5-manner
 * grayscale icon set for the browser toolbar, and the toolbar kept in classic gray in every theme. It swaps the
 * <svg> of each toolbar icon and adds one stylesheet that sets the toolbar's own copies of the colors. Pasted in a
 * console or injected by shots.cjs. window.__ie exposes the icon markup, so the sheet shot can draw them too.
 *
 * Each icon is drawn on the toolbar's 16-unit grid, outlines on half-units so a 1px line lands on one pixel row at
 * 1x. Five classes carry the shading: .fo (fill + outline), .o (outline), .h (light edge, top left), .s (dark edge,
 * bottom right), .k (solid detail), .w (white solid). Their colors are the --ie-* variables, set at rest and again
 * (darker, full contrast) for a hovered or focused button.
 */
(() => {
  const old = document.getElementById('ie-mock-style');
  if (old) old.remove();

  const ICONS = {
    back: '<path class="fo" d="M1.5 8.5 8.5 1.5v4h6v6h-6v4z"/><path class="h" d="M8.5 2.9 3 8.5M8.5 5.5H14"/><path class="s" d="M14.5 6v5.5M14 11.5H9M9 12v2.4"/>',
    forward: '<g transform="translate(16 0) scale(-1 1)"><path class="fo" d="M1.5 8.5 8.5 1.5v4h6v6h-6v4z"/><path class="h" d="M8.5 2.9 3 8.5M8.5 5.5H14"/><path class="s" d="M14.5 6v5.5M14 11.5H9M9 12v2.4"/></g>',
    stop: '<circle class="fo" cx="8" cy="8" r="6.5"/><path class="h" d="M3 10.2A5.4 5.4 0 0 1 10 3"/><path class="s" d="M13 5.8A5.4 5.4 0 0 1 6 13"/><path class="kk" d="m5.4 5.4 5.2 5.2m0-5.2-5.2 5.2"/>',
    refresh: '<path class="fo" d="M2.5 1.5h7l3 3v10h-10z"/><path class="h" d="M3.5 13.5v-11h5.5"/><path class="s" d="M12.5 5v9M3 14h9.5"/><path class="kk" d="M5.3 9.6a2.9 2.9 0 0 1 5.4-1.4M10.7 10.4a2.9 2.9 0 0 1-5.4 1.4"/><path class="k" d="m11.4 5.8.1 3.6-3.2-.9zM4.6 13.9l-.1-3.6 3.2.9z"/>',
    home: '<path class="fo" d="M1.5 8 8 1.5 14.5 8z"/><path class="fo" d="M3.5 7.5h9v7h-9z"/><path class="k" d="M6.5 10.5h3v4h-3z"/><path class="h" d="M3.5 14V8M8 2.4 2.9 7.5"/><path class="s" d="M12 8v6M14 7.6 8.8 2.4"/><path class="k" d="M10.5 2.5h2v3l-2-2z"/>',
    full: '<path class="fo" d="M4.5 4.5h7v7h-7z"/><path class="k" d="M5 5h6v2H5z"/><path class="h" d="M5 8v3M5.5 8h5"/><path class="kk" d="M1.5 5.5v-4h4M10.5 1.5h4v4M14.5 10.5v4h-4M5.5 14.5h-4v-4"/>',
    search: '<path class="kk3" d="m10 10 4.5 4.5"/><circle class="fo" cx="6.5" cy="6.5" r="4.5"/><path class="h" d="M3.4 7.2a3.4 3.4 0 0 1 3-3.7"/><path class="s" d="M9.5 6.2a3.4 3.4 0 0 1-3.3 3.3"/>',
    page: '<path class="fo" d="M3.5 1.5h6l3 3v10h-9z"/><path class="fo" d="M9.5 1.5v3h3"/><path class="h" d="M4.5 13.5v-11"/><path class="s" d="M12.5 5v9M4 14h8.5"/><path class="k" d="M5.5 7h5v1h-5zM5.5 9h5v1h-5zM5.5 11h3v1h-3z"/>',
    go: '<path class="fo" d="M1.5 1.5h13v13h-13z"/><path class="h" d="M2.5 14V2.5H14"/><path class="s" d="M14.5 2.5v12H2"/><path class="k" d="M3.5 6.5h5v-2.2L12.5 8 8.5 11.7V9.5h-5z"/>',
    done: '<path class="fo" d="M3.5 1.5h6l3 3v10h-9z"/><path class="fo" d="M9.5 1.5v3h3"/><path class="h" d="M4.5 13.5v-11"/><path class="s" d="M12.5 5v9M4 14h8.5"/><path class="kk" d="m5.4 9.4 2 2 3.4-4.4"/>',
    globe: '<circle class="fo" cx="8" cy="8" r="6.5"/><path class="k" d="M3.6 5.2 5 3.7h2.2v1.6L6 6.4v.9H4.9zM4.9 9h1.8l1 1-.8 2.1-.9 1-1-2.1zM10 4.3h1.6l1.1 1.8-.9 1v1.8l-1.1 1.6-.8.6V9.2l-.7-1.6.8-1z"/><path class="h" d="M2.6 9.6A5.6 5.6 0 0 1 9 2.6"/><path class="s" d="M13.4 6.4A5.6 5.6 0 0 1 7 13.4"/>',
  };
  const mk = (n) => `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" data-ie="${n}">${ICONS[n]}</svg>`;

  const css = `
.kb-tb {
  /* The toolbar kept classic gray in every theme: face, bevels, wells and meter, as the Windows 98 chrome had them. Set on the bar itself, so the page below keeps its own theme. */
  --kb-meter-face: #d4d0c8; --kb-meter-lo: #808080; --kb-meter-hi: #fff; --kb-meter-dark: #404040; --kb-meter-fill: #0a246a;
  --kb-bg: #fff; --kb-fg: #000;
}
.kb-tb svg[data-ie], .ie-sheet svg[data-ie] {
  --ie-o: #747474; --ie-f: #bdbdbd; --ie-h: #f6f6f6; --ie-s: #8e8e8e; --ie-k: #686868;
  filter: none; shape-rendering: geometricPrecision;
}
.kb-tb-btn:hover svg[data-ie], .kb-tb-btn:focus-visible svg[data-ie], .ie-hot svg[data-ie] {
  --ie-o: #000; --ie-f: #a4a4a4; --ie-h: #fff; --ie-s: #3c3c3c; --ie-k: #000; filter: none;
}
.kb-tb-addr svg[data-ie], .kb-tb-status-text svg[data-ie], .kb-tb-zone svg[data-ie] { --ie-o: #1a1a1a; --ie-f: #b0b0b0; --ie-h: #fff; --ie-s: #505050; --ie-k: #1a1a1a; }
svg[data-ie] .fo { fill: var(--ie-f); stroke: var(--ie-o); stroke-linejoin: miter; }
svg[data-ie] .o  { fill: none; stroke: var(--ie-o); }
svg[data-ie] .h  { fill: none; stroke: var(--ie-h); }
svg[data-ie] .s  { fill: none; stroke: var(--ie-s); }
svg[data-ie] .k  { fill: var(--ie-k); stroke: none; }
svg[data-ie] .kk { fill: none; stroke: var(--ie-k); stroke-width: 1.8; stroke-linecap: square; }
svg[data-ie] .kk3 { fill: none; stroke: var(--ie-k); stroke-width: 2.6; stroke-linecap: butt; }
`;
  const style = document.createElement('style');
  style.id = 'ie-mock-style';
  style.textContent = css;
  document.head.append(style);

  const SELECT = [
    ['.kb-tb-btn[aria-label="Back"] svg', 'back'], ['.kb-tb-btn[aria-label="Forward"] svg', 'forward'],
    ['.kb-tb-btn[aria-label="Stop"] svg', 'stop'], ['.kb-tb-btn[aria-label="Refresh"] svg', 'refresh'],
    ['.kb-tb-btn[aria-label="Home"] svg', 'home'], ['.kb-tb-btn[aria-label$="Full Screen"] svg', 'full'],
    ['.kb-tb-btn[aria-label="Search"] svg', 'search'], ['.kb-tb-addr > svg', 'page'],
    ['.kb-tb-btn[aria-label="Go"] svg', 'go'], ['.kb-tb-status-text svg', 'done'],
  ];
  const swap = () => {
    const zone = window.__ieZone ?? 'gray';
    for (const [sel, name] of SELECT) for (const el of document.querySelectorAll(`.kb-tb ${sel}`)) {
      if (el.dataset.ie === name) continue;
      el.outerHTML = mk(name);
    }
    for (const el of document.querySelectorAll('.kb-tb-zone svg')) {
      if (zone === 'color') continue;
      if (el.dataset.ie !== 'globe') el.outerHTML = mk('globe');
    }
  };
  swap();
  const bar = document.querySelector('.kb-tb');
  if (bar) new MutationObserver(swap).observe(bar, { childList: true, subtree: true });
  window.__ie = { ICONS, mk };
})();
