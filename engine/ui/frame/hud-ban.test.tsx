/**
 * The HUD on a banned mask (docs/plans/2026-11-27-ban-stamp-design.md, sections 1 to 3): the stamp over the avatar (the frame alone on the phone's 44px
 * one), the link's name saying so, the picker's option and the phone's picked name carrying "(banned)", all of it gone by itself at the ban's end. The
 * Frame is the real one over the fake backend, as Frame.test.tsx draws it.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { hudKey } from '../player.tsx';
import { LoadedCharacters } from '../loaded.tsx';
import { forgetBoard } from '../glass/back.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { dayAndTime } from '../characters/format.ts';
import { Frame } from './Frame.tsx';

const HOUR = 3_600_000;
const root = document.documentElement;
const phone = () => root.setAttribute('data-kb-text-size', '150');

beforeEach(() => { vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }); Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); sessionStorage.clear(); forgetBoard(); });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const a of ['data-kb-motion', 'data-kb-text-size']) root.removeAttribute(a);
  vi.restoreAllMocks();
});

/** Pipewrench (the HUD's mask, the first joined) is banned for `hours`; Mrs. Hooligan is not, unless `hooligansHours` bans her for that long. */
function world(hours = 5, hooligansHours: number | null = null) {
  const fake = buildWorld();
  vi.useFakeTimers({ shouldAdvanceTime: true, now: fake.clock.now() });
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'face', { at: fake.clock.now() - 3 * HOUR });
  const hoolie = fake.seed.character(me, 'Mrs. Hooligan', 'heel', { at: fake.clock.now() - 2 * HOUR });
  const until = fake.clock.now() + hours * HOUR;
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
  const post = fake.seed.thread('general', pipe, 'A thread', 'Hello').act;
  const visit = fake.seed.visit(clerk, post, { at: fake.clock.now() - HOUR, endsInMs: 60_000 });
  const infraction = fake.seed.infraction(visit, { points: 10, band: 'severe' });
  fake.seed.ban(pipe, until, { days: 1, infraction });
  if (hooligansHours !== null) fake.seed.ban(hoolie, fake.clock.now() + hooligansHours * HOUR, { days: 1, infraction });
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  return { fake, pipe, hoolie, until };
}
const draw = (w: ReturnType<typeof world>, page = <p>page</p>) => renderIn(w.fake, <Frame>{page}</Frame>, { path: '/' });
const avatarLink = async () => (await screen.findByRole('link', { name: /^My characters/u }));
const hudStamp = () => document.querySelector('.kb-hud-avatar .kb-ban-stamp');

describe('the HUD on a banned mask', () => {
  test('the avatar carries the stamp, the link says why, the option reads (banned) and the other options are plain', async () => {
    const w = world();
    draw(w);
    const link = await avatarLink();
    await waitFor(() => expect(hudStamp()).not.toBeNull());
    expect(link).toHaveAccessibleName(`My characters. Pipewrench is banned until ${dayAndTime(new Date(w.until).toISOString())}.`);
    expect(hudStamp()).toHaveTextContent('BANNED');
    expect(link.querySelector('.kb-avatar')).toHaveClass('kb-banned');
    const select = await screen.findByRole('combobox', { name: 'Swap mask' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent).sort()).toEqual(['Mrs. Hooligan', 'Pipewrench (banned)']);
  });

  test('the phone: the stamp is the frame alone, and the picked name has (banned)', async () => {
    phone();
    const w = world();
    draw(w);
    await waitFor(() => expect(hudStamp()).not.toBeNull());
    expect(hudStamp()!.textContent).toBe('');
    expect(hudStamp()).toHaveAttribute('data-size', 'mark');
    expect(document.querySelector('.kb-hud-picked')).toHaveTextContent('Pipewrench (banned)');
    expect(document.querySelector('.kb-hud-name-probe--word')).toHaveTextContent('Pipewrench (banned)');
  });

  test('the wide HUD uses the small stamp', async () => {
    const w = world();
    draw(w);
    await waitFor(() => expect(hudStamp()).not.toBeNull());
    expect(hudStamp()).toHaveAttribute('data-size', 'small');
  });

  test('swapping to an unbanned mask: no stamp, a plain name; back again, the stamp returns', async () => {
    const w = world();
    draw(w);
    const select = await screen.findByRole('combobox', { name: 'Swap mask' });
    await waitFor(() => expect(hudStamp()).not.toBeNull());
    await userEvent.selectOptions(select, w.hoolie);
    await screen.findByText('Mrs. Hooligan', { selector: '.kb-hud-name' });
    expect(hudStamp()).toBeNull();
    expect(await avatarLink()).toHaveAccessibleName('My characters');
    expect(document.querySelector('.kb-hud-avatar .kb-avatar')).not.toHaveClass('kb-banned');
    await userEvent.selectOptions(select, w.pipe);
    await waitFor(() => expect(hudStamp()).not.toBeNull());
  });

  test('the end passing: the stamp, the name and (banned) go with no read', async () => {
    phone();
    const w = world(1);
    draw(w);
    await waitFor(() => expect(hudStamp()).not.toBeNull());
    act(() => { w.fake.clock.advance(HOUR + 1000); vi.advanceTimersByTime(HOUR + 1000); });
    expect(hudStamp()).toBeNull();
    expect(await avatarLink()).toHaveAccessibleName('My characters');
    expect(document.querySelector('.kb-hud-picked')).toHaveTextContent(/^Pipewrench$/u);
    expect(document.querySelector('.kb-hud-name-probe--word')).toHaveTextContent(/^Pipewrench$/u);
    expect(within(screen.getByRole('combobox', { name: 'Posting as' })).getAllByRole('option').map((o) => o.textContent).sort()).toEqual(['Mrs. Hooligan', 'Pipewrench']);
  });

  test('another mask\'s ban ending: its option drops (banned) with no read, the HUD mask\'s keeps it', async () => {
    const w = world(5, 1);
    draw(w);
    const select = await screen.findByRole('combobox', { name: 'Swap mask' });
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.textContent).sort()).toEqual(['Mrs. Hooligan (banned)', 'Pipewrench (banned)']));
    act(() => { w.fake.clock.advance(HOUR + 1000); vi.advanceTimersByTime(HOUR + 1000); });
    expect(within(select).getAllByRole('option').map((o) => o.textContent).sort()).toEqual(['Mrs. Hooligan', 'Pipewrench (banned)']);
  });

  test('the HUD and the roster both drawn for one ban: only the first slams', async () => {
    root.setAttribute('data-kb-motion', 'full');
    const w = world();
    renderIn(w.fake, <Frame><LoadedCharacters /></Frame>, { path: '/characters' });
    await waitFor(() => expect(document.querySelectorAll('.kb-ban-stamp').length).toBeGreaterThanOrEqual(2));
    expect(hudStamp()).not.toBeNull();
    expect(document.querySelectorAll('.kb-ban-stamp[data-kb-slam]')).toHaveLength(1);
  });
});
