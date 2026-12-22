/**
 * Time Machine (Effects Deck segment 16-time-machine): Snuckles sends post 3 back to the way it was first posted, through the play form; the rewind streaks
 * run, the VHS frame stays, then a reader sees it. The snapshot's post has no edits, so its author's character (held by the deck's `others` account) is given
 * two through the fake's seed before the film: a rewind needs an earlier version. The play form is worked from the HUD's hand with real pointer presses;
 * opening it happens before the film starts (held frames would put the score out of step), so the film shows the form's choice and its button.
 */
import { glide } from '../../hype/pointer.mjs';

const POST = '00000000-0000-4000-8000-00000000000c';
export const posts = [POST];

const CARD = 'time-machine';
/* The thread of post 000c in the deck's world, so the stage opens on it (`take` shows it if the world's order is another). */
export const stage = { view: 'thread:0' };
const DAY = 86_400_000;
const FIRST = 'I have been told I hum too.';
const EDITS = ['I have been told I hum too. Mostly off key.', 'I have never hummed in my life. Stop asking.'];

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (e) => cam.evaluate(e);
  const at = await deck.find(POST);
  const body = `document.querySelector('#post-${at.seq} .kb-act-main')`;

  /* The seat change and the form's driving: local, to be swapped for tools/deck/take.mjs's `seatAs` and `playThroughForm` once they are on main. */
  const scrollTo = (top = 110) => ev(`(() => { const el = document.getElementById('post-${at.seq}'); document.scrollingElement.scrollTop += el.getBoundingClientRect().top - ${top}; })()`);
  /* The page follows the session by itself (the HUD, the hand), so the thread is redrawn only when it is not the one on screen: a redraw leaves the old tree standing under the frozen clock. */
  const seatAs = async (key) => {
    await ev(`(async () => { const d = window.__kbDeck; const account = ${key === null ? 'd.reader' : `d.seats[${JSON.stringify(key)}].account`};
      d.fake.signInAs(account); await d.look(${JSON.stringify(deck.entry.look)}); await d.fake.closeCue(${JSON.stringify(CARD)});
      if (!document.getElementById('post-${at.seq}')?.textContent.includes('hum')) d.show('thread:${at.thread}'); })()`);
    await cam.until(`Boolean(document.getElementById('post-${at.seq}'))`, { label: `the thread drawn as ${key ?? 'a reader'}` });
  };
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

  /* --- the post's earlier versions, the hand and the form, unfilmed -------------------------------------------------------------------------------------- */
  await ev(`(async () => { const d = window.__kbDeck; const id = d.ids.acts[${JSON.stringify(POST)}]; const [p] = (await d.fake.acts(d.threads[${at.thread}], ${at.seq}, ${at.seq}));
    d.fake.seed.edit(id, p.character, ${JSON.stringify(EDITS[0])}, { at: Date.now() - 3 * ${DAY} });
    d.fake.seed.edit(id, p.character, ${JSON.stringify(EDITS[1])}, { at: Date.now() - ${DAY} });
    const a = d.seats.snuckles.account; d.fake.seed.cards(a, { [${JSON.stringify(CARD)}]: 1 }); d.fake.seed.wallet(a, 500); d.fake.signInAs(d.reader); })()`);
  await hold(30);
  await seatAs('snuckles');
  await hold(60);
  await scrollTo();
  await hold(30);
  await deck.check("the post shows its last edit before the card", `${body}.textContent.includes('never hummed')`);
  await clickUnfilmed('.kb-hud-hand');
  await clickUnfilmed(`li.kb-hand-card[data-kb-card="${CARD}"] > button`);
  await clickUnfilmed(`#post-${at.seq} .kb-ghost-mark[data-kb-card="${CARD}"]`);
  await cam.until(`document.querySelectorAll('.kb-play-dialog input[type="radio"]').length >= 2`, { label: 'the play form offers the points' });
  await hold(60);

  await deck.start();
  /* A trusted gesture: the page's sound is locked until it has had one (engine/ui/audio/mixer.ts). */
  cam.key(''); await cam.evaluate('void 0');
  const go = async (to, s, seed) => {
    const path = glide(pointer, to, s, { seed });
    await deck.run(s, (t) => cam.move(path.at(t + 1 / F).x, path.at(t + 1 / F).y));
    pointer = to;
  };

  /* --- the version picked, filmed ------------------------------------------------------------------------------------------------------------------------ */
  const face = await ev(`(() => { const i = [...document.querySelectorAll('.kb-play-dialog label')].find((l) => l.textContent.startsWith('As first posted')); if (!i) return null; const r = i.querySelector('.kb-glass-tab').getBoundingClientRect(); return { x: r.left + Math.min(120, r.width / 2), y: r.top + r.height / 2 }; })()`);
  deck.assert('the form offers the post as first posted', face !== null);
  pointer = { x: face.x + 160, y: face.y + 130 };
  await cam.move(pointer.x, pointer.y);
  await deck.frame();
  deck.still('the play form: Time Machine, its points');
  await go(face, 0.35, 3);
  await cam.press(); await deck.run(0.06); await cam.release();
  await deck.run(0.25);
  await deck.check('the point "As first posted" is picked', `[...document.querySelectorAll('.kb-play-dialog label')].some((l) => l.textContent.startsWith('As first posted') && l.querySelector('input').checked)`);
  deck.still('version picked');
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
  await go({ x: button.x, y: button.y }, 0.3, 6);
  await cam.press(); await deck.run(0.06); await cam.release();

  /* --- the landing, the rewind, the frame ---------------------------------------------------------------------------------------------------------------- */
  let started = null;
  for (let i = 0; i < 3 * F && started === null; i++) { await deck.frame(); if (await ev(`document.querySelector('.kb-landing-layer') !== null`)) started = deck.t; }
  deck.assert('the Time Machine is landing', started !== null);
  await cam.move(1400, 220);
  let streaks = false;
  for (let i = 0; i < Math.round(0.45 * F); i++) { await deck.frame(); streaks ||= await ev(`document.querySelector('#post-${at.seq} [data-tm-streak]') !== null`); }
  await deck.label(CARD);
  for (let i = 0; i < Math.round(0.7 * F); i++) {
    await deck.frame();
    streaks ||= await ev(`document.querySelector('#post-${at.seq} [data-tm-streak]') !== null`);
    if (i === 38) { await deck.check('the streaks are running in the open (the landing flood receding)', `document.querySelector('#post-${at.seq} [data-tm-streak]') !== null`); deck.still('the rewind streaks'); }
  }
  deck.assert('the rewind streaked across the post', streaks);
  await deck.run(1.35);
  const FRAME = `document.querySelector('#post-${at.seq} .dw-tm-layer') !== null && /PLAY/.test(document.querySelector('#post-${at.seq} .dw-tm-readout')?.textContent ?? '') && ${body}.textContent.includes(${JSON.stringify(FIRST)}) && !${body}.textContent.includes('never hummed')`;
  await deck.check('the VHS frame holds the post as first posted', FRAME);
  deck.still('the VHS frame, as the caster sees it');

  /* --- a reader's view ----------------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(null);
  await scrollTo();
  await cam.until(FRAME, { label: 'the reader sees the tape' });
  await hold(30);
  await deck.run(1.2);
  await deck.check('a reader sees the VHS frame on the post as first posted', FRAME);
  deck.still('a reader: the VHS frame');
  await deck.unlabel();
  await deck.run(1.0);
}
