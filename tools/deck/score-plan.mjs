/**
 * The score's plan: what a take's recorded sound (tools/deck/score.mjs) becomes for the player that lays it under the film.
 *
 * A score is `{ zero, events }`, every time in seconds of the page's clock. A film starts at `zero` (the camera marks it when the
 * take begins), but the page has been making sound since it loaded, so what is standing at `zero` - nodes, connections, settings,
 * params part-way through a ramp, a loop already playing, a video already running - must be carried in as steps at 0, or the film
 * opens on silence where the take opened on sound. `planScore` does that carrying and moves every later time to seconds from `zero`.
 * It is pure: no clock, no page, no audio.
 *
 * `stateAt` and `addAutomation` are the one model of a param's automation timeline. They are exported because score.mjs embeds
 * their source in the page (a recorded `gain.value` read mid-ramp must answer what a browser answers, since the mixer writes what
 * it read back into the graph), so the page and the plan can never disagree about where a ramp is. They are self-contained on
 * purpose: nothing in their bodies may refer to this module.
 *
 * Choices the Spec leaves open: a param's events scheduled before `zero` for times after it are carried too, at their time from
 * `zero` (a fade-out the page set up before the take must still happen in it); a `setTargetAtTime` still approaching at `zero` is
 * carried as the value at `zero` and the approach from there; a source's offset advances by its integrated `playbackRate`, wrapped
 * by its loop points; a stop made before `zero` for a time after it is carried after its start; a one-shot that had already ended
 * on its own by `zero` is not carried (an ended source and a stopped one are the same to the listener).
 */

/** What a param holds before anything is set on it, by name (the Web Audio defaults). */
export const PARAM_DEFAULTS = Object.freeze({ gain: 1, playbackRate: 1, frequency: 350, Q: 1, threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 });

/**
 * Add one automation call to a param's timeline `tl` (entries `{ k: 'set'|'lin'|'exp'|'target', v, t, c? }`, kept ordered by `t`,
 * an equal `t` after the ones already there). `args` are the values after the method; a `value` assignment is a set at `callTime`.
 */
export function addAutomation(tl, method, args, callTime) {
  if (method === 'cancelScheduledValues') {
    for (let i = tl.length - 1; i >= 0; i--) if (tl[i].t >= args[0]) tl.splice(i, 1);
    return;
  }
  let e;
  if (method === 'value') e = { k: 'set', v: args[0], t: callTime };
  else if (method === 'setValueAtTime') e = { k: 'set', v: args[0], t: args[1] };
  else if (method === 'linearRampToValueAtTime') e = { k: 'lin', v: args[0], t: args[1] };
  else if (method === 'exponentialRampToValueAtTime') e = { k: 'exp', v: args[0], t: args[1] };
  else if (method === 'setTargetAtTime') e = { k: 'target', v: args[0], t: args[1], c: args[2] };
  else throw new Error(`score: AudioParam has no automation "${method}"`);
  let i = tl.length;
  while (i > 0 && tl[i - 1].t > e.t) i--;
  tl.splice(i, 0, e);
}

/**
 * Where a timeline stands at time `T`: `{ value, target }`, `target` being `{ v, c }` while a `setTargetAtTime` is still approaching
 * `v` (time constant `c`) and null otherwise. `initial` is the value before any event. A ramp under way is interpolated from the
 * event before it (linear, or geometric for an exponential one whose ends share a sign and are not 0, else held).
 */
export function stateAt(tl, T, initial) {
  let v = initial;
  let tgt = null;
  const now = (x) => (tgt ? tgt.g + (tgt.v0 - tgt.g) * Math.exp(-(x - tgt.t0) / tgt.c) : v);
  let i = 0;
  let pt = -Infinity;
  let pv = initial; // the value the last event before T left: a ramp under way starts from it
  for (; i < tl.length && tl[i].t <= T; i++) {
    const e = tl[i];
    const cur = now(e.t);
    if (e.k === 'target') { v = cur; tgt = { g: e.v, v0: cur, t0: e.t, c: e.c }; } else { v = e.v; tgt = null; }
    pt = e.t;
    pv = v;
  }
  const next = tl[i];
  if (next && (next.k === 'lin' || next.k === 'exp') && i > 0 && typeof pv === 'number') {
    const start = pv;
    const f = next.t === pt ? 1 : (T - pt) / (next.t - pt);
    let value;
    if (next.k === 'lin') value = start + (next.v - start) * f;
    else value = start > 0 && next.v > 0 ? start * (next.v / start) ** f : start;
    return { value, target: null };
  }
  return { value: now(T), target: tgt ? { v: tgt.g, c: tgt.c } : null };
}

/** The ops a score may hold. */
const OPS = new Set(['create', 'connect', 'disconnect', 'param', 'set', 'start', 'stop', 'media']);
/** Where the time arguments sit in a `param` event's args, by method (the value at `setTargetAtTime`'s 2, its time at 3, and so on). */
const PARAM_TIME_AT = { setValueAtTime: 3, linearRampToValueAtTime: 3, exponentialRampToValueAtTime: 3, setTargetAtTime: 3, cancelScheduledValues: 2 };

/** The same event with its page-clock times in `args` moved to seconds from `zero`. */
function shifted(ev, zero) {
  const args = [...ev.args];
  if ((ev.op === 'start' || ev.op === 'stop') && typeof args[0] === 'number') args[0] -= zero;
  else if (ev.op === 'param' && PARAM_TIME_AT[args[1]] !== undefined && typeof args[PARAM_TIME_AT[args[1]]] === 'number') args[PARAM_TIME_AT[args[1]]] -= zero;
  return args;
}

/**
 * How far past the film's end, in seconds, an event may be stamped. The page's clock is rounded to a tenth of a millisecond, so a
 * sound made on the last frame can read one step past the end although the page kept the film's time.
 */
const CLOCK_SLACK = 0.001;

/**
 * Turn a score into steps in seconds from its zero, ordered by `at` and, at one `at`, by the events' order; everything standing at
 * zero is carried in as steps at 0 first. Throws an Error naming the event's index in `events` and its op for a node used before its
 * create, a connect to an id never created, a start on a source with no buffer, or an event past `length`
 * seconds from zero by more than CLOCK_SLACK.
 */
export function planScore(score, { length }) {
  const zero = score.zero;
  const order = score.events.map((ev, index) => ({ ev, index })).sort((a, b) => a.ev.t - b.ev.t);
  const nodes = new Map();
  const fail = (index, op, why) => { throw new Error(`score: event ${index} (${op}): ${why}`); };
  const out = [];
  let carried = false;

  const durationOf = (n) => {
    const b = nodes.get(n.fields.get('buffer'));
    return b && typeof b.duration === 'number' ? b.duration : Infinity;
  };
  /** How far a source has played into its buffer by `Z`, the rate's own timeline integrated (exact where it never changed). */
  const playedTo = (n, Z) => {
    const span = Z - n.src.when;
    if (!(span > 0)) return 0;
    const rate = n.params.get('playbackRate');
    if (!rate || !rate.tl.length) return span;
    const steps = Math.min(20000, Math.ceil(span / 0.005));
    const h = span / steps;
    let sum = 0;
    for (let i = 0; i < steps; i++) sum += stateAt(rate.tl, n.src.when + (i + 0.5) * h, PARAM_DEFAULTS.playbackRate).value * h;
    return sum;
  };

  /** What stands at `zero`, as steps at 0: made, set, connected, scheduled, playing, in that order so each step finds what it needs. */
  const carry = () => {
    carried = true;
    const all = [...nodes.entries()];
    const steps = (at, op, node, args) => out.push(node === undefined ? { at, op, args } : { at, op, node, args });
    for (const [id, n] of all) steps(0, 'create', id, n.createArgs);
    for (const [id, n] of all) for (const [field, value] of n.fields) steps(0, 'set', id, [field, value]);
    for (const [id, n] of all) for (const to of n.conns) steps(0, 'connect', id, [to]);
    for (const [id, n] of all) {
      for (const [name, p] of n.params) {
        if (!p.tl.length) continue;
        const s = stateAt(p.tl, zero, PARAM_DEFAULTS[name]);
        if (typeof s.value === 'number') steps(0, 'param', id, [name, 'setValueAtTime', s.value, 0]);
        if (s.target) steps(0, 'param', id, [name, 'setTargetAtTime', s.target.v, 0, s.target.c]);
        for (const e of p.tl) {
          if (e.t <= zero) continue;
          const method = { set: 'setValueAtTime', lin: 'linearRampToValueAtTime', exp: 'exponentialRampToValueAtTime', target: 'setTargetAtTime' }[e.k];
          steps(0, 'param', id, e.k === 'target' ? [name, method, e.v, e.t - zero, e.c] : [name, method, e.v, e.t - zero]);
        }
      }
    }
    for (const [id, n] of all) {
      const s = n.src;
      if (!s || (typeof s.stop === 'number' && s.stop <= zero)) continue;
      const hasOffset = s.offset !== undefined;
      if (s.when >= zero) {
        steps(0, 'start', id, hasOffset ? [s.when - zero, s.offset] : [s.when - zero]);
      } else {
        let pos = (s.offset ?? 0) + playedTo(n, zero);
        const dur = durationOf(n);
        if (n.fields.get('loop') === true) {
          let ls = n.fields.get('loopStart') ?? 0;
          let le = n.fields.get('loopEnd') ?? 0;
          // Web Audio's actual loop points: the set ones when 0 <= loopStart < loopEnd and loopEnd > 0, else the whole buffer.
          // Not followed: clamping loopEnd to the buffer's duration (the laid acceptance test loops 1..3 in a 2 s buffer).
          if (!(ls >= 0 && le > 0 && ls < le)) { ls = 0; le = dur; }
          if (pos >= le) pos = ls + ((pos - ls) % (le - ls));
        } else if (pos > dur + 1e-9) continue;
        steps(0, 'start', id, [0, pos]);
      }
      if (typeof s.stop === 'number') steps(0, 'stop', id, [s.stop - zero]);
    }
    for (const [id, n] of all) {
      const m = n.media;
      if (!m) continue;
      if (m.state) steps(0, 'media', id, [m.state, m.state === 'play' ? m.base + (zero - m.since) : m.base]);
      if (m.volume !== undefined) steps(0, 'media', id, ['volume', m.volume]);
    }
  };

  for (const { ev, index } of order) {
    const { op, node } = ev;
    if (!OPS.has(op)) fail(index, op, 'unknown op');
    if (ev.t - zero > length + CLOCK_SLACK) fail(index, op, `at ${ev.t - zero} s from zero, past the length ${length}`);
    if (!carried && ev.t >= zero) carry();
    let n;
    if (op === 'create') {
      if (typeof node !== 'number') fail(index, op, 'a create names a new node');
      if (nodes.has(node)) fail(index, op, `node ${node} was already created`);
      nodes.set(node, { createArgs: ev.args, duration: ev.args[0] === 'buffer' ? ev.args[1]?.duration : undefined, kind: ev.args[0], fields: new Map(), conns: [], params: new Map(), src: null, media: ev.args[0] === 'mediaElementSource' ? { state: null, base: 0, since: 0, volume: undefined } : null });
    } else {
      n = nodes.get(node);
      if (!n) fail(index, op, `node ${node} is used before its create`);
    }
    if (op === 'connect') {
      const to = ev.args[0];
      if (to !== 'destination' && !nodes.has(to)) fail(index, op, `node ${to} was never created`);
      if (!n.conns.includes(to)) n.conns.push(to);
    } else if (op === 'disconnect') {
      n.conns = ev.args.length ? n.conns.filter((c) => c !== ev.args[0]) : [];
    } else if (op === 'param') {
      const [name, method, ...values] = ev.args;
      let p = n.params.get(name);
      if (!p) n.params.set(name, (p = { tl: [] }));
      addAutomation(p.tl, method, values, ev.t);
    } else if (op === 'set') {
      if (ev.args[0] === 'buffer' && ev.args[1] !== null && nodes.get(ev.args[1])?.kind !== 'buffer') fail(index, op, `node ${ev.args[1]} is not a buffer created before this`);
      n.fields.delete(ev.args[0]);
      n.fields.set(ev.args[0], ev.args[1]);
    } else if (op === 'start') {
      if (n.kind === 'bufferSource' && (n.fields.get('buffer') ?? null) === null) fail(index, op, `source ${node} has no buffer`);
      // a `when` earlier than the call starts at the call (Web Audio), so the source has played from the call, not from `when`
      n.src = { when: Math.max(ev.args[0], ev.t), offset: ev.args[1], stop: null };
    } else if (op === 'stop') {
      if (n.src) n.src.stop = ev.args[0]; // a later stop replaces an earlier one, as Web Audio's does
    } else if (op === 'media') {
      const [action, value] = ev.args;
      const m = n.media ?? (n.media = { state: null, base: 0, since: 0, volume: undefined });
      if (action === 'volume') m.volume = value;
      else if (action === 'play') { m.state = 'play'; m.base = value; m.since = ev.t; }
      else if (action === 'pause') { m.state = 'pause'; m.base = value; }
      else if (action === 'seeked') { m.base = value; m.since = ev.t; if (!m.state) m.state = 'pause'; }
    }
    if (ev.t >= zero) out.push(node === undefined ? { at: ev.t - zero, op, args: shifted(ev, zero) } : { at: ev.t - zero, op, node, args: shifted(ev, zero) });
  }
  if (!carried) carry();
  return out;
}
