/**
 * Segment 8, Tune It Out, on a reader's page (docs/plans/2026-12-21-effects-deck-plan.md, Task 12; the run sheet's entry): the reader's seat is Serious Deer
 * (`accountant`), the card is played by Reply Guy (`tweener`) on Johnny's post, the third of the owner's thread about fangames, and the reader turns the dials by
 * keys, as e2e/tune-dial.ts does (and segments/proof.mjs's section 4), with the pointer gliding to each dial before its keys, as a hand would.
 *
 * The post wears a Feelin' Fab before the film starts, played live by another seat (Human Josh, `roboto`) and let finish landing: the set's picture of the post
 * shows it as it is, with its foil, and the foil is still on it when the set has gone. The foil's finish follows the number of Feelin' Fabs on the post (one
 * is the pearl) and not any draw.
 *
 * The wrong channels are only the owner's Hotel Mario videos (tools/deck/tuning-hand.mjs's `HOTEL_MARIO`), as the pile-up's are: the deal comes from the screens' own dice, which
 * `stage.chance` seeds with one whose deal is those, laid out for the hunt (`roadOf`; the game's pool is not changed). The take asserts it of the deal the set kept, read again after the dials
 * have turned, and of every clip it showed.
 *
 *   1. The post, at rest, shining. The card is thrown; its label goes in on the hit's frame, and out `LABEL_HOLD` s later.
 *   2. Static: the set opens on it. A reader's station, channels and dials are dealt from the screens' own dice, so the seed also names a deal that opens far
 *      from everything. Asserted: the screen is mostly snow on the first frame the set is drawn; the set's box covers the post's row and its phase is `tuning`.
 *   3. The hunt (tools/deck/tuning-hand.mjs, one for this take and the pile-up): the reader does not know where the post is. They turn through static, go
 *      past a channel, come back to it and watch; go the wrong way; catch another and watch that. Asserted of each: its clip plays, it is clear, its seam
 *      stays at the screen's edge, and it is watched for 3 s or more, to a pause in its speech. The two clips differ, and neither begins twice (`after`).
 *   4. The station: on from there, the post comes up out of the snow and the set locks. Asserted: both dials have left where they opened; the phase left
 *      `tuning` while the set was on the page; the set's picture of the post holds the foil; and the set has gone, so the post is the reader's, its foil still on it.
 *   5. The post rests.
 */
import { ARTICLE, endTake, gesture, landed, point, postOf, scrollToPost, unfilmed, waitFor } from '../take.mjs';
import { clipsBeginOnce, DIAL, hunt, oursAlone, SNOW, STATIC } from '../tuning-hand.mjs';

export const posts = ['00000000-0000-4000-a000-00000000000a'];
const [POST] = posts;
export const stage = { view: 'thread:0', chance: 'tune-it-out-623777' };

const CASTER = 'tweener';
const FABBER = 'roboto';
/** How long the label holds, in seconds, as Graffiti's does (segments/22-graffiti.mjs): it covers a corner of the set, and is gone before a clip is watched. */
const LABEL_HOLD = 3;
/**
 * What the reader does with the second wrong channel: 'watch' or 'roll past'. The owner, 2026-12-23, on the take with both watched: "If we need to cut more
 * length in the final, we can retake it again without the second 3.6s pause so they sort of roll over the second wrong channel (growing less patient)."
 * That retake is this word, a `chance` whose second channel is nearly level with its first (`roadOf` refuses this one's, which would roll by too fast to
 * know), and a shoot; the pile-up does it so. No film of this segment has been shot with it.
 * @type {'watch' | 'roll past'}
 */
const SECOND = 'watch';
/** How many of a canvas's pixels are colored, as a share: the canvas drawn small and read back. 0 where there is no canvas or nothing drawn. */
const COLORED = (find) => `(() => {
  const c = ${find};
  if (!c || !c.width || !c.height) return 0;
  const to = document.createElement('canvas'); to.width = 64; to.height = 32;
  const g = to.getContext('2d'); g.drawImage(c, 0, 0, 64, 32);
  const d = g.getImageData(0, 0, 64, 32).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 40) n++;
  return n / (64 * 32);
})()`;
export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const post = await postOf(deck, POST);
  const article = ARTICLE(post.seq);
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  await scrollToPost(deck, POST, 100);
  await cam.move(1600, 420);
  /* The Feelin' Fab already on the post as the film opens: played and landed with the film held. */
  await deck.play({ seat: FABBER, card: 'feelin-fab', seq: post.seq, thread: post.thread });
  const FOIL = `${article}.querySelector('.dw-fab-foil')`;
  await unfilmed(deck, async (tick) => {
    await waitFor(deck, tick, `${article}.querySelector('.kb-landing-card') === null && ${article}.querySelector('.dw-fab')?.dataset.kbLevel === '1' && ${COLORED(FOIL)} > 0.5`, "Feelin' Fab's landing to end, its foil on the post", 8);
    for (let i = 0; i < 2 * F; i++) await tick();
  });
  await deck.start();
  await gesture(deck);
  await deck.frame();
  await deck.check(`the post wears its Feelin' Fab before the card`, `${COLORED(FOIL)} > 0.5`);
  deck.still('start: the post before the card');
  await deck.run(0.5);
  /* The set's snow on the first frame it is drawn, kept by the page as it happens: the set may be drawn under the card still in flight. */
  await cam.evaluate(`(() => {
    const see = () => {
      const s = document.querySelector('.dw-tune-snow')?.style.getPropertyValue('--dw-snow');
      if (!s || window.__deckFirstSet) return;
      const at = (name) => Number(document.querySelector('.dw-tune [role=slider][aria-label="' + name + '"]')?.getAttribute('aria-valuenow')) / 1000;
      window.__deckFirstSet = { snow: Number(s), x: at('Fine tuning'), y: at('Vertical hold') };
    };
    new MutationObserver(see).observe(document.body, { subtree: true, childList: true, attributes: true });
  })()`);

  /* --- the throw, and the label on the hit ----------------------------------------------------------------------------------------------------------- */
  deck.note.play = await deck.play({ seat: CASTER, card: 'tune-it-out', seq: post.seq, thread: post.thread });
  await landed(deck, POST, { label: 'tune-it-out' });
  deck.note.labelAt = Number(deck.t.toFixed(3));
  say('label in on the hit');

  /* --- static ---------------------------------------------------------------------------------------------------------------------------------------- */
  const read = (name) => cam.evaluate(`(() => { const d = ${DIAL(name)}; return d ? Number(d.getAttribute('aria-valuenow')) / 1000 : null; })()`);
  const PHASE = `(() => { const s = document.querySelector('.dw-tune'); return s ? s.getAttribute('data-phase') : null; })()`;
  for (let i = 0; i < 3 * F && (await read('Fine tuning')) === null; i++) await deck.frame();
  deck.assert('the set is on the post: both dials are drawn', (await read('Fine tuning')) !== null && (await read('Vertical hold')) !== null);
  const opened = await cam.evaluate('window.__deckFirstSet');
  deck.note.opened = opened;
  deck.assert(`the set opens on static: the first frame it is drawn has the snow at ${opened?.snow}`, opened?.snow >= STATIC);
  /* The set's own deal (the reader's station, channels and dials, kept in their browser) says where the dials must go. */
  await deck.run(0.8);
  const kept = await cam.evaluate(`(() => { try { return JSON.parse(localStorage.getItem('kb-reader:${deck.note.play}')); } catch { return null; } })()`);
  deck.assert('the set kept the reader\'s station and channels', Boolean(kept?.station && kept.channels?.length >= 2));
  deck.note.set = { station: kept.station, channels: kept.channels, deal: kept.deal };
  deck.assert(`every channel the set was dealt is one of the owner's cartoons (${kept.deal?.join(', ')})`, oursAlone(kept.deal));
  await deck.run(0.8);
  await deck.check('the static covers the post: the set is over the whole of the post\'s row, still tuning', `(() => {
    const set = document.querySelector('.dw-tune'), row = ${article}?.querySelector('[data-kb-post-row]');
    if (!set || !row) return false;
    const a = set.getBoundingClientRect(), b = row.getBoundingClientRect();
    return set.getAttribute('data-phase') === 'tuning' && a.left <= b.left + 2 && a.top <= b.top + 2 && a.right >= b.right - 2 && a.bottom >= b.bottom - 2;
  })()`);
  const snow = await cam.evaluate(SNOW);
  deck.assert(`the screen is mostly static (the snow is at ${snow})`, snow >= STATIC);
  deck.still('static: the set covers the post');

  /* --- the hunt -------------------------------------------------------------------------------------------------------------------------------------- */
  let sawLock = false;
  /** @type {number | null} */
  let held = null;
  /** @type {any} */
  let locked = null;
  const dials = async () => ({ x: await read('Fine tuning'), y: await read('Vertical hold') });
  const PICTURE = `document.querySelector('.dw-tune canvas.dw-fab-foil')`;
  /* As the lock comes the screen shows the post's own picture (its roll catching, then its wobble, before the fade): kept and stilled there, with how much of it the foil colors. */
  let labeled = true;
  const watch = async () => {
    if (labeled && deck.t - deck.note.labelAt >= LABEL_HOLD) { labeled = false; await cam.evaluate('window.__kbDeck.unlabel()'); say('label out'); }
    const p = await cam.evaluate(PHASE);
    if (p !== null && p !== 'tuning') sawLock = true;
    if (p === 'catch' && locked === null) locked = await dials();
    if (p === 'degauss' && held === null) { held = await cam.evaluate(COLORED(PICTURE)); deck.still('the station: the post on the screen as the lock comes'); }
  };
  const { watched } = await hunt(deck, { kept, second: SECOND, each: watch, on: async (key, n) => { await deck.check(`the label is off the set while channel ${n} is watched`, `document.querySelector('.kb-deck-label') === null`); say(`channel ${n}: ${key}`); deck.still(`false channel ${n}: a clip playing`); } });
  for (let i = 0; i < 3 * F && (await cam.evaluate(PHASE)) !== null; i++) { await watch(); await deck.frame(); }
  deck.assert('the set locked: its phase left `tuning` while it was on the page', sawLock);
  deck.assert(`both dials have moved before the lock: Fine tuning ${opened.x} to ${locked?.x}, Vertical hold ${opened.y} to ${locked?.y}`, locked !== null && Math.abs(locked.x - opened.x) > 0.01 && Math.abs(locked.y - opened.y) > 0.01);
  deck.assert(`the two false channels are different clips (${deck.note.caught.join(', ')}), ${SECOND === 'watch' ? 'both' : 'the first'} watched`, new Set(deck.note.caught).size === 2 && watched.length === (SECOND === 'watch' ? 2 : 1));
  const again = await cam.evaluate(`(() => { try { return JSON.parse(localStorage.getItem('kb-reader:${deck.note.play}')); } catch { return null; } })()`);
  deck.assert(`no station was dealt another clip while it was tuned (${again?.deal?.join(', ')})`, oursAlone(again?.deal));
  deck.note.pictureFoil = held;
  deck.assert(`the set's picture of the post has the foil on it (${held === null ? 'never seen' : `${Math.round(held * 100)}% of it colored`})`, held !== null && held > 0.5);
  await deck.check('the set has gone: the post is the reader\'s', `document.querySelector('.dw-tune') === null`);
  await deck.check(`the post still wears its Feelin' Fab with the set gone`, `${COLORED(FOIL)} > 0.5`);
  say('locked');
  await point(deck, { x: 1395, y: 520 }, 0.6, 19);
  await endTake(deck, 1.4);
  await deck.check('the label has gone before the last frame', `document.querySelector('.kb-deck-label') === null`);
  deck.still('end: the post, tuned in');
}

/** No clip is heard starting over: each of the two caught begins once in the score, and nothing else is played. */
export async function after(deck, { score }) {
  clipsBeginOnce(deck, score, deck.note.caught);
}
