import { existsSync, readFileSync } from 'node:fs';
import { act, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Character, ShownTrophy } from '../data/api.ts';
import { widthOf } from '../test-width.ts';
import { buildWorld, renderIn, renderInWorld, testGlass } from '../test-world.tsx';
import { monthYear, shortDate } from './dates.ts';
import { Postbit, Signature, SquareAvatar, type PostbitPerson } from './Postbit.tsx';
import { WarnMeter } from './WarnMeter.tsx';
import { reveals } from './reveals.ts';
import { axeViolations, describeViolations } from '../a11y.ts';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';
import { START } from '../data/fake.ts';

const character = (over: Partial<Character> = {}): Character => ({
  id: 'c1', name: 'Pipewrench', title: 'Professional Wrench', signature: '', avatarSquare: 'sq.webp', avatarPortrait: 'tall.webp',
  squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], trophies: [], pipStyle: 'default', pronouns: ENGINE_DEFAULT_PRONOUNS, joined: '2026-10-01', group: 'members', ...over,
});
const person = (over: Partial<PostbitPerson> = {}, c: Partial<Character> = {}): PostbitPerson => ({
  character: character(c), posts: 212, standing: 650, revealed: null, ...over,
});
const show = (p: PostbitPerson, layout: 'side' | 'stacked' = 'side') => renderInWorld(<Postbit person={p} layout={layout} />, { settings: { groups: GROUPS } });
/* The groups the screens hold (screen_settings.groups): the ladder lowest first, then the groups a move confers. */
const GROUPS = [
  { key: 'members', name: 'Members', badge: 'Member', color: '#7a7a7a', stripe: false, staff: false },
  { key: 'cores', name: 'Test Cores', color: '#d4a017', stripe: false, staff: true },
  { key: 'trialMembers', name: 'Trial Members', badge: 'Trial Member', color: '#d2691e', stripe: true, staff: false },
];
/** Whether `a` comes before `b` in the document. */
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const slot = () => document.querySelector('.kb-postbit-avatar')!;

afterEach(() => vi.unstubAllGlobals());

describe('the stacked postbit', () => {
  test('drops Posts and Joined, which the profile carries a tap away', () => {
    show(person(), 'stacked');
    const bit = screen.getByRole('group', { name: 'About Pipewrench' });
    expect(bit).not.toHaveTextContent(/Posts|Joined/u);
    expect(bit).toHaveTextContent('Professional Wrench');
  });

  test('a phone draws the side markup whatever the reader chose, so it drops them too, and a wide side by side keeps them', () => {
    widthOf(390);
    show(person(), 'side');
    expect(screen.getByRole('group')).not.toHaveTextContent(/Posts|Joined/u);
    document.body.innerHTML = '';
    show(person(), 'stacked');
    expect(screen.getByRole('group')).not.toHaveTextContent(/Posts|Joined/u);
  });

  test('a wide window keeps them in the side by side layout', () => {
    widthOf(1440);
    show(person(), 'side');
    expect(screen.getByRole('group')).toHaveTextContent('Posts: 212');
  });
});

describe('the postbit', () => {
  test('name, title, posts and the month joined, never the day', () => {
    show(person());
    const bit = screen.getByRole('group', { name: 'About Pipewrench' });
    expect(within(bit).getByText('Pipewrench')).toBeInTheDocument();
    expect(within(bit).getByText('Professional Wrench')).toBeInTheDocument();
    expect(bit).toHaveTextContent('Posts: 212');
    expect(bit).toHaveTextContent('Joined Oct 2026');
    expect(bit).not.toHaveTextContent('Oct 1,');
  });

  test('the name links to the character\'s public profile', () => {
    show(person());
    expect(screen.getByRole('link', { name: 'Pipewrench' })).toHaveAttribute('href', '/c/c1');
  });

  test('link={false} draws the name as text, with no link to a profile behind it', () => {
    renderInWorld(<Postbit person={person()} layout="side" link={false} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(within(screen.getByRole('group', { name: 'About Pipewrench' })).getByText('Pipewrench')).toBeInTheDocument();
  });

  test('side by side puts the portrait in the tall slot, and the slot has no source for the square', () => {
    show(person());
    expect(screen.getByRole('group')).toHaveAttribute('data-kb-postbit', 'side');
    expect(slot().querySelector('img')).toHaveAttribute('src', 'tall.webp');
    expect(slot().querySelector('source')).toBeNull();
  });

  test('a phone draws the side markup with the portrait whatever the reader chose; a wide screen keeps the stacked square', () => {
    widthOf(390);
    show(person(), 'stacked');
    expect(screen.getByRole('group')).toHaveAttribute('data-kb-postbit', 'side');
    expect(slot()).toHaveAttribute('data-kb-slot', 'portrait');
    expect(slot().querySelector('img')).toHaveAttribute('src', 'tall.webp');
    document.body.innerHTML = '';
    widthOf(1440);
    show(person(), 'stacked');
    expect(screen.getByRole('group')).toHaveAttribute('data-kb-postbit', 'stacked');
    expect(slot().querySelector('img')).toHaveAttribute('src', 'sq.webp');
    expect(slot().querySelector('source')).toBeNull();
  });

  test('a real portrait is marked as one, so its slot can take the portrait\'s own shape', () => {
    show(person());
    expect(slot()).toHaveAttribute('data-kb-slot', 'portrait');
  });

  test('the square fills the tall slot where there is no portrait', () => {
    show(person({}, { avatarPortrait: null }));
    expect(slot().querySelector('img')).toHaveAttribute('src', 'sq.webp');
    expect(slot()).toHaveAttribute('data-kb-slot', 'tall');
  });

  test('stacked, on a wide screen, uses the square and never loads the portrait', () => {
    widthOf(1440);
    show(person(), 'stacked');
    expect(screen.getByRole('group')).toHaveAttribute('data-kb-postbit', 'stacked');
    expect(slot().querySelector('img')).toHaveAttribute('src', 'sq.webp');
    expect(slot().querySelector('source')).toBeNull();
  });

  test('stacked, a mask with a portrait and no square shows the initial, never the tall picture in the square slot', () => {
    widthOf(1440);
    show(person({}, { avatarSquare: null }), 'stacked');
    expect(slot().querySelector('img')).toBeNull();
    expect(slot()).toHaveTextContent('P');
  });

  test('no avatar at all shows the initial, which is decoration', () => {
    show(person({}, { avatarSquare: null, avatarPortrait: null }));
    expect(slot().querySelector('img')).toBeNull();
    expect(slot()).toHaveTextContent('P');
    expect(slot()).toHaveAttribute('aria-hidden', 'true');
    /* The tall slot is for a portrait, or a square standing in for one: never an empty tall box. */
    expect(slot()).toHaveAttribute('data-kb-slot', 'square');
  });

  test('the rank is the highest whose threshold the standing reaches, with that many pips filled', () => {
    show(person({ standing: 650 }));
    expect(screen.getByText('Main Eventer')).toBeInTheDocument();
    const pips = screen.getByRole('img', { name: 'Rank 3 of 3: Main Eventer' });
    expect(pips.querySelectorAll('.kb-pip')).toHaveLength(3);
    expect(pips.querySelectorAll('.kb-pip[data-kb-filled]')).toHaveLength(3);
  });

  test('a standing short of every threshold but the first is the first rank; none yet is the same', () => {
    const { unmount } = show(person({ standing: 299 }));
    expect(screen.getByRole('img', { name: 'Rank 1 of 3: Jobber' }).querySelectorAll('.kb-pip[data-kb-filled]')).toHaveLength(1);
    unmount();
    show(person({ standing: null }));
    expect(screen.getByRole('img', { name: 'Rank 1 of 3: Jobber' })).toBeInTheDocument();
  });

  test('the pips are drawn from the character\'s pip style, the default where the style is unknown', () => {
    show(person({}, { pipStyle: 'gone' }));
    const row = screen.getByRole('img', { name: /^Rank/ });
    expect(row.getAttribute('style')).toContain('full.svg');
    expect(row.getAttribute('style')).toContain('empty.svg');
  });

  test('nothing about a class unless its player made it public', () => {
    show(person());
    expect(document.querySelector('[data-kb-class]')).toBeNull();
  });

  test('a revealed class is a bar with the class\'s name and nothing else: no "Revealed", and no date', () => {
    show(person({ revealed: { class: 'heel', at: '2026-10-03T15:00:00Z' } }));
    const bar = document.querySelector('.kb-group-bar[data-kb-class="heel"]')!;
    expect(bar.textContent).toBe('Heel');
    expect(screen.getByRole('group')).not.toHaveTextContent(/Revealed|Oct 3/);
  });

  test('a mention in a signature is the character\'s current name, linked', async () => {
    const fake = buildWorld();
    const named = fake.seed.character(fake.seed.account('named'), 'Spritey', 'face');
    renderIn(fake, <Signature text={`hi @[typed](${named}) bye`} />);
    expect(await screen.findByRole('link', { name: '@Spritey' })).toHaveAttribute('href', `/c/${named}`);
    expect(document.querySelector('.kb-signature')).not.toHaveTextContent('typed');
  });

  test('the signature is BBCode', () => {
    renderInWorld(<Signature text="i fix things. [b]sometimes[/b] they were working." />);
    expect(document.querySelector('.kb-signature strong')).toHaveTextContent('sometimes');
  });
});

describe('reveals(): which statement of its class a character has made', () => {
  const rev = (character: string, cls: string, at: string) => ({ act: `${character}${at}`, character, class: cls, at, via: 'act' as const, thread: 't' });
  const turn = (character: string, at: string) => ({ act: `${character}${at}`, character, at, was: null, since: null });
  test('the latest reveal shows, unless an announced Turn came strictly after it', () => {
    const out = reveals(
      [rev('a', 'face', '2026-09-01T00:00:00Z'), rev('a', 'heel', '2026-10-03T00:00:00Z'), rev('b', 'face', '2026-10-05T00:00:00Z')],
      [turn('a', '2026-09-15T00:00:00Z'), turn('a', '2026-10-20T00:00:00Z'), turn('c', '2026-10-21T00:00:00Z')],
    );
    expect(out.has('a')).toBe(false);
    expect(out.get('b')).toEqual({ revealed: { class: 'face', at: '2026-10-05T00:00:00Z' } });
    expect(out.has('c')).toBe(false);
  });
  test('a Turn from before the reveal, or at its moment, leaves the reveal shown', () => {
    const out = reveals([rev('a', 'heel', '2026-10-03T00:00:00Z')], [turn('a', '2026-09-15T00:00:00Z'), turn('a', '2026-10-03T00:00:00Z')]);
    expect(out.get('a')).toEqual({ revealed: { class: 'heel', at: '2026-10-03T00:00:00Z' } });
  });
  test('a reveal made after the Turn shows again', () => {
    const out = reveals([rev('a', 'heel', '2026-10-03T00:00:00Z'), rev('a', 'face', '2026-10-25T00:00:00Z')], [turn('a', '2026-10-20T00:00:00Z')]);
    expect(out.get('a')).toEqual({ revealed: { class: 'face', at: '2026-10-25T00:00:00Z' } });
  });
});

describe('dates', () => {
  test('the tests run in a zone that is not UTC, so a local date and a UTC date can differ', () => {
    expect(process.env.TZ).toBe('America/Los_Angeles');
    expect(new Date('2026-10-04T03:00:00Z').getDate()).toBe(3);
  });

  test('a short date (a reveal\'s on the profile, a ban\'s end here) is the reader\'s local date, like every time in a thread', () => {
    expect(shortDate('2026-10-04T03:00:00Z')).toBe('Oct 3');
  });

  test('"Joined" is the calendar month the server gave, whatever the reader\'s zone', () => {
    expect(monthYear('2026-10-01')).toBe('Oct 2026');
    show(person({}, { joined: '2026-10-01' }));
    expect(screen.getByRole('group')).toHaveTextContent('Joined Oct 2026');
  });

  test('a date that cannot be read is nothing, and the postbit then says nothing about when it joined', () => {
    expect(monthYear('')).toBe('');
    expect(monthYear('not a date')).toBe('');
    show(person({}, { joined: '' }));
    expect(screen.getByRole('group')).not.toHaveTextContent(/Joined|undefined|NaN/u);
    expect(screen.getByRole('group')).toHaveTextContent('Posts: 212');
  });
});

describe('a staff character\'s postbit', () => {
  test('a Boss wears an Administrator bar and its title, and shows no rank, pips or class (a staff character is not scored)', () => {
    show(person({ standing: null }, { name: 'The Director', title: 'Head of Board Operations', staff: 'director', office: 'boss' }));
    const bit = screen.getByRole('group', { name: 'About The Director' });
    expect(within(bit).getByText('Administrator')).toBeInTheDocument();
    expect(bit).toHaveTextContent('Head of Board Operations');
    expect(bit).toHaveTextContent('Posts: 212');
    expect(within(bit).queryByRole('img', { name: /^Rank / })).toBeNull();
    expect(bit.querySelector('.kb-postbit-rank')).toBeNull();
  });

  test('draws no pips whatever the ranks are, and shows its name, badges, title, avatar, Posts and Joined', () => {
    widthOf(1440);
    show(person({ standing: 650 }, { name: 'The Director', title: 'Head of Board Operations', staff: 'director', office: 'boss' }));
    const bit = screen.getByRole('group', { name: 'About The Director' });
    expect(bit.querySelector('.kb-pips')).toBeNull();
    expect(bit.querySelector('.kb-pip')).toBeNull();
    expect(bit.querySelector('.kb-postbit-rank-name')).toBeNull();
    expect(within(bit).getByRole('link', { name: 'The Director' })).toBeInTheDocument();
    expect(within(bit).getByText('Administrator')).toBeInTheDocument();
    expect(bit).toHaveTextContent('Head of Board Operations');
    expect(bit.querySelector('.kb-postbit-avatar')).not.toBeNull();
    expect(bit).toHaveTextContent('Posts: 212');
    expect(bit).toHaveTextContent('Joined Oct 2026');
  });

  test('a Mod Bot wears a Moderator bar', () => {
    show(person({}, { name: 'Hall Monitor', staff: 'hall-monitor', office: 'mod' }));
    const bit = screen.getByRole('group', { name: 'About Hall Monitor' });
    expect(within(bit).getByText('Moderator')).toBeInTheDocument();
    expect(within(bit).queryByText('Administrator')).toBeNull();
  });

  test('a member or a benched persona wears no badge', () => {
    show(person({}, { name: 'Retired Boss', staff: 'retired-boss', office: 'member' }));
    expect(screen.queryByText('Moderator')).toBeNull();
    expect(screen.queryByText('Administrator')).toBeNull();
  });

  test('an ordinary character wears no badge', () => {
    show(person());
    expect(screen.queryByText('Administrator')).toBeNull();
    expect(screen.queryByText('Moderator')).toBeNull();
  });
});

describe('the warn meter and BANNED (the Mod Bots design, section 9)', () => {
  const meter = (n: number) => screen.queryByRole('img', { name: `Warnings: ${n}/10` });

  const thermo = () => document.querySelector<HTMLElement>('.kb-postbit-thermo')!;
  const share = () => Number(thermo().style.getPropertyValue('--kb-warn-share'));

  test('"Warnings: 6/10" is the meter\'s accessible name, over an empty thermometer, hidden from a screen reader, with a share of 0.6', () => {
    show(person({}, { warnPoints: 6 }));
    const m = meter(6)!;
    expect(m).toBeInTheDocument();
    expect(m).toHaveTextContent('Warnings: 6/10');
    expect(m.querySelector('svg')).toBeNull();
    expect(thermo().tagName).toBe('SPAN');
    expect(thermo().childNodes).toHaveLength(0);
    expect(thermo()).toHaveAttribute('aria-hidden', 'true');
    expect(share()).toBeCloseTo(0.6, 6);
  });

  test('the share grows with the points', () => {
    const { unmount } = show(person({}, { warnPoints: 2 }));
    expect(share()).toBeCloseTo(0.2, 6);
    unmount();
    show(person({}, { warnPoints: 9 }));
    expect(share()).toBeCloseTo(0.9, 6);
  });

  test('a share is held to 0 to 1', () => {
    const { unmount } = renderInWorld(<WarnMeter points={-2} size={10} />);
    expect(thermo().style.getPropertyValue('--kb-warn-share')).toBe('0');
    unmount();
    renderInWorld(<WarnMeter points={14} size={10} />);
    expect(thermo().style.getPropertyValue('--kb-warn-share')).toBe('1');
  });

  test('passes axe with the burst and BANNED drawn', async () => {
    const hour = new Date(START + 3_600_000).toISOString();
    show(person({}, { bannedUntil: hour, barFullUntil: hour }));
    expect(screen.getByRole('img', { name: 'Warnings: full' })).toBeInTheDocument();
    const bad = await axeViolations(screen.getByRole('group', { name: 'About Pipewrench' }));
    expect(bad, describeViolations(bad)).toEqual([]);
  });

  test('a character with no points shows no meter', () => {
    show(person());
    expect(screen.queryByRole('img', { name: /^Warnings/u })).toBeNull();
    expect(document.querySelector('.kb-postbit-thermo')).toBeNull();
  });

  test('a staff character shows none', () => {
    show(person({}, { warnPoints: 4, staff: 'clerk', office: 'mod' }));
    expect(screen.queryByRole('img', { name: /^Warnings/u })).toBeNull();
  });

  const bannedBar = () => document.querySelector<HTMLElement>('.kb-group-bar[data-kb-banned]');
  const hour = new Date(START + 3_600_000).toISOString();

  test.each(['side', 'stacked'] as const)('a banned character\'s group bar reads BANNED in stripes in place of its group, %s, and the title line keeps the title alone', (layout) => {
    show(person({}, { bannedUntil: hour }), layout);
    const bar = bannedBar()!;
    expect(bar.closest('.kb-postbit-group')).not.toBeNull();
    expect(bar.firstChild?.textContent).toBe('BANNED');
    expect(bar).toHaveAttribute('data-kb-face', 'stripe');
    expect(bar).toHaveAttribute('data-kb-ground', 'stripe');
    expect(bar).not.toHaveAttribute('data-kb-smooth');
    expect(bar.style.getPropertyValue('--kb-bar-art')).toBe('');
    expect(screen.queryByText('Member')).toBeNull();
    expect(document.querySelectorAll('.kb-group-bar')).toHaveLength(1);
    expect(document.querySelector('.kb-postbit-title')?.textContent).toBe('Professional Wrench');
  });

  test('a phone draws the BANNED bar in place of the group too', () => {
    widthOf(390);
    show(person({}, { bannedUntil: hour }), 'stacked');
    expect(document.querySelector('.kb-postbit')).toHaveAttribute('data-kb-postbit', 'side');
    expect(bannedBar()).not.toBeNull();
    expect(screen.queryByText('Member')).toBeNull();
  });

  test('the bar says when the ban ends, for a screen reader alone', () => {
    show(person({}, { bannedUntil: hour }));
    const until = bannedBar()!.querySelector('.kb-visually-hidden')!;
    expect(until.textContent).toBe(` until ${shortDate(hour)}`);
    expect(bannedBar()!.textContent).toBe(`BANNED until ${shortDate(hour)}`);
  });

  test('the bar stands where the character has no group to show', () => {
    show(person({}, { group: 'noSuchGroup', bannedUntil: hour }));
    expect(bannedBar()).not.toBeNull();
  });

  test('with no title and no lockout the title line is not drawn', () => {
    show(person({}, { title: '', bannedUntil: hour }));
    expect(bannedBar()).not.toBeNull();
    expect(document.querySelector('.kb-postbit-title')).toBeNull();
  });

  test('a ban that has ended draws the group\'s bar', () => {
    show(person({}, { bannedUntil: new Date(START - 1000).toISOString() }));
    expect(bannedBar()).toBeNull();
    expect(screen.getByText('Member')).toHaveClass('kb-group-bar');
  });

  test('the group\'s bar is back by itself when the ban ends on an open page', () => {
    vi.useFakeTimers();
    try {
      const { fake } = show(person({}, { bannedUntil: hour }));
      expect(bannedBar()).not.toBeNull();
      expect(screen.queryByText('Member')).toBeNull();
      fake.clock.advance(3_601_000);
      act(() => { vi.advanceTimersByTime(3_601_000); });
      expect(bannedBar()).toBeNull();
      expect(screen.getByText('Member')).toHaveClass('kb-group-bar');
    } finally { vi.useRealTimers(); }
  });

  test('a class made public keeps its bar, under BANNED', () => {
    show(person({ revealed: { class: 'heel', at: '2026-10-03T12:00:00Z' } }, { bannedUntil: hour }));
    const cls = document.querySelector('.kb-group-bar[data-kb-class="heel"]')!;
    expect(before(bannedBar()!, cls)).toBe(true);
    expect(cls.parentElement).toBe(bannedBar()!.parentElement);
  });

  test('a staff character keeps its office\'s bar, under BANNED', () => {
    show(person({ standing: null }, { staff: 'clerk', office: 'mod', group: 'cores', bannedUntil: hour }));
    expect(screen.queryByText('Test Cores')).toBeNull();
    expect(before(bannedBar()!, screen.getByText('Moderator'))).toBe(true);
  });

  test('the stand-in shows no BANNED', () => {
    show(person({ standing: null }, { staff: 'anonymous', office: 'anonymous', bannedUntil: hour }));
    expect(bannedBar()).toBeNull();
    expect(screen.queryByText('BANNED')).toBeNull();
  });

  test('LOCKED OUT is on the title line while the lockout holds, with its date as visible text, and under the BANNED bar where both hold', () => {
    const { unmount } = show(person({}, { lockedUntil: hour }));
    const stamp = document.querySelector('.kb-postbit-locked')!;
    expect(stamp.tagName).toBe('STRONG');
    expect(stamp).toHaveTextContent(/^LOCKED OUT until .+/u);
    expect(stamp.querySelector('span')).not.toHaveClass('kb-visually-hidden');
    expect(screen.queryByText('BANNED')).toBeNull();
    unmount();
    show(person({}, { lockedUntil: hour, bannedUntil: hour }));
    expect(bannedBar()).not.toBeNull();
    expect(document.querySelector('.kb-postbit-title')?.textContent).toBe(`Professional Wrench LOCKED OUT until ${shortDate(hour)}`);
  });

  test('LOCKED OUT stands alone on the title line where the character has no title', () => {
    show(person({}, { title: '', lockedUntil: hour }));
    expect(document.querySelector('.kb-postbit-title')?.textContent).toBe(`LOCKED OUT until ${shortDate(hour)}`);
  });

  test('a character with no title, no group and no ban draws neither the title line nor the group\'s place', () => {
    show(person({}, { title: '', group: 'noSuchGroup' }));
    expect(screen.getByRole('group', { name: 'About Pipewrench' })).toBeInTheDocument();
    expect(document.querySelector('.kb-postbit-title')).toBeNull();
    expect(document.querySelector('.kb-postbit-group')).toBeNull();
  });

  test('LOCKED OUT is not drawn for no lockout or a past one', () => {
    const { unmount } = show(person());
    expect(document.querySelector('.kb-postbit-locked')).toBeNull();
    unmount();
    show(person({}, { lockedUntil: new Date(START - 1000).toISOString() }));
    expect(document.querySelector('.kb-postbit-locked')).toBeNull();
  });

  test('passes axe with the meter and BANNED drawn', async () => {
    show(person({}, { warnPoints: 6, bannedUntil: new Date(START + 3_600_000).toISOString() }));
    const bad = await axeViolations(screen.getByRole('group', { name: 'About Pipewrench' }));
    expect(bad, describeViolations(bad)).toEqual([]);
  });
});

describe('the stand-in (card notes, Part 3)', () => {
  /* The character a card's veil shows in place of a post's author: office `anonymous`. It wears no badge, no warn meter and no group bar, whatever its group and points say. */
  const standIn = (over: Partial<Character> = {}) => person({ standing: null }, { name: 'Nobody', title: 'Could be anyone.', office: 'anonymous', group: 'cores', warnPoints: 6, ...over });

  test('draws its name and title like any character\'s, and no staff badge, no warn meter and no group bar', () => {
    show(standIn({ staff: 'anonymous' }));
    const bit = screen.getByRole('group', { name: 'About Nobody' });
    expect(within(bit).getByText('Nobody')).toBeInTheDocument();
    expect(within(bit).getByText('Could be anyone.')).toBeInTheDocument();
    expect(bit.querySelector('[data-kb-office]')).toBeNull();
    expect(within(bit).queryByRole('img', { name: /^Warnings/u })).toBeNull();
    expect(bit.querySelector('.kb-group-bar')).toBeNull();
    expect(bit.querySelector('.kb-postbit-group')).toBeNull();
  });

  test('with no staff key at all it is still unscored: no rank, no pips and no meter, no bar', () => {
    show(standIn({ group: 'members' }));
    const bit = screen.getByRole('group', { name: 'About Nobody' });
    expect(bit.querySelector('.kb-group-bar')).toBeNull();
    expect(within(bit).queryByRole('img', { name: /^Warnings/u })).toBeNull();
    expect(bit.querySelector('.kb-postbit-rank')).toBeNull();
  });

  test('an ordinary character in the same group still wears its bar', () => {
    show(person({}, { group: 'members' }));
    expect(document.querySelector('.kb-group-bar')).not.toBeNull();
  });
});

describe('the side by side avatar slot, in the stylesheet', () => {
  const css = readFileSync('engine/ui/postbit/postbit.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  /* The declarations of the first rule whose selector contains `selector`, in any media block. */
  const rule = (selector: string) => {
    const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.split(',').some((x) => x.trim().endsWith(selector.replace(/ \{$/u, ''))));
    return found.length === 0 ? null : found.map((m) => m[2]!).join('');
  };

  /* A portrait is any shape from 1:1 to 1:2 (profile-edit/frames.ts). A slot fixed at 1:2 with `cover` crops every
     portrait shorter than that, so the slot must take the picture's own shape once it loads. */
  test('a portrait\'s slot takes the portrait\'s own shape, not a fixed 1:2 crop', () => {
    expect(rule('.kb-postbit-avatar[data-kb-slot="portrait"] {')).toMatch(/aspect-ratio:\s*auto\s*;/u);
    expect(rule('.kb-postbit-avatar[data-kb-slot="portrait"] > picture > img')).toMatch(/aspect-ratio:\s*auto 1 \/ 2\s*;/u);
    expect(rule('.kb-postbit-avatar[data-kb-slot="portrait"] > picture > img')).toMatch(/height:\s*auto\s*;/u);
  });

  test('the wide block sets its own portrait slot to the portrait\'s shape, which the phone block restates for itself', () => {
    const bare = css.replace(/\/\*[\s\S]*?\*\//gu, '');
    const wide = bare.slice(bare.indexOf('@media not all and (max-width: 40em)'), bare.indexOf('@media (max-width: 40em)'));
    const slot = [...wide.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.trim() === '.kb-postbit[data-kb-postbit="side"] .kb-postbit-avatar[data-kb-slot="portrait"]').map((m) => m[2]!).join('');
    expect(slot).toMatch(/aspect-ratio:\s*auto\s*;/u);
  });
});

describe('gear on the postbit', () => {
  const worn = [{ gear: 'band', x: 0.5, y: 0, w: 0.5, turn: 0, layer: 0, view: null }];
  const SQUARE = { x: 0, y: 0, w: 1, h: 0.5 };

  test('a portrait wears its pieces in a layer of its own, hidden from assistive tech', () => {
    show(person({}, { outfit: worn, portraitTallness: 1.5 }));
    const layer = slot().querySelector('.kb-outfit')!;
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(layer.querySelectorAll('img')).toHaveLength(1);
    expect(slot().querySelector('picture img')).toHaveAttribute('src', 'tall.webp');
  });

  test('the root carries --kb-overhang for a cap standing above its slot, and none for gear inside', () => {
    /* `tall` (aspect 2) at w 0.5, y 0.1 in a slot 2 tall: half-height 0.5 above a center of 0.2, so 0.3 over the top. */
    show(person({}, { outfit: [{ gear: 'tall', x: 0.5, y: 0.1, w: 0.5, turn: 0, layer: 0, view: null }], portraitTallness: null }));
    const root = screen.getByRole('group') as HTMLElement;
    expect(Number(root.style.getPropertyValue('--kb-overhang'))).toBeCloseTo(0.3, 6);
    document.body.innerHTML = '';
    show(person({}, { outfit: [{ gear: 'band', x: 0.5, y: 0.5, w: 0.5, turn: 0, layer: 0, view: null }], portraitTallness: null }));
    expect((screen.getByRole('group') as HTMLElement).style.getPropertyValue('--kb-overhang')).toBe('');
  });

  test('the tall slot takes the portrait\'s tallness as its aspect ratio', () => {
    show(person({}, { portraitTallness: 1.4 }));
    expect((slot() as HTMLElement).style.aspectRatio).toBe('1 / 1.4');
  });

  test('the stacked band draws the square, with the pieces cut through its frame', () => {
    widthOf(1440);
    show(person({}, { outfit: [{ ...worn[0]!, y: 0.25 }], squareFrame: SQUARE, portraitTallness: 2 }), 'stacked');
    expect(slot().querySelector('.kb-outfit')).toHaveAttribute('data-kb-on', 'square');
    expect(slot().querySelector<HTMLElement>('.kb-outfit img')!.style.top).toBe('50%');
  });

  test('a portrait\'s slot holds only the portrait layer at every width, and the stacked band only the square', () => {
    const outfit = [{ ...worn[0]!, y: 0.25 }];
    for (const w of [1440, 390]) {
      document.body.innerHTML = '';
      widthOf(w);
      show(person({}, { outfit, squareFrame: SQUARE, portraitTallness: 2 }));
      expect(slot()).toHaveAttribute('data-kb-slot', 'portrait');
      expect(slot().querySelector('.kb-outfit[data-kb-on="portrait"]')).not.toBeNull();
      expect(slot().querySelectorAll('.kb-outfit')).toHaveLength(1);
      expect(slot()).not.toHaveAttribute('data-kb-square');
    }
    document.body.innerHTML = '';
    widthOf(1440);
    show(person({}, { outfit, squareFrame: SQUARE, portraitTallness: 2 }), 'stacked');
    expect(slot().querySelectorAll('.kb-outfit')).toHaveLength(1);
    expect(slot().querySelector('.kb-outfit[data-kb-on="square"]')).not.toBeNull();
  });

  test('a mask with no portrait draws its square or initial and no gear', () => {
    show(person({}, { avatarPortrait: null, outfit: worn }));
    expect(slot().querySelector('.kb-outfit')).toBeNull();
  });

  test('a mask with a portrait and no gear draws no layer', () => {
    show(person({}, { outfit: [] }));
    expect(slot().querySelector('.kb-outfit')).toBeNull();
  });
});

describe('a portrait with no square', () => {
  const worn = [{ gear: 'band', x: 0.5, y: 0.1, w: 0.5, turn: 0, layer: 0, view: null }];
  test('stacked, the square gear is not drawn over the initial letter', () => {
    widthOf(1440);
    show(person({}, { avatarSquare: null, outfit: worn, portraitTallness: 2 }), 'stacked');
    expect(slot().querySelector('.kb-outfit')).toBeNull();
    expect(slot()).toHaveTextContent('P');
  });
});

describe('the post cells over the postbit\'s gear, in the stylesheet', () => {
  const strip = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  const css = strip('engine/ui/thread/thread.css');
  const decls = (sel: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.split(',').some((x) => x.trim() === sel)).map((m) => m[2]!).join('');
  const z = (d: string) => Number(/z-index:\s*(-?\d+)/u.exec(d)?.[1] ?? 'NaN');

  /*
   * Gear may reach right past the postbit's cell; the post's meta, words, actions and panels are cells on their own ground over it, so the text
   * always wins. The postbit goes under them (-1, in the post's own stacking context) rather than lifting them: a lifted line above would trap
   * the marks strip and its cue that hang from it over the words (thread.css). jsdom has no stacking: e2e/post-layers.spec.ts holds this
   * in a browser, and these hold the rules it rests on.
   */
  test('the post is a stacking context and the postbit\'s cell lies under the others at a negative level', () => {
    expect(decls('.kb-act-grid')).toMatch(/isolation:\s*isolate/u);
    expect(z(decls('.kb-act-grid > .kb-postbit'))).toBeLessThan(0);
    expect(z(decls('.kb-act-main'))).toBeGreaterThan(z(decls('.kb-act-grid > .kb-postbit')));
  });

  test('the line above, the actions and the panels take no level, so what hangs from the line above stays in the post\'s stack', () => {
    for (const sel of ['.kb-act-meta', '.kb-act-foot', '.kb-act-panels']) expect(decls(sel), sel).not.toMatch(/z-index/u);
  });

  test('every post cell keeps the post ground the lift relies on', () => {
    expect(decls('.kb-act-grid > *')).toMatch(/background:\s*var\(--kb-post-bg\)/u);
  });
});

describe('the postbit\'s phone block', () => {
  /* The slicing tests above take everything from the phone's media block to the end of the file: that is the phone's only if the block stays after the wide rules. */
  test('the phone block comes after the wide block', () => {
    const css = readFileSync('engine/ui/postbit/postbit.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const wide = css.indexOf('@media not all and (max-width: 40em)');
    const phone = css.indexOf('@media (max-width: 40em)');
    expect(wide).toBeGreaterThan(-1);
    expect(phone).toBeGreaterThan(wide);
  });
});

describe('the warn thermometer, in the stylesheet', () => {
  const css = readFileSync('engine/ui/postbit/postbit.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  const CONTRAST = '@media (prefers-contrast: more)';
  /* Every rule as its selectors, its declarations and the at-rules it sits in. */
  const rules = (() => {
    const out: { readonly in: string; readonly selectors: readonly string[]; readonly decls: string }[] = [];
    const open: string[] = [];
    let text = '';
    for (const ch of css) {
      if (ch === '{') { open.push(text.trim()); text = ''; continue; }
      if (ch !== '}') { text += ch; continue; }
      const head = open.pop()!;
      if (!head.startsWith('@')) out.push({ in: open.join(' '), selectors: head.split(/,(?![^()]*\))/u).map((x) => x.trim()), decls: text });
      text = '';
    }
    return out;
  })();
  const decls = (selector: string, within = '') => rules.filter((r) => r.in === within && r.selectors.includes(selector)).map((r) => r.decls).join(';');
  const STYLES = {
    gel: ':root:not([data-kb-bars="pixel"], [data-kb-bars="flat"])',
    flat: ':root[data-kb-bars="flat"]',
    pixel: ':root[data-kb-bars="pixel"]',
  };
  const PARTS = { empty: '.kb-postbit-thermo', full: '.kb-postbit-thermo::before', burst: '.kb-postbit-thermo[data-kb-burst]' };
  const picture = (d: string) => /url\("([^"]+)"\)/u.exec(d)?.[1];

  test.each(Object.entries(STYLES))('%s names its own empty, full and burst pictures, and each is on disk', (style, root) => {
    for (const [part, sel] of Object.entries(PARTS)) {
      const file = picture(decls(`${root} ${sel}`));
      expect(file, part).toBe(`art/warn-${style}-${part}.svg`);
      expect(existsSync(`engine/ui/postbit/${file}`), file).toBe(true);
    }
  });

  test('gel and flat reach 24px and 115px of the share, pixel 40px and 100px, rounded to 2px over the plain calc', () => {
    const smooth = /width:\s*calc\(24px \+ 115px \* var\(--kb-warn-share\)\)/u;
    expect(decls(PARTS.full)).toMatch(smooth);
    const pixel = `${STYLES.pixel} ${PARTS.full}`;
    expect(decls(pixel)).toMatch(/width:\s*calc\(40px \+ 100px \* var\(--kb-warn-share\)\)/u);
    /* A declaration holding var() is never dropped at parsing, so the fallback stands only where the round() is behind @supports. */
    expect(decls(pixel)).not.toMatch(/round\(/u);
    expect(decls(pixel, '@supports (width: round(3px, 2px))')).toMatch(/width:\s*round\(40px \+ 100px \* var\(--kb-warn-share\), 2px\)/u);
    for (const root of [STYLES.gel, STYLES.flat]) expect(decls(`${root} ${PARTS.full}`), root).not.toMatch(/width/u);
  });

  test('it is 144 by 26, never wider than its column, and the fill never wider than it', () => {
    expect(decls(PARTS.empty)).toMatch(/width:\s*144px[\s\S]*max-width:\s*100%[\s\S]*height:\s*26px/u);
    expect(decls(PARTS.full)).toMatch(/max-width:\s*100%/u);
  });

  test('the burst has no ::before; the pixel one is 36 tall and every pixel picture is drawn hard-edged', () => {
    expect(decls(`${PARTS.burst}::before`)).toMatch(/content:\s*none/u);
    expect(decls(`${STYLES.pixel} ${PARTS.burst}`)).toMatch(/height:\s*36px/u);
    expect(decls(`${STYLES.pixel} ${PARTS.empty}`)).toMatch(/image-rendering:\s*pixelated/u);
  });

  test('more contrast takes the flat pictures in gel and flat, and leaves pixel', () => {
    for (const [part, sel] of Object.entries(PARTS)) expect(picture(decls(`:root:not([data-kb-bars="pixel"]) ${sel}`, CONTRAST)), part).toBe(`art/warn-flat-${part}.svg`);
    expect(rules.filter((r) => r.in === CONTRAST && r.selectors.some((s) => s.includes('kb-postbit-thermo') && !s.includes(':not([data-kb-bars="pixel"])')))).toEqual([]);
    /* The same specificity as gel's own rules, so it has to come after them. */
    expect(css.lastIndexOf('warn-gel-')).toBeLessThan(css.lastIndexOf('warn-flat-'));
    expect(css.lastIndexOf('warn-gel-')).toBeLessThan(css.indexOf(':root:not([data-kb-bars="pixel"]) .kb-postbit-thermo'));
  });
});

describe('the postbit\'s text over the outfit, in the stylesheet', () => {
  const css = readFileSync('engine/ui/postbit/postbit.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  const decls = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.split(',').some((x) => x.trim() === selector || x.trim().endsWith(` ${selector}`))).map((m) => m[2]!).join('');
  const z = (d: string) => Number(/z-index:\s*(-?\d+)/u.exec(d)?.[1] ?? 'NaN');

  test('the name, title, rank, trophies and counts are on a layer above the avatar slot, each run on the board\'s ground', () => {
    const text = decls('.kb-postbit[data-kb-postbit="side"] .kb-postbit-text > *');
    expect(z(text)).toBeGreaterThan(z(decls('.kb-postbit-avatar')));
    expect(text).toMatch(/background:\s*var\(--kb-post-bg,\s*var\(--kb-bg\)\)/u);
    expect(text).not.toMatch(/background:\s*var\(--kb-bg\)\s*;/u);
    expect(decls('.kb-postbit-avatar')).toMatch(/position:\s*relative/u);
  });

  test('the text-over-gear rule holds at every width: it sits outside any media block, and its marks exception with it', () => {
    const bare = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/gu, '');
    expect(bare).toMatch(/\.kb-postbit-text > \*\s*\{[^}]*z-index:\s*2/u);
    const marks = /\.kb-postbit-text > \.kb-postbit-marks\s*\{([^}]*)\}/u.exec(bare)?.[1] ?? '';
    expect(marks).toMatch(/position:\s*absolute/u);
    expect(marks).toMatch(/z-index:\s*auto/u);
    expect(marks).toMatch(/background:\s*none/u);
    expect(css).not.toMatch(/@media not all and \(max-width: 40em\)\s*\{[^@]*\.kb-postbit-text > \*/u);
  });

  test('the tall slot lets gear reach past its edge and does not crop the portrait', () => {
    const slot = decls('.kb-postbit-avatar[data-kb-slot="portrait"]');
    expect(slot).toMatch(/overflow:\s*visible/u);
    const wide = css.slice(0, css.indexOf('@media (max-width: 40em)'));
    const wideImg = [...wide.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.trim().endsWith('.kb-postbit-avatar[data-kb-slot="portrait"] > picture > img')).map((m) => m[2]!).join('');
    expect(wideImg).not.toMatch(/object-fit:\s*cover/u);
  });
});

describe('the group bar on the postbit', () => {
  test('a member shows its group\'s bar under the name and over the title, the pips and the warn meter', () => {
    show(person({}, { group: 'members', warnPoints: 4 }));
    const bit = screen.getByRole('group', { name: 'About Pipewrench' });
    const bar = within(bit).getByText('Member');
    expect(bar.className).toContain('kb-group-bar');
    expect(bar).toHaveAttribute('data-kb-face', 'hatch');
    expect(before(within(bit).getByRole('link', { name: 'Pipewrench' }), bar)).toBe(true);
    expect(before(bar, within(bit).getByText('Professional Wrench'))).toBe(true);
    expect(before(within(bit).getByText('Professional Wrench'), bit.querySelector('.kb-pips')!)).toBe(true);
    expect(before(bit.querySelector('.kb-pips')!, bit.querySelector('.kb-postbit-warn')!)).toBe(true);
    expect(before(bit.querySelector('.kb-postbit-warn')!, within(bit).getByText('Posts: 212'))).toBe(true);
  });

  test('a Trial Member\'s bar is striped', () => {
    show(person({}, { group: 'trialMembers' }));
    const bit = screen.getByRole('group', { name: 'About Pipewrench' });
    const bar = within(bit).getByText('Trial Member');
    expect(within(bit).queryByText('Trial Members')).toBeNull();
    expect(bar).toHaveAttribute('data-kb-face', 'stripe');
  });

  test('a staff postbit shows the staff rung\'s bar with the office bar under it, and the office is a bar, not a chip', () => {
    show(person({ standing: null }, { name: 'The Director', title: 'Head of Board Operations', staff: 'director', office: 'boss', group: 'cores' }));
    const bit = screen.getByRole('group', { name: 'About The Director' });
    const bar = within(bit).getByText('Test Cores');
    const office = within(bit).getByText('Administrator');
    expect(bar.className).toContain('kb-group-bar');
    expect(bar.closest('.kb-postbit-group')).toBe(office.closest('.kb-postbit-group'));
    expect(bit.querySelector('.kb-staff-group')).toBeNull();
    expect(office.className).toContain('kb-group-bar');
    expect(before(bar, within(bit).getByText('Head of Board Operations'))).toBe(true);
  });

  test('a member whose class is public holds two bars in order, the group\'s then the class\'s, in the fill of the class\'s badge', () => {
    renderInWorld(<Postbit person={person({ revealed: { class: 'heel', at: '2026-10-03T15:00:00Z' } }, { group: 'members' })} layout="side" />, { settings: { groups: GROUPS }, glass: { ...testGlass, classes: { heel: { fill: '#ff3d57', ink: '#14030a', large: '#ff959f' } } } });
    const bars = [...document.querySelectorAll<HTMLElement>('.kb-postbit-group > .kb-group-bar')];
    expect(bars.map((b) => b.textContent)).toEqual(['Member', 'Heel']);
    expect(bars[0]).not.toHaveAttribute('data-kb-class');
    expect(bars[1]!.style.getPropertyValue('--kb-group-color')).toBe('#ff3d57');
  });

  test('a class is drawn in the engine\'s gray where the instance\'s glass gives it no color, and stands alone where the group is unknown', () => {
    renderInWorld(<Postbit person={person({ revealed: { class: 'heel', at: '2026-10-03T15:00:00Z' } }, { group: 'gone' })} layout="side" />, { settings: { groups: GROUPS } });
    const bars = [...document.querySelectorAll<HTMLElement>('.kb-group-bar')];
    expect(bars.map((b) => b.textContent)).toEqual(['Heel']);
    expect(bars[0]!.style.getPropertyValue('--kb-group-color')).toBe('');
  });

  test('a staff character and the stand-in show no class bar, whatever they are handed, so a postbit never holds three', () => {
    const revealed = { class: 'heel', at: '2026-10-03T15:00:00Z' };
    show(person({ standing: null, revealed }, { name: 'The Director', staff: 'director', office: 'boss', group: 'cores' }));
    expect([...document.querySelectorAll('.kb-group-bar')].map((b) => b.textContent)).toEqual(['Test Cores', 'Administrator']);
    document.body.innerHTML = '';
    show(person({ standing: null, revealed }, { name: 'Nobody', office: 'anonymous', group: 'cores' }));
    expect(document.querySelectorAll('.kb-group-bar')).toHaveLength(0);
  });

  test('a Boss\'s postbit holds two bars in order, the group\'s then the office\'s, and a Mod\'s the same', () => {
    show(person({ standing: null }, { name: 'The Director', staff: 'director', office: 'boss', group: 'cores' }));
    const barsOf = (name: string) => [...screen.getByRole('group', { name: `About ${name}` }).querySelectorAll('.kb-group-bar')];
    const boss = barsOf('The Director');
    expect(boss.map((b) => b.textContent)).toEqual(['Test Cores', 'Administrator']);
    expect(boss[0]).not.toHaveAttribute('data-kb-office');
    expect(boss[1]).toHaveAttribute('data-kb-office', 'boss');
    document.body.innerHTML = '';
    show(person({ standing: null }, { name: 'Hall Monitor', staff: 'hall-monitor', office: 'mod', group: 'cores' }));
    const mod = barsOf('Hall Monitor');
    expect(mod.map((b) => b.textContent)).toEqual(['Test Cores', 'Moderator']);
    expect(mod[1]).toHaveAttribute('data-kb-office', 'mod');
  });

  test('a member persona, a benched one and the developer persona hold the group\'s bar alone; the stand-in holds none', () => {
    for (const office of ['member', 'benched', 'developer'] as const) {
      show(person({ standing: null }, { name: 'Backup', staff: 'backup', office, group: 'cores' }));
      const bars = [...screen.getByRole('group', { name: 'About Backup' }).querySelectorAll('.kb-group-bar')];
      expect(bars.map((b) => b.textContent), office).toEqual(['Test Cores']);
      document.body.innerHTML = '';
    }
    show(person({ standing: null }, { name: 'Nobody', office: 'anonymous', group: 'cores' }));
    expect(document.querySelectorAll('.kb-group-bar')).toHaveLength(0);
  });

  test('the instance\'s color for an office is the office bar\'s inline color, and the group\'s bar is not touched by it', () => {
    renderInWorld(<Postbit person={person({ standing: null }, { name: 'The Director', staff: 'director', office: 'boss', group: 'cores' })} layout="side" />, { settings: { groups: GROUPS }, bars: { offices: { boss: '#b3261e' } } });
    const [group, office] = [...document.querySelectorAll<HTMLElement>('.kb-group-bar')];
    expect(office!.style.getPropertyValue('--kb-group-color')).toBe('#b3261e');
    expect(group!.style.getPropertyValue('--kb-group-color')).toBe('#d4a017');
  });

  test('a group\'s art by key makes its bar the picture\'s, on the postbit', () => {
    renderInWorld(<Postbit person={person({}, { group: 'members' })} layout="side" />, { settings: { groups: GROUPS }, bars: { art: { members: 'https://example.com/m.png' } } });
    const bar = document.querySelector<HTMLElement>('.kb-group-bar')!;
    expect(bar).toHaveAttribute('data-kb-face', 'art');
    expect(bar.style.getPropertyValue('--kb-bar-art')).toContain('https://example.com/m.png');
  });

  test('a character with no group and no staff badge has no group slot at all, not an empty one', () => {
    show(person({}, { group: undefined }));
    expect(document.querySelector('.kb-postbit-group')).toBeNull();
  });

  test('a group\'s smooth picture by key marks its bar smooth, with the picture; with only art it has neither', () => {
    const view = renderInWorld(<Postbit person={person({}, { group: 'members' })} layout="side" />, { settings: { groups: GROUPS }, bars: { art: { members: 'https://example.com/m.png' }, smooth: { members: 'https://example.com/m.svg' } } });
    const bar = document.querySelector<HTMLElement>('.kb-group-bar')!;
    expect(bar).toHaveAttribute('data-kb-smooth');
    expect(bar.style.getPropertyValue('--kb-bar-smooth')).toContain('https://example.com/m.svg');
    view.unmount();
    renderInWorld(<Postbit person={person({}, { group: 'members' })} layout="side" />, { settings: { groups: GROUPS }, bars: { art: { members: 'https://example.com/m.png' } } });
    const plain = document.querySelector<HTMLElement>('.kb-group-bar')!;
    expect(plain).not.toHaveAttribute('data-kb-smooth');
    expect(plain.style.getPropertyValue('--kb-bar-smooth')).toBe('');
    expect(plain).toHaveAttribute('data-kb-face', 'art');
  });

  test.each([[undefined], ['flat'], ['pixel']])('passes axe with a Boss\'s two bars, a smooth picture and data-kb-bars %s', async (style) => {
    if (style) document.documentElement.setAttribute('data-kb-bars', style);
    try {
      renderInWorld(<Postbit person={person({ standing: null }, { name: 'The Director', staff: 'director', office: 'boss', group: 'cores' })} layout="side" />, { settings: { groups: GROUPS }, bars: { art: { cores: 'https://example.com/c.png' }, smooth: { cores: 'https://example.com/c.svg' } } });
      const bad = await axeViolations(screen.getByRole('group', { name: 'About The Director' }));
      expect(bad, describeViolations(bad)).toEqual([]);
    } finally { document.documentElement.removeAttribute('data-kb-bars'); }
  });

  test('passes axe with a Boss\'s two bars and a member\'s art bar', async () => {
    renderInWorld(<Postbit person={person({ standing: null }, { name: 'The Director', staff: 'director', office: 'boss', group: 'cores' })} layout="side" />, { settings: { groups: GROUPS }, bars: { art: { cores: 'https://example.com/c.png' } } });
    const bad = await axeViolations(screen.getByRole('group', { name: 'About The Director' }));
    expect(bad, describeViolations(bad)).toEqual([]);
  });

  test('the two bars stack in a column with a 2px gap, on every postbit', () => {
    const css = readFileSync('engine/ui/postbit/postbit.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const rule = [...css.matchAll(/(?:^|\})\s*\.kb-postbit-group\s*\{([^{}]*)\}/gu)].map((m) => m[1]).join('');
    expect(rule).toMatch(/flex-direction:\s*column/u);
    expect(rule).toMatch(/gap:\s*2px/u);
    expect(css).not.toMatch(/kb-staff-badge|kb-staff-office/u);
  });

  test('a character whose group the settings do not list gets no bar rather than a wrong one', () => {
    show(person({}, { group: 'gone' }));
    expect(document.querySelector('.kb-group-bar')).toBeNull();
  });
});

describe('trophies on the postbit', () => {
  const t = (award: string, trophy: string, name: string, over: Partial<ShownTrophy> = {}): ShownTrophy => ({ award, trophy, name, art: null, belt: false, held: false, sprite: null, ...over });
  const four = [t('a1', 'p1', 'First'), t('a2', 'p2', 'Second'), t('a3', 'p3', 'Third'), t('a4', 'met', 'Fourth')];
  const belt = t('b1', 'belt', 'Test Belt', { belt: true, held: true });
  const bit = () => screen.getByRole('group', { name: 'About Pipewrench' });

  test('a fourth chosen trophy is not drawn, though the answer carries it (shownMost is 3)', () => {
    widthOf(1440);
    show(person({}, { trophies: four }));
    expect(Array.from(bit().querySelectorAll('img.kb-trophy')).map((i) => i.getAttribute('alt'))).toEqual(['First', 'Second', 'Third']);
  });

  test('each is an image whose alt and title are its name, under the rank', () => {
    widthOf(1440);
    show(person({}, { trophies: [four[0]!] }));
    const img = within(bit()).getByAltText('First');
    expect(img).toHaveAttribute('title', 'First');
    expect(img).toHaveAttribute('src', 'p1.svg');
    expect(before(document.querySelector('.kb-postbit-rank')!, img)).toBe(true);
  });

  test('a held belt is drawn beside the three chosen, and does not use a place', () => {
    widthOf(1440);
    show(person({}, { trophies: [...four.slice(0, 3), belt] }));
    expect(Array.from(bit().querySelectorAll('img.kb-trophy')).map((i) => i.getAttribute('alt'))).toEqual(['First', 'Second', 'Third', 'Test Belt']);
  });

  test('a held belt is drawn on the stacked band, beside the name, and the chosen trophies are not', () => {
    show(person({}, { trophies: [...four, belt] }), 'stacked');
    const imgs = Array.from(bit().querySelectorAll('img.kb-trophy'));
    expect(imgs.map((i) => i.getAttribute('alt'))).toEqual(['Test Belt']);
    expect(imgs[0]!.closest('.kb-postbit-name')).not.toBeNull();
  });

  test('a phone draws the held belt only, whatever the reader chose', () => {
    widthOf(390);
    show(person({}, { trophies: [...four, belt] }), 'side');
    expect(Array.from(bit().querySelectorAll('img.kb-trophy')).map((i) => i.getAttribute('alt'))).toEqual(['Test Belt']);
  });

  test('a postbit with no trophies draws no row', () => {
    widthOf(1440);
    show(person({}, { trophies: [] }));
    expect(document.querySelector('.kb-postbit-trophies')).toBeNull();
  });

  test('the trophy row is a direct child of the text layer, so the ground rule above gear reaches it', () => {
    widthOf(1440);
    show(person({}, { trophies: four }));
    expect(document.querySelector('.kb-postbit-text > .kb-postbit-trophies')).not.toBeNull();
  });

  test('passes axe with trophies and a belt drawn', async () => {
    widthOf(1440);
    show(person({}, { trophies: [...four, belt] }));
    const bad = await axeViolations(bit());
    expect(bad, describeViolations(bad)).toEqual([]);
  });
});

describe('the side by side postbit, in the stylesheet: rank under the avatar, the group under the rank, a small rank, a bare image frame', () => {
  const css = readFileSync('engine/ui/postbit/postbit.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  const wide = css.slice(css.indexOf('@media not all and (max-width: 40em)'), css.indexOf('@media (max-width: 40em)'));
  /* The `order` of the first rule in `block` whose selector ends with `selector`, or NaN. */
  const orderIn = (block: string, selector: string) => {
    const hit = [...block.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].find((m) => m[1]!.split(',').some((x) => x.trim().endsWith(selector)));
    return Number(/order:\s*(-?\d+)/u.exec(hit?.[2] ?? '')?.[1] ?? 'NaN');
  };
  const avatar = orderIn(css, '.kb-postbit[data-kb-postbit="side"] .kb-postbit-avatar');

  test('the rank sits above the avatar, and the group stays directly under the avatar', () => {
    expect(avatar).toBe(1);
    expect(orderIn(wide, '.kb-postbit[data-kb-postbit="side"] .kb-postbit-rank')).toBe(0);
    expect(orderIn(wide, '.kb-postbit[data-kb-postbit="side"] .kb-postbit-group')).toBe(avatar + 2);
  });

  test('the warn meter and the counts follow the group', () => {
    for (const sel of ['.kb-postbit-warn', '.kb-postbit-counts']) {
      expect(orderIn(css, `.kb-postbit[data-kb-postbit="side"] ${sel}`), sel).toBeGreaterThan(avatar + 2);
    }
  });

  test('the gap is the whole space between two bars: the rule that clears a bar\'s own margin is as specific as the rule that gives it, and later', () => {
    const specific = (sel: string) => (sel.match(/:root|\.[\w-]+|\[[^\]]*\]/gu) ?? []).length;
    const gives = css.indexOf(':root:not([data-kb-bars="pixel"]) .kb-group-bar {');
    const clears = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].find((m) => m[1]!.trim().endsWith('.kb-postbit-group .kb-group-bar') && /margin:\s*0\s*;/u.test(m[2]!))!;
    expect(gives).toBeGreaterThan(-1);
    expect(clears.index).toBeGreaterThan(gives);
    expect(specific(clears[1]!)).toBeGreaterThanOrEqual(3);
    /* The margin a lone bar had above and below it is the column's, so clearing it between two bars makes no postbit shorter (e2e/phone-postbit.spec.ts measures it). */
    const column = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].find((m) => m[1]!.trim() === '.kb-postbit-group')!;
    expect(column[2]).toMatch(/gap:\s*2px\s*;/u);
    expect(column[2]).toMatch(/padding-block:\s*2px\s*;/u);
  });

  test('the rank name is set in the small size', () => {
    const rank = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.split(',').some((x) => x.trim() === '.kb-postbit-rank')).map((m) => m[2]!).join('');
    expect(rank).toMatch(/font-size:\s*var\(--kb-size-small\)\s*;/u);
  });

  test('an image in the avatar slot draws no frame, and a placeholder keeps the frame', () => {
    const frameless = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.includes('.kb-postbit-avatar:has(')).map((m) => m[2]!).join('');
    expect(frameless).toMatch(/border:\s*(?:0|none)\s*;/u);
    expect(css).toMatch(/\.kb-postbit-avatar\s*\{[^}]*border:\s*1px solid var\(--kb-rule\)/u);
  });
});

describe('the postbit\'s phone block draws the tall slot, in the order name, rank, title, group', () => {
  const css = readFileSync('engine/ui/postbit/postbit.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  /* The phone block's body, by brace matching: the block after the wide one, to its own closing brace. */
  const phone = (() => {
    const at = css.indexOf('@media (max-width: 40em)');
    const open = css.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      if (css[i] === '}' && (depth -= 1) === 0) return css.slice(open + 1, i);
    }
    return '';
  })();
  const wide = css.slice(css.indexOf('@media not all and (max-width: 40em)'), css.indexOf('@media (max-width: 40em)'));
  const rules = (block: string, selector: string) => [...block.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.split(',').some((x) => x.trim() === selector)).map((m) => m[2]!).join('');
  const SIDE = '.kb-postbit[data-kb-postbit="side"]';
  const PORTRAIT = `${SIDE} .kb-postbit-avatar[data-kb-slot="portrait"]`;

  test('the portrait slot is 3.6em wide, lets its gear reach out, and takes the portrait\'s own shape', () => {
    const slot = rules(phone, PORTRAIT);
    expect(slot).toMatch(/flex:\s*0 0 3\.6em/u);
    expect(slot).toMatch(/width:\s*3\.6em/u);
    expect(rules(css, PORTRAIT)).toMatch(/overflow:\s*visible/u);
    expect(rules(css, PORTRAIT)).toMatch(/container-type:\s*inline-size/u);
    expect(slot).toMatch(/aspect-ratio:\s*auto\s*;/u);
    expect(phone).not.toMatch(/aspect-ratio:\s*1\s*!important/u);
    expect(rules(css, `${PORTRAIT} > picture > img`)).toMatch(/aspect-ratio:\s*auto 1 \/ 2/u);
    expect(rules(css, `${PORTRAIT}[data-kb-shaped] > picture > img`)).toMatch(/aspect-ratio:\s*auto\s*;/u);
  });

  test('the picture fills the slot, never cropped to it', () => {
    expect(phone).not.toMatch(/object-fit:\s*cover/u);
    expect(rules(css, `${PORTRAIT} > picture > img`)).toMatch(/object-fit:\s*fill/u);
  });

  test('the row starts at the top, since the avatar is taller than the text; a square slot keeps 3.2em', () => {
    expect(rules(phone, SIDE)).toMatch(/align-items:\s*flex-start/u);
    expect(rules(phone, `${SIDE} .kb-postbit-avatar`)).toMatch(/width:\s*3\.2em/u);
  });

  test('the text reads name, rank, title, group, warn meter', () => {
    const order = (sel: string) => Number(/order:\s*(-?\d+)/u.exec(rules(phone, `${SIDE} ${sel}`))?.[1] ?? 'NaN');
    const got = ['.kb-postbit-name', '.kb-postbit-rank', '.kb-postbit-title', '.kb-postbit-group', '.kb-postbit-warn'].map(order);
    expect(got).toEqual([0, 1, 2, 3, 4]);
    expect(phone).not.toMatch(/kb-postbit-marks[^{}]*\{[^}]*order:/u);
  });

  test('the wide block keeps its own orders: the rank at 0 and the group at 3', () => {
    expect(rules(wide, `${SIDE} .kb-postbit-rank`)).toMatch(/order:\s*0\b/u);
    expect(rules(wide, `${SIDE} .kb-postbit-group`)).toMatch(/order:\s*3\b/u);
  });

  test('a phone pads the top by the overhang, in the slot\'s own width', () => {
    expect(rules(phone, SIDE)).toMatch(/padding-top:\s*calc\(var\(--kb-overhang, 0\) \* 3\.6em\)/u);
    expect(rules(wide, SIDE)).not.toMatch(/padding-top/u);
  });

  test('no rule hides a square outfit layer, since a portrait slot holds none', () => {
    expect(css).not.toMatch(/data-kb-on="square"/u);
    expect(css).not.toMatch(/data-kb-square/u);
  });
});

describe('a character\'s square avatar, where one is drawn small', () => {
  test('with no picture, the slot shows the first letter of the name and nothing more', () => {
    show(person({}, { avatarSquare: null, avatarPortrait: null }), 'stacked');
    expect(slot().querySelector('.kb-postbit-none')).toHaveTextContent(/^P$/u);
  });

  test('a portrait standing in for the square is cut from its top, where the face is', () => {
    renderInWorld(<SquareAvatar character={character({ avatarSquare: null })} />);
    const img = document.querySelector<HTMLImageElement>('.kb-fold-avatar img')!;
    expect(img).toHaveAttribute('src', 'tall.webp');
    expect(img.style.objectFit).toBe('cover');
    expect(img.style.objectPosition).toBe('top');
  });
});
