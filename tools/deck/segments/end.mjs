/**
 * The end card (instances/divided-world/ui/deck/EndCard.tsx; issue #2545): the stage's `view=end`, 5 s. The coin's line runs out across the picture, the coin
 * spins in and settles, the title's plates wipe in as the card titles do, and a glint crosses the coin; then it stands to be read, the coin still turning
 * slightly and the haze moving behind. The music's fade takes the picture out. Nothing is pointed at or pressed. The sheet's entry names no look, so it is the
 * stage's default: the house theme.
 */
export const stage = { view: 'end' };
/** The sheet names no post for this take: it films the stage's own thread (tools/deck/segments.test.mjs). */
export const posts = [];

const FRAMES = `[...document.querySelectorAll('canvas.kb-smoke-motion-canvas')].map((c) => c.getAttribute('data-kb-motion-frame'))`;
/** Where the card's movements have got to: the latest time any of them holds, in ms, and how many there are. */
const CLOCK = `(() => { const a = document.querySelector('.kb-deck-end').getAnimations({ subtree: true }); return { n: a.length, at: Math.max(...a.map((x) => Number(x.currentTime))) }; })()`;
/** The coin's turn about its upright, in degrees. */
const TURN = `(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.kb-deck-end-coin')).transform); return Math.atan2(-m.m13, m.m11) * 180 / Math.PI; })()`;
/** What stands wrong once the card has come in: a word or plate not in its place or cut off by the frame, or the line off the coin's middle or short of a side. */
const WRONG = `(() => {
  const wrong = [], of = (s) => document.querySelector('.kb-deck-end ' + s), box = (s) => of(s).getBoundingClientRect();
  for (const s of ['h1 > span', 'h1 > span + span', 'p', '.kb-deck-back', '.kb-deck-front', '.kb-deck-end-site > .kb-deck-slab', '.kb-deck-end-drop']) {
    if (of(s).getAnimations().some((a) => a.playState !== 'finished')) wrong.push(s + ' is still coming in');
    const b = box(s);
    if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) wrong.push(s + ' is cut off by the frame');
  }
  const line = box('.kb-deck-end-line'), coin = box('.kb-deck-end-drop');
  if (Math.abs((line.top + line.bottom) - (coin.top + coin.bottom)) > 0.1) wrong.push('the line is off the middle of the coin');
  if (Math.abs(line.left) > 0.1 || Math.abs(line.right - innerWidth) > 0.1) wrong.push('the line stops short of a side');
  return wrong;
})()`;

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  await deck.start();
  const seen = [], turns = [];
  const haze = async (label) => {
    const f = await cam.evaluate(FRAMES);
    deck.assert(`the haze's loop is ready at ${label} (frames ${f.join(', ') || 'none'})`, f.length > 0 && f.every((v) => v !== null && Number.isFinite(Number(v))));
    seen.push(Number(f[0]));
  };
  const onClock = async () => {
    const c = await cam.evaluate(CLOCK);
    deck.assert(`the card's movements are on the film's clock (${c.n} of them, the latest at ${c.at.toFixed(1)} ms)`, c.n > 0 && Math.abs(c.at - deck.t * 1000) <= 1000 / F + 1);
  };
  /* The card has been standing since the stage drew it: it starts over on the film's first frame. */
  await cam.evaluate('window.__kbDeck.playEnd()');
  await deck.frame();
  await deck.check('the title and the address are on the page', `(() => { const t = document.querySelector('.kb-deck-end')?.textContent ?? ''; return t.includes('Divided World') && t.includes('dw.gripe'); })()`);
  await onClock();
  await haze('0 s');
  deck.still('0 s: the haze, before the line');
  await deck.run(1 - 1 / F);
  deck.still('1 s: the coin spinning in, the plates wiping');
  await deck.run(1.45);
  deck.still('2.45 s: the glint');
  await deck.run(0.55);
  const wrong = await cam.evaluate(WRONG);
  deck.assert(`the card has come in, whole and level${wrong.length ? `: ${wrong.join('; ')}` : ''}`, wrong.length === 0);
  await haze('3 s');
  turns.push(await cam.evaluate(TURN));
  deck.still('3 s: all in, standing to be read');
  await deck.run(2 - 1 / F);
  const before = await cam.evaluate(TURN);
  await deck.frame();
  turns.push(await cam.evaluate(TURN));
  await onClock();
  await haze('5 s');
  deck.still('5 s: the end');
  deck.assert(`the coin is still turning at the end (${turns.map((t) => t.toFixed(1)).join(' to ')} degrees, and ${(turns[1] - before).toFixed(3)} in the last frame)`, turns[1] > turns[0] && turns[1] > before);
  deck.assert(`the haze is at three different frames at 0 s, 3 s and 5 s (${seen.join(', ')})`, new Set(seen).size === 3);
  deck.note.haze = { frames: seen, fps: F };
}
