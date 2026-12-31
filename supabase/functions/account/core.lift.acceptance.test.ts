/**
 * Acceptance for Task 7 of docs/plans/2026-12-30-short-application-plan.md: the flag is gone and the account function takes the form with
 * nothing said of `applies` (case 1).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAccount } from './core.ts';
import { engineFlags } from '../../../engine/flags.ts';

type Deps = Parameters<typeof runAccount>[0];
type Db = Deps['service'];

const ADDRESS = 'gloomba@test.invalid';
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };

function world() {
  let now = 0;
  const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: string[] = [];
  const service: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      if (fn === 'register_attempt' || fn === 'name_open') return true as T;
      if (fn === 'invite_open') return 'opens' as T;
      if (fn === 'door_check') return 'none' as T;
      return null as T;
    },
  };
  const deps: Deps = {
    auth: {
      requestCode: async (email) => { asked.push(email); },
      verifyCode: async () => ({ refused: 'code' }),
      verifyLink: async () => ({ refused: 'link' }),
    },
    service,
    player: (): Db => ({ rpc: async <T>() => null as T }),
    clock: { now: () => now, sleep: async (ms: number) => { now += ms; } },
    site: 'https://dw.test',
    mode: 'open',
    classes: ['alpha', 'beta'],
    sendNoAccount: async () => {},
  };
  return { answer: (request: unknown) => runAccount(deps, request), rpcs, asked, calls: (fn: string) => rpcs.filter((c) => c.fn === fn) };
}

test('1. The flag is gone: the form is taken, and a sign-in makes no login', async () => {
  assert.equal((engineFlags.names as readonly string[]).includes('application-form'), false);

  const w = world();
  const taken = await w.answer({ action: 'requestCode', email: ADDRESS, conduct: 3, shownFor: 60_000, application: { name: 'Gloomba', class: 'alpha', pronouns: HE } });
  assert.equal(taken.status, 202);
  assert.equal(w.calls('save_application').length, 1);

  const s = world();
  const out = await s.answer({ action: 'requestCode', email: ADDRESS, shownFor: 60_000 });
  assert.equal(out.status, 202);
  await out.later!();
  assert.ok(s.calls('door_check').length > 0, 'door_check was not asked');
  assert.deepEqual(s.asked, []);
});
