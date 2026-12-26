/**
 * What the scheduled functions' handler tests share: deps whose every part is a fake that writes down what it was handed (as
 * meet/core.test.ts builds its fake Db and Models), a request builder, and the two refusals every jobs-key handler gives.
 * Not a test itself: the build's test glob takes `*.test.ts`.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { instance as dividedWorld } from '../_shared/instance.ts';
import type { Db } from '../_shared/rpc.ts';
import type { Environment } from '../_shared/serve.ts';
import type { JobDeps } from '../_shared/handler.ts';
import type { Models } from '../../../engine/system/model.ts';
import { models as realModels } from './models/index.ts';

export const KEY = 'sb_secret_test_jobs_key';
export const VARS: Record<string, string> = { SUPABASE_URL: 'http://db.test', SUPABASE_SECRET_KEY: KEY, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' };
/** The tiers the fake database holds; a handler must build its models with these and no others. */
export const TIERS = { strong: 'tier-strong-from-the-database', steady: 'tier-steady-from-the-database', light: 'tier-light-from-the-database' };
export const SLOT = '2026-11-01T09:23:00.000Z';

export type Call = { fn: string; args: Record<string, any> };

/** Deps whose every part is a fake that writes down what it was handed (as meet/core.test.ts builds its fake Db and Models). */
export function fakeDeps(answer: (fn: string, args: Record<string, any>) => unknown, extra: Partial<JobDeps> = {}) {
  const calls: Call[] = [];
  const dbs: { env: Environment; safeToRepeat?: (fn: string) => boolean }[] = [];
  const built: { read: JobDeps['env']; record: unknown; options: any }[] = [];
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (fn === 'record_job_run' || fn === 'release_job_run') return null as T;
      if (fn === 'claim_job_run') return true as T;
      if (fn === 'instance_settings') return { economy: dividedWorld.settings.economy, systemEnabled: true, modelTiers: TIERS } as T;
      return answer(fn, args) as T;
    },
  };
  const models: Models = {
    async chat() { throw new Error('the fake models were asked a chat'); },
    async complete() { throw new Error('the fake models were asked a completion'); },
  };
  const deps: JobDeps = {
    env: (name) => VARS[name],
    db: (env, options) => { dbs.push({ env, safeToRepeat: options?.safeToRepeat }); return db; },
    models: ((read: JobDeps['env'], record: unknown, options: unknown) => { built.push({ read, record, options }); return models; }) as JobDeps['models'],
    fetch: (async () => { throw new Error('no network in this test'); }) as typeof fetch,
    broadcaster: (() => { throw new Error('no broadcaster in this test'); }) as unknown as JobDeps['broadcaster'],
    mailer: () => { throw new Error('no mailer in this test'); },
    authAdmin: () => { throw new Error('no Auth admin in this test'); },
    after: () => { throw new Error('nothing runs after the answer in this test'); },
    workerAge: () => 0,
    ...extra,
  };
  return { deps, calls, dbs, built };
}

export const post = (body: unknown, key: string | null = KEY, url = 'http://fn.test/') =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key === null ? {} : { apikey: key }) }, body: typeof body === 'string' ? body : JSON.stringify(body) });

/** A handler as the rehearsal's dispatcher runs it: what it leaves for after its answer is run too, and the run's own result is what comes back. */
export function ran<R extends unknown[]>(handle: (request: Request, deps: JobDeps, ...rest: R) => Promise<Response>): (request: Request, deps: JobDeps, ...rest: R) => Promise<Response> {
  return async (request, deps, ...rest) => {
    const later: (() => Promise<unknown>)[] = [];
    let result = await handle(request, { ...deps, after: (work) => { later.push(work); } }, ...rest);
    for (const work of later) { const out = await work(); if (out instanceof Response) result = out; }
    return result;
  };
}

/** `deps` with a database on which another run has the job. */
export function heldByAnother(deps: JobDeps): JobDeps {
  return { ...deps, db: (env, o) => { const db = deps.db(env, o); return { rpc: async <T>(fn: string, args: Record<string, unknown>): Promise<T> => { const out = await db.rpc<T>(fn, args); return fn === 'claim_job_run' ? false as T : out; } }; } };
}

export async function refusals(handle: (request: Request, deps: JobDeps) => Promise<Response>, field: 'slot' | 'until', what: string) {
  const d = fakeDeps(() => null);
  const good = { [field]: SLOT };
  const res = await handle(post(good, 'not-the-key'), d.deps);
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: what });
  assert.equal((await handle(post(good, null), d.deps)).status, 401, 'no key at all is refused the same');
  assert.equal(d.dbs.length + d.calls.length, 0, 'nothing is built or read for a caller that is not the service');
  for (const bad of [{}, { [field]: 5 }, { [field]: 'not a time' }, 'not json']) {
    const e = fakeDeps(() => null);
    const r = await handle(post(bad), e.deps);
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { error: field === 'slot' ? 'slot: the scheduled minute, as a time' : "until: the window's end, as a time" });
    assert.equal(e.dbs.length + e.calls.length, 0);
  }
}

/**
 * A provider that takes every request and never answers, on a fake clock that begins at the slot: `fetch` hangs until it is aborted, and `models` is the real model layer with keys. `ends` moves the
 * clock on until the work is done, or throws where the platform would have stopped the function: 150 seconds in, whatever it is doing.
 */
export function hangingProvider(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse(SLOT) });
  const begun = Date.now();
  let asked = 0;
  const env = (name: string) => ({ ANTHROPIC_API_KEY: 'a-key', SYSTEM_COMPLETIONS_URL: 'https://old.example' } as Record<string, string>)[name];
  return {
    env,
    asked: () => asked,
    since: () => Date.now() - begun,
    fetch: ((_url: unknown, init: RequestInit) => { asked++; return new Promise((_, no) => init.signal!.addEventListener('abort', () => no(new Error('aborted')))); }) as unknown as typeof fetch,
    models: ((_env, record, options) => realModels(env, record, options)) as JobDeps['models'],
    async ends<T>(work: Promise<T>): Promise<T> {
      let out: { value: T } | { error: unknown } | undefined;
      work.then((value) => { out = { value }; }, (error) => { out = { error }; });
      while (!out && Date.now() - begun < 150_000) { await new Promise((r) => setImmediate(r)); if (!out) t.mock.timers.tick(250); }
      if (!out) throw new Error('still waiting on the provider when the function was stopped');
      if ('error' in out) throw out.error;
      return out.value;
    },
  };
}
