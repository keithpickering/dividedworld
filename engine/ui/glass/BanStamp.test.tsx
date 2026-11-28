/**
 * The ban stamp (docs/plans/2026-11-27-ban-stamp-design.md, sections 2 and 3): drawn only while a ban's end is ahead, dropped by itself when the
 * clock passes it, slammed the first time this browser draws a given ban and never again (the memory is one localStorage key, per character and
 * end), and still where motion is Off. Two places drawing the same ban at once slam once.
 */
import { act, cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { renderIn, buildWorld } from '../test-world.tsx';
import type { Fake } from '../data/fake.ts';
import { BanStamp } from './BanStamp.tsx';
import { markStamp, seenStamp } from './stamp-seen.ts';

const KEY = 'kb-ban-stamps';
const HOUR = 3_600_000;
const root = document.documentElement;

let fake: Fake;
beforeEach(() => { localStorage.clear(); root.removeAttribute('data-kb-motion'); fake = buildWorld(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); root.removeAttribute('data-kb-motion'); });

const ahead = (hours = 5) => new Date(fake.clock.now() + hours * HOUR).toISOString();
const draw = (ui: React.ReactElement) => renderIn(fake, ui);
const stamp = (c: HTMLElement) => c.querySelector('.kb-ban-stamp');

describe('BanStamp', () => {
  test('draws nothing without an end, or with one that has passed', () => {
    const none = draw(<BanStamp character={'c1' as never} until={null} size="large" />);
    expect(stamp(none.container)).toBeNull();
    cleanup();
    const past = draw(<BanStamp character={'c1' as never} until={new Date(fake.clock.now() - HOUR).toISOString()} size="large" />);
    expect(stamp(past.container)).toBeNull();
  });

  test('with an end ahead it draws an aria-hidden stamp with BANNED, and the mark alone has no letters', () => {
    const big = draw(<BanStamp character={'c1' as never} until={ahead()} size="large" />);
    expect(stamp(big.container)).toHaveAttribute('aria-hidden', 'true');
    expect(stamp(big.container)!.querySelector('.kb-ban-stamp-ink')).toHaveAttribute('data-word', 'BANNED');
    expect(stamp(big.container)!.textContent).toBe('');
    cleanup();
    const small = draw(<BanStamp character={'c1' as never} until={ahead()} size="small" />);
    expect(stamp(small.container)!.querySelector('.kb-ban-stamp-ink')).toHaveAttribute('data-word', 'BANNED');
    cleanup();
    const mark = draw(<BanStamp character={'c1' as never} until={ahead()} size="mark" />);
    expect(stamp(mark.container)).not.toBeNull();
    expect(stamp(mark.container)!.textContent).toBe('');
  });

  test('when the clock passes the end the stamp is gone, with no read', () => {
    vi.useFakeTimers();
    const until = ahead(1);
    const { container } = draw(<BanStamp character={'c1' as never} until={until} size="large" />);
    expect(stamp(container)).not.toBeNull();
    act(() => { fake.clock.advance(HOUR + 1000); vi.advanceTimersByTime(HOUR + 1000); });
    expect(stamp(container)).toBeNull();
  });

  test('the first draw with motion on slams; a second mount of the same ban does not; a new end slams again', () => {
    const until = ahead();
    const first = draw(<BanStamp character={'c1' as never} until={until} size="large" />);
    expect(stamp(first.container)).toHaveAttribute('data-kb-slam');
    cleanup();
    const second = draw(<BanStamp character={'c1' as never} until={until} size="large" />);
    expect(stamp(second.container)).not.toBeNull();
    expect(stamp(second.container)).not.toHaveAttribute('data-kb-slam');
    cleanup();
    const renewed = draw(<BanStamp character={'c1' as never} until={ahead(9)} size="large" />);
    expect(stamp(renewed.container)).toHaveAttribute('data-kb-slam');
  });

  test('two places drawing the same ban at once slam once, also under StrictMode', () => {
    const until = ahead();
    const both = draw(<StrictMode><div><BanStamp character={'c1' as never} until={until} size="small" /></div><div><BanStamp character={'c1' as never} until={until} size="large" /></div></StrictMode>);
    const all = [...both.container.querySelectorAll('.kb-ban-stamp')];
    expect(all).toHaveLength(2);
    expect(all.filter((s) => s.hasAttribute('data-kb-slam'))).toHaveLength(1);
  });

  test.each([['a plain commit', false], ['StrictMode', true]])('where the memory cannot be written, two stamps of one ban in one commit slam once (%s)', (_n, strict) => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const until = ahead();
    const pair = <><div><BanStamp character={'c1' as never} until={until} size="small" /></div><div><BanStamp character={'c1' as never} until={until} size="large" /></div></>;
    const { container } = draw(strict ? <StrictMode>{pair}</StrictMode> : pair);
    expect(container.querySelectorAll('.kb-ban-stamp')).toHaveLength(2);
    expect(container.querySelectorAll('[data-kb-slam]')).toHaveLength(1);
  });

  test('a different character with the same end slams on its own', () => {
    const until = ahead();
    const { container } = draw(<><BanStamp character={'c1' as never} until={until} size="large" /><BanStamp character={'c2' as never} until={until} size="large" /></>);
    expect(container.querySelectorAll('[data-kb-slam]')).toHaveLength(2);
  });

  test('with motion Off the stamp is drawn and never slams', () => {
    root.setAttribute('data-kb-motion', 'reduce');
    const { container } = draw(<BanStamp character={'c1' as never} until={ahead()} size="large" />);
    expect(stamp(container)).not.toBeNull();
    expect(stamp(container)).not.toHaveAttribute('data-kb-slam');
  });

  test('where localStorage throws the stamp draws and slams, with no throw', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const { container } = draw(<BanStamp character={'c1' as never} until={ahead()} size="large" />);
    expect(stamp(container)).toHaveAttribute('data-kb-slam');
  });
});

describe('the stamp memory', () => {
  test('remembers a ban by character and end under one key', () => {
    expect(seenStamp('c1' as never, 'T1')).toBe(false);
    const now = Date.parse('2026-11-27T12:00:00Z');
    const until = new Date(now + HOUR).toISOString();
    markStamp('c1' as never, until, now);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(1);
    expect(seenStamp('c1' as never, until)).toBe(true);
    expect(seenStamp('c2' as never, until)).toBe(false);
    expect(seenStamp('c1' as never, new Date(now + 2 * HOUR).toISOString())).toBe(false);
  });

  test('markStamp stores only an end still ahead of now', () => {
    const now = Date.parse('2026-11-27T12:00:00Z');
    markStamp('c1' as never, '2026-11-27T11:00:00.000Z', now);
    markStamp('c1' as never, '2026-11-27T12:00:00.000Z', now);
    expect(seenStamp('c1' as never, '2026-11-27T11:00:00.000Z')).toBe(false);
    expect(seenStamp('c1' as never, '2026-11-27T12:00:00.000Z')).toBe(false);
    expect(JSON.parse(localStorage.getItem(KEY) ?? '[]')).toEqual([]);
  });

  test('markStamp drops entries whose end has passed, and keeps the live ones', () => {
    const now = Date.parse('2026-11-27T12:00:00Z');
    localStorage.setItem(KEY, JSON.stringify(['c1|2026-11-27T10:00:00.000Z', 'c2|2026-11-28T10:00:00.000Z']));
    markStamp('c3' as never, '2026-11-29T10:00:00.000Z', now);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['c2|2026-11-28T10:00:00.000Z', 'c3|2026-11-29T10:00:00.000Z']);
    expect(seenStamp('c2' as never, '2026-11-28T10:00:00.000Z')).toBe(true);
    expect(seenStamp('c1' as never, '2026-11-27T10:00:00.000Z')).toBe(false);
  });

  test('a corrupt list reads as nothing seen, and a throwing store reads as not seen and writes nothing', () => {
    localStorage.setItem(KEY, '{nope');
    expect(seenStamp('c1' as never, 'x')).toBe(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(seenStamp('c1' as never, 'x')).toBe(false);
    expect(() => markStamp('c1' as never, 'x', 0)).not.toThrow();
  });
});
