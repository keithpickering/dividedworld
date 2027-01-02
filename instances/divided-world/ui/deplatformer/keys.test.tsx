/** Deplatformer's key listener, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import { expect, test, vi } from 'vitest';
import { hands } from './hands.ts';
import { listenKeys } from './keys.ts';

const set = () => {
  const el = document.createElement('div');
  document.body.append(el);
  const held = hands();
  const escape = vi.fn();
  const stop = listenKeys(el, held, { escape });
  const send = (type: string, code: string, over: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...over });
    el.dispatchEvent(e);
    return e;
  };
  return { el, held, send, stop, escape };
};

test('a key of its own leans and is prevented, and its keyup ends it', () => {
  const { held, send } = set();
  expect(send('keydown', 'ArrowRight').defaultPrevented).toBe(true);
  expect(held.lean.x).toBe(1);
  send('keyup', 'ArrowRight');
  expect(held.lean.x).toBe(0);
});

test('Command pressed lets go of every key, since macOS swallows the keyups while it is held', () => {
  for (const code of ['MetaLeft', 'MetaRight']) {
    const { held, send } = set();
    send('keydown', 'ArrowRight');
    expect(held.lean.x).toBe(1);
    send('keydown', code, { metaKey: true });
    expect(held.lean.x).toBe(0);
  }
});

test('a blur lets go, Escape is told, and once stopped it hears nothing', () => {
  const { el, held, send, stop, escape } = set();
  send('keydown', 'ArrowUp');
  el.dispatchEvent(new FocusEvent('blur'));
  expect(held.lean.y).toBe(0);
  send('keydown', 'Escape');
  expect(escape).toHaveBeenCalledTimes(1);
  stop();
  send('keydown', 'ArrowUp');
  expect(held.lean.y).toBe(0);
});

test('a button keeps its own Space', () => {
  const { el, held } = set();
  const button = document.createElement('button');
  el.append(button);
  const e = new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true });
  button.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(false);
  expect(held.jump).toBe(false);
});
