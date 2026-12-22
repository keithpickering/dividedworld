/**
 * The score: a take's sound written down, so a film can be laid under the page's pictures afterward.
 *
 * `scoreScript()` is the SOURCE of a script (the camera's `init` hands it to the page before the page's own scripts, as
 * Page.addScriptToEvaluateOnNewDocument). It replaces `window.AudioContext` and `webkitAudioContext` with a recording context and adds
 * `window.__deckScore()`, which returns the score `{ zero, events, faults, buffers, bytes, media }` (JSON-safe; `zero` starts at 0 and
 * `__deckScore.mark()` sets it to now). Nothing else is added to the page. Every call the page makes is an event
 * `{ t, op, node?, args }` in the shapes tools/deck/score-plan.mjs's header and Spec name, and `planScore` turns the score into steps.
 * The side maps hold what an event's args cannot: `buffers[id]` is `{ sha256 }` for a decoded file (its bytes are in `bytes[sha256]`,
 * base64, once however many decodes) or `{ sampleRate, encoding: 'float32-base64', channels }` for a `createBuffer`'s channels;
 * `media[id]` is `{ src }`, the element's `currentSrc` (the first it takes).
 *
 * It implements the slice of Web Audio the mixer (engine/ui/audio/mixer.ts) touches, and nothing more. Anything the page reads or
 * writes that the recorder does not have THROWS, naming it (`score: AudioContext has no "createOscillator"`), so a mixer that grows a
 * node fails a take loudly and never films in silence. `then`, symbols and `toJSON` read as undefined so a promise may resolve to
 * one and an inspector may look at one.
 *
 * `faults` is `{ t, message }[]` (t in the page's seconds, as an event's): every throw the recorder makes and every rejection it returns,
 * browser-copied errors included, written there by the one `fault()` helper before it is thrown. The mixer catches whatever its audio
 * calls throw (right for players: a broken audio stack never breaks a page), so a mixer grown by one unrecorded member would play
 * null and film in silence with no error; the camera's `score()` fails a take whose faults are not empty. `mark()` does not clear it.
 *
 * Choices: the clock is `performance.now() / 1000` (the page's virtual clock under the camera). A context starts `suspended`, as a
 * browser's does before a gesture, and `resume()` makes it `running` at once. A param's `.value` read answers where its automation
 * stands now (the mixer writes what it read back into the graph, so a read mid-ramp must be true), by the same `stateAt` the plan uses,
 * whose source is embedded here. A non-finite number handed to a param throws as a browser's does. `onended` is accepted and fired, on
 * the page's `setTimeout`, when the source would end (its stop's `when`, or a one-shot's start plus its buffer over its rate, less the
 * offset; never for a loop with no stop), so the mixer's voice bookkeeping behaves as in a browser. A `createBuffer`'s channels are
 * kept the first time the buffer is used (a source starts on it, or a convolver takes it), as they stand then. An element is also
 * written down as it stood when given (its volume, and playing if it was), since no event fires for that.
 * `media[id].src` is the element's `currentSrc` at the moment it was given to `createMediaElementSource`, or, when it had none yet (the
 * browser had not settled which of its sources it takes), the first it has on a later `loadstart`, `play`, `pause`, `seeked` or `volumechange`, or when the score is read. One that never takes a source
 * stays `''`, and the render refuses it. An element whose source changes after it has one keeps the first (a `<source>` that fails and falls through
 * to the next is not followed).
 * A node connected to a node or destination of another context throws (enforced, by the context that made each).
 * Browser errors it copies: `start` twice, or `stop` before `start`, throws `InvalidStateError`; a `start` duration argument is not
 * recorded, so it throws; `decodeAudioData` without `crypto.subtle` (a page that is not a secure context) rejects, named.
 * A param's live timeline is pruned to what can still matter at or after now (the score's events keep every call).
 */
import { addAutomation, PARAM_DEFAULTS, stateAt } from './score-plan.mjs';

/** The runtime of the script. It runs in the page, so it is source text: no imports, nothing from this file's scope but its arguments. */
function install(addAutomation, stateAt, DEFAULTS) {
  const root = /** @type {any} */ (globalThis); /* the page's window, typed loosely: the recorder replaces its AudioContext */
  /* The page's own OfflineAudioContext, taken before any page script can replace it. */
  const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
  const perf = root.performance;
  const now = () => perf.now() / 1000;
  const score = { zero: 0, events: [], faults: [], buffers: {}, bytes: {}, media: {} };
  /** The ONE way the recorder fails: writes the error into `faults` (the mixer swallows what it throws), then hands it back. `throw fault(new Error(...))` at every throw site. */
  const fault = (err) => { score.faults.push({ t: now(), message: err && typeof err.message === 'string' ? err.message : String(err) }); return err; };
  let nextId = 1;
  const emit = (op, node, args) => {
    const e = { t: now(), op, args };
    if (node !== undefined) e.node = node;
    score.events.push(e);
  };
  /** The id of a node or buffer the recorder made, by its (proxied) object. */
  const idOf = new WeakMap();
  const params = new WeakSet();
  const elements = new WeakSet();

  /** An object that throws on any property it does not have, and on a write it does not record (a setter it has). */
  function strict(label, impl) {
    return new Proxy(impl, {
      get(t, k) {
        if (typeof k === 'symbol') return Reflect.get(t, k);
        if (k === 'then' || k === 'toJSON') return undefined;
        if (k in t) return t[k];
        throw fault(new Error(`score: ${label} has no "${k}"`));
      },
      set(t, k, v) {
        const d = typeof k === 'string' ? Object.getOwnPropertyDescriptor(t, k) : undefined;
        if (d && d.set) { t[k] = v; return true; }
        throw fault(new Error(`score: ${label} cannot set "${String(k)}"`));
      },
      has: (t, k) => k in t,
    });
  }
  const finite = (v, what) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw fault(new TypeError(`score: ${what} is not a finite number`));
    return v;
  };

  function param(node, name) {
    const tl = [];
    /* Drop what no read at or after now can depend on: everything before the last settled event (a set or ramp end, which fixes the
       value) strictly before now. A `setTargetAtTime` starts from the value before it, so it stays with the settled event it follows.
       Strictly before: under the film's clock many calls share one time, and the mixer's `cancelScheduledValues(now)` then falls back to
       the event before now. A cancel reaching back to or past the earliest event kept, once anything was dropped, throws, naming it. */
    let dropped = false;
    const prune = () => {
      const t = now();
      let j = tl.length - 1;
      while (j >= 0 && tl[j].t >= t) j--;
      while (j >= 0 && tl[j].k === 'target') j--;
      if (j > 0) { tl.splice(0, j); dropped = true; }
    };
    const rec = (method, values) => {
      for (const v of values) finite(v, `${name}.${method} argument`);
      if (method === 'cancelScheduledValues' && dropped && tl.length && values[0] <= tl[0].t) {
        throw fault(new Error(`score: ${name}.cancelScheduledValues(${values[0]}) reaches back past what the recorder keeps of this param`));
      }
      emit('param', node, [name, method, ...values]);
      addAutomation(tl, method, values, now());
      prune();
      return p;
    };
    const p = strict('AudioParam', {
      get value() { return stateAt(tl, now(), DEFAULTS[name]).value; },
      set value(v) { rec('value', [v]); },
      setValueAtTime: (v, t) => rec('setValueAtTime', [v, t]),
      linearRampToValueAtTime: (v, t) => rec('linearRampToValueAtTime', [v, t]),
      exponentialRampToValueAtTime: (v, t) => rec('exponentialRampToValueAtTime', [v, t]),
      setTargetAtTime: (v, t, c) => rec('setTargetAtTime', [v, t, c]),
      cancelScheduledValues: (t) => rec('cancelScheduledValues', [t]),
    });
    params.add(p);
    return p;
  }

  /** What a connect or disconnect names: 'destination' or a node's id; a param, or something it never made, throws. */
  function target(to, from) {
    if (params.has(to)) throw fault(new Error('score: AudioParam is not a connect target (the mixer never connects to one)'));
    const id = idOf.get(to);
    if (id === undefined) throw fault(new Error('score: connect to a node the recorder did not make'));
    if (owner.get(to) !== owner.get(from)) throw fault(new Error('score: connect to a node of another context (InvalidAccessError)'));
    return id;
  }
  /** The context a node (or destination) belongs to. */
  const owner = new WeakMap();
  /** The members every node has: its connections. */
  function wiring(id) {
    return {
      connect(to) { const t = target(to, this); emit('connect', id, [t]); return to; },
      disconnect(to) { emit('disconnect', id, to === undefined ? [] : [target(to, this)]); },
    };
  }
  /** A field the page may set, written down: `check` returns the value to keep, and `show` what the event carries. */
  function field(node, name, initial, check, show) {
    let v = initial;
    return { get: () => v, set(x) { v = check(x); emit('set', node, [name, show ? show(v) : v]); } };
  }
  const accessor = (f) => ({ get: f.get, set: f.set, enumerable: true });
  const bool = (x) => { if (typeof x !== 'boolean') throw fault(new TypeError('score: not a boolean')); return x; };
  const num = (x) => finite(x, 'a field');

  function make(kind, label, build) {
    const id = nextId++;
    emit('create', id, [kind]);
    const impl = { ...wiring(id) };
    build(id, impl);
    const o = strict(label, impl);
    idOf.set(o, id);
    return o;
  }

  /** Keep a createBuffer's channels, once, the first time the buffer is used. */
  function snapshot(meta) {
    if (!meta || score.buffers[meta.id]) return;
    score.buffers[meta.id] = {
      sampleRate: meta.rate, encoding: 'float32-base64',
      channels: meta.channels.map((c) => {
        let bin = '';
        const u8 = new Uint8Array(c.buffer, c.byteOffset, c.byteLength);
        for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
        return root.btoa(bin);
      }),
    };
  }
  const metas = new WeakMap();
  const decoded = new WeakSet();
  /** A buffer value the page assigns: a recorded buffer or null. */
  function bufferValue(x) {
    if (x === null) return null;
    const id = idOf.get(x);
    if (id === undefined || !metas.has(x) && !decoded.has(x)) throw fault(new Error('score: buffer is not one the recorder made'));
    return x;
  }
  /* Each element given with no source yet is named again whenever the score is read, so one that settled with no event since is not lost. */
  const unnamed = new Set();
  function makeContext() {
    const destination = strict('AudioDestinationNode', {});
    idOf.set(destination, 'destination');
    owner.set(destination, destination);
    const mk = (...a) => { const o = make(...a); owner.set(o, destination); return o; };
    let state = 'suspended';
    const ctx = strict('AudioContext', {
      get currentTime() { return now(); },
      get sampleRate() { return 48000; },
      get state() { return state; },
      get destination() { return destination; },
      resume() { state = 'running'; return Promise.resolve(); },
      suspend() { state = 'suspended'; return Promise.resolve(); },
      createGain: () => mk('gain', 'GainNode', (id, impl) => { impl.gain = param(id, 'gain'); }),
      createDynamicsCompressor: () => mk('compressor', 'DynamicsCompressorNode', (id, impl) => {
        for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) impl[k] = param(id, k);
      }),
      createBiquadFilter: () => mk('biquad', 'BiquadFilterNode', (id, impl) => {
        const type = field(id, 'type', 'lowpass', (x) => { if (typeof x !== 'string') throw fault(new TypeError('score: type is not a string')); return x; });
        Object.defineProperty(impl, 'type', accessor(type));
        impl.frequency = param(id, 'frequency');
        impl.Q = param(id, 'Q');
      }),
      createConvolver: () => mk('convolver', 'ConvolverNode', (id, impl) => {
        const normalize = field(id, 'normalize', true, bool);
        let buffer = null;
        Object.defineProperty(impl, 'normalize', accessor(normalize));
        Object.defineProperty(impl, 'buffer', { enumerable: true, get: () => buffer, set(x) { buffer = bufferValue(x); const m = buffer && metas.get(buffer); if (m) snapshot(m); emit('set', id, ['buffer', buffer === null ? null : idOf.get(buffer)]); } });
      }),
      createBufferSource: () => mk('bufferSource', 'AudioBufferSourceNode', (id, impl) => {
        let buffer = null;
        let onended = null;
        let timer = 0;
        let begun = null;
        let natural = null;
        let stopAt = null;
        const loop = field(id, 'loop', false, bool);
        const loopStart = field(id, 'loopStart', 0, num);
        const loopEnd = field(id, 'loopEnd', 0, num);
        impl.playbackRate = param(id, 'playbackRate');
        Object.defineProperty(impl, 'loop', { enumerable: true, get: loop.get, set(x) { loop.set(x); if (begun !== null) plan(); } });
        Object.defineProperty(impl, 'loopStart', accessor(loopStart));
        Object.defineProperty(impl, 'loopEnd', accessor(loopEnd));
        Object.defineProperty(impl, 'buffer', { enumerable: true, get: () => buffer, set(x) { buffer = bufferValue(x); emit('set', id, ['buffer', buffer === null ? null : idOf.get(buffer)]); } });
        Object.defineProperty(impl, 'onended', { enumerable: true, get: () => onended, set(h) { onended = h; } });
        /** (Re)schedule the end: the earlier of the stop's when and the one-shot's natural end. */
        const schedule = () => {
          root.clearTimeout(timer);
          const ends = [natural, stopAt].filter((x) => x !== null);
          if (!ends.length) return;
          const at = Math.min(...ends);
          timer = root.setTimeout(() => { if (typeof onended === 'function') onended.call(impl, { type: 'ended' }); }, Math.max(0, (at - now()) * 1000));
        };
        /** The one-shot's natural end (null for a loop or with no buffer), from how it was started; re-planned when `loop` changes. */
        let offsetAt = 0;
        const plan = () => {
          natural = !loop.get() && buffer ? begun + Math.max(0, buffer.duration - offsetAt) / (impl.playbackRate.value || 1) : null;
          schedule();
        };
        const named = (name, msg) => Object.assign(new Error(`score: ${msg}`), { name });
        impl.start = (when, offset, duration) => {
          if (duration !== undefined) throw fault(new Error('score: AudioBufferSourceNode.start does not record a duration (the third argument)'));
          if (begun !== null) throw fault(named('InvalidStateError', 'start was already called on this source (InvalidStateError)'));
          const w = when === undefined ? now() : finite(when, 'start when');
          emit('start', id, offset === undefined ? [w] : [w, finite(offset, 'start offset')]);
          const m = buffer && metas.get(buffer);
          if (m) snapshot(m);
          begun = Math.max(w, now());
          offsetAt = offset || 0;
          plan();
        };
        impl.stop = (when) => {
          if (begun === null) throw fault(named('InvalidStateError', 'stop was called before start on this source (InvalidStateError)'));
          const w = when === undefined ? now() : finite(when, 'stop when');
          emit('stop', id, [w]);
          stopAt = w; /* a later stop replaces an earlier one, as Web Audio's does */
          schedule();
        };
      }),
      createMediaElementSource(el) {
        const heard = (e) => (e.muted ? 0 : e.volume);
        if (elements.has(el)) throw fault(new Error('score: this element already has a media source (InvalidStateError)'));
        elements.add(el);
        const src = mk('mediaElementSource', 'MediaElementAudioSourceNode', () => {});
        const id = idOf.get(src);
        score.media[id] = { src: el.currentSrc };
        /* An element can be given before the browser has settled which of its sources it takes; it is named by the first it takes. */
        const named = () => { if (!score.media[id].src && el.currentSrc) score.media[id].src = el.currentSrc; };
        if (!el.currentSrc) unnamed.add(named);
        emit('media', id, ['volume', heard(el)]);
        if (!el.paused) emit('media', id, ['play', el.currentTime]);
        el.addEventListener('loadstart', named);
        el.addEventListener('play', () => { named(); emit('media', id, ['play', el.currentTime]); });
        el.addEventListener('pause', () => { named(); emit('media', id, ['pause', el.currentTime]); });
        el.addEventListener('seeked', () => { named(); emit('media', id, ['seeked', el.currentTime]); });
        /* What the element sounds at: the mixer keeps it muted until its gain is connected, and mutes it again on a stop. */
        el.addEventListener('volumechange', () => { named(); emit('media', id, ['volume', heard(el)]); });
        return src;
      },
      createBuffer(channels, length, rate) {
        const id = nextId++;
        const duration = length / rate;
        emit('create', id, ['buffer', { duration }]);
        const data = Array.from({ length: channels }, () => new Float32Array(length));
        const b = strict('AudioBuffer', {
          duration, length, sampleRate: rate, numberOfChannels: channels,
          getChannelData(i) { if (!(i >= 0 && i < channels)) throw fault(new RangeError('score: no such channel')); return data[i]; },
        });
        idOf.set(b, id);
        metas.set(b, { id, rate, channels: data });
        return b;
      },
      decodeAudioData(bytes, ok, fail) {
        const run = (async () => {
          /* The decode detaches the bytes, so they are read first. */
          const copy = new Uint8Array(bytes.slice(0));
          if (!root.crypto || !root.crypto.subtle) throw new Error('score: crypto.subtle is unavailable (the page needs a secure context)'); /* recorded below, with every other rejection */
          const sha = Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256', copy)), (b) => b.toString(16).padStart(2, '0')).join('');
          const real = await new Offline(1, 1, 48000).decodeAudioData(bytes);
          if (!score.bytes[sha]) {
            let bin = '';
            for (let i = 0; i < copy.length; i += 8192) bin += String.fromCharCode.apply(null, copy.subarray(i, i + 8192));
            score.bytes[sha] = root.btoa(bin);
          }
          const id = nextId++;
          emit('create', id, ['buffer', { duration: real.duration }]);
          score.buffers[id] = { sha256: sha };
          const b = strict('AudioBuffer', { duration: real.duration });
          idOf.set(b, id);
          decoded.add(b);
          return b;
        })();
        /* Every rejection (the missing crypto above, and the browser's own decode error) is a fault, once, before the page hears of it.
           So nothing inside `run` throws through `fault()`: a throw there would be recorded twice. */
        const recorded = run.catch((e) => { throw fault(e); });
        recorded.then((b) => { if (ok) ok(b); }, (e) => { if (fail) fail(e); });
        return recorded;
      },
    });
    return ctx;
  }

  function AudioContext() { return makeContext(); }
  root.AudioContext = AudioContext;
  root.webkitAudioContext = AudioContext;
  const read = () => { for (const named of unnamed) named(); return score; };
  read.mark = () => { score.zero = now(); };
  root.__deckScore = read;
}

/** The script's source: `install` called with the plan's own timeline functions and defaults, embedded as text. */
export function scoreScript() {
  return `(${install})(${addAutomation}, ${stateAt}, ${JSON.stringify(PARAM_DEFAULTS)});`;
}
