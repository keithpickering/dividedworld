/**
 * Segment 8, Tune It Out, on a reader's page (docs/plans/2026-12-21-effects-deck-plan.md, Task 12; the run sheet's entry): the reader's seat is Serious Deer
 * (`accountant`), the card is played by D-Guy (`tweener`) on post 2 of the sample's second thread, and the reader turns the dials by keys, as
 * e2e/tune-dial.ts does (and segments/proof.mjs's section 4), with the pointer gliding to each dial before its keys, as a hand would.
 *
 *   1. The post, at rest. The card is thrown; its label goes in on the hit's frame.
 *   2. Static: the set opens on it. A reader's station, channels and dials are dealt from the screens' own dice, so `stage.chance` names a seed whose deal opens far from
 *      everything (the deal also depends on how many dice the page threw before the set mounted, so the take asserts it). Asserted: the screen is mostly snow on the first frame the set is drawn; the set's box covers the post's row and its phase is `tuning`.
 *   3. Two false channels, one after the other: Fine tuning, then Vertical hold, turned to each. Asserted on each: a clip's video is playing, and the two clips differ.
 *   4. The station: the same turns lock the set. Asserted: both dials have left where they opened; the phase left `tuning` while the set was on the page, and the set has gone, so the post is the reader's.
 *   5. The label goes out and the post rests.
 */
import { ARTICLE, endTake, gesture, landed, point, postOf, scrollToPost } from '../take.mjs';

export const posts = ['00000000-0000-4000-8000-000000000010'];
const [POST] = posts;
export const stage = { view: 'thread:1', chance: 'tune-it-out-319909' };

const CASTER = 'tweener';
/** What one arrow press turns a dial, as a share of its range: the card's `tuneItOut.step` (ui/tune-it-out/tuning.ts's `DIAL_STEP`). */
const STEP = 0.008;

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const post = await postOf(deck, POST);
  const article = ARTICLE(post.seq);
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  await scrollToPost(deck, POST, 60);
  await cam.move(1600, 420);
  await deck.start();
  await gesture(deck);
  await deck.frame();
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
  const DIAL = (name) => `document.querySelector('.dw-tune [role=slider][aria-label="${name}"]')`;
  const read = (name) => cam.evaluate(`(() => { const d = ${DIAL(name)}; return d ? Number(d.getAttribute('aria-valuenow')) / 1000 : null; })()`);
  const PHASE = `(() => { const s = document.querySelector('.dw-tune'); return s ? s.getAttribute('data-phase') : null; })()`;
  const VIDEO = `(() => { const v = document.querySelector('.dw-tune video'); return v ? { paused: v.paused, time: v.currentTime, src: v.currentSrc } : null; })()`;
  for (let i = 0; i < 3 * F && (await read('Fine tuning')) === null; i++) await deck.frame();
  deck.assert('the set is on the post: both dials are drawn', (await read('Fine tuning')) !== null && (await read('Vertical hold')) !== null);
  const opened = await cam.evaluate('window.__deckFirstSet');
  deck.note.opened = opened;
  deck.assert(`the set opens on static: the first frame it is drawn has the snow at ${opened?.snow}`, opened?.snow >= 0.7);
  /* The set's own deal (the reader's station, channels and dials, kept in their browser) says where the dials must go. */
  await deck.run(0.8);
  const kept = await cam.evaluate(`(() => { try { return JSON.parse(localStorage.getItem('kb-reader:${deck.note.play}')); } catch { return null; } })()`);
  deck.assert('the set kept the reader\'s station and channels', Boolean(kept?.station && kept.channels?.length >= 2));
  deck.note.set = { station: kept.station, channels: kept.channels, deal: kept.deal };
  const center = (name) => cam.evaluate(`(() => { const r = ${DIAL(name)}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  let seed = 11, on = null;
  /* The keys' pace is a hand's: the gaps are drawn from the take's seeded dice. */
  const dice = await cam.evaluate('Array.from({ length: 997 }, Math.random)');
  let rolled = 0;
  const roll = () => dice[rolled++ % dice.length];
  /* Frames to the next key: quick on the long throw, slower when creeping up on the place, and now and then a moment's look. */
  const gap = (creeping) => (roll() < 0.08 ? 8 + Math.floor(roll() * 7) : creeping ? 3 + Math.floor(roll() * 4) : 1 + Math.floor(roll() * 3));
  /* One dial turned to its place: the pointer goes to it, then keys (a page of five steps while far off, an arrow near). `watch` sees each frame. */
  const turn = async (name, goal, within, watch) => {
    let at = await read(name);
    if (at === null || Math.abs(goal - at) <= within) return;
    if (on !== name) { await point(deck, await center(name), 0.35, seed++); on = name; }
    for (let i = 0, next = 0; i < 8 * F; i++) {
      at = await read(name);
      if (at === null || Math.abs(goal - at) <= within) return;
      if (i >= next) {
        next = i + gap(Math.abs(goal - at) <= 5 * STEP);
        const diff = goal - at;
        const key = Math.abs(diff) > 5 * STEP ? (diff > 0 ? 'PageUp' : 'PageDown') : diff > 0 ? 'ArrowRight' : 'ArrowLeft';
        await cam.evaluate(`(() => { const d = ${DIAL(name)}; if (!d) return; d.focus({ preventScroll: true }); d.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); })()`);
      }
      await deck.frame();
      if (watch) await watch();
    }
  };
  const tune = async (target, within, watch) => {
    await turn('Fine tuning', target.x, within, watch);
    await turn('Vertical hold', target.y, within, watch);
  };

  await deck.run(0.8);
  await deck.check('the static covers the post: the set is over the whole of the post\'s row, still tuning', `(() => {
    const set = document.querySelector('.dw-tune'), row = ${article}?.querySelector('[data-kb-post-row]');
    if (!set || !row) return false;
    const a = set.getBoundingClientRect(), b = row.getBoundingClientRect();
    return set.getAttribute('data-phase') === 'tuning' && a.left <= b.left + 2 && a.top <= b.top + 2 && a.right >= b.right - 2 && a.bottom >= b.bottom - 2;
  })()`);
  /* The snow canvas's opacity is how much of the screen is static (Cover.tsx: `--dw-snow`, 0.08 on a clear picture and 1 on pure static). A channel under it may already be running unseen. */
  const SNOW = `Number(document.querySelector('.dw-tune-snow')?.style.getPropertyValue('--dw-snow'))`;
  const snow = await cam.evaluate(SNOW);
  deck.assert(`the screen is mostly static (the snow is at ${snow})`, snow >= 0.7);
  deck.still('static: the set covers the post');

  /* The two false channels nearest the static, the nearer first, so the turns are short and the film is brisk. */
  const start = { x: await read('Fine tuning'), y: await read('Vertical hold') };
  const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const near = kept.channels.map((c, n) => ({ ...c, n })).sort((a, b) => dist(a, start) - dist(b, start)).slice(0, 2);
  const clips = [];
  for (const [k, channel] of near.entries()) {
    say(`turning to channel ${channel.n} (${kept.deal?.[channel.n]})`);
    /* 0.01: over half an arrow's 0.008, so a turn by arrows lands inside it and never hunts to and fro. */
    await tune(channel, 0.01);
    let v = await cam.evaluate(VIDEO);
    for (let i = 0; i < 2 * F && !(v && v.paused === false); i++) { await deck.frame(); v = await cam.evaluate(VIDEO); }
    deck.assert(`a clip plays on false channel ${k + 1} (${kept.deal?.[channel.n]}: ${v ? `paused ${v.paused}` : 'no video'})`, v !== null && v.paused === false);
    const clear = await cam.evaluate(SNOW);
    /* The snow is 0.08 on a clear picture (Cover.tsx) and 0.7 is the least that reads as static: under 0.4 the picture plainly shows. */
    deck.assert(`false channel ${k + 1}'s picture shows through the snow (the snow is at ${clear})`, clear < 0.4);
    clips.push(v.src);
    await deck.run(0.8 + roll() * 0.4);
    deck.still(`false channel ${k + 1}: a clip playing`);
  }
  deck.assert(`the two false channels play different clips (${clips.map((s) => s.split('/').pop()).join(', ')})`, new Set(clips).size === 2);
  deck.note.clips = clips;

  /* --- the lock -------------------------------------------------------------------------------------------------------------------------------------- */
  const moved = { x: await read('Fine tuning'), y: await read('Vertical hold') };
  deck.assert(`both dials have moved before the lock: Fine tuning ${opened.x} to ${moved.x}, Vertical hold ${opened.y} to ${moved.y}`, Math.abs(moved.x - opened.x) > STEP && Math.abs(moved.y - opened.y) > STEP);
  say('turning to the station');
  let sawLock = false;
  const watch = async () => { const p = await cam.evaluate(PHASE); if (p !== null && p !== 'tuning') sawLock = true; };
  /* 0.012: more than an arrow can step past, and well inside the lock's tolerance of 0.025. */
  await tune(kept.station, 0.012, watch);
  for (let i = 0; i < 3 * F && (await cam.evaluate(PHASE)) !== null; i++) { await watch(); await deck.frame(); }
  deck.assert('the set locked: its phase left `tuning` while it was on the page', sawLock);
  await deck.check('the set has gone: the post is the reader\'s', `document.querySelector('.dw-tune') === null`);
  say('locked');
  await point(deck, { x: 1500, y: 500 }, 0.6, seed++);
  await endTake(deck, 1.4);
  await deck.check('the label has gone before the last frame', `document.querySelector('.kb-deck-label') === null`);
  deck.still('end: the post, tuned in');
}
