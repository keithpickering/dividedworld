/**
 * The HUD on a banned mask (docs/plans/2026-11-27-ban-stamp-design.md, sections 1 to 3): the stamp over the avatar (the frame alone on the phone's 44px
 * one), the button's name saying so, the picker's option and the phone's picked name carrying "(banned)", all of it gone by itself at the ban's end. The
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
const avatarButton = async () => (await screen.findByRole('button', { name: /^Account menu/u }));
const hudStamp = () => document.querySelector('.kb-hud-avatar .kb-ban-stamp');

describe('the HUD on a banned mask', () => {
  test('the avatar carries the stamp, the button says why, the option reads (banned) and the other options are plain', async () => {
    const w = world();
    draw(w);
    const button = await avatarButton();
    await waitFor(() => expect(hudStamp()).not.toBeNull());
    expect(button).toHaveAccessibleName(`Account menu. Pipewrench is banned until ${dayAndTime(new Date(w.until).toISOString())}.`);
    expect(hudStamp()!.querySelector('.kb-ban-stamp-ink')).toHaveAttribute('data-word', 'BANNED');
    expect(button.querySelector('.kb-avatar')).toHaveClass('kb-banned');
    const select = await screen.findByRole('combobox', { name: 'Swap mask' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent).sort()).toEqual(['Mrs. Hooligan', 'Pipewrench (banned)']);
  });

  test('the button\'s name holds its visible text (WCAG 2.5.3): the stamp\'s word is drawn by the stylesheet, so the avatar\'s letter and the word are not read together as "pbanned"', async () => {
    draw(world());
    const button = await avatarButton();
    await waitFor(() => expect(hudStamp()).not.toBeNull());
    /* axe's label-content-name-mismatch reads the DOM text on screen, aria-hidden included, and jsdom cannot run it; e2e/a11y.spec.ts does. The button holds the avatar's letter alone. */
    expect(button.textContent).toBe('P');
    expect(hudStamp()!.querySelector('.kb-ban-stamp-ink')).toHaveAttribute('data-word', 'BANNED');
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
    expect(await avatarButton()).toHaveAccessibleName('Account menu');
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
    expect(await avatarButton()).toHaveAccessibleName('Account menu');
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

describe('the phone name\'s fit (Hud.tsx judge)', () => {
  /* The box is 47px; the name's size follows frame.css (24px times the fit, floored at 16px); a name of this many lines shows as that many rects with their own tops. */
  const BOX = 47;
  let wordWidth = 100;
  let lines: (fit: number) => number = (fit) => (fit >= 0.7 ? 3 : 2);
  let watchers: { cb: () => void; targets: Element[]; gone: boolean }[] = [];
  let sets = 0;
  const picked = () => document.querySelector<HTMLElement>('.kb-hud-picked')!;
  const fitOf = (el: HTMLElement) => Number(el.style.getPropertyValue('--kb-hud-pick-fit'));
  const rejudge = () => act(() => { for (const w of watchers) if (!w.gone) w.cb(); });
  const hadRange = 'getClientRects' in Range.prototype;

  beforeEach(() => {
    wordWidth = 100;
    lines = (fit) => (fit >= 0.7 ? 3 : 2);
    watchers = [];
    sets = 0;
    vi.stubGlobal('ResizeObserver', class {
      w: { cb: () => void; targets: Element[]; gone: boolean };
      constructor(cb: () => void) { this.w = { cb, targets: [], gone: false }; watchers.push(this.w); }
      observe(el: Element) { this.w.targets.push(el); }
      unobserve() {}
      disconnect() { this.w.gone = true; }
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const width = this.classList.contains('kb-hud-name-probe--word') ? wordWidth : this.classList.contains('kb-hud-select') ? 116 : 0;
      return { width, height: 0, left: 0, top: 0, right: width, bottom: 0 } as DOMRect;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-hud-picked') ? BOX : 0; });
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
      if (!(el as HTMLElement).classList?.contains('kb-hud-picked')) return real(el, pseudo);
      return { fontSize: `${Math.max(16, 24 * fitOf(el as HTMLElement))}px` } as CSSStyleDeclaration;
    });
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value() {
        const n = lines(fitOf(picked()));
        return Array.from({ length: n }, (_, i) => ({ top: i * 20, bottom: i * 20 + 20, left: 0, right: 10, width: 10, height: 20 }));
      },
    });
    const set = CSSStyleDeclaration.prototype.setProperty;
    vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, name: string, value: string | null, priority?: string) {
      if (name === '--kb-hud-pick-fit') sets += 1;
      return set.call(this, name, value, priority ?? '');
    });
  });
  afterEach(() => { if (!hadRange) delete (Range.prototype as { getClientRects?: unknown }).getClientRects; });

  test('a banned three-line name is stepped down until its lines fit the box', async () => {
    phone();
    draw(world());
    await waitFor(() => expect(picked()).toHaveTextContent('(banned)'));
    const f = fitOf(picked());
    expect(f).toBeLessThan(1);
    expect(lines(f) * Math.max(16, 24 * f)).toBeLessThanOrEqual(BOX);
  });

  test('an unbanned name keeps the plain word fit', async () => {
    phone();
    wordWidth = 125; // the room is 116 - 16 = 100, so the word fit is 0.8
    lines = () => 2;
    const w = world();
    draw(w);
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Posting as' }), w.hoolie);
    await waitFor(() => expect(picked()).toHaveTextContent(/^Mrs\. Hooligan$/u));
    await waitFor(() => expect(fitOf(picked())).toBeCloseTo(0.8, 5));
  });

  test('a fresh judgment follows the observer, and the observer is disconnected on unmount', async () => {
    phone();
    const { unmount } = draw(world());
    await waitFor(() => expect(fitOf(picked())).toBeLessThan(1));
    lines = () => 1;
    rejudge();
    expect(fitOf(picked())).toBe(1);
    const judge = watchers.filter((w) => !w.gone && w.targets.some((t) => t.classList.contains('kb-hud-picked')));
    expect(judge.length).toBeGreaterThan(0);
    unmount();
    expect(judge.every((w) => w.gone)).toBe(true);
  });

  test('at the size floor the loop stops when the size stops changing', async () => {
    phone();
    draw(world());
    await waitFor(() => expect(picked()).toHaveTextContent('(banned)'));
    lines = () => 3; // three lines of the 16px floor are 48 in a 47px box: never fits
    sets = 0;
    rejudge();
    expect(sets).toBeGreaterThan(0);
    expect(sets).toBeLessThanOrEqual(8);
  });
});
