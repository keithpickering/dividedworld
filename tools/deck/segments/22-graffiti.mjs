/**
 * 22, Graffiti (instances/divided-world/ui/deck/run-sheet.json), hot-rod, seat roboto reading the vending machine post. Snuckles's play makes the post a wall with a
 * first tag, D-Guy adds to it, and the reader scrubs a patch clear with the sponge. A reader's scrub is on their own screen only (graffiti/Effect.tsx): the wall's
 * saved Acts are checked to be what they were.
 *
 * The first tag goes with the play (`deck.play`'s `first`): a surface card is refused without its first draw.
 */
import { buzz, glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

export const posts = ['00000000-0000-4000-8000-00000000000a'];
const POST = posts[0];

/* --- the wall --------------------------------------------------------------------------------------------------------------------------------------------- */

/** A call to the fake as `seat`'s player, the page's own player signed back in at once. The script sees `d`, `fake` and `s` (the seat). */
const asSeat = (deck, seat, script) => deck.cam.evaluate(`(async () => {
  const d = window.__kbDeck, fake = d.fake, s = d.seats[${JSON.stringify(seat)}];
  fake.signInAs(s.account);
  try { ${script} } finally { fake.signInAs(d.seat === null ? d.reader : d.seats[d.seat].account); }
})()`);

/** Strokes are written in shares of the post's content area (0 to 1, across and down) and sent in ems from its center. */
const draw = (box, strokes) => ({
  box,
  groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: strokes.map(([can, cap, points]) => ({ can, cap, points: points.map(([x, y]) => [Math.round((x - 0.5) * box.w * 100) / 100, Math.round((y - 0.5) * box.h * 100) / 100]) })) }],
});
const wave = (x0, x1, y, amp, turns) => Array.from({ length: 60 }, (_, i) => [x0 + (x1 - x0) * (i / 59), y + amp * Math.sin((i / 59) * Math.PI * 2 * turns)]);

/** The first tag: a big red wave, a lime underline and "HUM" in teal. */
const FIRST = [
  ['red', 'fat', wave(0.34, 0.95, 0.3, 0.1, 1.5)],
  ['teal', 'stock', [[0.06, 0.25], [0.06, 0.8]]], ['teal', 'stock', [[0.13, 0.25], [0.13, 0.8]]], ['teal', 'stock', [[0.06, 0.52], [0.13, 0.52]]],
  ['teal', 'stock', [[0.17, 0.25], [0.17, 0.72], [0.19, 0.8], [0.22, 0.8], [0.24, 0.72], [0.24, 0.25]]],
  ['teal', 'stock', [[0.28, 0.8], [0.28, 0.25], [0.325, 0.6], [0.37, 0.25], [0.37, 0.8]]],
  ['yellow', 'stock', wave(0.42, 0.9, 0.78, 0.05, 3)],
];
/** The second character's: a flat note and its sound lines in pink and orange. */
const SECOND = [
  ['pink', 'stock', [[0.62, 0.42], [0.62, 0.9], [0.66, 0.82], [0.66, 0.68], [0.62, 0.7]]],
  ['orange', 'stock', wave(0.7, 0.94, 0.56, 0.08, 2)],
];

/* --- the take --------------------------------------------------------------------------------------------------------------------------------------------- */

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  const { seq, thread } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  let at = { x: 1320, y: 560 };
  const goTo = async (to, seconds, seed) => {
    const path = glide(at, to, seconds, { seed });
    await deck.run(seconds, (t) => cam.move(path.at(t).x, path.at(t).y));
    at = to;
    await cam.move(to.x, to.y);
  };

  await scrollToPost(deck, POST);
  await cam.move(24, 420);
  await deck.start();
  await gesture(deck);
  await cam.move(at.x, at.y);
  await deck.frame();
  deck.still('the start: the post before the wall');
  await deck.run(0.3);

  /* --- the wall under the post ---------------------------------------------------------------------------------------------------------------------------- */
  const box = await cam.evaluate(`(() => { const a = ${post}.querySelector('[data-kb-content-area]'); const em = parseFloat(getComputedStyle(a.querySelector('.kb-bbcode') ?? a).fontSize); return { w: Math.round((a.clientWidth / em) * 100) / 100, h: Math.round((a.clientHeight / em) * 100) / 100, px: { w: a.clientWidth, h: a.clientHeight, em } }; })()`);
  deck.note.box = box;
  const sent = { w: box.w, h: box.h };
  /* A real play of the card on the post is landed in the place of the take's own. Its replay carries no strokes: the first tag is drawn on it as Snuckles once it has landed. */
  const [real] = await realPlays(deck, 'graffiti', posts);
  deck.note.play = real ? await deck.replay(real.id) : await deck.play({ seat: 'snuckles', card: 'graffiti', seq, thread, first: draw(sent, FIRST) });
  const labeledAt = await landed(deck, POST, { label: 'graffiti' });
  const IDLE = `!document.querySelector('.kb-landing-card') && !document.querySelector('.kb-landing-flood')`;
  const INK = (x0, y0, x1, y1) => `(() => { const c = ${post}.querySelector('.kb-graffiti-ink'); if (!c || !c.width) return 0;
    const r = c.getBoundingClientRect(), k = c.width / r.width;
    const d = c.getContext('2d').getImageData(Math.max(0, Math.round((${x0} - r.left) * k)), Math.max(0, Math.round((${y0} - r.top) * k)), Math.max(1, Math.round((${x1} - ${x0}) * k)), Math.max(1, Math.round((${y1} - ${y0}) * k))).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; })()`;
  const ALL = `(() => { const c = ${post}.querySelector('.kb-graffiti-ink'); if (!c || !c.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; })()`;
  for (let i = 0; i < 4 * deck.fps && !(await cam.evaluate(IDLE)); i++) await deck.frame();
  if (real) await asSeat(deck, 'snuckles', `
    const done = await fake.draw(${JSON.stringify(deck.note.play)}, s.character, ${JSON.stringify(draw(sent, FIRST))});
    if (!done.ok) throw new Error('the first tag was refused: ' + done.error);
    return true;`);
  await deck.run(0.4);
  const one = await cam.evaluate(ALL);
  await deck.check(`the landing is over and the post is a wall with the first tag on it (${one} painted px)`, `${IDLE} && ${one} > 2000`);
  deck.still('the wall under the post: the first tag');

  /* --- a second character adds to it ----------------------------------------------------------------------------------------------------------------------- */
  await asSeat(deck, 'tweener', `
    const done = await fake.draw(${JSON.stringify(deck.note.play)}, s.character, ${JSON.stringify(draw(sent, SECOND))});
    if (!done.ok) throw new Error('the second tag was refused: ' + done.error);
    return true;`);
  await deck.run(0.7);
  const two = await cam.evaluate(ALL);
  deck.assert(`D-Guy's tag is on the wall too (${one} then ${two} painted px)`, two > one + 500);
  if (deck.t - labeledAt < 3) await deck.run(3 - (deck.t - labeledAt));
  await cam.evaluate('window.__kbDeck.unlabel()');

  /* --- the reader scrubs a patch clear --------------------------------------------------------------------------------------------------------------------- */
  const saved = `(async () => { const s = await window.__kbDeck.fake.surfaceActs(${JSON.stringify(deck.note.play)}); return JSON.stringify([s.covered, s.acts.map((a) => a.id)]); })()`;
  const before = await cam.evaluate(saved);
  const area = await cam.evaluate(`(() => { const r = ${post}.querySelector('[data-kb-content-area]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  /* The patch is over the "HU" at the left of the tag: small enough that the hand goes over each letter several times. */
  const patch = { x: area.x + area.w * 0.04, y: area.y + area.h * 0.22, w: area.w * 0.2, h: area.h * 0.62 };
  const inPatch = INK(patch.x, patch.y, patch.x + patch.w, patch.y + patch.h);
  const paintedBefore = await cam.evaluate(inPatch);
  deck.assert(`the patch is painted before the scrub (${paintedBefore} px)`, paintedBefore > 500);
  /* The press is on paint: the first leg of the H. */
  const first = { x: area.x + area.w * 0.06, y: area.y + area.h * 0.45 };
  await goTo(first, 0.7, 7);
  await cam.press();
  await deck.frame();
  /* Calm, then hard, then tiring. */
  const legs = [[1.0, 0.35, 11], [2.6, 0.85, 12], [1.2, 0.3, 13]];
  let sweep = 0;
  for (const [seconds, energy, seed] of legs) {
    const hand = buzz({ box: patch, seed, from: at, energy });
    await deck.run(seconds, async () => {
      /* The hand is shown the patch a row at a time, down and back up, so no part of it is left. */
      sweep += 1 / deck.fps;
      const u = (sweep * 0.75) % 2, row = u < 1 ? u : 2 - u;
      hand.seek({ x: patch.x + patch.w * (0.5 + 0.35 * Math.sin(sweep * 9)), y: patch.y + patch.h * (0.08 + 0.84 * row) });
      const p = hand.step(1 / deck.fps);
      at = { x: Math.max(patch.x - 20, Math.min(patch.x + patch.w + 20, p.x)), y: Math.max(area.y + 6, Math.min(area.y + area.h - 6, p.y)) };
      await cam.move(at.x, at.y);
    });
    if (seed === 12) { say(`mid scrub: ${await cam.evaluate(inPatch)} of ${paintedBefore} px`); deck.still('the scrub at its hardest'); }
  }
  await cam.release();
  await deck.frame();
  await goTo({ x: patch.x + patch.w + 260, y: area.y + area.h + 90 }, 0.6, 17);
  await deck.run(0.8);
  const paintedAfter = await cam.evaluate(inPatch);
  deck.assert(`the patch is clear (${paintedAfter} of ${paintedBefore} px left)`, paintedAfter < paintedBefore * 0.12);
  const rest = await cam.evaluate(ALL);
  deck.assert(`the rest of the wall is still painted (${rest} px)`, rest > (two - paintedBefore) * 0.7);
  deck.assert('the scrub is the reader\'s screen only: the saved wall is what it was', (await cam.evaluate(saved)) === before);
  deck.still('the end: a patch scrubbed clear, the words readable');
  /* The take's last sounds are scheduled a little past 0.9 s after the still: a shorter foot ends the film before them and the score is refused. */
  await endTake(deck, 1.2);
}

export async function after(deck, { wav }) {
  deck.assert(`the film has sound (WAV peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
