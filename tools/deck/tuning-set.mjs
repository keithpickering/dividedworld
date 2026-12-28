/**
 * A stand-in for Tune It Out's set, for the tests of the hand that tunes it (tuning-hand.mjs): the dials, the snow, the roll and the clip as the set works
 * them (instances/divided-world/ui/tune-it-out/Cover.tsx), from its own `signal`, a sixtieth of a second a frame, answering the few things the hand asks a page.
 */
const { nudge, settingsOf, signal, DIAL_STEP } = await import(new URL('../../instances/divided-world/ui/tune-it-out/tuning.ts', import.meta.url).href);
const CFG = settingsOf({});
const FPS = 60, SCREEN = 520, BAR = 18;

/**
 * A film's `deck` with the set on its page. `state` is what the set shows now, `frames` what it showed at each frame, `score` its clips' plays and pauses.
 * @param {{ station: any, dials: any, channels: any[], deal: string[] }} kept @param {{ roll?: number }} [options] `roll` is where the picture's roll stands as the hand begins.
 */
export function fakeSet(kept, { roll = 0 } = {}) {
  const dials = { ...kept.dials }, clips = new Map(), frames = [], asserts = [];
  const score = { events: [], media: {} };
  let phase = 'tuning', on = 'post';
  const see = () => signal(dials, kept.station, kept.channels, CFG);
  const settle = () => {
    const sig = see();
    if (sig.locked) phase = 'catch';
    const now = phase === 'tuning' ? sig.on : 'post';
    if (now === on) return;
    const log = (n, what) => { score.media[n] = { src: `/assets/${kept.deal[n]}-x.webm` }; score.events.push({ op: 'media', node: n, args: [what, clips.get(n)] }); };
    if (typeof on === 'number') log(on, 'pause');
    if (typeof now === 'number') { if (!clips.has(now)) clips.set(now, 0); log(now, 'play'); }
    on = now;
  };
  settle();
  const box = (y) => ({ left: 900, top: y, width: 40, height: 40 });
  const slider = (axis, y) => ({
    getAttribute: () => String(Math.round(dials[axis] * 1000)), getBoundingClientRect: () => box(y), focus() {},
    dispatchEvent: ({ key }) => { if (phase === 'tuning') { dials[axis] = nudge(dials[axis], key === 'ArrowRight' ? DIAL_STEP : -DIAL_STEP); settle(); } },
  });
  const sliders = { 'Fine tuning': slider('x', 100), 'Vertical hold': slider('y', 200) };
  const document = {
    getElementById: () => null,
    querySelector(sel) {
      const name = /aria-label="([^"]+)"/.exec(sel)?.[1];
      if (name) return sliders[name];
      if (sel === '.dw-tune') return { getAttribute: () => phase };
      if (sel === '.dw-tune-snow') return { style: { getPropertyValue: () => String(Math.min(1, 0.08 + see().snow * 1.02)) } };
      if (sel === '.dw-tune video.dw-tune-clip') return typeof on === 'number' ? { hidden: false, currentSrc: `/assets/${kept.deal[on]}-x.webm`, currentTime: clips.get(on), paused: false } : null;
      if (sel === '.dw-tune-chan-roll') return { clientHeight: SCREEN, scrollTop: Math.round(roll * (SCREEN + BAR)), querySelector: () => ({ offsetHeight: BAR }) };
      return null;
    },
  };
  class KeyboardEvent { constructor(type, init) { Object.assign(this, init); } }
  const cam = {
    async evaluate(expr) { return new Function('document', 'KeyboardEvent', 'innerWidth', 'innerHeight', `return ${expr}`)(document, KeyboardEvent, 1920, 1080); },
    async move() {},
  };
  const deck = {
    cam, fps: FPS, note: /** @type {any} */ ({}),
    get t() { return frames.length / FPS; },
    async frame() {
      const sig = see();
      roll = (roll + sig.roll * CFG.mostRoll / FPS) % 1;
      if (typeof on === 'number') clips.set(on, clips.get(on) + 1 / FPS);
      frames.push({ ...dials, on, snow: sig.snow, roll, phase });
    },
    assert(label, ok) { asserts.push(label); if (!ok) throw new Error(label); },
  };
  return { deck, frames, asserts, score, get phase() { return phase; } };
}
