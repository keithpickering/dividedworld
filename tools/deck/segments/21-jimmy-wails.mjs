/**
 * 21, Jimmy Wails (instances/divided-world/ui/deck/run-sheet.json), house light, Snuckles reading "Rate my sandwich". Three seats hang an appeal on the one post,
 * live, one after another (the second and third wait for the landing before them): one drive, three banners. Then the reader turns the donation carousel by its
 * own buttons and gives to the drive.
 */
import { glide } from '../../hype/pointer.mjs';

export const stage = { view: 'thread:1' };
export const posts = ['00000000-0000-4000-8000-00000000000f'];
const POST = posts[0];

/* --- local helpers, to be swapped for tools/deck/take.mjs (PR 11) ----------------------------------------------------------------------------------------- */

/** The snapshot post `key` as seeded: the fake's Act id, its number in its thread and the thread's index. */
async function postOf(deck, key) {
  return deck.cam.evaluate(`(async () => {
    const d = window.__kbDeck, id = d.ids.acts[${JSON.stringify(key)}];
    for (let thread = 0; thread < d.threads.length; thread++) {
      const a = (await d.fake.acts(d.threads[thread], 1, 100)).find((x) => x.id === id);
      if (a) return { id, seq: a.seq, thread };
    }
    throw new Error('the deck holds no post ' + ${JSON.stringify(key)});
  })()`);
}

/** Scrolls so the post's top is `top` px from the window's (by `scrollTop`: an awaited scroll never returns under the camera's frozen time). */
async function scrollToPost(deck, key, top = 90) {
  const { seq } = await postOf(deck, key);
  await deck.cam.evaluate(`(() => { const el = document.getElementById('post-${seq}'); document.scrollingElement.scrollTop += el.getBoundingClientRect().top - ${top}; })()`);
}

/**
 * The landing's hit, as an expression: the flood is mounted as the card is thrown, clipped to a circle of no radius, and opens at the hit. True once for each
 * landing, the first time it is asked after that hit.
 */
const NEW_HIT = `(() => { const el = document.querySelector('.kb-landing-flood .kb-glass-pane-face'); if (!el || el.dataset.kbHit) return false;
  const m = /circle\\(([\\d.]+)px/.exec(getComputedStyle(el).clipPath); if (!m || !(Number(m[1]) > 0)) return false; el.dataset.kbHit = '1'; return true; })()`;

/** Films until the play's landing hits (a cover's flood opens), with the label in on the hit when `label` is set. */
async function landed(deck, key, { label } = {}) {
  await postOf(deck, key);
  let hit = await deck.cam.evaluate(NEW_HIT);
  for (let i = 0; i < 6 * deck.fps && !hit; i++) { await deck.frame(); hit = await deck.cam.evaluate(NEW_HIT); }
  deck.assert('the landing hit on the post', hit);
  if (label) await deck.cam.evaluate(`window.__kbDeck.label(${JSON.stringify(label)})`);
}

/** Takes the label out and films the tail: `seconds`, at least the label's out and half a second more. */
async function endTake(deck, seconds) {
  await deck.cam.evaluate('window.__kbDeck.unlabel()');
  await deck.run(Math.max(1.2, seconds));
}

/* --- the take --------------------------------------------------------------------------------------------------------------------------------------------- */

const APPEALS = [
  ['wholesome', 'I gave my pickle to a stranger. All I have left is turkey.'],
  ['accountant', 'One chip. No one should have to lunch like this.'],
  ['snuckles', 'My sandwich scored a 4 and I cannot afford a second opinion.'],
];

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  const { seq, thread } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  let at = { x: 1330, y: 560 };
  const goTo = async (to, seconds, seed) => {
    const path = glide(at, to, seconds, { seed });
    await deck.run(seconds, (t) => cam.move(path.at(t).x, path.at(t).y));
    at = to;
    await cam.move(to.x, to.y);
  };
  const centerOf = (sel) => cam.evaluate(`(() => { const el = ${post}.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, bottom: r.bottom, disabled: Boolean(el.disabled) }; })()`);
  const tap = async () => { await cam.press(); await deck.run(0.08); await cam.release(); await deck.frame(); };

  await scrollToPost(deck, POST);
  /* A click on the empty margin: the page's sound is unlocked by the reader's first gesture, and without one no landing sounds. */
  await cam.move(24, 420);
  await cam.press();
  await cam.frame(false);
  await cam.release();
  await cam.frame(false);
  await cam.move(at.x, at.y);
  await deck.start();
  await deck.frame();
  deck.still('the start: the sandwich post, nothing on it');
  await deck.run(0.3);

  /* --- three plays, one drive ----------------------------------------------------------------------------------------------------------------------------- */
  const [first, ...more] = APPEALS;
  const plays = [await deck.play({ seat: first[0], card: 'jimmy-wails', seq, thread, message: first[1] })];
  await landed(deck, POST, { label: 'jimmy-wails' });
  const labeledAt = deck.t;
  say('first hit');
  await deck.run(0.35);
  for (const [seat, message] of more) { plays.push(await deck.play({ seat, card: 'jimmy-wails', seq, thread, message })); await deck.run(0.15); }
  deck.note.plays = plays;
  const SLIDES = `${post}.querySelectorAll('.dw-jw-slide').length`;
  const IDLE = `!document.querySelector('.kb-landing-card') && !document.querySelector('.kb-landing-flood')`;
  let quiet = 0, hits = 1;
  for (let i = 0; i < 8 * deck.fps && quiet < 20; i++) {
    await deck.frame();
    if (await cam.evaluate(NEW_HIT)) hits++;
    quiet = (await cam.evaluate(`${IDLE} && ${SLIDES} === 3`)) ? quiet + 1 : 0;
    if (deck.t - labeledAt > 3 && deck.note.unlabeledAt === undefined) { await cam.evaluate('window.__kbDeck.unlabel()'); deck.note.unlabeledAt = Number(deck.t.toFixed(3)); }
  }
  say(`landings done, ${hits} hits`);
  deck.assert(`all three landings hit and ended (${hits} hits seen)`, hits === 3 && quiet >= 20);
  await deck.check('one drive carries three banners', `${post}.querySelectorAll('.dw-jw-drive').length === 1 && ${SLIDES} === 3 && ${post}.querySelector('.dw-jw-count').textContent === '1 of 3'`);
  if (deck.note.unlabeledAt === undefined) { await cam.evaluate('window.__kbDeck.unlabel()'); deck.note.unlabeledAt = Number(deck.t.toFixed(3)); }

  /* --- the carousel turns --------------------------------------------------------------------------------------------------------------------------------- */
  /* The page comes up so the banner, its controls and the drive's amounts are all in the window. */
  const box = await cam.evaluate(`(() => { const r = ${post}.querySelector('.dw-jw').getBoundingClientRect(); const d = ${post}.querySelector('.dw-jw-drive').getBoundingClientRect(); return { top: r.top, bottom: d.bottom, from: document.scrollingElement.scrollTop, h: innerHeight }; })()`);
  deck.note.layout = box;
  const down = Math.max(0, Math.min(box.top - 70, box.bottom - (box.h - 130)));
  await deck.run(0.5, (t) => cam.evaluate(`document.scrollingElement.scrollTop = ${box.from} + ${down} * ${((u) => u * u * (3 - 2 * u))(Math.min(1, (t + 1 / 60) / 0.5))}`));
  deck.still('three appeals, one drive: 1 of 3');
  const count = () => cam.evaluate(`${post}.querySelector('.dw-jw-count').textContent`);
  let next = await centerOf('[aria-label="Next appeal"]');
  await goTo(next, 0.6, 3);
  for (const n of [2, 3]) {
    /* The banners' heights differ, and the controls move with them. */
    next = await centerOf('[aria-label="Next appeal"]');
    if (Math.hypot(next.x - at.x, next.y - at.y) > 3) await goTo(next, 0.25, 4 + n);
    await tap();
    await deck.run(0.75);
    deck.assert(`the carousel turned to ${n} of 3 (${await count()})`, (await count()) === `${n} of 3`);
    deck.still(`turned: ${n} of 3`);
  }

  /* --- one gift to the one drive -------------------------------------------------------------------------------------------------------------------------- */
  /* Up once more, so the drive's amounts and its donor wall clear the HUD. */
  const low = await cam.evaluate(`(() => ({ bottom: ${post}.querySelector('.dw-jw-drive').getBoundingClientRect().bottom, from: document.scrollingElement.scrollTop }))()`);
  const more2 = Math.max(0, low.bottom - 540);
  await deck.run(0.5, (t) => cam.evaluate(`document.scrollingElement.scrollTop = ${low.from} + ${more2} * ${((u) => u * u * (3 - 2 * u))(Math.min(1, (t + 1 / 60) / 0.5))}`));
  const gift = await centerOf('[aria-label="Give 0.25 Aura to this drive"]');
  deck.assert('the reader can give to the drive', gift !== null && !gift.disabled);
  await goTo(gift, 0.55, 9);
  await tap();
  await deck.run(0.6);
  await deck.check('the drive shows the gift', `/Raised 0\\.25 in 1 gift/.test(${post}.querySelector('.dw-jw-total').textContent) && ${post}.querySelectorAll('.dw-jw-wall li').length === 1`);
  await goTo({ x: gift.x + 330, y: gift.y + 40 }, 0.5, 11);
  deck.still('the end: the drive with its first gift');
  await endTake(deck, 1.2);
}

/** The landings are heard: the rendered score is not silent. */
export async function after(deck, { wav }) {
  deck.assert(`the film has sound (WAV peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
