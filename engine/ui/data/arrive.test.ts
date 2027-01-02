/** The pure part of a sign-in's arrival: which session plays, and which address it lands on. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Boot, Session } from './api.ts';
import { destination, playsNow } from './arrive.ts';

const now = Date.parse('2026-12-29T12:00:00Z');
const session = (over: Partial<Session> = {}): Session => ({ signedIn: true, account: 'a', bar: null, conductAccepted: true, ...over });

test('an account that agreed and has no bar plays', () => { assert.equal(playsNow(session(), now), true); });
test('no account, the code unagreed, a ban or a running suspension does not', () => {
  assert.equal(playsNow(session({ account: null }), now), false);
  assert.equal(playsNow(session({ conductAccepted: false }), now), false);
  assert.equal(playsNow(session({ bar: { until: null } }), now), false);
  assert.equal(playsNow(session({ bar: { until: '2027-01-01T00:00:00Z' } }), now), false);
});
test('a suspension that has passed is no bar', () => { assert.equal(playsNow(session({ bar: { until: '2026-01-01T00:00:00Z' } }), now), true); });

const isBoard = (path: string) => !['/sign-in', '/register', '/settings', '/welcome'].includes(path);
/* The same site rule safeNext applies, without a window: a path of this site, else the index. */
const safe = (next: string | null) => (next?.startsWith('/') && !next.startsWith('//') ? next : '/');
const boot = (characters: number, welcomedAt: string | null): Boot => ({ characters: Array.from({ length: characters }), preferences: { welcomedAt } }) as unknown as Boot;
const to = (shown: string, held: Boot | null = null) => destination(shown, held, isBoard, safe);

test('any other address is where it is', () => {
  assert.equal(to('/'), '/');
  assert.equal(to('/t/abc?page=2#post-3'), '/t/abc?page=2#post-3');
  assert.equal(to('/settings?section=account'), '/settings?section=account');
});
test('a sign-in page lands on next, the index without one or with another site', () => {
  assert.equal(to('/sign-in'), '/');
  assert.equal(to('/register?next=%2Fsettings'), '/settings');
  assert.equal(to('/sign-in?next=%2F%2Fevil.example'), '/');
});
test('a next that is a sign-in page is the index', () => {
  assert.equal(to('/sign-in?next=%2Fsign-in'), '/');
  assert.equal(to('/sign-in?next=%2Fregister%3Finvite%3Dx'), '/');
});
test('a new player headed for a board page goes to the welcome', () => {
  assert.equal(to('/sign-in', boot(0, null)), '/welcome');
  assert.equal(to('/b/general', boot(0, null)), '/welcome');
});
test('a new player with a character goes to the welcome too', () => {
  assert.equal(to('/sign-in', boot(1, null)), '/welcome');
  assert.equal(to('/b/general', boot(1, null)), '/welcome');
});
test('not with a welcome seen, or a glass page', () => {
  assert.equal(to('/sign-in', boot(0, '2026-01-01T00:00:00Z')), '/');
  assert.equal(to('/sign-in', boot(1, '2026-01-01T00:00:00Z')), '/');
  assert.equal(to('/sign-in?next=%2Fsettings', boot(0, null)), '/settings');
});
test('from /connect it lands on next, as from a sign-in page', () => {
  assert.equal(to('/connect'), '/');
  assert.equal(to('/connect?next=%2Fsettings'), '/settings');
  assert.equal(to('/connect?next=%2Fconnect'), '/');
  assert.equal(to('/sign-in?next=%2Fconnect'), '/');
});
