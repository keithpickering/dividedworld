/**
 * The hand that tunes Tune It Out's set in the deck's takes (segments/08-tune-it-out.mjs and segments/pile-up.mjs), one hunt for both. The owner's words,
 * 2026-12-23: "It seems like the script kind of just knows exactly how to tune to the right channel. And part of it is kind of hunting around", and "slow
 * it down a little bit and let the Hotel Mario clips play a little bit".
 *
 * So the reader does not know where the post is. They turn Fine tuning one way through static, catch something, go past it, come back and settle it with
 * Vertical hold, and watch; go looking again, the wrong way first, where there is nothing; turn round, catch another channel the other way, and watch
 * that; and turning on from there they come on the post.
 *
 * That hunt needs a set laid out for it (`roadOf`): the dials opening on static with one channel on one side, and a second and then the post on the
 * other. The set is dealt by the screens' own dice, which a take's `stage.chance` seeds, so a take names a seed whose deal is laid out so (found offline
 * by dealing each seed), and `roadOf` throws where the deal is another. The road also keeps each clip to one beginning: a clip begins when its channel
 * is first the picture, goes on from where it was while it is the channel nearest the dial, and is taken down when another is nearer (Cover.tsx), so the
 * hand passes from the first channel's side to the second's once, and `clipsBeginOnce` holds the score to it.
 *
 * A channel is watched for `WATCH` seconds and then to the next pause in its speech long enough to turn away in (`LEAVE`): the hand reaches for Fine tuning
 * as the line ends, so it turns in the pause and cuts no line. The Hotel Mario clips
 * have no subtitle files, so the pauses are read from their sound (`pausesOf`). No length here is shaped by how long the take runs.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { glide, seeded } from '../hype/pointer.mjs';
import { pointerAt } from './take.mjs';

/* By URL: the tools' type check takes no import path that ends in .ts. */
const { DIAL_STEP, settingsOf, signal } = await import(new URL('../../instances/divided-world/ui/tune-it-out/tuning.ts', import.meta.url).href);
const CFG = settingsOf({});

/** The owner's cartoons, the only wrong channels a take's set shows (instances/divided-world/ui/tune-it-out/clips/clips.json). */
export const HOTEL_MARIO = ['border-1', 'border-2', 'border-3', 'island-1', 'island-2'];
/** The clip a URL plays, by its key in the library, or the file's name where it is none of the owner's (the build may add a hash: `border-1-AbC123.webm`). @param {string} src */
export const clipOf = (src) => { const file = src.split('/').at(-1) ?? ''; return HOTEL_MARIO.find((k) => file.startsWith(`${k}-`) || file.startsWith(`${k}.`)) ?? file; };
/** Whether a deal is of the owner's cartoons alone. @param {unknown} deal */
export const oursAlone = (deal) => Array.isArray(deal) && deal.length > 0 && deal.every((k) => HOTEL_MARIO.includes(k));

/** The least a channel is watched once it is clear, in seconds. */
export const WATCH = 3;
/** How long a pause must still have to run as the dial is turned, in seconds: a channel has gone into the snow by then. */
export const LEAVE = 0.4;
/** The longest a channel is watched, in seconds: a wait past this is for a pause the hand came too late for, and stalls the hunt. */
export const LONGEST = 7;
/** How far past the first channel the dial runs as it is first caught, and how far past it the reader goes looking the wrong way, as shares of the dial. */
const PAST = 0.09, ASTRAY = 0.16;
/** The least snow, as the set draws it (Cover.tsx's `snowShown`), that reads as nothing but static. */
export const STATIC = 0.7;
const snowOf = (sig) => Math.min(1, 0.08 + sig.snow * 1.02);

/**
 * The road the hunt takes through a set: which way the reader turns first (`way`, -1 or 1), the channel they catch that way (`first`), the one they
 * catch the other way (`second`), and the post beyond it. Throws naming what is wrong with a set laid out any other way. A second channel to be rolled past
 * (`hunt`'s `second`) is one the hold nearly has already, so its picture is slow enough to know as it goes by.
 * @param {{ station: { x: number, y: number }, dials: { x: number, y: number }, channels: { x: number, y: number }[] }} set @param {'watch' | 'roll past'} [secondly]
 */
export function roadOf({ station, dials, channels }, secondly = 'watch') {
  const way = station.x > dials.x ? -1 : 1;
  /* How far along the first turn a place is: the post and the second channel are behind the dial, so theirs are below 0. */
  const along = (p) => (p.x - dials.x) * way;
  const need = (ok, what) => { if (!ok) throw new Error(`the set is not laid out for the hunt: ${what} (${JSON.stringify({ station, dials, channels })})`); };
  const opens = signal(dials, station, channels, CFG);
  need(opens.on === 'post' && snowOf(opens) >= STATIC, 'it does not open on static, far from every channel');
  const by = channels.map((c, n) => ({ ...c, n, u: along(c) })).sort((a, b) => a.u - b.u);
  const first = by.find((c) => c.u > 0);
  const second = by.filter((c) => c.u < 0).at(-1);
  need(first && second, 'there is no channel on each side of the dials');
  const post = along(station), last = way < 0 ? dials.x : 1 - dials.x;
  need(second.u - post >= 0.15, 'the post is not beyond the second channel');
  need(last - first.u >= ASTRAY, 'there is no room past the first channel to go the wrong way');
  for (const c of by) if (c !== first && c !== second) {
    /* The third is out of the way where the hand never turns the dial far enough toward it to make it the picture. */
    need(c.u > first.u ? c.u - first.u > 2 * ASTRAY + 0.02 : post - c.u > 0.1, 'the third channel is in the way');
  }
  const watched = secondly === 'watch';
  need(watched || Math.abs(second.y - first.y) <= 0.1, 'the second channel would roll by too fast to know');
  const hold = watched ? [first.y - dials.y, second.y - first.y, station.y - second.y].map(Math.abs) : [first.y - dials.y, station.y - first.y].map(Math.abs);
  need(hold.every((d) => d >= 0.1), 'Vertical hold has nothing to do at one of the stops');
  return { way, first, second, post: station };
}

/** The pauses in a clip's speech: every stretch of at least `least` s that is `under` dB below the loud of it, as [from, to] in seconds. @param {Float32Array} samples @param {number} rate */
export function pausesIn(samples, rate, { least = 0.2, under = 15 } = {}) {
  const hop = Math.round(rate / 20), level = [];
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let s = 0;
    for (let j = i; j < i + hop; j++) s += samples[j] ** 2;
    level.push(10 * Math.log10(s / hop + 1e-10));
  }
  const loud = [...level].sort((a, b) => a - b)[Math.floor(level.length * 0.9)];
  const out = [];
  for (let i = 0, from = -1; i <= level.length; i++) {
    const quiet = i < level.length && level[i] < loud - under;
    if (quiet && from < 0) from = i;
    if (!quiet && from >= 0) { if ((i - from) / 20 >= least - 1e-9) out.push([from / 20, i / 20]); from = -1; }
  }
  return out;
}

/** The pauses in one of the owner's cartoons, read from the library's own file by ffmpeg, which CI's runner has none of: no test calls this. @param {string} key */
export function pausesOf(key) {
  const file = fileURLToPath(new URL(`../../instances/divided-world/ui/tune-it-out/clips/${key}.webm`, import.meta.url));
  const out = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 });
  if (out.status !== 0) throw new Error(`pausesOf: ffmpeg could not read ${key} (${out.stderr?.toString().trim()})`);
  return pausesIn(new Float32Array(out.stdout.buffer.slice(out.stdout.byteOffset, out.stdout.byteOffset + (out.stdout.length & ~3))), 8000);
}

/**
 * Where in a clip the dial is turned away: in the first pause that has `LEAVE` s still to run once the clip has been watched for `WATCH` s, just as it
 * begins. Throws where the clip has none within `LONGEST` s. @param {number} clear @param {number[][]} pauses
 */
export function leaveAt(clear, pauses) {
  const next = pauses.find(([from, to]) => to - Math.max(from, clear + WATCH) >= LEAVE - 1e-9);
  if (!next || next[0] > clear + LONGEST) throw new Error(`the clip has no pause to leave it in from ${clear + WATCH} to ${clear + LONGEST} s`);
  return Math.max(clear + WATCH, next[0]);
}

/**
 * How many times each clip in a score is started from its beginning, by its key. An element wired to the mixer in the same breath as it is played is
 * logged as playing by the wiring and again by its own event (tools/deck/score.mjs), so a play of one already playing is no start.
 * @param {{ events: { op: string, node?: any, args: any[] }[], media: Record<string, { src: string }> }} score
 * @returns {Record<string, number>}
 */
export function beginnings(score) {
  /** @type {Record<string, number>} */
  const n = {};
  const playing = new Set();
  for (const { op, node, args: [action, at] } of score.events) {
    if (op !== 'media') continue;
    if (action === 'play' && at < 0.1 && !playing.has(node)) { const k = clipOf(score.media[node]?.src ?? ''); n[k] = (n[k] ?? 0) + 1; }
    if (action === 'play') playing.add(node);
    if (action === 'pause') playing.delete(node);
  }
  return n;
}

/** For a take's `after`: the clips the hand caught are all the score plays, and each begins in it once. @param {any} deck @param {any} score @param {string[]} caught */
export function clipsBeginOnce(deck, score, caught) {
  const n = beginnings(score);
  deck.assert(`no clip starts from its beginning twice (${Object.entries(n).map(([k, c]) => `${k}: ${c}`).join(', ')})`, Object.keys(n).sort().join(' ') === [...caught].sort().join(' ') && Object.values(n).every((c) => c === 1));
}

/** The set's own page, as the takes read it. */
export const DIAL = (name) => `document.querySelector('.dw-tune [role=slider][aria-label="${name}"]')`;
export const SNOW = `Number(document.querySelector('.dw-tune-snow')?.style.getPropertyValue('--dw-snow'))`;
/** The clip on the screen, or null while none is: its element is hidden while its channel is not the picture. */
export const CLIP = `(() => { const v = document.querySelector('.dw-tune video.dw-tune-clip'); return v && !v.hidden ? { src: v.currentSrc, time: v.currentTime, paused: v.paused } : null; })()`;
/* The channel's strip as the set draws it (Cover.tsx): two screen-high pictures and the bar between them, scrolled by the roll. */
const ROLL = `(() => { const b = document.querySelector('.dw-tune-chan-roll'), bar = b?.querySelector('.dw-tune-blank'); return b && bar && b.clientHeight ? { s: b.scrollTop, period: b.clientHeight + bar.offsetHeight } : null; })()`;
/** The most a resting channel's seam may stand off the screen's edge, px: no more of the other picture than the bar itself. */
export const SEAM_MOST = 16;

/** How near Vertical hold is to a channel's place when its picture only creeps, in shares of the dial. */
const NEARLY = 0.15;

/**
 * The hunt, filmed, from the set as it opened to the lock. Asserts of each channel watched that its clip plays, that it is clear and rests whole, and that it
 * was watched for `WATCH` s or more. Returns what was watched, in order.
 * @param {any} deck @param {{ kept: any, seed?: number, pace?: number, pauses?: (key: string) => number[][], second?: 'watch' | 'roll past', each?: (buf: any) => Promise<void>, on?: (key: string, n: number) => void | Promise<void> }} options
 *   `each` is awaited with every frame filmed; `on` is called while a channel is being watched, and as the second is rolled past;
 *   `pace` is how fast Vertical hold goes a long way, in shares of the dial a second; `pauses` gives a clip's pauses;
 *   `second` is what the reader does with the second channel: watches it as they did the first, or, growing less patient, rolls on over it. `note.caught` holds both keys.
 */
export async function hunt(deck, { kept, seed = 11, pace = 0.4, pauses: pausesFor = pausesOf, second: secondly = 'watch', each, on }) {
  const { cam, fps: F } = deck;
  const road = roadOf(kept, secondly);
  const dice = seeded(seed);
  let p = await pointerAt(deck), hand = null, glides = seed;
  const read = (name) => cam.evaluate(`(() => { const d = ${DIAL(name)}; return d ? Number(d.getAttribute('aria-valuenow')) / 1000 : null; })()`);
  const tuning = () => cam.evaluate(`document.querySelector('.dw-tune')?.getAttribute('data-phase') === 'tuning'`);
  const frame = async () => { const buf = await deck.frame(); if (each) await each(buf); };
  const wait = async (s) => { for (let i = 0; i < Math.round(s * F); i++) await frame(); };
  /* A moment's look before the next turn: no two the same. */
  const look = (s) => wait(s * (0.8 + dice() * 0.5));
  const press = (name, key, times) => cam.evaluate(`(() => { for (let i = 0; i < ${times}; i++) { const d = ${DIAL(name)}; if (!d) return; d.focus({ preventScroll: true }); d.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); } })()`);
  /* The pointer's way to a dial, a frame at a time; null when the hand is on it. */
  const wayTo = async (name) => {
    if (hand === name) return null;
    const to = await cam.evaluate(`(() => { const r = ${DIAL(name)}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const s = 0.4 + dice() * 0.15, path = glide(p, to, s, { seed: glides++ }), frames = Math.round(s * F);
    hand = name;
    return { frames, step: async (i) => { p = path.at((i + 1) / F); await cam.move(p.x, p.y); } };
  };
  const reach = async (name) => {
    const way = await wayTo(name);
    for (let i = 0; way && i < way.frames; i++) { await way.step(i); await frame(); }
  };
  /* A dial turned to `to` at about `pace` of its range a second: it starts and ends slow and is uneven between, and the arrows follow it. */
  const turn = async (name, to, pace) => {
    await reach(name);
    const at0 = await read(name);
    if (at0 === null) return;
    const s = Math.max(0.3, Math.abs(to - at0) / pace), wobble = (dice() - 0.5) * 0.12;
    let at = at0;
    for (let i = 1; i <= Math.round(s * F); i++) {
      const k = i / Math.round(s * F), eased = k * k * (3 - 2 * k) + wobble * Math.sin(2 * Math.PI * k);
      const behind = Math.round((at0 + (to - at0) * eased - at) / DIAL_STEP);
      if (behind !== 0) { await press(name, behind > 0 ? 'ArrowRight' : 'ArrowLeft', Math.abs(behind)); at = Math.min(1, Math.max(0, at + behind * DIAL_STEP)); }
      await frame();
      if (!(await tuning())) return;
    }
  };
  /* Vertical hold brought home on a channel: held a little off its place so the picture creeps, slower as the seam nears the edge (the roll's speed follows how
     far the hold is off, tuning.ts's `signal`), and turned home as it gets there, where the roll stops. */
  const settle = async (goal) => {
    const start = await read('Vertical hold'), side = start < goal ? -1 : 1;
    if (Math.abs(goal - start) > 0.15) await turn('Vertical hold', goal + side * 0.1, pace);
    await reach('Vertical hold');
    let home = false;
    for (let i = 0, next = 0; i < 8 * F; i++) {
      const at = await read('Vertical hold'), r = await cam.evaluate(ROLL);
      if (at === null || r === null) return;
      /* Only from close by: a seam passing the edge of a picture still rolling fast is no place to stop. */
      home ||= Math.abs(goal - at) <= 0.12 && (r.s <= 4 || r.period - r.s <= 9);
      if (home && Math.abs(goal - at) <= DIAL_STEP / 2 + 0.0005) return;
      const speed = Math.min(1.6, Math.max(0.3, (r.period - r.s) / r.period / 0.3));
      const to = home ? goal : goal + side * CFG.rollWidth * Math.sqrt(-2 * Math.log(1 - speed / CFG.mostRoll));
      const diff = Math.round((to - at) / DIAL_STEP);
      if (i >= next && diff !== 0) {
        next = i + (home ? 1 : 2);
        await press('Vertical hold', diff > 0 ? 'ArrowRight' : 'ArrowLeft', Math.min(home ? 5 : 2, Math.abs(diff)));
      }
      await frame();
    }
    deck.assert('Vertical hold brings the channel to rest in 8 s', false);
  };
  const watched = [];
  const watch = async (channel, n) => {
    const key = kept.deal[channel.n], pauses = pausesFor(key);
    await wait(0.1);
    const v = await cam.evaluate(CLIP), snow = await cam.evaluate(SNOW);
    deck.assert(`channel ${n}'s clip is on the screen and plays (${key}: ${v ? `${clipOf(v.src)}, paused ${v.paused}` : 'no clip'})`, v !== null && clipOf(v.src) === key && v.paused === false);
    /* The snow is 0.08 on a clear picture and `STATIC` is the least that reads as static: under 0.2 there is no more than a grain on it. */
    deck.assert(`channel ${n} is clear (the snow is at ${snow})`, snow < 0.2);
    const until = leaveAt(v.time, pauses);
    /* The hand reaches for the other dial as the line ends, and is on it as the pause begins. */
    const way = await wayTo('Fine tuning');
    let now = v, seam = 0, reached = 0;
    for (let i = 0; i < 20 * F && now && now.time < until; i++) {
      if (on && i === F) await on(key, n);
      if (way && reached < way.frames && until - now.time <= way.frames / F + 1e-6) await way.step(reached++);
      await frame();
      now = await cam.evaluate(CLIP);
      const r = await cam.evaluate(ROLL);
      seam = Math.max(seam, r === null ? Infinity : Math.min(r.s, r.period - r.s));
    }
    const seconds = Number(((now?.time ?? v.time) - v.time).toFixed(2));
    watched.push({ key, from: Number(v.time.toFixed(2)), seconds, seam, until: Number(deck.t.toFixed(2)) });
    deck.assert(`channel ${n} is watched for ${seconds} s, from ${v.time.toFixed(2)} s of ${key} to a pause in its speech at ${until.toFixed(2)} s`, seconds >= WATCH - 0.05 && now !== null && now.time >= until);
    deck.assert(`channel ${n} rests whole while it is watched: its seam is at most ${seam} px from the screen's edge`, seam <= SEAM_MOST);
  };

  const { way, first, second, post } = road;
  /* One way through the static; something goes by; back to it, a hair too far, and home. */
  await turn('Fine tuning', first.x + way * PAST, 0.24);
  await look(0.35);
  await turn('Fine tuning', first.x - way * 0.024, 0.2);
  await look(0.15);
  await turn('Fine tuning', first.x, 0.1);
  /* It rolls: Vertical hold through its place and back to it, or, where it creeps already, straight home. */
  if (Math.abs(first.y - kept.dials.y) > NEARLY) {
    const past = first.y + Math.sign(first.y - kept.dials.y) * 0.07;
    await turn('Vertical hold', Math.min(0.99, Math.max(0.01, past)), 0.32);
    await look(0.2);
  }
  await settle(first.y);
  await watch(first, 1);
  /* Looking again, on the way they were going: nothing there. */
  await turn('Fine tuning', first.x + way * ASTRAY, 0.27);
  await look(0.55);
  /* Round, back past where they were, and on: another. */
  if (secondly === 'watch') {
    await turn('Fine tuning', second.x + way * 0.055, 0.42);
    await look(0.25);
    await turn('Fine tuning', second.x, 0.12);
    /* Vertical hold a little the wrong way first. */
    await turn('Vertical hold', Math.min(0.99, Math.max(0.01, first.y - Math.sign(second.y - first.y) * 0.05)), 0.2);
    await look(0.15);
    await settle(second.y);
    await watch(second, 2);
  } else {
    /* There is something: the hand slows, sees it is not the post, and goes on. */
    const key = kept.deal[second.n];
    await turn('Fine tuning', second.x + way * 0.02, 0.42);
    await look(0.35);
    const v = await cam.evaluate(CLIP), snow = await cam.evaluate(SNOW);
    deck.assert(`channel 2 is seen as it is rolled past (${key}, the snow at ${snow})`, v !== null && clipOf(v.src) === key && v.paused === false && snow < 0.2);
    if (on) await on(key, 2);
    await turn('Fine tuning', second.x - way * 0.02, 0.1);
  }
  /* On from there, in no hurry, and the post comes up out of the snow. */
  await turn('Fine tuning', post.x + way * 0.075, 0.16);
  await look(0.3);
  await turn('Fine tuning', post.x, 0.12);
  await look(0.25);
  await turn('Vertical hold', post.y, 0.28);
  deck.note.watched = watched;
  deck.note.caught = [first, second].map((c) => kept.deal[c.n]);
  return { watched, pointer: p };
}
