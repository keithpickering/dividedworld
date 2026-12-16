/*
 * The bench's runtime. The screens are the app's own markup and styles, captured at rest (the glass entrances bench's capture.cjs). The
 * entrance played over them is the engine's own: its reader, its beats and its moves' keyframes, bundled from the engine's files
 * (engine.entry.ts), with the screen's slide from motion.ts beneath it. The one thing the bench changes is the move the page's title
 * arrives by, which the Title buttons choose between.
 *
 * As the engine does (moves.ts), every animation holds its first frame until its beat, is cancelled when it finishes, and moves a part
 * that leans by `translate` alone, so nothing is left on an element at rest and the title keeps its lean the whole way in.
 */
(() => {
  const SNAP = JSON.parse(document.getElementById('snap').textContent);
  const { readEntrants, entrance, move, CLEAR, FEELS } = window.KB;
  const stage = document.getElementById('stage');
  const out = document.getElementById('bench-out');
  const TABS = { 'Market': 'market', 'My characters': 'characters', 'Season': 'season', 'My log': 'log', 'Settings': 'settings' };
  const ORDER = ['market', 'characters', 'season', 'log', 'settings'];
  const state = { screen: 'characters', title: 'slide', feel: 'smooth', speed: 1, visit: 'full' };
  const STOP_DEAD = 'cubic-bezier(0.7, 0, 0.6, 1)';

  /*
   * The title's moves. Each is played on the title's words (`.kb-page-head-title-text`) over the beat the engine gives the title today
   * (600ms from 160ms on Smooth; 300ms at once on a return), in the feel's ease. The words stand inside the leaning heading, so a move
   * along x runs along the slab, and a clip's upright edge is drawn leaning as the letters do.
   *
   * OFF is the words' whole width and the head's reach to the window's left edge, so the words start wholly outside the window.
   */
  const OFF = 'calc(-100% - var(--kb-head-bleed, 0px) - 0.3em)';
  const TITLE = {
    /* Today: up from under the slab's foot (moves.ts `rise`). */
    rise: () => move('rise', 1, { ease: '' }).keyframes,
    /* Slide: the whole title comes in from past the window's left edge, along the slab, behind the slab's own wipe. */
    slide: () => [{ translate: `${OFF} 0` }, { translate: '0 0' }],
    /* Drift: a short slide from the left with a fade, the mirror of the band's `drift`. */
    drift: () => [{ opacity: 0, translate: '-140px 0' }, { opacity: 1, translate: '0 0' }],
    /* Wipe: the words do not move; a leaning edge uncovers them left to right, as the slab and a head's tabs are. */
    wipe: () => [{ clipPath: 'inset(-30% 100% -30% -10%)' }, { clipPath: CLEAR }],
    /* Slam: in from the left at speed, a little past its place, and back: the band's `slam`, mirrored, without the stretch. */
    slam: () => [{ translate: `${OFF} 0`, easing: STOP_DEAD }, { translate: '12px 0', offset: 0.72 }, { translate: '0 0' }],
  };

  let running = [], undo = [], token = 0;
  function stop() {
    token++;
    for (const a of running) a.cancel();
    running = [];
    for (const u of undo) u();
    undo = [];
  }
  function anim(el, keyframes, ms, delay, easing, fill = 'backwards') {
    const a = el.animate(keyframes, { duration: Math.max(1, ms), delay, easing, fill });
    a.playbackRate = state.speed;
    a.finished.then(() => a.cancel(), () => {});
    running.push(a);
    return a;
  }

  /* The hidden bar a tag's glint crosses and the light a figure's flare is, laid inside the part for the beat (enter.ts `OVERLAY`, `layAll`). */
  const OVERLAY = {
    glint: 'position:absolute;top:-20%;bottom:-20%;left:-40%;width:34%;background:linear-gradient(100deg,transparent,color-mix(in srgb,var(--kb-glass-text-hi) var(--kb-glass-strength-dense),transparent) 50%,transparent);pointer-events:none',
    flare: 'position:absolute;inset:0;background:color-mix(in srgb,var(--kb-glass-text-hi) var(--kb-glass-strength-mid),transparent);pointer-events:none;opacity:0',
  };
  const CHILDLESS = new Set(['img', 'svg', 'input', 'select', 'textarea', 'br', 'hr', 'video', 'canvas', 'iframe', 'meter', 'progress', 'object', 'embed']);
  function overlay(part, kind) {
    if (CHILDLESS.has(part.localName)) return null;
    const i = document.createElement('i');
    i.setAttribute('aria-hidden', 'true');
    i.style.cssText = OVERLAY[kind];
    const was = [part.style.position, part.style.overflow];
    if (getComputedStyle(part).position === 'static') part.style.position = 'relative';
    if (kind === 'glint') part.style.overflow = 'hidden';
    part.append(i);
    undo.push(() => { i.remove(); part.style.position = was[0]; part.style.overflow = was[1]; });
    return i;
  }

  /* The screen's own slide (motion.ts `screen`): a fade, a short slide and a blur on Smooth; a leaning wipe on Snappy. */
  const SLANT = 'calc(tan(var(--kb-glass-skew)) * 50%)';
  const wipeAt = (pct) => `polygon(-50% -50%, calc(${pct}% + ${SLANT}) -50%, calc(${pct}% - ${SLANT}) 150%, -50% 150%)`;
  function slide(scr, feel, dir) {
    const from = `${dir * feel.distance}px 0`;
    if (feel.mask === 'skew') anim(scr, [{ translate: from, clipPath: wipeAt(-25) }, { translate: '0 0', clipPath: wipeAt(150) }], feel.screen, 0, feel.ease);
    else anim(scr, [{ opacity: 0, translate: from, scale: String(feel.scale), filter: `blur(${feel.blur}px)` }, { opacity: 1, translate: '0 0', scale: '1', filter: 'blur(0px)' }], feel.screen, 0, feel.ease);
  }

  const parse = (name) => { const t = document.createElement('template'); t.innerHTML = SNAP.screens[name]; return t.content.firstElementChild; };
  function show(name, dir) {
    stop();
    state.screen = name;
    const page = parse(name);
    for (const el of page.querySelectorAll('[data-bench-haze]')) el.style.setProperty('--bench-haze', `url(${SNAP.haze[SNAP.hazeOf[name]]})`);
    for (const el of page.querySelectorAll('[role="status"]')) el.textContent = '';
    stage.replaceChildren(page);
    press();
    const feel = FEELS[state.feel];
    if (!feel) { out.textContent = 'Motion off: drawn at rest'; return; }
    const scr = page.querySelector('.kb-glass-screen');
    /* Read at rest, before the slide is on the screen, as the engine reads it through `restEdge`. */
    const found = readEntrants(scr, innerHeight);
    const { beats, endsAt } = entrance(found.map((f) => ({ role: f.role, within: f.within, head: f.head })), { kind: state.visit, pace: feel.pace });
    slide(scr, feel, dir);
    let title = null;
    for (const b of beats) {
      const f = found[b.entrant];
      const second = b.move === 'glint' || b.move === 'flare';
      const el = second ? overlay(f.el, b.move) : f.el;
      if (!el) continue;
      const m = move(b.move, b.ms, feel);
      if (f.role === 'title') { title = b; anim(el, TITLE[state.title](), b.ms, b.at, feel.ease); }
      else anim(el, m.keyframes, b.ms, b.at, m.options.easing, m.options.fill);
    }
    const mine = token;
    Promise.allSettled(running.map((a) => a.finished)).then(() => { if (mine === token) { for (const u of undo) u(); undo = []; } });
    out.textContent = title ? `title ${title.at} to ${title.at + title.ms}ms · rest ${(Math.max(endsAt, feel.screen) / 1000).toFixed(2)}s` : '';
  }
  const replay = () => show(state.screen, 1);
  const to = (name) => { if (name && name !== state.screen) show(name, ORDER.indexOf(name) > ORDER.indexOf(state.screen) ? 1 : -1); };

  function press() { for (const b of document.querySelectorAll('#bench [data-set]')) { const [k, v] = b.dataset.set.split('='); b.setAttribute('aria-pressed', String(String(state[k]) === v)); } }
  document.getElementById('bench').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.set) { const [k, v] = b.dataset.set.split('='); state[k] = k === 'speed' ? Number(v) : v; }
    replay();
  });
  stage.addEventListener('click', (e) => {
    const link = e.target.closest('a, button'); if (!link) return;
    e.preventDefault();
    if (link.matches('.kb-glass-menu-tab')) to(TABS[link.textContent.trim()]);
  });
  stage.addEventListener('submit', (e) => e.preventDefault());
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'r') replay();
    to(ORDER[Number(e.key) - 1]);
  });

  const fit = () => { stage.style.zoom = String(document.documentElement.clientWidth / 1440); };
  addEventListener('resize', fit); fit();
  const q = new URLSearchParams(location.search);
  for (const k of ['title', 'feel', 'screen', 'visit']) if (q.get(k)) state[k] = q.get(k);
  if (q.get('speed')) state.speed = Number(q.get('speed'));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches && !q.get('feel')) state.feel = 'off';
  window.__bench = { show, state, running: () => running };
  (document.fonts?.ready ?? Promise.resolve()).then(() => show(state.screen, 1));
})();
