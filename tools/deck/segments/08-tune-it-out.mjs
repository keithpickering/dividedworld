/**
 * Segment 8, Tune It Out, on a reader's page (docs/plans/2026-12-21-effects-deck-plan.md, Task 12; the run sheet's entry): the reader's seat is Serious Deer
 * (`accountant`), the card is played by D-Guy (`tweener`) on post 2 of the sample's second thread, and the reader turns the dials by keys, as
 * e2e/tune-dial.ts does (and segments/proof.mjs's section 4), with the pointer gliding to each dial before its keys, as a hand would.
 *
 *   1. The post, at rest. The card is thrown; its label goes in on the hit's frame.
 *   2. Static: the reader turns Fine tuning to where nothing comes in (the deal opens near a channel). Asserted: the set's box covers the post's row, its phase is `tuning`, and the screen is mostly snow.
 *   3. Two false channels, one after the other: Fine tuning, then Vertical hold, turned to each. Asserted on each: a clip's video is playing, and the two clips differ.
 *   4. The station: the same turns lock the set. Asserted: the phase left `tuning` while the set was on the page, and the set has gone, so the post is the reader's.
 *   5. The label goes out and the post rests.
 */
import { glide } from '../../hype/pointer.mjs';

export const posts = ['00000000-0000-4000-8000-000000000010'];
/** Where that post stands in the stage's world. */
const WHERE = { thread: 1, seq: 2 };
export const stage = { look: 'minimal-green', as: 'accountant', view: 'thread:1' };

const PLAYER = 'tweener';
const STEP = 0.008;

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const post = WHERE;
  const POST = `document.getElementById('post-${post.seq}')`;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  /* The page is scrolled by assigning `scrollTop`: an awaited scrollTo never returns while the camera's time is frozen. */
  const scrollTo = (top) => cam.evaluate(`(() => { document.scrollingElement.scrollTop += ${POST}.getBoundingClientRect().top - ${top}; })()`);

  const pointer = { x: 1600, y: 420 };
  /* The pointer glides to a place over `seconds`, filming as it goes. */
  const glideTo = async (to, seconds, seed) => {
    const path = glide({ ...pointer }, to, seconds, { seed });
    await deck.run(seconds + 1 / F, async (t) => { Object.assign(pointer, path.at(t)); await cam.move(pointer.x, pointer.y); });
  };

  await scrollTo(60);
  await cam.move(pointer.x, pointer.y);
  await deck.start();
  await deck.frame();
  deck.still('start: the post before the card');
  await deck.run(0.5);

  /* --- the throw, and the label on the hit ----------------------------------------------------------------------------------------------------------- */
  deck.note.play = await deck.play({ seat: PLAYER, card: 'tune-it-out', seq: post.seq, thread: post.thread });
  const HIT = `(() => { const a = document.querySelector('.kb-landing-card')?.getAnimations()[0]; if (!a) return null; const t = a.effect.getTiming(); return { now: a.currentTime, hit: t.delay + t.duration }; })()`;
  let hit = null;
  for (let i = 0; i < 4 * F && !(hit && hit.now >= hit.hit); i++) { await deck.frame(); hit = await cam.evaluate(HIT); }
  deck.assert(`the card hits the post (its throw is at ${hit?.now?.toFixed?.(0)} of ${hit?.hit} ms)`, Boolean(hit && hit.now >= hit.hit));
  await cam.evaluate(`window.__kbDeck.label('tune-it-out')`);
  deck.note.labelAt = Number(deck.t.toFixed(3));
  say('label in on the hit');

  /* --- static ---------------------------------------------------------------------------------------------------------------------------------------- */
  const DIAL = (name) => `document.querySelector('.dw-tune [role=slider][aria-label="${name}"]')`;
  const read = (name) => cam.evaluate(`(() => { const d = ${DIAL(name)}; return d ? Number(d.getAttribute('aria-valuenow')) / 1000 : null; })()`);
  const PHASE = `(() => { const s = document.querySelector('.dw-tune'); return s ? s.getAttribute('data-phase') : null; })()`;
  const VIDEO = `(() => { const v = document.querySelector('.dw-tune video'); return v ? { paused: v.paused, time: v.currentTime, src: v.currentSrc } : null; })()`;
  for (let i = 0; i < 3 * F && (await read('Fine tuning')) === null; i++) await deck.frame();
  deck.assert('the set is on the post: both dials are drawn', (await read('Fine tuning')) !== null && (await read('Vertical hold')) !== null);
  /* The set's own deal (the reader's station, channels and dials, kept in their browser) says where the dials must go. */
  await deck.run(0.8);
  const kept = await cam.evaluate(`(() => { try { return JSON.parse(localStorage.getItem('kb-reader:${deck.note.play}')); } catch { return null; } })()`);
  deck.assert('the set kept the reader\'s station and channels', Boolean(kept?.station && kept.channels?.length >= 2));
  deck.note.set = { station: kept.station, channels: kept.channels, deal: kept.deal };
  const center = (name) => cam.evaluate(`(() => { const r = ${DIAL(name)}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  let seed = 11, on = null;
  /* One dial turned to its place: the pointer goes to it, then a key every other frame (a page of five steps while far off, an arrow near). `watch` sees each frame. */
  const turn = async (name, goal, within, watch) => {
    let at = await read(name);
    if (at === null || Math.abs(goal - at) <= within) return;
    if (on !== name) { await glideTo(await center(name), 0.35, seed++); on = name; }
    for (let i = 0; i < 6 * F; i++) {
      at = await read(name);
      if (at === null || Math.abs(goal - at) <= within) return;
      if (i % 2 === 0) {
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

  /* Where the deal opens, the dials may be near a channel. The reader turns Fine tuning to where the screen is most static: far from the station and every channel (tuning.ts's `signal` reads the snow from the nearest one). */
  const bell = (d, w) => Math.exp(-(d * d) / (2 * w * w));
  const snowAt = (x) => {
    let best = bell(x - kept.station.x, 0.18), at = kept.station.x, wide = 0.18;
    for (const c of kept.channels) { const pull = bell(x - c.x, 0.08) * 0.95; if (pull > best) { best = pull; at = c.x; wide = 0.08; } }
    return 1 - bell(x - at, wide);
  };
  const staticX = Array.from({ length: 51 }, (_, i) => i / 50).reduce((a, b) => (snowAt(b) > snowAt(a) ? b : a));
  await turn('Fine tuning', staticX, 0.01);
  await deck.run(0.8);
  await deck.check('the static covers the post: the set is over the whole of the post\'s row, still tuning', `(() => {
    const set = document.querySelector('.dw-tune'), row = ${POST}?.querySelector('[data-kb-post-row]');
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
    await tune(channel, 0.01);
    let v = await cam.evaluate(VIDEO);
    for (let i = 0; i < 2 * F && !(v && v.paused === false); i++) { await deck.frame(); v = await cam.evaluate(VIDEO); }
    deck.assert(`a clip plays on false channel ${k + 1} (${kept.deal?.[channel.n]}: ${v ? `paused ${v.paused}` : 'no video'})`, v !== null && v.paused === false);
    const clear = await cam.evaluate(SNOW);
    deck.assert(`false channel ${k + 1}'s picture shows through the snow (the snow is at ${clear})`, clear < 0.4);
    clips.push(v.src);
    await deck.run(1.0);
    deck.still(`false channel ${k + 1}: a clip playing`);
  }
  deck.assert(`the two false channels play different clips (${clips.map((s) => s.split('/').pop()).join(', ')})`, new Set(clips).size === 2);
  deck.note.clips = clips;

  /* --- the lock -------------------------------------------------------------------------------------------------------------------------------------- */
  say('turning to the station');
  let sawLock = false;
  const watch = async () => { const p = await cam.evaluate(PHASE); if (p !== null && p !== 'tuning') sawLock = true; };
  await tune(kept.station, 0.012, watch);
  for (let i = 0; i < 3 * F && (await cam.evaluate(PHASE)) !== null; i++) { await watch(); await deck.frame(); }
  deck.assert('the set locked: its phase left `tuning` while it was on the page', sawLock);
  deck.assert('the set has gone: the post is the reader\'s', await cam.evaluate(`document.querySelector('.dw-tune') === null`));
  say('locked');
  await glideTo({ x: 1500, y: 500 }, 0.6, seed++);
  await cam.evaluate('window.__kbDeck.unlabel()');
  await deck.run(1.4);
  deck.assert('the label has gone before the last frame', await cam.evaluate(`document.querySelector('.kb-deck-label, [class*="deck-label"]') === null`));
  deck.still('end: the post, tuned in');
}
