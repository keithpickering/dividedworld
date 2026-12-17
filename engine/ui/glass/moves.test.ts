import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLEAR, MOVE_NAMES, move, play } from './moves.ts';
import { CUT_OFF_ATTR, cutsOff } from './cutoff.ts';
import type { MoveName } from './moves.ts';

const feel = { ease: 'cubic-bezier(0.1, 0.2, 0.3, 0.4)' };
const SKEW = 'skewX(var(--kb-glass-skew))';

test('every name has a move with keyframes and the duration given', () => {
  assert.equal(MOVE_NAMES.length, 16);
  assert.deepEqual(MOVE_NAMES.slice(-2), ['pop', 'ram']);
  for (const name of MOVE_NAMES) {
    const m = move(name, 321, feel);
    assert.ok(m.keyframes.length >= 2, name);
    assert.equal(m.options.duration, 321, name);
  }
});

test('a move that clips ends on the value that clears it, and one that filters ends on none', () => {
  let clipping = 0;
  for (const name of MOVE_NAMES) {
    const last = move(name, 100, feel).keyframes.at(-1)!;
    if (last.clipPath !== undefined) { clipping++; assert.equal(last.clipPath, CLEAR, name); }
    if (last.filter !== undefined) assert.equal(last.filter, 'none', name);
  }
  assert.ok(clipping >= 2);
  for (const name of ['open', 'wipe'] as const) assert.equal(move(name, 100, feel).keyframes.at(-1)!.clipPath, CLEAR);
});

test('the easing is the feel given, overrides included', () => {
  for (const name of MOVE_NAMES) assert.equal(move(name, 100, feel).options.easing, feel.ease, name);
  assert.equal(move('fade', 100, { ease: 'linear' }).options.easing, 'linear');
});

test('every move ends at the rest its element carries in CSS', () => {
  const rest: Record<MoveName, Record<string, string | number | null | undefined>> = {
    open: { clipPath: CLEAR }, wipe: { clipPath: CLEAR },
    rise: { translate: '0 0', transform: undefined },
    slam: { transform: SKEW, opacity: 1 },
    punch: { transform: 'scale(1)' }, glint: { transform: 'translateX(420%)' },
    drain: { background: 'transparent', transform: undefined }, part: { transform: 'translateX(var(--kb-move-part, 102%))' },
    cross: { transform: 'rotate(var(--kb-move-turn, 0deg)) scaleX(1)', opacity: undefined }, sweep: { opacity: 0, transform: 'translateX(0)' },
    fade: { opacity: 1, translate: '0 0', transform: undefined }, flare: { opacity: 0 },
    drift: { transform: `translateX(0) ${SKEW}`, opacity: 1 },
    unroll: { clipPath: CLEAR }, pop: { opacity: 1, transform: 'scale(1)' },
    ram: { translate: '0 0', transform: undefined },
  };
  for (const name of MOVE_NAMES) {
    const last = move(name, 100, feel).keyframes.at(-1)! as Record<string, unknown>;
    for (const [k, v] of Object.entries(rest[name])) assert.equal(last[k], v, `${name} ${k}`);
  }
  /* A drain starts whole and names no slip to end on: each piece it is played on slips to its own rest, so two halves of a plate part in two directions. */
  assert.equal((move('drain', 100, feel).keyframes[0] as Record<string, unknown>).transform, 'none');
});

test('rise moves by `translate` alone and names no transform, so a part keeps its own lean the whole way up: a title upright inside its leaning heading is not leaned twice, and a leaning plate still leans', () => {
  const frames = move('rise', 100, feel).keyframes as Record<string, unknown>[];
  assert.deepEqual(frames, [{ translate: '0 110%' }, { translate: '0 0' }]);
});

test('ram moves by `translate` alone, in from wholly outside the window and past its rest, and names no transform, opacity, clip or filter', () => {
  const frames = move('ram', 100, feel).keyframes as Record<string, unknown>[];
  assert.deepEqual(frames, [
    { translate: 'calc(-100% - var(--kb-move-reach, 0px)) 0', easing: 'cubic-bezier(0.7, 0, 0.6, 1)' },
    { translate: '12px 0', offset: 0.72 },
    { translate: '0 0' },
  ]);
  for (const f of frames) for (const k of ['transform', 'opacity', 'clipPath', 'filter']) assert.equal(k in f, false, k);
  assert.equal(move('ram', 100, feel).options.fill, 'backwards');
});

test('fade moves by `translate` alone and names no transform, so a control that leans (a glass button, a tag) leans the whole way in and does not stand upright and then snap to its lean', () => {
  const frames = move('fade', 100, feel).keyframes as Record<string, unknown>[];
  assert.deepEqual(frames, [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }]);
});

test('no move leans the wrong way: a skew is the glass token or a multiple of it, never negated', () => {
  for (const name of MOVE_NAMES) {
    for (const k of move(name, 100, feel).keyframes) {
      const t = String(k.transform ?? '');
      assert.ok(!/calc\(-1/.test(t) && !/skewX\(-?\d/.test(t), `${name}: ${t}`);
    }
  }
  assert.match(String(move('slam', 100, feel).keyframes[0]!.transform), /^skewX\(var\(--kb-glass-skew-slam\)\)/);
});

test('no move carries a literal angle: a turn is a parameter the element sets (cross\'s --kb-move-turn), so no pose of one element is baked into another', () => {
  for (const name of MOVE_NAMES) {
    for (const k of move(name, 100, feel).keyframes) {
      const t = String(k.transform ?? '');
      assert.ok(!/rotate\(-?\d/.test(t), `${name}: ${t}`);
    }
  }
});

test('cross ends where its element rests: its last frame names no opacity, so a resting underline stays drawn and the blade (which rests at 0) fades out', () => {
  const frames = move('cross', 100, feel).keyframes as Record<string, unknown>[];
  assert.equal(frames.at(-1)!.opacity, undefined);
  assert.equal(frames[0]!.transform, 'rotate(var(--kb-move-turn, 0deg)) scaleX(0)');
});

test('fill holds only what a waiting part should show: punch and glint hold nothing', () => {
  for (const name of MOVE_NAMES) {
    const fill = move(name, 100, feel).options.fill;
    assert.equal(fill, name === 'punch' || name === 'glint' ? 'none' : 'backwards', name);
  }
});

test('every --kb-move-* a move reads carries a fallback, and a drain has glass ones', () => {
  let read = 0;
  for (const name of MOVE_NAMES) {
    for (const k of move(name, 100, feel).keyframes) {
      for (const v of Object.values(k)) {
        for (const m of String(v).matchAll(/var\((--kb-move-[\w-]+)([^)]*)\)/g)) { read++; assert.ok(m[2]!.startsWith(','), `${name} ${m[1]} has no fallback`); }
      }
    }
  }
  assert.ok(read >= 4);
  const drain = JSON.stringify(move('drain', 100, feel).keyframes);
  assert.ok(drain.includes('--kb-glass-pane-solid') && !drain.includes('--kb-ink-black'));
});

/** The attribute calls the cut-off mark makes, for a fake element under node (no DOM); `log` records each write in order. */
function attributes(log: string[] = []) {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute(name: string, value: string) { log.push(`set ${name}`); attrs.set(name, value); },
    removeAttribute(name: string) { log.push(`remove ${name}`); attrs.delete(name); },
    getAttribute(name: string) { return attrs.get(name) ?? null; },
    hasAttribute(name: string) { return attrs.has(name); },
  };
}

/** A fake element whose animate returns a settleable `finished`; `log` records the mark's writes and each cancel, in order. */
function playable() {
  const log: string[] = [];
  let resolve!: () => void;
  let reject!: () => void;
  const finished = new Promise<void>((res, rej) => { resolve = res; reject = () => rej(new Error('aborted')); });
  const el = { ...attributes(log), animate: () => ({ finished, cancel: () => { log.push('cancel'); } }) };
  return { el, log, resolve, reject };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test('play marks a move that cuts off while it runs, and unmarks it once, after its own cancel', async () => {
  const { el, log, resolve } = playable();
  play(el as unknown as Element, 'wipe', 400, 250, feel);
  assert.equal(el.attrs.get(CUT_OFF_ATTR), '');
  await tick();
  assert.equal(el.attrs.get(CUT_OFF_ATTR), '', 'held through the delay');
  resolve();
  await tick();
  assert.deepEqual(log, [`set ${CUT_OFF_ATTR}`, 'cancel', `remove ${CUT_OFF_ATTR}`]);
});

test('play unmarks a move cancelled from outside, once', async () => {
  const { el, log, reject } = playable();
  play(el as unknown as Element, 'pop', 400, 0, feel);
  reject();
  await tick();
  assert.deepEqual(log, [`set ${CUT_OFF_ATTR}`, `remove ${CUT_OFF_ATTR}`]);
});

test('play never writes the mark for a move that cuts nothing off: ram, rise and drain', async () => {
  for (const name of ['ram', 'rise', 'drain'] as const) {
    assert.equal(cutsOff(move(name, 100, feel).keyframes), false, name);
    const { el, log, resolve } = playable();
    play(el as unknown as Element, name, 100, 0, feel);
    resolve();
    await tick();
    assert.deepEqual(log, ['cancel'], name);
  }
});

test('play leaves no hold behind when animate throws', () => {
  const el = { ...attributes(), animate: () => { throw new Error('no animations here'); } };
  assert.throws(() => play(el as unknown as Element, 'wipe', 100, 0, feel), /no animations here/);
  assert.equal(el.attrs.has(CUT_OFF_ATTR), false);
});

test('play delays the animation and cancels it when it finishes', async () => {
  let cancelled = 0;
  let resolve!: () => void;
  const finished = new Promise<void>((r) => { resolve = r; });
  let seen: { options: { delay?: number; duration?: number; easing?: string } } | null = null;
  const el = { ...attributes(), animate: (_k: unknown, options: { delay?: number; duration?: number; easing?: string }) => { seen = { options }; return { finished, cancel: () => { cancelled++; } }; } };
  play(el as unknown as Element, 'wipe', 400, 250, feel);
  assert.equal(seen!.options.delay, 250);
  assert.equal(seen!.options.duration, 400);
  assert.equal(seen!.options.easing, feel.ease);
  await Promise.resolve();
  assert.equal(cancelled, 0, 'not cancelled before it finishes');
  resolve();
  await finished; await Promise.resolve();
  assert.equal(cancelled, 1);
});

test('play does not cancel a move that is cancelled itself', async () => {
  let cancelled = 0;
  const el = { ...attributes(), animate: () => ({ finished: Promise.reject(new Error('aborted')), cancel: () => { cancelled++; } }) };
  play(el as unknown as Element, 'fade', 100, 0, feel);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(cancelled, 0);
});

test('unroll clips from the top edge down and ends cleared; pop starts small and invisible, passes 1 and ends at 1, for each feel', () => {
  for (const ease of ['cubic-bezier(0.22, 1, 0.36, 1)', 'linear']) {
    const un = move('unroll', 200, { ease });
    assert.match(String(un.keyframes[0]!.clipPath), /^inset\(0 0 100% 0\)$/);
    assert.equal(un.keyframes.at(-1)!.clipPath, CLEAR);
    assert.equal(un.options.fill, 'backwards');
    const pop = move('pop', 200, { ease }).keyframes;
    assert.equal(pop[0]!.opacity, 0);
    assert.equal(pop[0]!.transform, 'scale(0.4)');
    assert.equal(pop.at(-1)!.transform, 'scale(1)');
    const mid = pop.find((k) => k.offset === 0.6);
    assert.ok(mid, 'pop passes 1');
    assert.equal(mid!.transform, 'scale(1.12)');
  }
});
