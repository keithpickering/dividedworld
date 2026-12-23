/**
 * The proof take (docs/plans/2026-12-21-effects-deck-plan.md, Task 10): the deck's whole definition, shot once on a reader's page, so the deck can be trusted
 * before any segment is. It is not on the run sheet: `node tools/deck/shoot.mjs --segment proof --still`.
 *
 * `house` dark, a reader's seat (no `as`: a player who holds no character, so the HUD's own pane shows "Make a character"). Then:
 *   1. 0 to 4 s   the pointer glides across a debut's pane (D-Guy's, on a post the take writes: no character of the world is new) and along the HUD while the haze moves behind them. Asserted: the haze's loop is `ready` (its
 *                 canvases are drawn, each saying the frame it last drew) at 0 s, 2 s and 4 s, and the three frames differ; the glass's light is written on the
 *                 pane under the pointer. Stills at 0 s, 2 s and 4 s.
 *   2. a Steel Chair lands, live, on post 2, played by Snuckles. Asserted: it draws as a solid (the renderer is a software one, so the page's `softwareAllowed()`
 *                 must be on for the layer to say `solid`, and the solid's tile canvas is on the post).
 *   3. a Hot Box smokes the same post, played by D-Guy (seat `tweener`). Asserted: the fog's rung is 0 (`forceFogLevel(0)`).
 *   4. Tune It Out lands on post 3 (Serious Deer); a reader turns both dials onto a false channel's place, where a clip's picture plays (and its sound, which the
 *                 video clock places), and then onto the station, and the set locks. Asserted on the page: the clip's video is playing at film time. Asserted in
 *                 `after`: the score logs the element's play (and pause) at the stepped time of the frame the page showed it, and the rendered WAV is louder
 *                 where the clip plays than the same span of the same score with the media's events taken out (the hiss, alone).
 *
 * The reader's dials are turned by keys, as e2e/tune-dial.ts and tools/deck/proof-score.mjs's `tune` take do.
 */
import { glide } from '../../hype/pointer.mjs';
import { renderScore } from '../render-score.mjs';
import { readWav } from '../wav.mjs';
import { OUT, SERVE } from '../stage.mjs';
import { writePost } from '../take.mjs';
import { thrownObject } from '../thrown.mjs';

export const stage = { look: 'house', mode: 'dark' };

const HAZE = `[...document.querySelectorAll('canvas.kb-smoke-motion-canvas')].map((c) => c.getAttribute('data-kb-motion-frame'))`;
/** The haze's loop is `ready` when the smokes draw it on canvases (Smoke.tsx: `playing` is `status === 'ready'`), each canvas naming the frame it drew. */
const HAZE_READY = `(() => { const f = ${HAZE}; return f.length > 0 && f.every((v) => v !== null && Number.isFinite(Number(v))); })()`;

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const frames = [];
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);

  /* A pane of the glass on the page: D-Guy's first post draws its debut's band, brought to where the pointer goes. */
  const { seq } = await writePost(deck, { seat: 'tweener', key: 'proof-own-1', body: 'It hums for me too.' });
  await cam.evaluate(`(() => {
    const before = document.getElementById('post-${seq}').previousElementSibling;
    const pane = before.matches('.kb-glass-pane') ? before : before.querySelector('.kb-glass-pane');
    const r = pane.getBoundingClientRect();
    document.scrollingElement.scrollTop += r.top + r.height / 2 - 490;
  })()`);

  await deck.start();

  /* --- 1. the haze, and the light under the pointer ------------------------------------------------------------------------------------------------------ */
  const hazeNow = async (label) => {
    await deck.check(`the haze's loop is ready (${label})`, HAZE_READY);
    const f = Number((await cam.evaluate(HAZE))[0]);
    frames.push(f);
    return f;
  };
  const light = (x, y, sel) => `(() => {
    const el = document.elementFromPoint(${x}, ${y})?.closest(${JSON.stringify(sel)});
    if (!el) return 'no ${sel} under the pointer';
    const r = el.getBoundingClientRect(), lx = parseFloat(el.style.getPropertyValue('--kb-light-x')), ly = parseFloat(el.style.getPropertyValue('--kb-light-y'));
    if (!Number.isFinite(lx) || !Number.isFinite(ly)) return 'the light is not written on the ${sel}';
    const off = Math.hypot(lx - (${x} - r.left), ly - (${y} - r.top));
    return off < 60 ? true : 'the light is ' + off.toFixed(0) + 'px from the pointer';
  })()`;
  const lit = async (label, x, y, sel) => {
    const said = await cam.evaluate(light(x, y, sel));
    deck.assert(`the glass's light is written on the ${label} under the pointer (${said === true ? 'at the pointer' : said})`, said === true);
  };

  const legs = [
    { from: { x: 1500, y: 300 }, to: { x: 560, y: 470 }, at: [0, 1.1] },   // in from the right edge onto the debut's pane
    { from: { x: 560, y: 470 }, to: { x: 900, y: 520 }, at: [1.1, 2.0] },  // across the pane
    { from: { x: 900, y: 520 }, to: { x: 1095, y: 735 }, at: [2.0, 3.0] }, // down onto the HUD's Menu button
    { from: { x: 1095, y: 735 }, to: { x: 330, y: 700 }, at: [3.0, 4.0] }, // along the HUD
  ].map((l, i) => ({ ...l, path: glide(l.from, l.to, l.at[1] - l.at[0], { seed: 5 + i, settle: i === 2 }) }));
  let p = legs[0].from;
  await cam.move(p.x, p.y);
  let checked = { pane: false };
  await deck.frame();
  await hazeNow('0 s');
  deck.still('0 s: the page, the haze at its first frame');
  for (let i = 1; i < 4 * F + 1; i++) {
    const t = i / F;
    if (t < 4) {
      const leg = legs.find((l) => t >= l.at[0] && t < l.at[1]) ?? legs[3];
      p = leg.path.at(t - leg.at[0]);
      await cam.move(p.x, p.y);
    }
    await deck.frame();
    if (i === 2 * F) { await hazeNow('2 s'); deck.still('2 s: the haze at another frame'); }
    /* The light eases toward the pointer, so it is read once the pointer has been on the pane a while. The HUD's bar is parked on purpose (light.ts: `data-kb-parked`), so only the pane is asserted; the pointer still crosses the HUD, where the haze moves behind its own panes. */
    if (!checked.pane && t >= 1.95) { await lit('pane', p.x, p.y, '.kb-glass-pane'); checked.pane = true; }
  }
  await hazeNow('4 s');
  deck.still('4 s: the haze at a third frame');
  deck.assert(`the haze is at three different frames at 0 s, 2 s and 4 s (${frames.join(', ')})`, new Set(frames).size === 3);
  deck.note.haze = { frames, fps: F };

  /* --- 2. a Steel Chair lands, as a solid ---------------------------------------------------------------------------------------------------------------- */
  /* The page is scrolled by assigning its scrolling element's `scrollTop`: `scrollTo`, `scrollBy` and `scrollIntoView` do not answer until the next frame is asked for, so under the camera's frozen time an awaited call waits forever. */
  const scrollTo = (seq, top = 90) => cam.evaluate(`(() => { const el = document.getElementById('post-${seq}'); document.scrollingElement.scrollTop += el.getBoundingClientRect().top - ${top}; })()`);
  say('scrolling to post 2');
  await scrollTo(2);
  await deck.run(0.4);
  say('playing the chair');
  await cam.move(1400, 120);
  await deck.frame();
  /* The object a Steel Chair throws is rolled from the play's id (one in ten is not a chair), so an id is spent first for the id this play takes to roll a chair. */
  await deck.spare(1);
  const chairPlay = await deck.play({ seat: 'snuckles', card: 'steel-chair', seq: 2 });
  deck.note.chair = chairPlay;
  deck.assert(`the Steel Chair threw a chair (the play's id rolls ${thrownObject(chairPlay)})`, thrownObject(chairPlay) === 'chair');
  say('chair played');
  const post = (seq) => `document.getElementById('post-${seq}')`;
  /* The chair is thrown: filmed until the layer says it draws as a solid and has a tile canvas, at most 3 s. */
  const SOLID = `(() => { const el = ${post(2)}; const layer = el?.querySelector('.dw-chair-layer'); return { drawing: layer?.getAttribute('data-dw-chair-drawing') ?? null, canvases: el?.querySelectorAll('canvas.dw-chair-solid').length ?? 0 }; })()`;
  let s = await cam.evaluate(SOLID);
  for (let i = 0; i < 3 * F && !(s.drawing === 'solid' && s.canvases > 0); i++) { await deck.frame(); s = await cam.evaluate(SOLID); }
  const software = await cam.evaluate(`(() => { const gl = document.createElement('canvas').getContext('webgl'); const x = gl?.getExtension('WEBGL_debug_renderer_info'); return x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : null; })()`);
  deck.assert(`the chair draws as a solid, with its tile canvas on the post (layer says "${s.drawing}", ${s.canvases} canvas)`, s.drawing === 'solid' && s.canvases > 0);
  deck.assert(`the renderer is a software one (${software}), so softwareAllowed() is what let the chair be a solid`, typeof software === 'string' && /swiftshader|llvmpipe|software/i.test(software));
  deck.note.chairDrawing = s;
  await deck.run(1.6);
  deck.still('the chair, landed as a solid');

  /* --- 3. a Hot Box smokes it ---------------------------------------------------------------------------------------------------------------------------- */
  deck.note.hotBox = await deck.play({ seat: 'tweener', card: 'hot-box', seq: 2, config: { color: '#bfe6dc' } });
  const FOG = `(() => { const h = ${post(2)}?.querySelector('.dw-hotbox'); return h ? h.getAttribute('data-dw-fog-level') : null; })()`;
  let fog = await cam.evaluate(FOG);
  for (let i = 0; i < 2 * F && fog === null; i++) { await deck.frame(); fog = await cam.evaluate(FOG); }
  deck.assert(`the fog is at its finest rung, level 0 (it reads ${fog})`, fog === '0');
  await deck.run(2.2);
  deck.assert(`the fog is still at level 0 after it has filled and rested`, (await cam.evaluate(FOG)) === '0');
  deck.still('the smoke, at its finest');

  /* --- 4. Tune It Out, and its clip's sound on the video clock ------------------------------------------------------------------------------------------ */
  await scrollTo(3);
  await deck.run(0.3);
  const tunePlay = await deck.play({ seat: 'accountant', card: 'tune-it-out', seq: 3 });
  deck.note.tuneItOut = tunePlay;
  const DIAL = (name) => `document.querySelector('.dw-tune [role=slider][aria-label="${name}"]')`;
  const read = (name) => cam.evaluate(`(() => { const d = ${DIAL(name)}; return d ? Number(d.getAttribute('aria-valuenow')) / 1000 : null; })()`);
  const press = (name, key) => cam.evaluate(`(() => { const d = ${DIAL(name)}; if (!d) return; d.focus(); d.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); })()`);
  for (let i = 0; i < 3 * F && (await read('Fine tuning')) === null; i++) await deck.frame();
  deck.assert('the set is drawn on post 3: both dials are on the page', (await read('Fine tuning')) !== null && (await read('Vertical hold')) !== null);
  await scrollTo(3);
  await deck.run(0.5);
  const kept = await cam.evaluate(`(() => { try { return JSON.parse(localStorage.getItem('kb-reader:${tunePlay}')); } catch { return null; } })()`);
  deck.assert('the set kept its station and its channels for the reader', kept !== null && kept.station && Array.isArray(kept.channels) && kept.channels.length > 0);
  const STEP = 0.008;
  /** Turns the two dials toward a place, a key every four frames (a page of five steps while far off, an arrow near), until both are within `within`: true when they are, null when the set has gone (a dial reads null), false if `max` frames pass first. */
  const turnTo = async (target, within, max, between) => {
    for (let i = 0; i < max; i++) {
      if (i % 4 === 0) {
        for (const [name, goal] of [['Fine tuning', target.x], ['Vertical hold', target.y]]) {
          const at = await read(name);
          if (at === null) return null;
          const diff = goal - at;
          if (Math.abs(diff) <= within) continue;
          await press(name, Math.abs(diff) > 5 * STEP ? (diff > 0 ? 'PageUp' : 'PageDown') : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
          break;
        }
      }
      const done = await Promise.all([read('Fine tuning'), read('Vertical hold')]);
      if (done[0] === null || done[1] === null) return null;
      if (Math.abs(done[0] - target.x) <= within && Math.abs(done[1] - target.y) <= within) return true;
      await deck.frame();
      if (between) await between();
    }
    return false;
  };
  const VIDEO = `(() => { const v = document.querySelector('.dw-tune video'); return v ? { paused: v.paused, time: v.currentTime, src: v.currentSrc } : null; })()`;
  let on = null, tried = [];
  /* The false channels are tried in the order the set holds them, each for up to two seconds, until a clip's video is playing: the set deals each reader's channels, and the take takes the first that plays. */
  for (const [n, channel] of kept.channels.entries()) {
    const arrived = await turnTo(channel, 0.01, 20 * F);
    on = await cam.evaluate(VIDEO);
    for (let i = 0; i < 2 * F && !(on && on.paused === false); i++) { await deck.frame(); on = await cam.evaluate(VIDEO); }
    tried.push(`channel ${n} (${kept.deal?.[n]}) at ${channel.x.toFixed(3)},${channel.y.toFixed(3)}: arrived ${arrived}, ${on ? `video paused ${on.paused} at ${on.time.toFixed(2)}` : 'no video'}`);
    if (on && on.paused === false) break;
  }
  deck.assert(`the clip's video is playing on the channel the dials are on (${tried.join('; ')})`, on !== null && on.paused === false);
  const playingAt = deck.t;
  deck.note.clip = { src: on.src, playingAtT: Number(playingAt.toFixed(3)), time: on.time };
  await deck.run(2);
  const later = await cam.evaluate(VIDEO);
  deck.assert(`the clip's time moved with the film, not the wall (${on.time.toFixed(3)} then ${later.time.toFixed(3)} after 2 s of film)`, later.time - on.time > 1.8 && later.time - on.time < 2.2);
  deck.note.clip.stoppedAtT = Number(deck.t.toFixed(3));
  deck.still('Tune It Out: the clip playing on a false channel');
  /* On to the station: the set locks and gives the post back. */
  const PHASE = `(() => { const s = document.querySelector('.dw-tune'); return s ? s.getAttribute('data-phase') : null; })()`;
  let sawLock = false;
  const watch = async () => { const phase = await cam.evaluate(PHASE); if (phase !== null && phase !== 'tuning') sawLock = true; };
  const locked = await turnTo(kept.station, 0.012, 30 * F, watch);
  for (let i = 0; i < 2 * F; i++) { await deck.frame(); await watch(); }
  deck.assert(`the dials reached the station (${locked === null ? 'the set went before the last reading' : locked ? 'both within 0.012' : 'they did not'})`, locked === true || (locked === null && sawLock));
  deck.assert('the set was seen locking: its phase left `tuning` while it was on the page', sawLock);
  deck.assert('the set has gone: the post is the reader\'s', await cam.evaluate(`document.querySelector('.dw-tune') === null`));
}

/** The clip's sound, placed by the video clock: the score logs the element's play and pause at film time, and the WAV is louder there than the hiss alone. */
export async function after(deck, { score, wav }) {
  const rel = (e) => e.t - score.zero;
  const media = score.events.filter((e) => e.op === 'media');
  const plays = media.filter((e) => e.args[0] === 'play');
  deck.assert(`the score logs the media element's play (${plays.length} play events)`, plays.length > 0);
  const first = plays[0];
  const pauses = media.filter((e) => e.args[0] === 'pause' && e.node === first.node && e.t > first.t);
  const from = rel(first);
  const to = pauses.length > 0 ? rel(pauses[0]) : deck.t;
  const asked = deck.note.clip;
  /* The play is logged at the stepped time of the film: the frame the page showed the video playing at is within a few frames of the event's, and never the wall's (which is long past). */
  deck.assert(`the play is logged at film time ${from.toFixed(3)} s, within 4 s before the frame the page showed it playing at (${asked.playingAtT} s)`, from <= asked.playingAtT + 0.1 && from > asked.playingAtT - 4);
  deck.assert(`the media time the play logs is the clip's start or near it (${first.args[1]})`, Number.isFinite(first.args[1]) && first.args[1] >= 0 && first.args[1] < 5);
  deck.assert(`the pause is logged at film time too (${pauses.length > 0 ? rel(pauses[0]).toFixed(3) : 'none: the clip played to the film\'s end'})`, pauses.length === 0 || (rel(pauses[0]) > from && rel(pauses[0]) <= deck.t + 0.1));
  const span = [from + 0.3, Math.min(to, from + 1.8)];
  /* The same score with the media's events taken out: what is left in the span is the hiss and whatever else the page played. */
  const bare = `${OUT}/proof.without-clip.wav`; // named `<id>.<what>` so shoot.mjs's clearTake removes it with the take
  await renderScore({ ...score, events: score.events.filter((e) => e.op !== 'media') }, { length: deck.t, out: bare, serve: SERVE });
  const without = readWav(bare);
  const withClip = wav.rms(span[0], span[1]), hiss = without.rms(span[0], span[1]);
  deck.note.clipSound = { from: Number(from.toFixed(3)), to: Number(to.toFixed(3)), span, rmsWithClip: Number(withClip.toFixed(5)), rmsHissOnly: Number(hiss.toFixed(5)), ratio: Number((withClip / (hiss || 1e-9)).toFixed(2)) };
  deck.assert(`the WAV has the clip's sound where the picture shows it: RMS ${withClip.toFixed(4)} over ${span.map((x) => x.toFixed(2)).join('-')} s against ${hiss.toFixed(4)} for the hiss alone (more than 1.5 times)`, withClip > hiss * 1.5 && withClip > 0.002);
}
