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

test('on a button, arrows and WASD still steer; Space and Enter are the button\'s', () => {
  const { el, held } = set();
  const button = document.createElement('button');
  el.append(button);
  const press = (code: string) => {
    const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
    button.dispatchEvent(e);
    return e.defaultPrevented;
  };
  expect([press('ArrowRight'), press('KeyW')]).toEqual([true, true]);
  expect(held.lean.x).toBeGreaterThan(0);
  expect(held.lean.y).not.toBe(0);
  expect([press('Space'), press('Enter')]).toEqual([false, false]);
  expect(held.jump).toBe(false);
});

test('a button is pressed by its own Space: the keyup is left to it too, and still ends a jump held from the stage', () => {
  const { el, held, send } = set();
  const button = document.createElement('button');
  el.append(button);
  send('keydown', 'Space');
  expect(held.jump).toBe(true);
  const e = new KeyboardEvent('keyup', { code: 'Space', bubbles: true, cancelable: true });
  button.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(false);
  expect(held.jump).toBe(false);
});

test('X lets go once, not again as it repeats, and Escape is prevented', () => {
  const el = document.createElement('div');
  const letGo = vi.fn();
  listenKeys(el, hands(), { letGo, escape: () => {} });
  const press = (code: string, over: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { code, cancelable: true, ...over });
    el.dispatchEvent(e);
    return e;
  };
  press('KeyX');
  press('KeyX', { repeat: true });
  expect(letGo).toHaveBeenCalledTimes(1);
  expect(press('Escape').defaultPrevented).toBe(true);
});
