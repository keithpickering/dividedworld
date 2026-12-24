/**
 * The end card (instances/divided-world/ui/deck/EndCard.tsx; issue #2545): the stage's `view=end`, 5 s. The coin's line runs out across the picture, the board's
 * six themes open one over another above it, ending on House, the coin spins in and settles, the title's plates wipe in as the card titles do, and a glint
 * crosses the coin; then it stands to be read, the coin still turning slightly and the haze moving behind. The music fades out over it (tools/deck/edit.mjs);
 * the picture does not. Nothing is pointed at or pressed. The sheet's entry names no look, so it is the stage's default: the house theme.
 */
import { settle } from '../../hype/stage.mjs';

export const stage = { view: 'end' };
/** The sheet names no post for this take: it films the stage's own thread (tools/deck/segments.test.mjs). */
export const posts = [];

/**
 * Where the haze's loop starts, in seconds of its own time. The odd 240th keeps the film's frames off the instants the loop (24 frames a second) changes picture,
 * where the clock's last fraction of a millisecond would choose between two.
 */
const HAZE_FROM = 5 + 1 / 240;
const FRAMES = `[...document.querySelectorAll('canvas.kb-smoke-motion-canvas')].map((c) => c.getAttribute('data-kb-motion-frame'))`;
/** Takes the card's movements (end.css) in hand, stopped, for `POSE`; answers how many there are. */
const HOLD = `(() => { window.__endCard = document.querySelector('.kb-deck-end').getAnimations({ subtree: true }); for (const a of window.__endCard) a.pause(); return window.__endCard.length; })()`;
/** Puts every one of them at `ms` from the card's start. */
const POSE = (ms) => `(() => { for (const a of window.__endCard) a.currentTime = ${ms}; })()`;
/** The coin's turn about its upright, in degrees. */
const TURN = `(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.kb-deck-end-coin')).transform); return Math.atan2(-m.m13, m.m11) * 180 / Math.PI; })()`;
/** What stands wrong once the card has come in: a word or plate not in its place or cut off by the frame, or the line off the coin's middle or short of a side. */
const WRONG = `(() => {
  const wrong = [], of = (s) => document.querySelector('.kb-deck-end ' + s), box = (s) => of(s).getBoundingClientRect();
  for (const s of ['h1 > span', 'h1 > span + span', 'p', '.kb-deck-back', '.kb-deck-front', '.kb-deck-end-site > .kb-deck-slab', '.kb-deck-end-drop']) {
    if (of(s).getAnimations().some((a) => a.currentTime < a.effect.getComputedTiming().endTime)) wrong.push(s + ' is still coming in');
    const b = box(s);
    if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) wrong.push(s + ' is cut off by the frame');
  }
  const line = box('.kb-deck-end-line'), coin = box('.kb-deck-end-drop');
  if (Math.abs((line.top + line.bottom) - (coin.top + coin.bottom)) > 0.1) wrong.push('the line is off the middle of the coin');
  if (Math.abs(line.left) > 0.1 || Math.abs(line.right - innerWidth) > 0.1) wrong.push('the line stops short of a side');
  const half = box('.kb-deck-end-skins'), banners = [...document.querySelectorAll('.kb-deck-end-skins .kb-banner')];
  /* The page is House, so with the themes' sheet not on the page every banner has House's ground (each theme's own value is Skins.test.tsx's). */
  const ground = (el) => getComputedStyle(el).getPropertyValue('--kb-banner-bg').trim(), page = ground(document.documentElement);
  if (Math.abs(half.top) > 0.1 || Math.abs(half.bottom - line.top) > 0.1) wrong.push('the themes do not end at the line');
  if (banners.length !== 6) wrong.push('there are ' + banners.length + ' themes');
  for (const b of banners) {
    const r = b.getBoundingClientRect(), key = b.parentElement.dataset.skin;
    if ([r.left - half.left, r.top - half.top, r.right - half.right, r.bottom - half.bottom].some((d) => Math.abs(d) > 0.1)) wrong.push(key + ' does not fill the half');
    if ((ground(b) === page) !== (key === 'house')) wrong.push(key + ' has not its own ground');
  }
  return wrong;
})()`;

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  /* The haze is still coming up, and the card still coming in, as the shooter hands the stage over: both are let finish, so the film starts from the same page each time. */
  await settle(cam, 3 * F);
  await deck.start();
  const seen = [], turns = [];
  const haze = async (label) => {
    const f = await cam.evaluate(FRAMES);
    deck.assert(`the haze's loop is ready at ${label} (frames ${f.join(', ') || 'none'})`, f.length > 0 && f.every((v) => v !== null && Number.isFinite(Number(v))));
    seen.push(Number(f[0]));
  };
  /*
   * The card and the haze have been playing since the stage drew them, on the wall clock. Both start again on the film's first frame, and the card is put at each
   * frame's own time, so two shoots are the same: left to run, the browser's timeline is a tenth of a millisecond off the film's, and not by the same each time.
   */
  const held = await cam.evaluate(HOLD);
  deck.assert(`the card's movements are held (${held} of them)`, held > 0);
  await cam.evaluate(`window.__kbDeck.hazeAt(${HAZE_FROM})`);
  const run = async (frames) => { for (let i = 0; i < frames; i++) { await cam.evaluate(POSE(deck.t * 1000)); await deck.frame(); } };
  await run(1);
  await deck.check('the title and the address are on the page', `(() => { const t = document.querySelector('.kb-deck-end')?.textContent ?? ''; return t.includes('Divided World') && t.includes('dw.gripe'); })()`);
  await haze('0 s');
  deck.still('0 s: the haze, before the line');
  await run(0.5 * F - 1);
  deck.still('0.5 s: Fan Site, the first theme, open above the line');
  await run(0.5 * F);
  deck.still('1 s: Midnight opening over the flames, the coin spinning in, the plates wiping');
  await run(1.45 * F);
  deck.still('2.45 s: the glint');
  await run(0.55 * F);
  const wrong = await cam.evaluate(WRONG);
  deck.assert(`the card has come in, whole and level${wrong.length ? `: ${wrong.join('; ')}` : ''}`, wrong.length === 0);
  await haze('3 s');
  turns.push(await cam.evaluate(TURN));
  deck.still('3 s: all in, standing to be read');
  await run(2 * F - 1);
  const before = await cam.evaluate(TURN);
  await run(1);
  turns.push(await cam.evaluate(TURN));
  await haze('5 s');
  deck.still('5 s: the end');
  deck.assert(`the coin is still turning at the end (${turns.map((t) => t.toFixed(1)).join(' to ')} degrees, and ${(turns[1] - before).toFixed(3)} in the last frame)`, turns[1] > turns[0] && turns[1] > before);
  deck.assert(`the haze is at three different frames at 0 s, 3 s and 5 s (${seen.join(', ')})`, new Set(seen).size === 3);
  deck.note.haze = { frames: seen, fps: F };
}
