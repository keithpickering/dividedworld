/**
 * Segment 15, AdFlock (docs/plans/2026-12-21-effects-deck-plan.md, Task 13). The stage is the sheet's: Serious Deer's screen, whose player plays the card
 * on Spritey's Wiggler sheet and is the reader who meets the flock (the card is the same for every reader, its caster included).
 *
 * The post is tall, so a load deals nine windows. The screen's chance is `stage.chance`, a seed whose deal holds one toy, the Wiggler's, the dodging ad
 * and a hydra ad, and none of `NEVER`, the ads that name a real product or look like a real advertiser; nor do the two ads opened later. The take
 * asserts the deal, and watches every title the page ever draws.
 *
 * The windows arrive one by one with their popup sounds. The reader presses a plain ad's call to action, which opens another, and closes the plain
 * one; a dodging × leaps twice and closes on the third press; a hydra's × closes its window and opens another; the Wiggler's window is dragged down by
 * its title bar, and his four segments are pressed pink until he turns red, charges and breaks out of the post.
 *
 * Every button is pressed once: a press both raises a lower window and works the button (#2247). The stack is read from each window's z-index, since the
 * page holds the windows in the order they were made, and two ads may share a title: a lookup by title takes the highest.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const posts = ['00000000-0000-4000-a000-000000000012'];
/* The post's thread, and a seed of the screen's dice (found by dealing seeds offline with the card's own `deal`): the deal of `DEALT`, then a toast and a warning. */
export const stage = { view: 'thread:2', chance: 'adflock-517419' };

const WIG = 'Hot Wigglers in your thread';
/** The deal's titles, in the order the windows arrive. */
const DEALT = ['DOWNLOAD MORE RAM', WIG, 'Warning', 'Sponsored', 'Congratulations!!!', 'Cookies', 'Mod Bot (1 new message)', 'Rate your ad experience', 'Doctors HATE this card'];
/** The titles that are never on film. */
const NEVER = ['AuraGen_v1.3_cracked.exe', 'PUNCH THE MOD BOT & WIN!!!', 'Catch the Duck!', 'Your AI companion', 'aura.pyramid'];

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const [key] = posts;
  const at = await postOf(deck, key);
  await cam.evaluate(`window.__kbDeck.show('thread:${at.thread}')`);
  await cam.until(`Boolean(document.getElementById('post-${at.seq}'))`, { label: 'the post' });
  await scrollToPost(deck, key, 60);
  let p = { x: 1240, y: 520 };
  await cam.move(p.x, p.y);
  /* Every ad title the page ever draws, however briefly. */
  await cam.evaluate(`(() => {
    const seen = (window.__deckTitles = new Set());
    new MutationObserver(() => { for (const t of document.querySelectorAll('.dw-ad-title')) seen.add(t.textContent); }).observe(document.body, { subtree: true, childList: true, characterData: true });
  })()`);
  const clean = async (when) => deck.check(`no forbidden ad was ever up ${when}`, `!${JSON.stringify(NEVER)}.some((t) => window.__deckTitles.has(t))`);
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

  /* --- the card lands, and the flock arrives -------------------------------------------------------------------------------------------------------- */
  await wait(1.2);
  await deck.check("the sheet's picture and the line under it are seen clear", `(() => {
    const hud = document.querySelector('section[aria-label="Game HUD"]').getBoundingClientRect().top, post = document.getElementById('post-${at.seq}');
    const words = post.querySelector('[data-kb-words-box]').getBoundingClientRect(), pic = post.querySelector('[data-kb-words-box] img.kb-bb-img')?.getBoundingClientRect();
    return document.querySelectorAll('.dw-ad').length === 0 && pic !== undefined && pic.height > 200 && pic.top > 0 && words.bottom > pic.bottom && words.bottom < hud;
  })()`);
  deck.still('the post before the card lands');
  deck.note.playedAt = deck.t;
  deck.note.play = await deck.play({ seat: 'accountant', card: 'adflock', seq: at.seq, thread: at.thread });
  await landed(deck, key, { label: 'adflock' });
  for (let i = 0; i < 3 * F && (await cam.evaluate(count)) === 0; i++) await deck.frame();
  await deck.check('an ad popped onto the post', `${count} === 1`);
  const arrived = [1];
  for (let i = 0; i < 8 * F && arrived.at(-1) < DEALT.length; i++) { await deck.frame(); const now = await cam.evaluate(count); if (now !== arrived.at(-1)) arrived.push(now); }
  deck.assert(`the whole flock arrived, one window at a time (${arrived.join(', ')})`, arrived.length === DEALT.length && arrived.every((c, i) => c === i + 1));
  deck.note.dealt = (await ads()).map((a) => a.title);
  deck.assert(`the deal is the seed's (${deck.note.dealt.join(', ')})`, JSON.stringify(deck.note.dealt) === JSON.stringify(DEALT));
  await clean('as the flock arrived');
  await wait(0.4);
  deck.still('popup: the flock over the post');

  /* --- a call to action opens another ad ------------------------------------------------------------------------------------------------------------- */
  const PLAIN = 'Doctors HATE this card';
  const cta = await inAd(PLAIN, '.dw-ad-cta');
  deck.assert('the plain ad\'s call to action is in reach', cta !== null && await onTop(PLAIN, cta, 'button'));
  await go(cta, 0.45);
  await click(4);
  await deck.check('a press of a call to action opened one more ad', `${count} === ${DEALT.length + 1}`);
  deck.note.afterCta = (await ads()).map((a) => a.title);
  await clean('once the call to action opened another');
  await wait(0.35);

  /* --- a plain × closes its window ------------------------------------------------------------------------------------------------------------------- */
  const px = await inAd(PLAIN, '.dw-ad-x');
  deck.assert('the plain ad\'s × is in reach', px !== null && await onTop(PLAIN, px, 'button'));
  await go(px, 0.3);
  await click(4);
  await deck.check('its × closed it', `${count} === ${DEALT.length}`);
  await wait(0.2);

  /* --- a dodging × leaps twice, and the third press closes it ---------------------------------------------------------------------------------------- */
  const DODGER = 'Congratulations!!!';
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
  await deck.check('the third press closed it', `${count} === ${DEALT.length - 1}`);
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
  await deck.check('closing it spawned another: as many windows as before', `${count} === ${DEALT.length - 1}`);
  await deck.check('the closed hydra window is gone', `!(${stillThere})`);
  deck.note.afterHydra = (await ads()).map((a) => a.title);
  await clean('once the hydra opened another');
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
  /* Over the Wiggler sheet, clear of the label and of the post's own line. */
  await go({ x: grab.x - 250, y: grab.y + 175 }, 0.75);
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
    /* Turning at a wall he folds, and a neighbor slides under the hand: it follows its segment until 4 px about it on every side are that segment's too. */
    const clear = () => cam.evaluate(`[[0, 0], [-4, 0], [4, 0], [0, -4], [0, 4]].every(([x, y]) => document.elementFromPoint(${p.x} + x, ${p.y} + y)?.getAttribute('aria-label') === 'Wiggler segment ${k} of 4')`);
    for (let w = 0; w < 1.5 * F && !(await clear()); w++) { await deck.frame(); p = await read(); await cam.move(p.x, p.y); }
    deck.assert(`the hand is on segment ${k} alone`, await clear());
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
  await clean('by the end');
  await endTake(deck, 0.9);
  deck.still('the end: the empty window and the flock');
}

/** The score has sound where the card lands (the span holds the sting and the first popup; the level does not tell them apart). */
export function after(deck, { wav }) {
  const at = deck.note.playedAt;
  const rms = wav.rms(at, at + 1.45);
  deck.assert(`the 1.45 s from the play are not silent (RMS ${rms.toFixed(4)})`, rms > 0.002);
}
