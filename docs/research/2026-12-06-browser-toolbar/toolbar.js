/*
 * Record, written 2026-12-06. A mock of a browser toolbar fixed to the top of the board pages, for the owner to
 * react to: not code to copy. Paste it into the console on a running board page (npm run dev:web; add
 * ?latency=600 to the address to watch a page open), or let shots.cjs inject it. It moves nothing in the app:
 * it hides the banner's address and meter (engine/ui/frame/Loading.tsx) and mirrors them, reading the real
 * meter's aria-valuenow and the real address line, so what it shows is what the app's own load says.
 *
 * The look is a 2003 browser's classic toolbar: one gray strip of flat buttons whose icons are gray until
 * pointed at, an Address well with a Go button, a status pane, the progress well and a zone pane, and a
 * throbber in the corner that turns while a page opens. Every control is a real button or field.
 */
(() => {
  document.getElementById('kb-mock-toolbar')?.remove();
  document.getElementById('kb-mock-toolbar-css')?.remove();

  const css = document.createElement('style');
  css.id = 'kb-mock-toolbar-css';
  css.textContent = `
  :root { --tb-h: 30px; }
  body { padding-top: var(--tb-h); }
  .kb-banner-side > .kb-address { display: none !important; }
  /* Anything the page pins to its own top (a sticky bar) stands under the toolbar. */
  .kb-tb {
    position: fixed; inset: 0 0 auto 0; z-index: 40; height: var(--tb-h); box-sizing: border-box;
    display: flex; align-items: center; gap: 2px; padding: 0 3px;
    background: var(--kb-meter-face);
    border-bottom: 1px solid var(--kb-meter-lo); box-shadow: inset 0 1px 0 var(--kb-meter-hi), 0 1px 0 var(--kb-meter-hi);
    font: 11px/1 Tahoma, Verdana, "DejaVu Sans", sans-serif; color: var(--kb-fg);
  }
  .kb-tb * { box-sizing: border-box; }
  /* The grip, the ridge a 2003 toolbar band was dragged by. */
  .kb-tb-grip { flex: none; width: 3px; height: 20px; margin: 0 3px 0 1px; border: 1px solid; border-color: var(--kb-meter-hi) var(--kb-meter-lo) var(--kb-meter-lo) var(--kb-meter-hi); }
  .kb-tb-sep { flex: none; width: 2px; height: 20px; margin: 0 3px; border-left: 1px solid var(--kb-meter-lo); border-right: 1px solid var(--kb-meter-hi); }
  .kb-tb-btn {
    flex: none; display: inline-flex; align-items: center; gap: 3px; height: 24px; min-width: 24px; padding: 0 4px;
    background: transparent; color: inherit; font: inherit; border: 1px solid transparent; cursor: default;
  }
  .kb-tb-btn svg { width: 16px; height: 16px; filter: grayscale(1) contrast(.9); }
  .kb-tb-btn:hover, .kb-tb-btn:focus-visible { border-color: var(--kb-meter-hi) var(--kb-meter-lo) var(--kb-meter-lo) var(--kb-meter-hi); outline: none; }
  .kb-tb-btn:hover svg, .kb-tb-btn:focus-visible svg { filter: none; }
  .kb-tb-btn:focus-visible { outline: 1px dotted currentColor; outline-offset: -4px; }
  .kb-tb-btn:active { border-color: var(--kb-meter-lo) var(--kb-meter-hi) var(--kb-meter-hi) var(--kb-meter-lo); }
  .kb-tb-btn:active > * { transform: translate(1px, 1px); }
  .kb-tb-btn:disabled svg { opacity: .45; }
  .kb-tb-btn:disabled { color: var(--kb-meter-lo); }
  .kb-tb-label { margin-right: 4px; }
  /* A sunken well: the Address field, the status pane and the zone pane are all drawn as one. */
  .kb-tb-well { border: 1px solid; border-color: var(--kb-meter-lo) var(--kb-meter-hi) var(--kb-meter-hi) var(--kb-meter-lo); box-shadow: inset 1px 1px 0 var(--kb-meter-dark); }
  .kb-tb-addr { flex: 3 1 22em; min-width: 8em; display: flex; align-items: center; height: 22px; background: var(--kb-bg); padding: 0 0 0 3px; gap: 3px; }
  .kb-tb-addr svg { flex: none; width: 16px; height: 16px; }
  .kb-tb-addr input { flex: 1; min-width: 0; height: 100%; border: 0; padding: 0 2px; background: transparent; color: var(--kb-fg); font: inherit; }
  .kb-tb-addr input:focus { outline: none; }
  .kb-tb-addr input::selection { background: var(--kb-meter-fill); color: #fff; }
  .kb-tb-addr:focus-within { outline: 1px dotted var(--kb-fg); outline-offset: 1px; }
  .kb-tb-drop { flex: none; width: 16px; height: 100%; display: grid; place-items: center; background: var(--kb-meter-face); border-left: 1px solid var(--kb-meter-hi); box-shadow: inset -1px -1px 0 var(--kb-meter-lo); }
  .kb-tb-status { flex: 2 1 20em; min-width: 0; height: 22px; display: flex; align-items: center; gap: 4px; padding: 0 4px; }
  .kb-tb-status-text { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .kb-tb-status-text svg { width: 14px; height: 14px; vertical-align: -3px; margin-right: 3px; }
  .kb-tb .kb-meter { width: 104px; height: 14px; }
  .kb-tb-zone { flex: none; height: 22px; display: flex; align-items: center; gap: 4px; padding: 0 6px; white-space: nowrap; }
  .kb-tb-zone svg { width: 14px; height: 14px; }
  /* The throbber: an original globe and ring, still at rest, turning while a page opens; the corner box is the one the browser's mark sat in. */
  .kb-tb-throb { flex: none; width: 38px; height: 26px; margin-left: 2px; display: grid; place-items: center; background: #000; border: 1px solid; border-color: var(--kb-meter-lo) var(--kb-meter-hi) var(--kb-meter-hi) var(--kb-meter-lo); }
  .kb-tb-throb svg { width: 22px; height: 22px; }
  .kb-tb[data-busy] .kb-tb-ring { animation: kb-tb-spin .9s steps(8) infinite; transform-origin: 12px 12px; }
  .kb-tb[data-busy] .kb-tb-meridian { animation: kb-tb-turn 1.8s linear infinite; transform-origin: 12px 12px; }
  @keyframes kb-tb-spin { to { transform: rotate(360deg); } }
  @keyframes kb-tb-turn { 0% { transform: scaleX(1); } 50% { transform: scaleX(-1); } 100% { transform: scaleX(1); } }
  @media (prefers-reduced-motion: reduce) { .kb-tb[data-busy] .kb-tb-ring, .kb-tb[data-busy] .kb-tb-meridian { animation: none; } .kb-tb[data-busy] .kb-tb-ring { opacity: .5; } }
  /* Narrower: the words come off the buttons, then the zone, then the status pane's words; the meter and the Address stay. */
  @media (max-width: 1100px) { .kb-tb-label { display: none; } }
  @media (max-width: 860px) { .kb-tb-zone, .kb-tb-hide-md { display: none; } .kb-tb-status { flex: none; } .kb-tb-status-text { display: none; } }
  @media (max-width: 560px) { .kb-tb-hide-sm, .kb-tb-grip, .kb-tb-addr-label { display: none; } .kb-tb .kb-meter { width: 56px; } .kb-tb-throb { width: 30px; } }
  `;
  document.head.append(css);

  const i = {
    back: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#2f9e3a" stroke="#1b5e20"/><path d="M9.5 4 5.5 8l4 4" fill="none" stroke="#fff" stroke-width="2.2"/></svg>',
    fwd: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#2f9e3a" stroke="#1b5e20"/><path d="m6.5 4 4 4-4 4" fill="none" stroke="#fff" stroke-width="2.2"/></svg>',
    stop: '<svg viewBox="0 0 16 16"><rect x="1.5" y="1.5" width="13" height="13" rx="2" fill="#d23a2a" stroke="#7a1a10"/><path d="m5 5 6 6M11 5l-6 6" stroke="#fff" stroke-width="2"/></svg>',
    refresh: '<svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="#2a7ad2" stroke-width="2"/><path d="M13.5 1.5v4h-4z" fill="#2a7ad2"/></svg>',
    home: '<svg viewBox="0 0 16 16"><path d="M8 1.5 1.5 7.5H3.5v7h3.5v-4h2v4h3.5v-7h2z" fill="#e8b23a" stroke="#7a5a10"/></svg>',
    search: '<svg viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="4.5" fill="#cfe6ff" stroke="#2a5a92" stroke-width="1.6"/><path d="m10 10 4.5 4.5" stroke="#7a5a10" stroke-width="2.4"/></svg>',
    page: '<svg viewBox="0 0 16 16"><path d="M3 1.5h7l3 3v10H3z" fill="#fff" stroke="#555"/><path d="M10 1.5v3h3" fill="#ddd" stroke="#555"/><path d="M5 7h6M5 9h6M5 11h4" stroke="#2a5a92"/></svg>',
    go: '<svg viewBox="0 0 16 16"><path d="M2 6h7V2.5L14.5 8 9 13.5V10H2z" fill="#2f9e3a" stroke="#1b5e20"/></svg>',
    done: '<svg viewBox="0 0 16 16"><path d="M3 1.5h7l3 3v10H3z" fill="#fff" stroke="#555"/><path d="m5 9 2 2 4-5" fill="none" stroke="#2f9e3a" stroke-width="1.8"/></svg>',
    zone: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="#5aa0e6" stroke="#1c4f8a"/><path d="M4 5c2 0 2 2 4 2s1 3 3 3M9 2.5c0 2 2 2 3 1" fill="none" stroke="#2f9e3a" stroke-width="1.6"/></svg>',
    drop: '<svg viewBox="0 0 8 8" width="8" height="8"><path d="M1 2.5h6L4 6z" fill="currentColor"/></svg>',
    throb: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="#1f5fae"/><g class="kb-tb-meridian"><ellipse cx="12" cy="12" rx="3.2" ry="7" fill="none" stroke="#8fd0ff" stroke-width="1.2"/></g><path d="M5 12h14M6.2 8.5h11.6M6.2 15.5h11.6" stroke="#8fd0ff" stroke-width="1"/><g class="kb-tb-ring"><ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="#ffcc33" stroke-width="1.6" transform="rotate(-25 12 12)"/><circle cx="2.6" cy="15.5" r="1.6" fill="#fff"/></g></svg>',
  };

  const bar = document.createElement('div');
  bar.id = 'kb-mock-toolbar';
  bar.className = 'kb-tb';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Browser');
  bar.innerHTML = `
    <span class="kb-tb-grip" aria-hidden="true"></span>
    <button class="kb-tb-btn" type="button" data-do="back" aria-label="Back">${i.back}<span class="kb-tb-label">Back</span></button>
    <button class="kb-tb-btn kb-tb-hide-sm" type="button" data-do="fwd" aria-label="Forward">${i.fwd}</button>
    <button class="kb-tb-btn kb-tb-hide-md" type="button" data-do="stop" aria-label="Stop" disabled>${i.stop}</button>
    <button class="kb-tb-btn kb-tb-hide-sm" type="button" data-do="refresh" aria-label="Refresh">${i.refresh}</button>
    <button class="kb-tb-btn kb-tb-hide-sm" type="button" data-do="home" aria-label="Home">${i.home}</button>
    <button class="kb-tb-btn kb-tb-hide-md" type="button" data-do="search" aria-label="Search">${i.search}<span class="kb-tb-label">Search</span></button>
    <span class="kb-tb-sep kb-tb-hide-sm" aria-hidden="true"></span>
    <label class="kb-tb-addr-label kb-tb-hide-md" for="kb-tb-url" style="padding: 0 4px 0 2px; color: inherit;">Address</label>
    <form class="kb-tb-addr kb-tb-well" role="search" aria-label="Address">
      ${i.page}
      <input id="kb-tb-url" spellcheck="false" autocomplete="off" aria-label="Address">
      <span class="kb-tb-drop" aria-hidden="true">${i.drop}</span>
    </form>
    <button class="kb-tb-btn kb-tb-hide-sm" type="button" data-do="go" aria-label="Go">${i.go}<span class="kb-tb-label">Go</span></button>
    <span class="kb-tb-sep kb-tb-hide-sm" aria-hidden="true"></span>
    <span class="kb-tb-status kb-tb-well">
      <span class="kb-tb-status-text"></span>
      <span class="kb-meter" role="progressbar" aria-label="Loading the page" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="kb-meter-fill"></span></span>
    </span>
    <span class="kb-tb-zone kb-tb-well">${i.zone}Internet</span>
    <span class="kb-tb-throb" aria-hidden="true">${i.throb}</span>`;
  document.body.prepend(bar);

  const $ = (s) => bar.querySelector(s);
  const url = $('#kb-tb-url');
  const text = $('.kb-tb-status-text');
  const meter = $('.kb-meter');
  const fill = $('.kb-meter-fill');
  const stop = $('[data-do=stop]');
  const realMeter = () => document.querySelector('.kb-banner .kb-meter');
  const realText = () => document.querySelector('.kb-banner .kb-address-text');
  /* The address the mock shows: the instance's host, as the banner names it, with the real path after it. */
  const host = 'dw.gripe';
  /* The mock's own test parameter (?latency, web/src/data/backend.ts) is left out of what it shows. */
  const shown = () => { const q = new URLSearchParams(location.search); q.delete('latency'); const qs = String(q); return `http://${host}${location.pathname}${qs ? `?${qs}` : ''}`; };

  const go = (to) => {
    const a = document.createElement('a');
    a.href = to; a.hidden = true; document.querySelector('.kb-frame')?.append(a); a.click(); a.remove();
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    const d = b.dataset.do;
    if (d === 'back') history.back();
    else if (d === 'fwd') history.forward();
    else if (d === 'refresh') location.reload();
    else if (d === 'home') go('/');
    else if (d === 'search') go('/search');
    else if (d === 'go') $('form').requestSubmit();
  });
  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = url.value.trim().replace(/^https?:\/\//u, '').replace(new RegExp(`^${host.replace('.', '\\.')}`, 'u'), '') || '/';
    go(v.startsWith('/') ? v : `/${v}`); url.blur();
  });

  let editing = false;
  url.addEventListener('focus', () => { editing = true; url.select(); });
  url.addEventListener('blur', () => { editing = false; sync(); });

  function sync() {
    const m = realMeter(); const t = realText();
    const v = Number(m?.getAttribute('aria-valuenow') ?? 0);
    const opening = t?.textContent?.startsWith('Opening ');
    if (meter.getAttribute('aria-valuenow') !== String(v)) { fill.style.width = `${v}%`; meter.setAttribute('aria-valuenow', String(v)); }
    const busy = opening || (v > 0 && v < 100);
    bar.toggleAttribute('data-busy', busy);
    stop.disabled = !busy;
    /* A click's load says what it opens; a screen's own read (Loading.tsx's `track`) has no words in the app, so it waits on the page it is on, as a browser's status bar did. */
    const rest = (t?.textContent ?? '').replace(/^Opening /u, '').replace(location.host, host);
    const words = opening ? `Opening page http://${rest}` : busy ? `Waiting for ${shown()}…` : 'Done';
    if (text.dataset.words !== words) { text.dataset.words = words; if (busy) text.textContent = words; else text.innerHTML = `${i.done}Done`; }
    if (!editing && url.value !== shown()) url.value = shown();
  }
  /* Only the app's own changes count; the toolbar's own writes would otherwise wake it forever. */
  new MutationObserver((list) => { if (list.some((r) => !bar.contains(r.target))) sync(); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-valuenow'], childList: true, characterData: true });
  addEventListener('popstate', sync);
  sync();
})();
