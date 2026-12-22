/**
 * THIS (Effects Deck segment 14-this): Chadluminum points at "single chip" through the play form, the highlighter swipe and the note land, two more
 * THISes (Snuckles, Serious Deer) land live until three are on the one post, then a reader sees the post. The play form is worked from the HUD's hand
 * with real pointer presses; opening it happens before the film starts (held frames would put the score out of step), so the film shows the form's
 * choices: the phrase selected, the words typed, the button pressed.
 */
import { glide, seeded } from '../../hype/pointer.mjs';

const POST = '00000000-0000-4000-8000-00000000000f';
export const posts = [POST];

const CARD = 'this';
/* The thread of post 000f in the deck's world, so the stage opens on it (`take` shows it if the world's order is another). */
export const stage = { view: 'thread:1' };

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (e) => cam.evaluate(e);
  const at = await deck.find(POST);

  /* The seat change and the form's driving: local, to be swapped for tools/deck/take.mjs's `seatAs` and `playThroughForm` once they are on main. */
  const seatAs = async (key) => {
    /* The page follows the session by itself (the HUD, the hand), so the thread is redrawn only when it is not the one on screen: a redraw leaves the old tree standing under the frozen clock. */
    await ev(`(async () => { const d = window.__kbDeck; const account = ${key === null ? 'd.reader' : `d.seats[${JSON.stringify(key)}].account`};
      d.fake.signInAs(account); await d.look(${JSON.stringify(deck.entry.look)}, ${JSON.stringify(deck.entry.mode)}); await d.fake.closeCue(${JSON.stringify(CARD)});
      if (!document.getElementById('post-${at.seq}')?.textContent.includes('single chip')) d.show('thread:${at.thread}'); })()`);
    await cam.until(`Boolean(document.getElementById('post-${at.seq}'))`, { label: `the thread drawn as ${key ?? 'a reader'}` });
  };
  /** The frames the film does not take: the page's time moves, nothing is written. */
  const hold = async (n) => { for (let i = 0; i < n; i++) await cam.frame(false); };
  const rect = (sel) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, width: r.width, height: r.height }; })()`);
  let pointer = { x: 1100, y: 640 };
  const clickUnfilmed = async (sel) => {
    await cam.until(`Boolean(document.querySelector(${JSON.stringify(sel)}))`, { label: sel });
    await hold(30);
    pointer = await rect(sel);
    await cam.move(pointer.x, pointer.y); await hold(10);
    await cam.press(); await hold(4); await cam.release(); await hold(40);
  };

  /* --- the hand and the form, unfilmed ------------------------------------------------------------------------------------------------------------------ */
  /* Signing out and in again makes the HUD read the seat's hand, which the seed filled without a poke. */
  await ev(`(() => { const d = window.__kbDeck; const a = d.seats.wholesome.account; d.fake.seed.cards(a, { this: 1 }); d.fake.seed.wallet(a, 500); d.fake.signInAs(d.reader); })()`);
  await hold(30);
  await seatAs('wholesome');
  await hold(60);
  await clickUnfilmed('.kb-hud-hand');
  await clickUnfilmed(`li.kb-hand-card[data-kb-card="${CARD}"] > button`);
  await clickUnfilmed(`#post-${at.seq} .kb-ghost-mark[data-kb-card="${CARD}"]`);
  await cam.until(`Boolean(document.querySelector('.kb-play-dialog [data-kb-post-words]'))`, { label: 'the play form open' });
  await hold(60);

  /* The ends of the phrase in the form's copy of the post's words. */
  const span = await ev(`(() => { const el = document.querySelector('.kb-play-dialog [data-kb-post-words]'); const t = el.firstChild; const i = t.data.indexOf('single chip'); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 'single chip'.length); const b = r.getBoundingClientRect(); return { from: { x: b.left + 2, y: b.top + b.height / 2 }, to: { x: b.right - 2, y: b.top + b.height / 2 } }; })()`);

  await deck.start();
  /* A trusted gesture: the page's sound is locked until it has had one (engine/ui/audio/mixer.ts). */
  cam.key(''); await cam.evaluate('void 0');
  /** A filmed glide of the pointer to `to` over `s` seconds. */
  const go = async (to, s, settle = true, seed = 3) => {
    const path = glide(pointer, to, s, { seed, settle });
    await deck.run(s, (t) => cam.move(path.at(t + 1 / F).x, path.at(t + 1 / F).y));
    pointer = to;
  };

  /* --- the form's choices, filmed ------------------------------------------------------------------------------------------------------------------------ */
  pointer = { x: span.from.x + 130, y: span.from.y + 90 };
  await cam.move(pointer.x, pointer.y);
  await deck.frame();
  deck.still('the play form: THIS on post 1');
  await go(span.from, 0.25, false);
  await cam.press();
  await go(span.to, 0.35, false, 4);
  await cam.release();
  await deck.run(0.1);
  await deck.check('the phrase field holds the selected words', `[...document.querySelectorAll('.kb-play-dialog input')][0].value === 'single chip'`);
  const words = await ev(`(() => { const r = [...document.querySelectorAll('.kb-play-dialog input')][1].getBoundingClientRect(); return { x: r.left + 60, y: r.top + r.height / 2 }; })()`);
  await go(words, 0.2, true, 5);
  await cam.press(); await deck.run(0.04); await cam.release();
  const rnd = seeded(14);
  for (const ch of 'so true') {
    cam.key(ch);
    await deck.run(0.05 + rnd() * 0.05);
  }
  await deck.check('the words field holds the typed words', `[...document.querySelectorAll('.kb-play-dialog input')][1].value === 'so true'`);
  deck.still('phrase selected and words typed');
  /* The button is below the fold of the form: the wheel brings it up. */
  const SUBMIT = '.kb-play-dialog button[type="submit"]';
  /* The form is scrolled by assigning its scrolling element's `scrollTop`, eased over the frames (a wheel is not answered under the frozen clock). */
  const SCROLLER = `(() => { let el = document.querySelector('${SUBMIT}').parentElement; while (el && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement; return el; })()`;
  const left = await ev(`document.querySelector('${SUBMIT}').getBoundingClientRect().bottom - (window.innerHeight - 60)`);
  if (left > 0) {
    const from = await ev(`${SCROLLER}.scrollTop`);
    const n = Math.round(0.35 * F);
    for (let i = 1; i <= n; i++) { const u = i / n, e = u * u * (3 - 2 * u); await ev(`${SCROLLER}.scrollTop = ${from + left * e}`); await deck.frame(); }
    await deck.run(0.1);
  }
  const button = await rect(SUBMIT);
  deck.assert(`the form's button is in view (${Math.round(button.y)} px)`, button.y > 0 && button.y < 810);
  await go({ x: button.x, y: button.y }, 0.25, true, 6);
  await cam.press(); await deck.run(0.06); await cam.release();

  /* --- the first landing --------------------------------------------------------------------------------------------------------------------------------- */
  const landing = `document.querySelector('.kb-landing-layer') !== null`;
  let started = null;
  for (let i = 0; i < 3 * F && started === null; i++) { await deck.frame(); if (await ev(landing)) started = deck.t; }
  deck.assert('the first THIS is landing', started !== null);
  await deck.run(0.45);
  await deck.label(CARD);
  await deck.run(0.9);
  const count = (n) => `document.querySelectorAll('#post-${at.seq} [data-dw-this-note][data-placed]').length === ${n}`;
  await deck.check('one note is under its phrase', count(1));
  await deck.run(0.25);

  /* --- two more, live ------------------------------------------------------------------------------------------------------------------------------------ */
  await cam.move(1400, 200);
  await deck.play({ seat: 'snuckles', card: CARD, seq: at.seq, thread: at.thread, config: { phrase: 'pickle', words: 'the hero' }, message: 'THIS' });
  await deck.run(1.35);
  await deck.check('two notes are on the post', count(2));
  await deck.play({ seat: 'accountant', card: CARD, seq: at.seq, thread: at.thread, config: { phrase: 'Turkey', words: 'was dry' }, message: 'THIS' });
  await deck.run(1.5);
  await deck.check('three notes are on the one post', count(3));
  deck.still('three THISes on one post, as the caster sees it');

  /* --- a reader's view ----------------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(null);
  /* The reader's page settles (the look, the HUD) unfilmed. */
  await cam.until(`document.querySelector('.kb-hud-hand') !== null && ${count(3)}`, { label: 'the reader sees the three notes' });
  await hold(60);
  await cam.move(1400, 260);
  await deck.run(0.8);
  await deck.check('a reader (no character) sees the three notes and three highlights on the one post', `document.querySelectorAll('#post-${at.seq}').length === 1 && ${count(3)} && document.querySelectorAll('#post-${at.seq} [data-dw-this-piece]').length === 3 && /Make a character/i.test(document.querySelector('section[aria-label="Game HUD"]').textContent)`);
  deck.still('a reader: the three notes');
  await deck.unlabel();
  await deck.run(1.0);
}
