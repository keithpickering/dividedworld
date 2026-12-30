/**
 * The warn thermometer and the burst (docs/plans/2026-12-29-warn-thermometer-plan.md, Task 2), through `<Postbit>` in the test world, whose warn bar is 10.
 * Not decided by the Spec, so not asserted: the drawing (the stylesheet's and by eye), the name of a meter past its size, and whether the thermometer is an empty span.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Character } from '../data/api.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Postbit, type PostbitPerson } from './Postbit.tsx';
import { WarnMeter } from './WarnMeter.tsx';

const HOUR = 3_600_000;

afterEach(() => vi.useRealTimers());

const character = (over: Partial<Character>): Character => ({
  id: 'c1', name: 'Pipewrench', title: 'Professional Wrench', signature: '', avatarSquare: 'sq.webp', avatarPortrait: 'tall.webp',
  squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], trophies: [], pipStyle: 'default',
  pronouns: { subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false } as Character['pronouns'],
  joined: '2026-10-01', group: 'members', ...over,
});

/** A postbit on a fresh world; `over` is given the world's clock, so a test's times are ahead of or behind it. */
function show(over: (now: number) => Partial<Character>) {
  const fake = buildWorld();
  const person: PostbitPerson = { character: character(over(fake.now())), posts: 212, standing: 650, revealed: null };
  renderIn(fake, <Postbit person={person} layout="side" />);
  expect(screen.getByRole('group', { name: 'About Pipewrench' }), 'setup: the postbit is drawn').toBeInTheDocument();
  return fake;
}

const iso = (ms: number) => new Date(ms).toISOString();
const meters = () => screen.queryAllByRole('img', { name: /^Warnings/u });
const thermo = () => {
  const found = meters();
  expect(found, 'there is one meter').toHaveLength(1);
  const el = found[0]!.querySelector<HTMLElement>('.kb-postbit-thermo');
  expect(el, 'the meter holds a thermometer').not.toBeNull();
  return el!;
};
const share = (el: HTMLElement) => {
  const value = el.style.getPropertyValue('--kb-warn-share');
  expect(value, '--kb-warn-share is set inline').not.toBe('');
  return Number(value);
};
const banned = () => screen.queryByText('BANNED');

describe('the thermometer', () => {
  test('6 of 10: the words, the share 0.6, no burst, hidden from a screen reader', () => {
    show(() => ({ warnPoints: 6 }));
    const meter = screen.getByRole('img', { name: 'Warnings: 6/10' });
    expect(meter).toHaveTextContent('Warnings: 6/10');
    const el = thermo();
    expect(share(el)).toBeCloseTo(0.6, 6);
    expect(el).not.toHaveAttribute('data-kb-burst');
    expect(el.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  test.each([[1, 0.1], [9, 0.9], [14, 1]])('the share of %i points on a bar of 10 is %f', (points, expected) => {
    show(() => ({ warnPoints: points }));
    expect(share(thermo())).toBeCloseTo(expected, 6);
  });

  test('a bar of size 0 has a share of 0', () => {
    render(<WarnMeter points={3} size={0} />);
    expect(share(thermo())).toBe(0);
  });
});

describe('the burst', () => {
  test.each<[string, Partial<Character>]>([['no points', {}], ['warnPoints 0', { warnPoints: 0 }]])('a full bar\'s ban with %s: "Warnings: full", the burst and no share, and BANNED', (_what, points) => {
    show((now) => ({ barFullUntil: iso(now + HOUR), bannedUntil: iso(now + HOUR), ...points }));
    expect(banned(), 'BANNED is there').toBeInTheDocument();
    const meter = screen.getByRole('img', { name: 'Warnings: full' });
    expect(meter).toHaveTextContent('Warnings: full');
    const el = thermo();
    expect(el).toHaveAttribute('data-kb-burst');
    expect(el.style.getPropertyValue('--kb-warn-share')).toBe('');
  });

  test('[holds] a ban that is not from the bar, with no points: no meter, and BANNED', () => {
    show((now) => ({ bannedUntil: iso(now + HOUR) }));
    expect(meters()).toHaveLength(0);
    expect(banned()).toBeInTheDocument();
  });

  test('[holds] a ban that is not from the bar, with 4 points: the meter at 4 of 10, no burst', () => {
    show((now) => ({ bannedUntil: iso(now + HOUR), warnPoints: 4 }));
    expect(screen.getByRole('img', { name: 'Warnings: 4/10' })).toBeInTheDocument();
    expect(thermo()).not.toHaveAttribute('data-kb-burst');
  });

  test('[holds] a full bar\'s ban with 2 points: the meter at 2 of 10, no burst', () => {
    show((now) => ({ barFullUntil: iso(now + HOUR), bannedUntil: iso(now + HOUR), warnPoints: 2 }));
    expect(screen.getByRole('img', { name: 'Warnings: 2/10' })).toBeInTheDocument();
    expect(thermo()).not.toHaveAttribute('data-kb-burst');
  });

  test('[holds] a full bar\'s ban that has ended, with no points: no meter', () => {
    show((now) => ({ barFullUntil: iso(now - 1000) }));
    expect(meters()).toHaveLength(0);
  });

  test('a page left open: the meter and BANNED both go when the ban ends', () => {
    vi.useFakeTimers();
    const fake = show((now) => ({ barFullUntil: iso(now + HOUR), bannedUntil: iso(now + HOUR) }));
    expect(banned(), 'BANNED is there while the ban runs').toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Warnings: full' }), 'the burst is there while the ban runs').toBeInTheDocument();
    fake.clock.advance(HOUR + 1000);
    act(() => { vi.advanceTimersByTime(HOUR + 1000); });
    expect(meters()).toHaveLength(0);
    expect(banned()).toBeNull();
    cleanup();
  });

  test('[holds] a staff character, and the stand-in, draw no meter for a full bar', () => {
    show((now) => ({ staff: 'clerk', office: 'mod', barFullUntil: iso(now + HOUR), bannedUntil: iso(now + HOUR) }));
    expect(meters()).toHaveLength(0);
    cleanup();
    show((now) => ({ staff: 'anonymous', office: 'anonymous', barFullUntil: iso(now + HOUR), bannedUntil: iso(now + HOUR) }));
    expect(meters()).toHaveLength(0);
  });

  test('[holds] no points and no ban: no meter', () => {
    show(() => ({}));
    expect(meters()).toHaveLength(0);
  });
});
