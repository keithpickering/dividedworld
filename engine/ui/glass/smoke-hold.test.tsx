/**
 * The smoke's hold (#1495, the owner's answer of 2026-12-08: pause the haze under overlays): while a modal layer covers
 * the page, the root says so (`data-kb-smoke-held`, which base.css turns into `animation-play-state: paused`), and the
 * smoke's clock stands still with it, so a window that mounts after a hold is in phase with the layers that were
 * paused and resumed ("the drift is one clock", Smoke.tsx).
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Modal } from '../modal.tsx';
import { renderInWorld } from '../test-world.tsx';
import { Overlay } from './Overlay.tsx';
import { HELD, holdSmoke, smokeClock } from './smoke-hold.ts';

const held = () => document.documentElement.hasAttribute(HELD);

afterEach(cleanup);

describe('the smoke clock', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); vi.spyOn(performance, 'now').mockImplementation(() => Date.now()); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  test('runs with the page, stands still while held, and carries on from where it stood', () => {
    const before = smokeClock();
    vi.advanceTimersByTime(1000);
    expect(smokeClock() - before).toBeCloseTo(1, 3);
    const release = holdSmoke();
    expect(held()).toBe(true);
    const at = smokeClock();
    vi.advanceTimersByTime(7000);
    expect(smokeClock()).toBeCloseTo(at, 3);
    release();
    expect(held()).toBe(false);
    expect(smokeClock()).toBeCloseTo(at, 3);
    vi.advanceTimersByTime(2000);
    expect(smokeClock() - at).toBeCloseTo(2, 3);
  });

  test('holds nest: it is held until the last release, and a release is made once', () => {
    const a = holdSmoke();
    const b = holdSmoke();
    a(); a();
    expect(held()).toBe(true);
    b();
    expect(held()).toBe(false);
  });
});

function Opener({ glass = true }: { readonly glass?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open</button>
      {open && (glass
        ? <Overlay title="Turn Pipewrench" surface="turn" onClose={() => setOpen(false)}><button type="button">Inside</button></Overlay>
        : <Modal title="A dialog" onClose={() => setOpen(false)}><button type="button">Inside</button></Modal>)}
    </>
  );
}

describe('a modal layer holds the smoke', () => {
  for (const glass of [true, false]) {
    test(`${glass ? "the glass's overlay" : "the board's modal"}: held while open, drifting again after`, async () => {
      renderInWorld(<Opener glass={glass} />, { path: '/characters' });
      expect(held()).toBe(false);
      await userEvent.click(await screen.findByRole('button', { name: 'Open' }));
      expect(held()).toBe(true);
      await userEvent.keyboard('{Escape}');
      await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
      expect(held()).toBe(false);
    });
  }
});
