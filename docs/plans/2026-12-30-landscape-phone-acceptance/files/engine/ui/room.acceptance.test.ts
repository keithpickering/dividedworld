/**
 * Acceptance: the page's narrow layout follows its room (docs/plans/2026-12-30-landscape-phone-plan.md, Task 3). Held: with no
 * side HUD the answer is the window's own; with one it is the room, against 40em at the text's size. `watchRoom` marks the root
 * and its returned function takes the mark off.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { roomNarrow, watchRoom } from './room.ts';

/* jsdom ships no types, so it is required with the few this file reads. */
type View = Window & typeof globalThis;
const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string, options: { pretendToBeVisual: boolean }) => { readonly window: View } };

test('without the side HUD the answer is exactly the window\'s, whatever the rest', () => {
  for (const window of [true, false]) {
    for (const room of [100, 640, 641, 3000]) {
      for (const textSize of [100, 200]) {
        assert.equal(roomNarrow({ side: false, window, room, textSize }), window, `window ${window}, room ${room}, text ${textSize}`);
      }
    }
  }
});

test('with the side HUD the room decides: at 100% text 640 is narrow and 641 wide', () => {
  for (const window of [true, false]) {
    assert.equal(roomNarrow({ side: true, window, room: 640, textSize: 100 }), true);
    assert.equal(roomNarrow({ side: true, window, room: 641, textSize: 100 }), false);
  }
});

test('with the side HUD the line grows with the text: at 200% 1280 is narrow and 1281 wide', () => {
  assert.equal(roomNarrow({ side: true, window: false, room: 1280, textSize: 200 }), true);
  assert.equal(roomNarrow({ side: true, window: false, room: 1281, textSize: 200 }), false);
});

test('watching marks the root narrow or wide, and stopping takes the mark off', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
  const view = dom.window;
  const stubs: Record<string, unknown> = {
    window: view,
    document: view.document,
    MutationObserver: view.MutationObserver,
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    matchMedia: (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: view.getComputedStyle.bind(view),
    requestAnimationFrame: view.requestAnimationFrame.bind(view),
    cancelAnimationFrame: view.cancelAnimationFrame.bind(view),
    addEventListener: view.addEventListener.bind(view),
    removeEventListener: view.removeEventListener.bind(view),
    innerWidth: view.innerWidth,
    innerHeight: view.innerHeight,
  };
  (view as unknown as { matchMedia: unknown }).matchMedia = stubs['matchMedia'];
  const was = Object.keys(stubs).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(stubs)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  try {
    const stop = watchRoom(view.document);
    const root = view.document.documentElement;
    assert.match(root.getAttribute('data-kb-room') ?? '(no mark)', /^(?:narrow|wide)$/u);
    stop();
    assert.equal(root.hasAttribute('data-kb-room'), false);
  } finally {
    for (const [key, descriptor] of was) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as unknown as Record<string, unknown>)[key];
    }
    view.close();
  }
});
