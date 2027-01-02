/**
 * The member list and "Last active" in the fake, as `members_page`, `member_count` and `profile_page` answer them
 * (docs/plans/2027-01-01-profiles-and-people-design.md, sections 3 and 4).
 */
import { describe, expect, test } from 'vitest';
import { landsOn, type CardEffect, type CardTarget } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { buildWorld, testInstance } from '../test-world.tsx';
import { createFake, type Fake } from './fake.ts';

const T0 = Date.UTC(2026, 9, 1, 12);
const SEP = Date.UTC(2026, 8, 15, 12);
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'pipewrench', 'heel', { at: T0 });
  const spritey = fake.seed.character(other, 'Spritey', 'face', { at: T0 });
  const { thread, act } = fake.seed.thread('general', spritey, 'A thread', 'first', { at: T0 });
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, thread, act };
}

const lastActive = async (fake: Fake, id: string) => (await fake.profilePage(id))!.lastActive;
const names = async (fake: Fake, sort: string, page = 1) => (await fake.membersPage(sort, page)).rows.map((r) => r.name);

describe('last active', () => {
  test('is the newest post, spin or card play, and nothing else moves it', async () => {
    const { fake, pipe, thread, act } = world();
    expect(await lastActive(fake, pipe)).toBeNull();
    fake.seed.post(thread, pipe, 'one', { at: T0 + HOUR });
    expect(await lastActive(fake, pipe)).toBe(iso(T0 + HOUR));
    fake.seed.card(pipe, act, 'whoops', { at: T0 + 2 * HOUR });
    expect(await lastActive(fake, pipe)).toBe(iso(T0 + 2 * HOUR));
    const spun = await fake.spin(act, pipe, 'Spun', 'off');
    if (!spun.ok) throw new Error(spun.error);
    const at = spun.value.act.createdAt;
    expect(Date.parse(at)).toBeGreaterThan(T0 + 2 * HOUR);
    expect(await lastActive(fake, pipe)).toBe(at);
    /* An older Act written afterwards does not take its place. */
    fake.seed.post(thread, pipe, 'earlier', { at: T0 + HOUR / 2 });
    expect(await lastActive(fake, pipe)).toBe(at);
    expect((await fake.react(act, pipe, 'fire')).ok).toBe(true);
    expect(await lastActive(fake, pipe)).toBe(at);
  });

  test('a card a trap laid does not move it', async () => {
    const { fake, pipe, thread, act } = world();
    fake.seed.post(thread, pipe, 'one', { at: T0 + HOUR });
    fake.seed.card(pipe, act, 'whoops', { at: T0 + 2 * HOUR, spring: 'a-spring' });
    expect(await lastActive(fake, pipe)).toBe(iso(T0 + HOUR));
    expect((await fake.membersPage('name', 1)).rows.find((r) => r.id === pipe)!.lastActive).toBe(iso(T0 + HOUR));
  });
});

describe('under an author veil', () => {
  const rules = {
    key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni' as const, rarity: 'rare' as const, reaches: ['post' as const], lasts: { unit: 'day' as const, count: 3 }, veil: 'author' as const,
    playPrice: () => 0, validateConfig: (c: unknown) => ({ ok: true as const, value: c ?? {} }),
    canApply: (t: CardTarget, e: readonly CardEffect[], _c?: unknown, now?: Date) => landsOn({ key: 'whodunnit', reaches: ['post'] }, t, e, now),
  };
  const veiled: Instance = { ...testInstance, cards: [rules], anonymous: { name: 'Nobody', tagline: '' }, machine: [{ item: { card: 'whodunnit' }, availability: 'onSale', price: 0 }] };

  test('the veiled post is the stand-in\'s: last active is the one before, and the posts counted and ordered are the number shown', async () => {
    const fake = createFake({ instance: veiled });
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { at: T0 });
    const bo = fake.seed.character(other, 'Bo', 'face', { at: T0 });
    const cy = fake.seed.character(other, 'Cy', 'face', { at: T0 });
    const { thread } = fake.seed.thread('general', cy, 'Hello', 'First', { at: T0 });
    fake.seed.post(thread, cy, 'second', { at: T0 });
    fake.seed.post(thread, bo, 'one', { at: T0 + HOUR });
    const two = fake.seed.post(thread, bo, 'two', { at: T0 + 2 * HOUR });
    fake.seed.post(thread, cy, 'later', { at: T0 });
    fake.seed.cards(me, { whodunnit: 1 });
    fake.signInAs(me);
    const played = await fake.playCard('whodunnit', pipe, two, {}, '');
    if (!played.ok) throw new Error(played.error);
    expect(await lastActive(fake, bo)).toBe(iso(T0 + HOUR));
    const standIn = (await fake.act(two))!.character!;
    expect(standIn).not.toBe(bo);
    expect(Date.parse((await lastActive(fake, standIn))!)).toBeGreaterThanOrEqual(T0 + 2 * HOUR);
    const page = await fake.membersPage('posts', 1);
    expect(page.rows.map((r) => [r.name, r.posts])).toEqual([['Cy', 3], ['Bo', 1], ['Pipewrench', 0]]);
  });
});

describe('who is a member', () => {
  test('debuted characters, staff among them; not one waiting, the agency or the developer', async () => {
    const { fake, me, other, pipe } = world();
    fake.seed.character(me, 'Waiting', 'face', { debuted: false });
    fake.seed.character(other, 'Retired', 'face', { retired: true, at: T0 });
    fake.seed.staff('boss', 'The Director', 'boss', { at: T0 });
    fake.seed.staff('agency', 'The Agency', 'agency' as never, { at: T0 });
    fake.seed.update({ title: 'Hello', body: 'From the developer.' });
    const page = await fake.membersPage('name', 1);
    expect(page.rows.map((r) => r.name)).toEqual(['pipewrench', 'Retired', 'Spritey', 'The Director']);
    expect(page.total).toBe(4);
    const boss = page.rows[3]!;
    expect(boss).toMatchObject({ staff: 'boss', office: 'boss', posts: 0, lastActive: null, inPound: false });
    expect(boss.group).not.toBe('');
    expect(page.rows[0]).toEqual({ id: pipe, name: 'pipewrench', group: 'members', joined: '2026-10-01', posts: 0, lastActive: null, inPound: false });
  });

  test('a character in the Pound is a member, marked', async () => {
    const { fake, pipe } = world();
    expect((await fake.giveUp(pipe)).ok).toBe(true);
    const page = await fake.membersPage('name', 1);
    expect(page.rows.map((r) => [r.name, r.inPound])).toEqual([['pipewrench', true], ['Spritey', false]]);
  });
});

describe('the orders', () => {
  test('by name whatever the case; by month newest first, then name; by posts most first, then name; a wrong word is by name', async () => {
    const { fake, other, thread, pipe } = world();
    const zed = fake.seed.character(other, 'Zed', 'face', { at: SEP });
    const abe = fake.seed.character(other, 'abe', 'face', { at: SEP + HOUR });
    fake.seed.post(thread, zed, 'a', { at: T0 });
    fake.seed.post(thread, zed, 'b', { at: T0 });
    fake.seed.post(thread, abe, 'c', { at: T0 });
    fake.seed.post(thread, pipe, 'd', { at: T0 });
    expect(await names(fake, 'name')).toEqual(['abe', 'pipewrench', 'Spritey', 'Zed']);
    expect(await names(fake, 'joined')).toEqual(['pipewrench', 'Spritey', 'abe', 'Zed']);
    /* Spritey's one post opened the thread: equal with abe and pipewrench. */
    expect(await names(fake, 'posts')).toEqual(['Zed', 'abe', 'pipewrench', 'Spritey']);
    expect(await fake.membersPage('nonsense', 1)).toMatchObject({ sort: 'name' });
    expect(await names(fake, 'nonsense')).toEqual(await names(fake, 'name'));
    expect((await fake.membersPage('posts', 1)).sort).toBe('posts');
    expect((await fake.membersPage('joined', 1)).sort).toBe('joined');
  });

  test('by name as it is written, not by its lookalike key: an M stands before a P', async () => {
    const { fake, other } = world();
    fake.seed.character(other, 'Mario', 'face', { at: T0 });
    expect(await names(fake, 'name')).toEqual(['Mario', 'pipewrench', 'Spritey']);
  });

  test('50 to a page, the page held to 1..10000', async () => {
    const { fake } = world();
    for (let n = 0; n < 60; n++) fake.seed.character(fake.seed.account(`a${n}`), `F ${String(n).padStart(2, '0')}`, 'face');
    const one = await fake.membersPage('name', 1);
    const two = await fake.membersPage('name', 2);
    expect([one.rows.length, two.rows.length, one.total, two.total]).toEqual([50, 12, 62, 62]);
    expect(new Set([...one.rows, ...two.rows].map((r) => r.id)).size).toBe(62);
    expect((await fake.membersPage('name', 3)).rows).toEqual([]);
    expect(await fake.membersPage('name', 0)).toMatchObject({ page: 1, rows: one.rows });
    expect((await fake.membersPage('name', -3)).page).toBe(1);
    expect((await fake.membersPage('name', 20_000)).page).toBe(10_000);
    expect((await fake.membersPage('name', 2.5)).page).toBe(2);
    expect((await fake.membersPage('name', Number.NaN)).page).toBe(1);
  });
});
