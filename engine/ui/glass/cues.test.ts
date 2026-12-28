/**
 * The cue table (the glass sounds plan, Task 1), the builder's tests: the table's own invariants, a few lookups beyond the
 * acceptance pack's, and the constants held to the stylesheet's stamp.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test engine/ui/glass/cues.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  FILL_CUES, GLASS_CUES, LAND_LEAD_MS, STAMP_IMPACT, STAMP_MS, cueName, cuePlay, fillPlay, graceTicks, landDelay, voiceOf,
  type CueVariant,
} from './cues.ts';

test('every cue has a voice, and the event voice is the four captioned cues', () => {
  assert.equal(GLASS_CUES.length, 29);
  assert.deepEqual(GLASS_CUES.slice(-5), ['pane.open', 'pane.close', 'card.arm', 'card.disarm', 'link']);
  const events = GLASS_CUES.filter((c) => voiceOf(c) === 'event');
  assert.deepEqual(events, ['react.tick', 'react.land', 'toast', 'refusal']);
  assert.deepEqual(GLASS_CUES.filter((c) => voiceOf(c) === 'pane'), ['menu.back', 'pane.screen', 'pane.strip', 'dialog.close', 'pane.close']);
  assert.equal(voiceOf('menu.open'), 'hand');
  assert.equal(voiceOf('dialog.open'), 'hand');
  assert.equal(voiceOf('link'), 'hand');
});

test('the card cues play in the hand voice and card.arm reads a flavor, nothing else', () => {
  const flavored = (f: string) => ({ flavor: f }) as CueVariant;
  assert.equal(voiceOf('card.arm'), 'hand');
  assert.equal(voiceOf('card.disarm'), 'hand');
  assert.equal(cueName('card.arm', flavored('pepperoni')), 'card.arm:pepperoni');
  assert.equal(cueName('card.arm', { step: 3, quadrant: 'q' }), 'card.arm');
  assert.equal(cueName('card.arm'), 'card.arm');
  assert.equal(cueName('card.arm', {}), 'card.arm');
  assert.equal(cueName('card.arm', flavored('')), 'card.arm');
  assert.equal(cueName('card.disarm', flavored('sweet')), 'card.disarm');
  assert.equal(cueName('react.press', { ...flavored('sweet'), quadrant: 'q' }), 'react.press:q');
  const map = { 'card.arm:salty': 'a', 'card.arm': 'b', 'card.disarm': 'c' };
  assert.deepEqual(cuePlay(map, 'card.arm', flavored('salty')), { key: 'a', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false });
  assert.equal(cuePlay(map, 'card.arm', flavored('sweet'))?.key, 'b');
  assert.equal(cuePlay(map, 'card.disarm', flavored('salty'))?.key, 'c');
});

test('cuePlay carries its voice row, and captioned only on events', () => {
  const map = Object.fromEntries(GLASS_CUES.map((c) => [c, `k.${c}`]));
  assert.deepEqual(cuePlay(map, 'btn.primary'), { key: 'k.btn.primary', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false });
  assert.deepEqual(cuePlay(map, 'menu.back'), { key: 'k.menu.back', group: 'glass.pane', voices: 1, fadeMs: 60, lateMs: 250, captioned: false });
  assert.deepEqual(cuePlay(map, 'toast'), { key: 'k.toast', group: 'glass.event', voices: 4, fadeMs: 0, lateMs: 250, captioned: true });
});

test('cueName reads only its fields', () => {
  assert.equal(cueName('pane.strip', { feel: 'snappy' }), 'pane.strip:snappy:right');
  assert.equal(cueName('pane.screen'), 'pane.screen:still:right');
  assert.equal(cueName('react.tick', { step: 2.5 }), 'react.tick:2');
  assert.equal(cueName('toast', { step: 2 }), 'toast');
  assert.equal(cueName('step', { step: Infinity }), 'step');
  assert.equal(cueName('step', { step: -0.5 }), 'step');
  assert.equal(cueName('dialog.close', { feel: null }), 'dialog.close:still');
  assert.equal(cueName('pane.open', { feel: null }), 'pane.open:still');
});

test('inherited map keys are never named, and cuePlay never throws or invents a key', () => {
  for (const c of GLASS_CUES) assert.equal(cuePlay({}, c), null);
  const variants: (CueVariant | undefined)[] = [undefined, {}, { step: NaN }, { step: 7, quadrant: 'x', feel: 'snappy', side: 'left' }];
  const map = { 'toast': 'a', 'step:2': 'b', 'tab.minor:1': 'c' };
  for (const c of GLASS_CUES) for (const v of variants) {
    const p = cuePlay(map, c, v);
    if (p) assert.ok(Object.values(map).includes(p.key));
  }
  assert.equal(cuePlay({ 'toString': 'x' }, 'toast'), null);
});

test('graceTicks and landDelay', () => {
  assert.deepEqual(graceTicks(1000), []);
  assert.deepEqual(graceTicks(3000), [{ inMs: 1000, step: 2 }, { inMs: 2000, step: 3 }]);
  assert.equal(landDelay('smooth', 300), 380);
  assert.equal(landDelay('snappy', 0), 4);
  assert.equal(landDelay(null, 300), 0);
});

const CSS = readFileSync(new URL('../reactions/reactions.css', import.meta.url), 'utf8');

/** What the stylesheet says of the stamp: its length by feel and the percentage of the thud keyframe where it hits. */
const stampOf = (css: string) => {
  const smooth = /--kb-stamp-t:\s*(\d+)ms/.exec(css);
  const snappy = /data-kb-motion-feel='snappy'\][^{]*\{[^}]*--kb-stamp-t:\s*(\d+)ms/.exec(css);
  const thud = /@keyframes kb-stamp-thud\s*\{([\s\S]*?)\n\}/.exec(css);
  const marks = thud ? [...(thud[1] ?? '').matchAll(/(?:^|\n)\s*(\d+(?:\.\d+)?)%/g)].map((m) => Number(m[1])) : [];
  return { smooth: smooth && Number(smooth[1]), snappy: snappy && Number(snappy[1]), marks };
};
const agrees = (css: string, ms: { smooth: number; snappy: number }, impact: number): boolean => {
  const s = stampOf(css);
  return s.smooth === ms.smooth && s.snappy === ms.snappy && s.marks.includes(Math.round(impact * 100));
};

test('STAMP_MS and STAMP_IMPACT agree with reactions.css', () => {
  const s = stampOf(CSS);
  assert.equal(s.smooth, 720);
  assert.equal(s.snappy, 480);
  assert.ok(s.marks.includes(32), 'the thud has a 32% keyframe');
  assert.ok(agrees(CSS, STAMP_MS, STAMP_IMPACT), 'the constants match the stylesheet');
  assert.equal(LAND_LEAD_MS, 150);
});

test('the stylesheet check fails on poisoned input', () => {
  assert.equal(agrees(CSS, { smooth: 700, snappy: 480 }, 0.32), false);
  assert.equal(agrees(CSS, { smooth: 720, snappy: 400 }, 0.32), false);
  assert.equal(agrees(CSS, { smooth: 720, snappy: 480 }, 0.5), false);
  const moved = CSS.replace(/^ {2}32% \{ scale: 0\.88/m, '  33% { scale: 0.88');
  assert.notEqual(moved, CSS, 'the poison must find the keyframe line it moves');
  assert.equal(agrees(moved, { smooth: 720, snappy: 480 }, 0.32), false);
});

test('a stepped cue takes the highest whole step named at or below its own', () => {
  const map = { 'tab.major:1': 'a', 'tab.major:03': 'z', 'tab.major:3': 'c' };
  const key = (step: number) => cuePlay(map, 'tab.major', { step })?.key ?? null;
  assert.equal(key(0), null);
  assert.equal(key(1), 'a');
  assert.equal(key(2), 'a');
  assert.equal(key(3), 'c');
  assert.equal(key(9), 'c');
  assert.equal(cuePlay({ 'tab.major:03': 'z' }, 'tab.major', { step: 3 }), null);
});

test('the fill cues are three, and none is among the interface sounds', () => {
  assert.deepEqual([...FILL_CUES], ['fill.text', 'fill.set', 'fill.count']);
  for (const c of FILL_CUES) assert.equal((GLASS_CUES as readonly string[]).includes(c), false, c);
});

test('fillPlay takes the highest step named at or below its own, else the bare name, else null', () => {
  const map = { 'fill.text:0': 't0', 'fill.text:2': 't2', 'fill.set': 'sbare', 'fill.set:1': 's1', 'fill.count:03': 'z', 'fill.count:3': 'c3' };
  const key = (kind: 'text' | 'set' | 'count', step: number) => fillPlay(map, kind, step)?.key ?? null;
  assert.equal(key('text', 0), 't0');
  assert.equal(key('text', 1), 't0');
  assert.equal(key('text', 3), 't2');
  assert.equal(key('set', 0), 'sbare', 'no step at or below 0 falls to the bare name');
  assert.equal(key('set', 5), 's1');
  assert.equal(key('count', 2), null);
  assert.equal(key('count', 9), 'c3');
  assert.equal(fillPlay({ 'fill.count:03': 'z' }, 'count', 3), null, 'a name with a leading zero is not a step');
  assert.equal(fillPlay({ 'fill.text:0': '' }, 'text', 0), null, 'an empty key names nothing');
});

test('fillPlay answers the fill\'s one voice, never captioned, for every kind; null with no map', () => {
  const voice = { group: 'glass.fill', voices: 3, fadeMs: 0, lateMs: 60, captioned: false };
  assert.deepEqual(fillPlay({ 'fill.text': 'k' }, 'text', 0), { key: 'k', ...voice });
  assert.deepEqual(fillPlay({ 'fill.set': 'k' }, 'set', 4), { key: 'k', ...voice });
  assert.deepEqual(fillPlay({ 'fill.count:9': 'k' }, 'count', 9), { key: 'k', ...voice });
  assert.equal(fillPlay(undefined, 'text', 0), null);
  assert.equal(fillPlay({ 'react.press': 'k' }, 'text', 0), null, 'another cue\'s name is not a fill');
});

test('fillPlay\'s step is read as cuePlay\'s: a step that is not a finite number at or above 0 reads the bare name', () => {
  const map = { 'fill.text': 'bare', 'fill.text:0': 'z' };
  for (const step of [-1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(fillPlay(map, 'text', step)?.key, 'bare', String(step));
  assert.equal(fillPlay(map, 'text', 0.9)?.key, 'z');
});
