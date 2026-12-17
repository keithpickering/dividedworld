/**
 * The cut-off mark under node, on fake elements: holds counted per element and written only when the count crosses
 * zero, releases that work once, and `cutsOff` reading own keys of its set and nothing else. The acceptance test beside
 * it drives the same on jsdom elements.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUT_OFF_ATTR, cutsOff, holdCutOff } from './cutoff.ts';

/** The three attribute calls the mark makes, on a plain object: this file runs under node, with no DOM. */
function fakeElement(): Element & { attrs: Map<string, string>; writes: number } {
  const attrs = new Map<string, string>();
  const el = {
    attrs,
    writes: 0,
    setAttribute(name: string, value: string) { el.writes++; attrs.set(name, value); },
    removeAttribute(name: string) { el.writes++; attrs.delete(name); },
    getAttribute(name: string) { return attrs.get(name) ?? null; },
    hasAttribute(name: string) { return attrs.has(name); },
  };
  return el as unknown as Element & { attrs: Map<string, string>; writes: number };
}

test('a hold marks the element, and only the last of its holds unmarks it', () => {
  const el = fakeElement();
  const a = holdCutOff(el);
  assert.equal(el.attrs.get(CUT_OFF_ATTR), '');
  const b = holdCutOff(el);
  b();
  assert.equal(el.attrs.get(CUT_OFF_ATTR), '');
  a();
  assert.equal(el.attrs.has(CUT_OFF_ATTR), false);
});

test('a second hold writes nothing to the element, and only the last release does', () => {
  const el = fakeElement();
  const a = holdCutOff(el);
  const b = holdCutOff(el);
  const c = holdCutOff(el);
  assert.equal(el.writes, 1);
  a();
  b();
  assert.equal(el.writes, 1);
  c();
  assert.equal(el.writes, 2);
});

test('a stale release from before the mark came off does not end the next run of holds', () => {
  const el = fakeElement();
  const a = holdCutOff(el);
  a();
  const b = holdCutOff(el);
  const c = holdCutOff(el);
  a();
  b();
  assert.equal(el.attrs.get(CUT_OFF_ATTR), '');
  c();
  assert.equal(el.attrs.has(CUT_OFF_ATTR), false);
});

test('a key present with no value still counts, since values are never read', () => {
  assert.equal(cutsOff({ opacity: undefined }), true);
  assert.equal(cutsOff([{ offset: 0 }, { easing: 'linear', composite: 'add' }]), false);
  assert.equal(cutsOff([{ transition: { clipPath: 1 }, transitionEnd: { mask: 'none' } }]), false);
});

test('each key of the set cuts off as a target and inside a list; a near spelling does not', () => {
  for (const key of ['opacity', 'filter', 'clipPath', 'clip-path', 'mask', 'maskImage', 'WebkitMaskImage', 'webkitMaskImage']) {
    assert.equal(cutsOff({ [key]: 0 }), true, key);
    assert.equal(cutsOff([{ x: 0 }, { [key]: 0 }]), true, key);
  }
  for (const key of ['backdropFilter', 'clip', 'maskSize', 'Opacity', 'mask-image']) assert.equal(cutsOff({ [key]: 0 }), false, key);
});

test('holds on two elements keep two counts', () => {
  const x = fakeElement();
  const y = fakeElement();
  const a = holdCutOff(x);
  const b = holdCutOff(y);
  a();
  assert.equal(x.attrs.has(CUT_OFF_ATTR), false);
  assert.equal(y.attrs.get(CUT_OFF_ATTR), '');
  b();
  assert.equal(y.attrs.has(CUT_OFF_ATTR), false);
});

test('a key a frame only inherits does not cut off', () => {
  const frame = Object.create({ filter: 'blur(4px)' }) as Record<string, unknown>;
  assert.equal(cutsOff(frame), false);
  assert.equal(cutsOff([frame]), false);
});
