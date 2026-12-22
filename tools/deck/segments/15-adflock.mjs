/**
 * Segment 15, AdFlock (docs/plans/2026-12-21-effects-deck-plan.md, Task 13). The stage is the sheet's: Serious Deer's screen, whose player plays the card
 * on a post of the snapshot and is the reader who meets the flock (the card is the same for every reader, its caster included).
 *
 * The post is one short line, so a load deals one window; it is the Wiggler's (the screen's chance is the story's seeded one, the same every take). The
 * flock grows from there as a reader makes it grow: four presses of a call to action open four more ads, one each, the Wiggler's while any of it shows
 * and then the top window's. Then a dodging × leaps twice and closes on the third press, a hydra's × closes its window and opens another, the Wiggler's
 * window is dragged down by its title bar, and his four segments are pressed pink until he turns red, charges and breaks out of the post.
 *
 * Every button is pressed once: a press both raises a lower window and works the button (#2247). The stack is read from each window's z-index, since the
 * page holds the windows in the order they were made, and two ads may share a title: a lookup by title takes the highest.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const posts = ['00000000-0000-4000-8000-000000000011'];

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const [key] = posts;
  const at = await postOf(deck, key);
  await cam.evaluate(`window.__kbDeck.show('thread:${at.thread}')`);
  await cam.until(`Boolean(document.getElementById('post-${at.seq}'))`, { label: 'the post' });
  await scrollToPost(deck, key, 150);
  let p = { x: 1240, y: 520 };
  await cam.move(p.x, p.y);
  await deck.start();
  await gesture(deck);

  /** The windows' elements, lowest first: the last is on top. */
  const STACK = `[...document.querySelectorAll('.dw-ad')].sort((a, b) => getComputedStyle(a).zIndex - getComputedStyle(b).zIndex)`;
  /** The element of the highest window titled `title`, or undefined. */
  const windowOf = (title) => `${STACK}.findLast((a) => document.getElementById(a.getAttribute('aria-labelledby')).textContent === ${JSON.stringify(title)})`;
  /** Every open window, lowest first, as `{ title, x, y, w, h }`: its title and its box on the screen. */
  const ADS = `${STACK}.map((e) => { const r = e.getBoundingClientRect(); return { title: document.getElementById(e.getAttribute('aria-labelledby')).textContent, x: r.x, y: r.y, w: r.width, h: r.height }; })`;
  const ads = () => cam.evaluate(ADS);
  /** The highest window's entry for `title`. */
  const adOf = async (title) => (await ads()).findLast((a) => a.title === title);
  const count = `document.querySelectorAll('.dw-ad').length`;
  let n = 0;

  /** Glides to `to` (a point, or a function read each frame for a moving one) over `secs`. */
  const go = async (to, secs, seed, after) => {
    const read = typeof to === 'function' ? to : async () => to;
    const from = p, first = await read();
    const path = glide(from, first, secs, { seed: seed ?? ++n, settle: typeof to !== 'function' });
    const frames = Math.round(secs * F);
    for (let i = 1; i <= frames; i++) {
      const u = i / frames, now = await read(), q = path.at(i / F);
      p = { x: q.x + (now.x - first.x) * u, y: q.y + (now.y - first.y) * u };
      await cam.move(p.x, p.y);
      await deck.frame();
    }
  };
  const wait = (s) => deck.run(s);
  const click = async (hold = 5) => { await cam.press(); for (let i = 0; i < hold; i++) await deck.frame(); await cam.release(); for (let i = 0; i < 3; i++) await deck.frame(); };
  /** The middle of the element `sel` finds in the window titled `title`. */
  const inAd = (title, sel) => cam.evaluate(`(() => { const e = ${windowOf(title)}?.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  /** Whether the point is on the window titled `title` (nothing over it). */
  const onTop = (title, pt, sel = '.dw-ad') => cam.evaluate(`(() => { const e = document.elementFromPoint(${pt.x}, ${pt.y})?.closest(${JSON.stringify(sel)}); const a = e?.closest('.dw-ad'); return Boolean(a) && document.getElementById(a.getAttribute('aria-labelledby')).textContent === ${JSON.stringify(title)}; })()`);

  /* --- the card lands, and the first ad pops -------------------------------------------------------------------------------------------------------- */
  await wait(0.15);
  deck.still('the post before the card lands');
  deck.note.play = await deck.play({ seat: 'accountant', card: 'adflock', seq: at.seq, thread: at.thread });
  await landed(deck, key, { label: 'adflock' });
  for (let i = 0; i < 3 * F && (await cam.evaluate(count)) === 0; i++) await deck.frame();
  await deck.check('an ad popped onto the post, with its popup sound', `${count} === 1`);
  const WIG = 'Hot Wigglers in your thread';
  await deck.check('the first ad is the Wiggler\'s', `document.querySelector('.dw-ad .dw-ad-title').textContent === ${JSON.stringify(WIG)}`);
  await wait(0.45);

  /* --- more arrive: each press of a call to action opens another ----------------------------------------------------------------------------------- */
  /** A point of the call to action of the window `win` (an expression) that nothing covers, the nearest to its middle, or null. */
  const ctaPoint = (win) => cam.evaluate(`(() => {
    const b = ${win}?.querySelector('.dw-ad-cta');
    if (!b) return null;
    const r = b.getBoundingClientRect(), mx = r.x + r.width / 2, my = r.y + r.height / 2, open = [];
    for (let dy = 4; dy < r.height - 2; dy += 3) for (let dx = 4; dx < r.width - 2; dx += 3) if (document.elementFromPoint(r.x + dx, r.y + dy) === b) open.push({ x: r.x + dx, y: r.y + dy });
    return open.sort((u, v) => Math.hypot(u.x - mx, u.y - my) - Math.hypot(v.x - mx, v.y - my))[0] ?? null;
  })()`);
  /* A new ad lands on top and may cover the button just pressed: the reader presses the Wiggler's while any of it shows, else the one on top. */
  deck.note.ctas = [];
  for (let k = 0; k < 4; k++) {
    let title = WIG, pt = await ctaPoint(windowOf(WIG));
    if (!pt) {
      title = (await ads()).at(-1).title;
      pt = await ctaPoint(`${STACK}.at(-1)`);
    }
    deck.assert(`a call to action is in reach (${title})`, pt !== null);
    deck.note.ctas.push(title);
    if (Math.hypot(pt.x - p.x, pt.y - p.y) > 2) await go(pt, k === 0 ? 0.45 : 0.35);
    await click(4);
    await deck.check(`press ${k + 1} of a call to action opened one more ad`, `${count} === ${k + 2}`);
    await wait([0.3, 0.24, 0.3, 0.3][k]);
  }
  await deck.check('four more ads popped up (five windows)', `${count} === 5`);
  deck.still('popup: the flock over the post');
  deck.note.dealt = (await ads()).map((a) => a.title);

  /* --- a dodging × leaps twice, and the third press closes it ---------------------------------------------------------------------------------------- */
  const DODGER = 'Congratulations!!!';
  deck.assert(`the dodging ad is up (${deck.note.dealt.join(', ')})`, deck.note.dealt.includes(DODGER));
  for (let k = 0; k < 2; k++) {
    const before = await adOf(DODGER);
    const x = await inAd(DODGER, '.dw-ad-x');
    deck.assert(`the × of the dodging ad is in reach (leap ${k + 1})`, await onTop(DODGER, x, 'button'));
    await go(x, k === 0 ? 0.45 : 0.4);
    await click(4);
    await wait(0.28);
    const after = await adOf(DODGER);
    deck.assert(`the × dodged: the window leapt away (leap ${k + 1})`, after && Math.hypot(after.x - before.x, after.y - before.y) > 40);
    if (k === 0) deck.still('dodge: the × leapt away');
  }
  const x3 = await inAd(DODGER, '.dw-ad-x');
  await go(x3, 0.42);
  await click(4);
  await deck.check('the third press closed it', `${count} === 4`);
  await wait(0.25);

  /* --- a hydra's × closes its window and opens another ------------------------------------------------------------------------------------------------ */
  const HYDRA = 'DOWNLOAD MORE RAM';
  const hx = await inAd(HYDRA, '.dw-ad-x');
  deck.assert('the hydra ad\'s × is in reach', hx !== null && await onTop(HYDRA, hx, 'button'));
  await go(hx, 0.42);
  /* The pressed window is marked, so the one that closed is told from the one the hydra opens, which may share its title. */
  await cam.evaluate(`document.elementFromPoint(${hx.x}, ${hx.y}).closest('.dw-ad').setAttribute('data-deck-pressed', '')`);
  const stillThere = `document.querySelector('[data-deck-pressed]') !== null`;
  await click(4);
  await wait(0.47);
  await deck.check('closing it spawned another: still four windows', `${count} === 4`);
  await deck.check('the closed hydra window is gone', `!(${stillThere})`);
  deck.note.afterHydra = (await ads()).map((a) => a.title);
  deck.still('spawn: the closed ad left another behind');

  /* --- the Wiggler's window, dragged down out of the pile by its title bar ------------------------------------------------------------------------------ */
  /** A point of the Wiggler's title bar nothing covers, or null. */
  const barPoint = () => cam.evaluate(`(() => {
    const a = ${windowOf(WIG)};
    const bar = a.querySelector('.dw-ad-tb'), r = bar.getBoundingClientRect();
    const open = [];
    for (let x = r.left + 12; x < r.right - 40; x += 6) { const e = document.elementFromPoint(x, r.top + r.height / 2); if (e && bar.contains(e) && !e.closest('button')) open.push(x); }
    return open.length ? { x: open[Math.floor(open.length / 2)], y: r.top + r.height / 2 } : null;
  })()`);
  let grab = await barPoint();
  if (!grab) {
    /* His words raise the window without opening anything. */
    const words = await inAd(WIG, '.dw-ad-bd > div:not([class])');
    await go(words, 0.4);
    await click(4);
    grab = await barPoint();
  }
  deck.assert('the Wiggler\'s title bar is in reach', grab !== null);
  const wigAt = await adOf(WIG);
  await go(grab, 0.45);
  await cam.press();
  await wait(0.12);
  await go({ x: grab.x - 250, y: grab.y + 260 }, 0.75);
  await cam.release();
  await wait(0.2);
  const wigNow = await adOf(WIG);
  deck.assert(`the Wiggler's window was dragged by its title bar (${Math.round(wigNow.x - wigAt.x)}, ${Math.round(wigNow.y - wigAt.y)} px)`, wigNow.y - wigAt.y > 120 && wigAt.x - wigNow.x > 150);
  deck.still('dragged: the Wiggler pulled out by his title bar');

  /* --- his segments, pressed pink one by one, until he gets mad -------------------------------------------------------------------------------------- */
  /** A point of segment `k` nothing else is over (the head and the next segment lie on top of part of it). */
  const segment = (k) => cam.evaluate(`(() => {
    const b = document.querySelector('.dw-ad [aria-label="Wiggler segment ${k} of 4"]');
    if (!b) return null;
    const r = b.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    /* The points of it that answer to it, from the middle out: the middle of those is the one aimed at. */
    const open = [];
    for (let dy = 2; dy < r.height; dy += 3) for (let dx = 2; dx < r.width; dx += 3) if (document.elementFromPoint(r.x + dx, r.y + dy) === b) open.push([r.x + dx, r.y + dy]);
    if (open.length) {
      const mx = open.reduce((t, q) => t + q[0], 0) / open.length, my = open.reduce((t, q) => t + q[1], 0) / open.length;
      const [x, y] = open.sort((u, v) => Math.hypot(u[0] - mx, u[1] - my) - Math.hypot(v[0] - mx, v[1] - my))[0];
      return { x, y };
    }
    return null;
  })()`);
  const PRESSED = `[...document.querySelectorAll('.dw-ad [aria-label^="Wiggler segment"]')].filter((b) => b.getAttribute('aria-pressed') === 'true').length`;
  const order = [2, 4, 1, 3];
  for (const [i, k] of order.entries()) {
    let last = await segment(k);
    for (let w = 0; w < 3 * F && last === null; w++) { await deck.frame(); last = await segment(k); }
    deck.assert(`segment ${k} is in reach`, last !== null);
    const read = async () => { last = (await segment(k)) ?? last; return last; };
    await go(read, [0.45, 0.32, 0.34, 0.3][i]);
    p = await read();
    await cam.move(p.x, p.y);
    /* He walks while the button is down: the hand stays on the segment, or it would walk out from under it. */
    await cam.press();
    for (let h = 0; h < 7; h++) { p = await read(); await cam.move(p.x, p.y); await deck.frame(); }
    await cam.release();
    await deck.frame();
    if (i < 3) {
      await deck.check(`${i + 1} of his segments ${i === 0 ? 'is' : 'are'} pink`, `${PRESSED} === ${i + 1}`);
      await wait(0.1);
    }
  }
  /* The sheet's red heads are on its row 221, drawn at 2x (the calm head's row is 190, the annoyed one's 220). */
  const MAD = `[...document.querySelectorAll('.dw-ad-stage .dw-wig-part')].some((e) => e.style.backgroundPosition.endsWith('-442px'))`;
  let mad = false;
  for (let i = 0; i < 2 * F && !mad; i++) { await deck.frame(); mad = await cam.evaluate(MAD); }
  deck.assert('all four pressed: he gets mad, his head turns red', mad);
  await wait(0.4);
  deck.still('wiggler: mad, turning red');
  /* The pointer steps back to watch him charge and leave. */
  await go({ x: p.x + 190, y: p.y + 60 }, 0.6);
  await wait(1.3);
  deck.still('wiggler: charging');
  const AIR = `document.querySelector('.dw-adflock-flight') !== null`;
  let flew = false;
  for (let i = 0; i < 6 * F && !flew; i++) { await deck.frame(); if (i % 3 === 0) flew = await cam.evaluate(AIR); }
  deck.assert('he broke out of his window and flew', flew);
  await wait(0.35);
  deck.still('wiggler: launched out of the post');
  await wait(0.2);
  await deck.check('his window is left empty, with his flower', `(() => { const a = ${windowOf(WIG)}; return Boolean(a) && a.querySelector('[aria-label^="Wiggler segment"]') === null && a.querySelector('[data-wig-flower]') !== null; })()`);
  await endTake(deck, 0.9);
  deck.still('the end: the empty window and the flock');
}

/** The score has sound where the card lands (the span holds the sting and the first popup; the level does not tell them apart). */
export function after(deck, { wav }) {
  const rms = wav.rms(0.15, 1.6);
  deck.assert(`the first 1.6 s are not silent (RMS ${rms.toFixed(4)})`, rms > 0.002);
}
