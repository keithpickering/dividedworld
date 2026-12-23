/**
 * Segment 8, Tune It Out, on a reader's page (docs/plans/2026-12-21-effects-deck-plan.md, Task 12; the run sheet's entry): the reader's seat is Serious Deer
 * (`accountant`), the card is played by Reply Guy (`tweener`) on Johnny's post, the third of the owner's thread about fangames, and the reader turns the dials by
 * keys, as e2e/tune-dial.ts does (and segments/proof.mjs's section 4), with the pointer gliding to each dial before its keys, as a hand would.
 *
 * The post wears a Feelin' Fab before the film starts, played live by another seat (Human Josh, `roboto`) and let finish landing: the set's picture of the post
 * shows it as it is, with its foil, and the foil is still on it when the set has gone. The foil's finish follows the number of Feelin' Fabs on the post (one
 * is the pearl) and not any draw.
 *
 * The wrong channels are only the owner's Hotel Mario videos (`HOTEL_MARIO`), as the pile-up's are: the deal comes from the screens' own dice, which
 * `stage.chance` seeds with one whose deal is those (the game's pool is not changed). The take asserts it of the deal the set kept, read again after the dials
 * have turned, and of every clip it showed.
 *
 *   1. The post, at rest, shining. The card is thrown; its label goes in on the hit's frame.
 *   2. Static: the set opens on it. A reader's station, channels and dials are dealt from the screens' own dice, so the seed also names a deal that opens far
 *      from everything. Asserted: the screen is mostly snow on the first frame the set is drawn; the set's box covers the post's row and its phase is `tuning`.
 *   3. Two false channels, one after the other: Fine tuning, then Vertical hold, turned to each. Vertical hold creeps to each while the picture still
 *      rolls and turns home as its seam reaches the edge, so the channel rests whole. Asserted on each: a clip's video is playing, the seam is at the edge, and the two
 *      clips differ.
 *   4. The station: the same turns lock the set. Asserted: both dials have left where they opened; the phase left `tuning` while the set was on the page; the set's
 *      picture of the post holds the foil; and the set has gone, so the post is the reader's, its foil still on it.
 *   5. The label goes out and the post rests.
 */
import { ARTICLE, endTake, gesture, landed, point, postOf, scrollToPost, unfilmed, waitFor } from '../take.mjs';

export const posts = ['00000000-0000-4000-a000-00000000000a'];
const [POST] = posts;
export const stage = { view: 'thread:0', chance: 'tune-it-out-266427' };

const CASTER = 'tweener';
const FABBER = 'roboto';
/** The owner's cartoons, the only wrong channels this take's set shows (instances/divided-world/ui/tune-it-out/clips/clips.json), as the pile-up's does. */
const HOTEL_MARIO = ['border-1', 'border-2', 'border-3', 'island-1', 'island-2'];
/** Whether a clip's URL is one of the owner's cartoons (the build may add a hash to its name: `border-1-AbC123.webm`). @param {string} src */
const isOurs = (src) => HOTEL_MARIO.some((k) => src.split('/').at(-1).startsWith(`${k}-`) || src.split('/').at(-1).startsWith(`${k}.`));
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
/** What one arrow press turns a dial, as a share of its range: the card's `tuneItOut.step` (ui/tune-it-out/tuning.ts's `DIAL_STEP`). */
const STEP = 0.008;
/** The card's roll, as it ships (tuning.ts's `FALLBACK`): how wide the hold's falloff is, and the most screens a second. */
const ROLL_WIDTH = 0.18, MOST_ROLL = 2.2;
/** The most a resting channel's seam may stand off the screen's edge, px: no more of the other picture than the bar itself. */
const SEAM_MOST = 16;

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
  const ours = (deal) => Array.isArray(deal) && deal.length > 0 && deal.every((k) => HOTEL_MARIO.includes(k));
  deck.assert(`every channel the set was dealt is one of the owner's cartoons (${kept.deal?.join(', ')})`, ours(kept.deal));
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
  /* The channel's strip as the set draws it (Cover.tsx): two screen-high pictures and the bar between them, scrolled by the roll. Only read. The seam is
     off the screen's edge by the smaller of how far the strip is past a whole picture and how far short of the next. */
  const ROLL = `(() => { const b = document.querySelector('.dw-tune-chan-roll'), bar = b?.querySelector('.dw-tune-blank'); return b && bar && b.clientHeight ? { s: b.scrollTop, period: b.clientHeight + bar.offsetHeight } : null; })()`;
  const seamOff = async () => { const r = await cam.evaluate(ROLL); return r === null ? null : Math.min(r.s, r.period - r.s); };
  /* Vertical hold turned to a channel as a hand would turn it: held a little off the place so the picture creeps, slower as the seam nears the edge
     (the roll's speed follows how far the hold is off, tuning.ts's `signal`), and turned home as it gets there, where the roll stops. */
  const rest = async (goal) => {
    if (on !== 'Vertical hold') { await point(deck, await center('Vertical hold'), 0.35, seed++); on = 'Vertical hold'; }
    const side = (await read('Vertical hold')) < goal ? -1 : 1;
    let home = false;
    for (let i = 0, next = 0; i < 8 * F; i++) {
      const at = await read('Vertical hold'), r = await cam.evaluate(ROLL);
      if (at === null || r === null) return;
      home ||= r.s <= 4 || r.period - r.s <= 9;
      if (home && Math.abs(goal - at) <= 0.01) return;
      /* Screens a second: quick while a long way short of the edge, never slower than a creep. */
      const speed = Math.min(1.6, Math.max(0.3, (r.period - r.s) / r.period / 0.3));
      const to = home ? goal : goal + side * ROLL_WIDTH * Math.sqrt(-2 * Math.log(1 - speed / MOST_ROLL));
      if (i >= next && Math.abs(to - at) > STEP / 2) {
        next = i + (home || Math.abs(to - at) > 5 * STEP ? 1 : 3);
        const diff = to - at;
        const key = Math.abs(diff) > 5 * STEP ? (diff > 0 ? 'PageUp' : 'PageDown') : diff > 0 ? 'ArrowRight' : 'ArrowLeft';
        await cam.evaluate(`(() => { const d = ${DIAL('Vertical hold')}; if (!d) return; d.focus({ preventScroll: true }); d.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); })()`);
      }
      await deck.frame();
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
  const clips = [], seams = [];
  for (const [k, channel] of near.entries()) {
    say(`turning to channel ${channel.n} (${kept.deal?.[channel.n]})`);
    /* 0.01: over half an arrow's 0.008, so a turn by arrows lands inside it and never hunts to and fro. */
    await turn('Fine tuning', channel.x, 0.01);
    await rest(channel.y);
    let v = await cam.evaluate(VIDEO);
    for (let i = 0; i < 2 * F && !(v && v.paused === false); i++) { await deck.frame(); v = await cam.evaluate(VIDEO); }
    deck.assert(`a clip plays on false channel ${k + 1} (${kept.deal?.[channel.n]}: ${v ? `paused ${v.paused}` : 'no video'})`, v !== null && v.paused === false);
    const clear = await cam.evaluate(SNOW);
    /* The snow is 0.08 on a clear picture (Cover.tsx) and 0.7 is the least that reads as static: under 0.4 the picture plainly shows. */
    deck.assert(`false channel ${k + 1}'s picture shows through the snow (the snow is at ${clear})`, clear < 0.4);
    clips.push(v.src);
    await deck.run(0.5 + roll() * 0.3);
    const off = await seamOff();
    seams.push(off);
    deck.assert(`false channel ${k + 1} rests whole: its seam is ${off} px from the screen's edge`, off !== null && off <= SEAM_MOST);
    deck.still(`false channel ${k + 1}: a clip playing`);
  }
  deck.assert(`every clip the set showed is one of the owner's cartoons (${clips.map((s) => s.split('/').pop()).join(', ')})`, clips.every(isOurs));
  const again = await cam.evaluate(`(() => { try { return JSON.parse(localStorage.getItem('kb-reader:${deck.note.play}')); } catch { return null; } })()`);
  deck.assert(`no station was dealt another clip while it was tuned (${again?.deal?.join(', ')})`, ours(again?.deal));
  deck.assert(`the two false channels play different clips (${clips.map((s) => s.split('/').pop()).join(', ')})`, new Set(clips).size === 2);
  deck.note.clips = clips;
  deck.note.seams = seams;

  /* --- the lock -------------------------------------------------------------------------------------------------------------------------------------- */
  const moved = { x: await read('Fine tuning'), y: await read('Vertical hold') };
  deck.assert(`both dials have moved before the lock: Fine tuning ${opened.x} to ${moved.x}, Vertical hold ${opened.y} to ${moved.y}`, Math.abs(moved.x - opened.x) > STEP && Math.abs(moved.y - opened.y) > STEP);
  say('turning to the station');
  let sawLock = false;
  /** @type {number | null} */
  let held = null;
  const PICTURE = `document.querySelector('.dw-tune canvas.dw-fab-foil')`;
  /* As the lock comes the screen shows the post's own picture (its roll catching, then its wobble, before the fade): kept and stilled there, with how much of it the foil colors. */
  const watch = async () => {
    const p = await cam.evaluate(PHASE);
    if (p !== null && p !== 'tuning') sawLock = true;
    if (p === 'degauss' && held === null) { held = await cam.evaluate(COLORED(PICTURE)); deck.still('the station: the post on the screen as the lock comes'); }
  };
  /* 0.012: more than an arrow can step past, and well inside the lock's tolerance of 0.025. */
  await tune(kept.station, 0.012, watch);
  for (let i = 0; i < 3 * F && (await cam.evaluate(PHASE)) !== null; i++) { await watch(); await deck.frame(); }
  deck.assert('the set locked: its phase left `tuning` while it was on the page', sawLock);
  deck.note.pictureFoil = held;
  deck.assert(`the set's picture of the post has the foil on it (${held === null ? 'never seen' : `${Math.round(held * 100)}% of it colored`})`, held !== null && held > 0.5);
  await deck.check('the set has gone: the post is the reader\'s', `document.querySelector('.dw-tune') === null`);
  await deck.check(`the post still wears its Feelin' Fab with the set gone`, `${COLORED(FOIL)} > 0.5`);
  say('locked');
  await point(deck, { x: 1395, y: 520 }, 0.6, seed++);
  await endTake(deck, 1.4);
  await deck.check('the label has gone before the last frame', `document.querySelector('.kb-deck-label') === null`);
  deck.still('end: the post, tuned in');
}
