/**
 * The member list at /members (docs/plans/2027-01-01-profiles-and-people-design.md, section 4): every member in the order the address
 * holds, 50 to a page, on the board.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMemo } from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { useKayfa } from '../context.tsx';
import type { Fake } from '../data/fake.ts';
import type { MemberRow, MembersPage } from '../data/api.ts';
import { LoadedMembers } from '../loaded.tsx';
import { Routes, type Route } from '../routes.tsx';
import { loadMembers, membersKey, type ScreenDoc } from '../screen-docs.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { addressOf, useLocation } from '../router.tsx';
import { Members, MembersScreen, membersHref } from './Members.tsx';

const T0 = Date.UTC(2026, 9, 1, 12);
const HOUR = 3_600_000;

beforeEach(() => localStorage.clear());

function Where() {
  return <output data-testid="where">{addressOf(useLocation())}</output>;
}

function App_() {
  const { api } = useKayfa();
  const routes = useMemo<readonly Route[]>(() => {
    const env = { api, signedIn: async () => (await api.session()).signedIn, postsPerPage: () => null, effects: [] };
    return [{ path: '/members', load: ({ query }) => loadMembers(env, query), key: (_, query) => membersKey(query), render: (_, doc) => <MembersScreen doc={doc as ScreenDoc<MembersPage>} /> }];
  }, [api]);
  return <><Routes routes={routes} /><Where /></>;
}

const open = (fake: Fake, path = '/members') => renderIn(fake, <App_ />, { path });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();
const head = (name: string) => screen.getByRole('columnheader', { name });
const names = () => screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/c/')).map(words);

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { at: T0 });
  const spritey = fake.seed.character(other, 'Spritey', 'face', { at: Date.UTC(2026, 8, 3) });
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'first', { at: fake.clock.now() - 3 * HOUR });
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, thread };
}

describe('the member list', () => {
  test('the heading, the count, and a row for each with its group, month, posts and last active', async () => {
    const { fake, spritey } = world();
    open(fake);
    expect(await screen.findByRole('heading', { level: 1, name: 'Members' })).toBeInTheDocument();
    expect(screen.getByText('2 members')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Spritey' });
    expect(link).toHaveAttribute('href', `/c/${spritey}`);
    const row = link.closest('tr')!;
    const cells = within(row).getAllByRole('cell').map(words);
    expect(cells).toEqual(['Spritey', 'Members', 'Sep 2026', '1', '3 hr ago']);
    const idle = screen.getByRole('link', { name: 'Pipewrench' }).closest('tr')!;
    expect(within(idle).getAllByRole('cell').map(words)).toEqual(['Pipewrench', 'Members', 'Oct 2026', '0', '—Never']);
    expect(idle.querySelector('[aria-hidden="true"]')).toHaveTextContent('—');
    expect(screen.queryByText('In the Pound')).toBeNull();
    expect(names()).toEqual(['Pipewrench', 'Spritey']);
    expect(screen.queryByRole('navigation', { name: 'Pages of the members' })).toBeNull();
    const violations = await axeViolations(document.body);
    expect(describeViolations(violations)).toBe('');
  });

  test('the screen on its own, as a story or the deck draws it, loads the order its address holds', async () => {
    const { fake } = world();
    renderIn(fake, <LoadedMembers />, { path: '/members?sort=posts' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Members' })).toBeInTheDocument();
    expect(head('Posts')).toHaveAttribute('aria-sort', 'descending');
    expect(names()).toEqual(['Spritey', 'Pipewrench']);
  });

  test('one member is "1 member", and a character in the Pound says so', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const only = fake.seed.character(me, 'Solo', 'face', { at: T0 });
    fake.signInAs(me);
    expect((await fake.giveUp(only)).ok).toBe(true);
    open(fake);
    expect(await screen.findByText('1 member')).toBeInTheDocument();
    const row = screen.getByRole('link', { name: 'Solo' }).closest('tr')!;
    expect(row).toHaveTextContent('In the Pound');
  });

  test('the heads of Character, Joined and Posts are links to their orders; the one in force has aria-sort and an arrow hidden from readers', async () => {
    const { fake } = world();
    open(fake);
    await screen.findByRole('columnheader', { name: 'Character' });
    const href = (name: string) => within(head(name)).getByRole('link').getAttribute('href');
    expect([href('Character'), href('Joined'), href('Posts')]).toEqual(['/members', '/members?sort=joined', '/members?sort=posts']);
    const sorts = () => ['Character', 'Joined', 'Posts'].map((n) => head(n).getAttribute('aria-sort'));
    expect(sorts()).toEqual(['ascending', null, null]);
    expect(head('Character').querySelector('[aria-hidden="true"]')).toHaveTextContent('▲');
    expect(within(head('Group')).queryByRole('link')).toBeNull();
    expect(within(head('Last active')).queryByRole('link')).toBeNull();
    await userEvent.click(within(head('Posts')).getByRole('link'));
    await waitFor(() => expect(sorts()).toEqual([null, null, 'descending']));
    expect(head('Posts').querySelector('[aria-hidden="true"]')).toHaveTextContent('▼');
    expect(head('Character').querySelector('[aria-hidden="true"]')).toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent('/members?sort=posts');
    await waitFor(() => expect(names()).toEqual(['Spritey', 'Pipewrench']));
    await userEvent.click(within(head('Joined')).getByRole('link'));
    await waitFor(() => expect(sorts()).toEqual([null, 'descending', null]));
    expect(names()).toEqual(['Pipewrench', 'Spritey']);
  });

  test('fifty to a page, the pager keeps the order, and a page past the end has a way back', async () => {
    const { fake } = world();
    for (let n = 0; n < 60; n++) fake.seed.character(fake.seed.account(`a${n}`), `F ${String(n).padStart(2, '0')}`, 'face');
    open(fake, '/members?sort=joined');
    const pages = await screen.findByRole('navigation', { name: 'Pages of the members' });
    expect(within(pages).getByRole('link', { name: 'Page 2' })).toHaveAttribute('href', '/members?sort=joined&page=2');
    expect(names()).toHaveLength(50);
    cleanup();
    open(fake, '/members?page=9');
    expect(await screen.findByText('Nothing on this page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'First page' })).toHaveAttribute('href', '/members');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('62 members')).toBeInTheDocument();
  });

  test('no members at all says so, with no pager, and a large count is written with its comma', () => {
    const { fake } = world();
    const first = renderIn(fake, <Members sort="name" page={1} total={0} rows={[]} />, { path: '/members' });
    expect(screen.getByText('No members yet.')).toBeInTheDocument();
    expect(screen.getByText('0 members')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Pages of the members' })).toBeNull();
    first.unmount();
    const row: MemberRow = { id: 'x', name: 'Big', group: 'nowhere', joined: '2026-10-01', posts: 12_345, lastActive: null, inPound: false };
    renderIn(fake, <Members sort="name" page={1} total={1_234} rows={[row]} />, { path: '/members' });
    expect(screen.getByText('1,234 members')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '12,345' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Pages of the members' })).toHaveTextContent('Page 1 of 25');
  });

  test('an address for each order and page', () => {
    expect(membersHref('name', 1)).toBe('/members');
    expect(membersHref('name', 3)).toBe('/members?page=3');
    expect(membersHref('posts', 1)).toBe('/members?sort=posts');
    expect(membersHref('joined', 2)).toBe('/members?sort=joined&page=2');
    const key = (q: string) => membersKey(new URLSearchParams(q));
    expect(key('')).toBe(key('sort=nonsense&page=0'));
    expect(key('sort=posts')).not.toBe(key(''));
    expect(key('page=2')).not.toBe(key(''));
  });

  test('a signed-out visitor sees the front door', async () => {
    const { fake } = world();
    fake.signInAs(null);
    open(fake);
    expect(await screen.findByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Members' })).toBeNull();
  });
});
