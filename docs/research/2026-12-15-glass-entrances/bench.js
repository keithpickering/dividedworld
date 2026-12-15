/*
 * The bench's runtime. The screens are the app's own markup and styles, captured at rest (capture.cjs); this file only swaps them and
 * plays entrances over them. "Today" replays what engine/ui/glass/motion.ts and enter.ts do now, from their tokens. "Staged" is the
 * proposal: each part of a screen arrives on a beat of its own, by a named move in the event band's vocabulary
 * (docs/plans/2026-12-14-event-band-design.md, section 6).
 *
 * Three things every move here keeps, because the engine will have to:
 *  - Nothing is left on at rest. Every animation only holds its first frame until its beat (`fill: backwards`) and ends on the element's
 *    own resting style, so a finished entrance leaves no clip, filter or transform behind.
 *  - A move never sets `transform`. It uses `translate`, `scale` and `rotate`, which compose with the slant a glass control already wears.
 *  - Nothing waits for it. Every part is in the page from the first frame, and a press on another tab cuts the entrance short.
 */
(() => {
  const SNAP = JSON.parse(document.getElementById('snap').textContent);
  const stage = document.getElementById('stage');
  const TABS = { 'Market': 'market', 'My characters': 'characters', 'Season': 'season', 'My log': 'log', 'Settings': 'settings' };
  const ORDER = ['market', 'characters', 'season', 'log', 'settings'];
  /* The engine's feels as they stand (engine/ui/glass/motion-tokens.ts). */
  const FEELS = {
    smooth: { enter: 380, exit: 300, screen: 420, stagger: 30, distance: 16, blur: 6, scale: 0.98 },
    snappy: { enter: 180, exit: 140, screen: 220, stagger: 24, distance: 24, blur: 0, scale: 1 },
  };
  const state = { screen: 'characters', mode: 'staged', feel: 'smooth', speed: 1 };

  const EXPO = 'cubic-bezier(.16,1,.3,1)';
  const FEEL_EASE = 'cubic-bezier(.22,1,.36,1)';
  const STOP_DEAD = 'cubic-bezier(.7,0,.6,1)';

  let running = [], cleanups = [], endAt = 0, firstAt = Infinity, K = 1, token = 0;

  /* ---- the page: one shell, whose haze, menu bar and screen are swapped ---- */
  const parse = (name) => { const t = document.createElement('template'); t.innerHTML = SNAP.screens[name]; return t.content.firstElementChild; };
  const dressHaze = (root, name) => { for (const el of root.querySelectorAll('[data-bench-haze]')) el.style.setProperty('--bench-haze', `url(${SNAP.haze[SNAP.hazeOf[name]]})`); };
  const first = parse(state.screen);
  dressHaze(first, state.screen);
  for (const el of first.querySelectorAll('[role="status"]')) el.textContent = '';
  stage.append(first);
  const page = first, main = page.querySelector(':scope > main');

  /* Where an element stands, in the design's pixels, whatever the stage is scaled by. */
  const zoom = () => stage.getBoundingClientRect().width / 1440;
  const inWindow = (el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && r.height > 0; };

  /* ---- playing ---- */
  function anim(el, frames, o) {
    if (!el) return null;
    const kf = Array.isArray(frames) ? frames : [{ offset: 0, ...frames }];
    const a = el.animate(kf, { duration: Math.max(1, o.ms * K), delay: o.at * K, easing: o.easing ?? EXPO, fill: o.fill ?? 'backwards' });
    a.playbackRate = state.speed;
    running.push(a);
    endAt = Math.max(endAt, (o.at + o.ms) * K);
    if (o.first !== false) firstAt = Math.min(firstAt, o.at * K);
    return a;
  }
  function stop() {
    token++;
    for (const a of running) a.cancel();
    running = [];
    for (const c of cleanups) c();
    cleanups = [];
    for (const el of stage.querySelectorAll('.bench-leaving, .bench-old-smoke')) el.remove();
    endAt = 0; firstAt = Infinity;
  }
  function whenDone() {
    const mine = token, list = running.slice();
    Promise.allSettled(list.map((a) => a.finished)).then(() => { if (mine === token) { for (const c of cleanups) c(); cleanups = []; for (const a of list) a.cancel(); running = []; } });
  }

  /* ---- the moves ---- */
  const SLANT = 'calc(tan(var(--kb-glass-skew, -10deg)) * 50%)';
  const wipeAt = (pct) => `polygon(-50% -50%, calc(${pct}% + ${SLANT}) -50%, calc(${pct}% - ${SLANT}) 150%, -50% 150%)`;
  const CLEAR = 'inset(-40px -40px -40px -40px)';
  const M = {
    /* A quiet arrival: out of nothing, a few pixels from its place. */
    fade: (el, at, ms = 480, dx = 0, dy = 10) => anim(el, { opacity: 0, translate: `${dx}px ${dy}px` }, { at, ms, easing: FEEL_EASE }),
    /* Open from the seam: a pane unrolls from its top edge. */
    open: (el, at, ms = 520) => anim(el, [{ clipPath: 'inset(-40px -40px 100% -40px)' }, { clipPath: CLEAR }], { at, ms }),
    /* Open from the middle line, as the band's window does. */
    part: (el, at, ms = 520) => anim(el, [{ clipPath: 'inset(50% -40px 50% -40px)' }, { clipPath: CLEAR }], { at, ms }),
    /* A wipe along the glass's slant. */
    wipe: (el, at, ms = 420) => anim(el, [{ clipPath: wipeAt(-25) }, { clipPath: wipeAt(150) }], { at, ms }),
    /* A rule or a bar drawn from its left end. */
    sweep: (el, at, ms = 300) => anim(el, [{ clipPath: 'inset(-6px 100% -6px -6px)' }, { clipPath: 'inset(-6px -6px -6px -6px)' }], { at, ms }),
    /* Rise from a mask: the words come up from behind their own baseline. */
    rise: (el, at, ms = 560) => anim(el, [{ clipPath: 'inset(-20% -80px 100% -80px)', translate: '0 100%' }, { clipPath: 'inset(-20% -80px -20% -80px)', translate: '0 0' }], { at, ms }),
    /* Arrive at speed and stop dead. */
    slam: (el, at, ms = 300, from = 70) => anim(el, [{ offset: 0, opacity: 0, translate: `${from}px 0`, scale: '1.35 1' }, { offset: 0.72, opacity: 1, translate: `${from > 0 ? -4 : 4}px 0`, scale: '1 1' }, { offset: 1, translate: '0 0', scale: '1 1' }], { at, ms, easing: STOP_DEAD }),
    /* A small thing set down. */
    pop: (el, at, ms = 380) => anim(el, [{ offset: 0, opacity: 0, scale: '.2' }, { offset: 0.6, opacity: 1, scale: '1.14' }, { offset: 1, scale: '1' }], { at, ms, easing: 'ease-out' }),
    /* The pane takes the hit. */
    punch: (el, at, ms = 420, by = 1.02) => anim(el, { scale: String(by) }, { at, ms, first: false }),
    /* Light that flares and dies. */
    flare: (el, at, ms = 620, by = 2.4) => anim(el, [{ filter: `brightness(${by})` }, { filter: 'brightness(1)' }], { at, ms, easing: 'ease-out', first: false }),
    /* A glint crosses a plate. */
    glint(el, at, ms = 620) {
      if (!el) return;
      const g = document.createElement('i'); g.className = 'bench-glint'; g.setAttribute('aria-hidden', 'true');
      const was = [el.style.position, el.style.overflow];
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      el.style.overflow = 'hidden';
      el.append(g);
      cleanups.push(() => { g.remove(); el.style.position = was[0]; el.style.overflow = was[1]; });
      anim(g, [{ offset: 0, opacity: 0, translate: '-130% 0' }, { offset: 0.12, opacity: 1 }, { offset: 0.88, opacity: 1 }, { offset: 1, opacity: 0, translate: '420% 0' }], { at, ms, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'both', first: false });
    },
  };
  const tagIn = (tag, at, from = 60) => { M.slam(tag, at, 280, from); M.glint(tag, at + 200); };

  /* ---- today: the engine's entrance as it stands ---- */
  function today(scr, old, dir) {
    const f = FEELS[state.feel];
    const away = { opacity: 0, translate: `${-dir * f.distance}px 0`, ...(f.blur ? { scale: String(f.scale), filter: `blur(${f.blur}px)` } : {}) };
    if (old) anim(old, [{ opacity: 1, translate: '0 0', filter: 'blur(0px)' }, away], { at: 0, ms: f.screen, easing: FEEL_EASE, fill: 'forwards', first: false });
    if (f.blur) anim(scr, [{ opacity: 0, translate: `${dir * f.distance}px 0`, scale: String(f.scale), filter: `blur(${f.blur}px)` }, { opacity: 1, translate: '0 0', scale: '1', filter: 'blur(0px)' }], { at: 0, ms: f.screen, easing: FEEL_EASE });
    else anim(scr, [{ translate: `${dir * f.distance}px 0`, clipPath: wipeAt(-25) }, { translate: '0 0', clipPath: wipeAt(150) }], { at: 0, ms: f.screen, easing: FEEL_EASE });
    /* The head, then the rows in the window, each `stagger` after the one before, the last starting within `screen` (enter.ts). */
    const rows = [...scr.querySelectorAll('tbody > tr:not([hidden]), li')].filter((el) => !el.matches('[role="tablist"] *, nav *, [hidden] *') && inWindow(el)).slice(0, 60);
    const items = [...[scr.querySelector('.kb-page-head')].filter(Boolean), ...rows];
    const step = items.length > 1 ? Math.min(f.stagger, f.screen / (items.length - 1)) : 0;
    items.forEach((el, i) => anim(el, [{ opacity: 0, translate: `0 ${f.distance / 2}px`, filter: `blur(${f.blur}px)` }, { opacity: 1, translate: '0 0', filter: 'blur(0px)' }], { at: step * i, ms: f.enter, easing: FEEL_EASE }));
  }

  /* ---- staged: the proposal ---- */
  /* How long after a screen's head starts its body does: the two overlap, so the title is still landing as the first pane opens. */
  const BODY = 200;
  function head(scr, t) {
    M.wipe(scr.querySelector('.kb-page-head-slab'), t, 480);
    M.rise(scr.querySelector('.kb-page-head-title'), t + 100, 600);
    M.slam(scr.querySelector('.kb-page-head-strip'), t + 440, 280, -60);
    M.fade(scr.querySelector('.kb-page-head-lead'), t + 300, 560, 14, 0);
    scr.querySelectorAll('.kb-page-head-tabs .kb-glass-tab').forEach((el, i) => { M.wipe(el, t + 280 + i * 70, 340); M.sweep(el.querySelector('.kb-glass-tab-bar'), t + 540 + i * 70, 300); });
  }
  /* A table's rows: each cell on its own beat, left to right, a row after the row above; the tags land last. */
  function rows(list, t, every, tail) {
    list.filter(inWindow).forEach((r, i) => {
      const at = t + i * every;
      [...r.children].forEach((c, j) => M.fade(c, at + j * 45, 420, -12, 0));
      r.querySelectorAll('.kb-glass-tag').forEach((tag, j) => tagIn(tag, at + 260 + j * 90));
      tail?.(r, at);
    });
  }
  const STAGED = {
    characters(scr, t) {
      head(scr, t);
      const B = t + BODY, cards = [...scr.querySelectorAll('.kb-roster-card')];
      cards.forEach((c, i) => {
        const at = B + i * 120;
        M.open(c, at, 480); M.fade(c, at, 480, 0, 18);
        M.wipe(c.querySelector('.kb-roster-portrait'), at + 110, 480);
        M.rise(c.querySelector('.kb-roster-name'), at + 240, 540);
        tagIn(c.querySelector('.kb-glass-tag'), at + 440);
        M.fade(c.querySelector('.kb-roster-rank'), at + 520, 400);
        M.fade(c.querySelector('.kb-roster-turn'), at + 600, 420, 0, 6);
      });
      const fresh = scr.querySelector('.kb-roster-new'), F = B + cards.length * 120;
      M.fade(fresh, F, 520, 0, 14);
      if (fresh) anim(fresh.querySelector('svg'), { rotate: '-90deg', scale: '.4' }, { at: F + 120, ms: 560 });
      const panel = scr.querySelector('.kb-roster-panel'), P = B + 160;
      if (!panel) return;
      M.open(panel, P, 580);
      M.fade(panel.querySelector('.kb-roster-selected'), P + 180, 400, -12, 0);
      M.rise(panel.querySelector('.kb-roster-panel-name'), P + 240, 580);
      const stats = [...panel.querySelectorAll('.kb-glass-stat')].filter(inWindow);
      stats.forEach((s, i) => {
        const at = P + 360 + i * 75;
        M.fade(s.querySelector('dt'), at, 380, -10, 0);
        M.fade(s.querySelector('dd'), at + 70, 420, 10, 0);
        tagIn(s.querySelector('.kb-glass-tag'), at + 220, 40);
        s.querySelectorAll('.kb-pip').forEach((p, j) => M.pop(p, at + 260 + j * 45, 340));
      });
      const after = P + 360 + stats.length * 75 + 40;
      [...panel.children].filter((el) => !el.matches('.kb-glass-pane-face, .kb-glass-pane-edge, .kb-roster-panel-head, .kb-glass-stats') && inWindow(el)).forEach((el, i) => M.fade(el, after + i * 80, 460));
    },
    season(scr, t) {
      head(scr, t);
      const B = t + BODY;
      M.fade(scr.querySelector('.kb-rankings-season'), B, 420, -12, 0);
      M.fade(scr.querySelector('.kb-rankings-lead'), B + 70, 540);
      const board = scr.querySelector('.kb-rankings-board');
      M.open(board, B + 140, 580);
      scr.querySelectorAll('.kb-rankings-table thead th').forEach((th, i) => M.fade(th, B + 280 + i * 45, 380, 0, -6));
      rows([...scr.querySelectorAll('.kb-rankings-table tbody tr')], B + 360, 70, (r, at) => M.flare(r.querySelector('.kb-rankings-standing'), at + 180, 620, 2.2));
    },
    log(scr, t) {
      head(scr, t);
      const B = t + BODY;
      M.fade(scr.querySelector('.kb-log-lead'), B + 40, 540);
      scr.querySelectorAll('.kb-log-table thead th').forEach((th, i) => M.fade(th, B + 180 + i * 45, 380, 0, -6));
      rows([...scr.querySelectorAll('.kb-log-table tbody > tr:not([hidden])')], B + 260, 65, (r, at) => {
        const nums = r.querySelectorAll(':scope > .kb-log-num');
        M.flare(nums[0], at + 200, 620, 2.2);
        M.wipe(r.querySelector('.kb-log-posts'), at + 300, 340);
      });
      M.fade(scr.querySelector('.kb-log-foot'), B + 760, 460);
    },
    market(scr, t) {
      const B = t + 60;
      M.fade(scr.querySelector('.kb-vending-eyebrow'), B, 400, -12, 0);
      M.rise(scr.querySelector('.kb-vending-title'), B + 80, 640);
      const wallet = scr.querySelector('.kb-vending-wallet');
      M.open(wallet, B + 220, 540);
      if (wallet) {
        M.fade(wallet.querySelector('.kb-vending-label'), B + 360, 380, -10, 0);
        const orbs = [...wallet.querySelectorAll('.kb-orb')];
        orbs.forEach((o, i) => M.pop(o, B + 420 + i * 60, 380));
        const S = B + 420 + orbs.length * 60;
        M.fade(wallet.querySelector('.kb-vending-sum'), S, 420); M.punch(wallet.querySelector('.kb-vending-sum'), S + 60, 420, 1.12);
        [...wallet.querySelectorAll('.kb-vending-fine')].forEach((p, i) => M.fade(p, S + 100 + i * 80, 460, 0, 6));
      }
      M.slam(scr.querySelector('.kb-vending-hand'), B + 800, 300, -80);
      /* The machine powers up: the cabinet unrolls, the sign catches, the shelves light a row at a time, then the panel. */
      const machine = scr.querySelector('.kb-vending-machine');
      M.open(machine, B + 60, 660);
      const sign = scr.querySelector('.kb-vending-sign');
      anim(sign, [{ offset: 0, opacity: 0 }, { offset: 0.22, opacity: 1 }, { offset: 0.4, opacity: 0.3 }, { offset: 0.62, opacity: 1 }], { at: B + 360, ms: 520, easing: 'linear' });
      M.flare(sign, B + 680, 700, 1.8);
      [...scr.querySelectorAll('.kb-vending-cell')].filter(inWindow).forEach((c, i) => {
        const at = B + 420 + Math.floor(i / 2) * 80 + (i % 2) * 45;
        M.fade(c, at, 440, 0, 14);
        M.wipe(c.querySelector('.kb-vending-slot-code'), at + 200, 320);
        M.pop(c.querySelector('.kb-vending-about'), at + 300, 320);
      });
      M.part(scr.querySelector('.kb-vending-lcd'), B + 500, 420); M.flare(scr.querySelector('.kb-vending-lcd'), B + 780, 620, 1.9);
      M.fade(scr.querySelector('.kb-vending-aura-in'), B + 620, 460, 12, 0);
      M.slam(scr.querySelector('.kb-vending-buy'), B + 760, 300, 70);
      M.fade(scr.querySelector('.kb-vending-tray'), B + 860, 460);
      [...(scr.querySelector('.kb-vending-right')?.children ?? [])].forEach((el, i) => M.fade(el, B + 420 + i * 90, 500, 14, 0));
    },
    settings(scr, t) {
      head(scr, t);
      const B = t + BODY;
      scr.querySelectorAll('.kb-settings-nav li').forEach((li, i) => { const tab = li.querySelector('.kb-glass-tab'); M.wipe(tab, B + i * 55, 360); M.sweep(tab?.querySelector('.kb-glass-tab-bar'), B + i * 55 + 280, 300); });
      M.fade(scr.querySelector('.kb-settings-rail-reach'), B + 360, 460);
      const sec = scr.querySelector('.kb-settings-section');
      if (!sec) return;
      M.open(sec, B + 100, 620);
      M.rise(sec.querySelector('.kb-acct-section-title'), B + 240, 580);
      M.fade(sec.querySelector('.kb-acct-lead'), B + 340, 520);
      [...sec.children].filter((el) => !el.matches('.kb-glass-pane-face, .kb-glass-pane-edge, .kb-acct-section-title, .kb-acct-lead') && inWindow(el)).forEach((row, i) => {
        const at = B + 440 + i * 110, opts = [...row.querySelectorAll('.kb-glass-choice-option')];
        if (!opts.length) { M.fade(row, at, 480); return; }
        M.fade(row.querySelector('legend'), at, 400, -10, 0);
        opts.forEach((o, j) => { M.wipe(o, at + 90 + j * 55, 340); M.sweep(o.querySelector('.kb-glass-tab-bar'), at + 360 + j * 55, 300); });
        [...row.children].filter((el) => !el.matches('legend, .kb-tabs')).forEach((el, j) => M.fade(el, at + 300 + j * 60, 460, 0, 6));
      });
    },
  };

  function staged(scr, old, dir, name, nav, hadStrip) {
    if (old) anim(old, [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: `${-dir * 28}px 0` }], { at: 0, ms: 200, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards', first: false });
    /* The menu bar stays; the chosen tab's underline is drawn, and the Market's strip unrolls from the bar when it was not there. */
    M.sweep(nav.querySelector('.kb-glass-menu-underline'), 0, 320);
    const strip = nav.querySelector('.kb-glass-menu-strip');
    if (strip && !hadStrip) { M.open(strip, 0, 340); strip.querySelectorAll('.kb-glass-menu-strip-link').forEach((a, i) => M.wipe(a, 140 + i * 70, 320)); }
    STAGED[name](scr, 60);
  }

  /* ---- a change of screen ---- */
  function show(name, dir) {
    stop();
    K = state.feel === 'snappy' ? 0.5 : 1;
    const next = parse(name);
    dressHaze(next, name);
    for (const a of next.attributes) page.setAttribute(a.name, a.value);
    const oldSmoke = page.querySelector(':scope > .kb-smoke'), smoke = next.querySelector(':scope > .kb-smoke');
    const oldNav = page.querySelector(':scope > nav'), nav = next.querySelector(':scope > nav');
    const hadStrip = !!oldNav.querySelector('.kb-glass-menu-strip');
    const old = main.querySelector(':scope > .kb-glass-screen:not(.bench-leaving)'), scr = next.querySelector('main > .kb-glass-screen');
    scrollTo(0, 0);
    const off = state.feel === 'off';
    if (old && !off) {
      /* The screen that leaves is pinned where it stood, so the new one takes its place in the flow. */
      Object.assign(old.style, { left: `${old.offsetLeft}px`, top: `${old.offsetTop}px`, width: `${old.offsetWidth}px`, right: 'auto' });
      old.classList.add('bench-leaving'); old.inert = true;
    } else old?.remove();
    oldNav.replaceWith(nav);
    main.append(scr);
    if (off) { oldSmoke.replaceWith(smoke); state.screen = name; report(); return; }
    /* The haze fades from one screen's to the next's over the feel's screen time, as the engine's does. */
    oldSmoke.classList.add('bench-old-smoke');
    oldSmoke.after(smoke);
    anim(smoke, { opacity: 0 }, { at: 0, ms: 420, easing: 'ease-in-out', first: false });
    if (state.mode === 'today') today(scr, old, dir); else staged(scr, old, dir, name, nav, hadStrip);
    state.screen = name;
    const mine = token;
    /* The old screen and haze go once the new haze covers them; the rest ends with the last move. */
    setTimeout(() => { if (mine === token) for (const el of stage.querySelectorAll('.bench-leaving, .bench-old-smoke')) el.remove(); }, (460 * K) / state.speed);
    whenDone();
    report();
  }

  /* ---- the bench's bar ---- */
  const out = document.getElementById('bench-out');
  function report() {
    out.textContent = state.feel === 'off' ? 'at rest at once' : `at rest in ${(endAt / 1000).toFixed(2)}s`;
    for (const b of document.querySelectorAll('#bench [data-set]')) { const [k, v] = b.dataset.set.split('='); b.setAttribute('aria-pressed', String(String(state[k]) === v)); }
  }
  const replay = () => show(state.screen, 1);
  document.getElementById('bench').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.set) { const [k, v] = b.dataset.set.split('='); state[k] = k === 'speed' ? Number(v) : v; }
    replay();
  });
  stage.addEventListener('click', (e) => {
    const link = e.target.closest('a, button');
    if (!link) return;
    e.preventDefault();
    const to = link.matches('.kb-glass-menu-tab') ? TABS[link.textContent.trim()] : undefined;
    if (to && to !== state.screen) show(to, ORDER.indexOf(to) > ORDER.indexOf(state.screen) ? 1 : -1);
  });
  stage.addEventListener('submit', (e) => e.preventDefault());
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'r') replay();
    if (e.key === 't') { state.mode = state.mode === 'today' ? 'staged' : 'today'; replay(); }
    const n = ORDER[Number(e.key) - 1];
    if (n && n !== state.screen) show(n, ORDER.indexOf(n) > ORDER.indexOf(state.screen) ? 1 : -1);
  });

  const fit = () => { stage.style.zoom = String(document.documentElement.clientWidth / 1440); };
  addEventListener('resize', fit); fit();
  const q = new URLSearchParams(location.search);
  for (const k of ['mode', 'feel', 'screen']) if (q.get(k)) state[k] = q.get(k);
  if (q.get('speed')) state.speed = Number(q.get('speed'));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches && !q.get('feel')) state.feel = 'off';
  window.__bench = { show, state, zoom };
  (document.fonts?.ready ?? Promise.resolve()).then(() => show(state.screen, 1));
})();
