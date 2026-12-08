/**
 * Signing in, passwordless, one entry point: asking for a code and signing in with it. The work
 * is core.ts, which holds every answer to the same words and the same time whatever the
 * address; this is the edge: the public key Supabase Auth is called with, the secret key that
 * asks whether an invite opens anything, a player's session for opening their account, the
 * clock, and the work handed on to run after the answer.
 *
 * This guards the client that uses it. Supabase Auth's own endpoints stay reachable with the
 * public key: no login holds a password (supabase/migrations/0012_passwordless.sql), so its
 * password sign-in fails for every address. Whether its endpoints answer an address it knows as
 * they answer one it does not (its /otp asked to make no login may refuse an unknown address
 * outright; its failures may differ in time) is Auth's, measured on the owner's test project (#3).
 */
import { runAccount } from './core.ts';
import { instance, mailTheme } from '../_shared/instance.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { gotrue } from '../_shared/gotrue.ts';
import { postgrest } from '../_shared/rpc.ts';
import { CORS, boundedJson, environment } from '../_shared/serve.ts';

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

const clock = { now: () => performance.now(), sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)) };

/**
 * The address the request came from, for the rate limit by IP (the application path hashes it and keeps nothing else). Behind Supabase's edge the client's own address is
 * cf-connecting-ip, else x-real-ip; a client can put anything at the front of x-forwarded-for, so where only that is there the last entry, the one the nearest proxy added, is taken.
 */
export function clientIp(headers: Headers): string | null {
  const one = (name: string) => headers.get(name)?.trim() || null;
  return one('cf-connecting-ip') ?? one('x-real-ip') ?? (headers.get('x-forwarded-for')?.split(',').pop()?.trim() || null);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return answer(405, { error: 'these are posted' });
  const env = environment((name) => Deno.env.get(name));
  const { tooLong, body } = await boundedJson(request, 4 * 1024);
  if (tooLong) return answer(413, { error: 'that request is too long' });
  // register_attempt records a place, so a failure that may have followed its commit is not repeated.
  const service = postgrest({ url: env.url, key: env.secret, safeToRepeat: (fn) => fn !== 'register_attempt' });
  // An application is checked against the instance as the settings rows have it now (its profile fields are tunable); read only when an application reaches that check.
  const rules = async () => {
    const tuned = await withDatabaseSettings(instance, service);
    return { classes: tuned.classes.map((c) => c.key), fields: tuned.settings.profileFields.map((f) => ({ key: f.key, max: f.max })) };
  };
  const out = await runAccount({
    auth: gotrue({ url: env.url, key: env.publishable }),
    service,
    rules,
    secret: env.secret,
    ip: clientIp(request.headers),
    player: (token) => postgrest({ url: env.url, key: env.publishable, bearer: token }),
    clock,
    site: mailTheme.site,
  }, body);
  if (out.later) {
    const work = out.later().catch((e) => console.error('account work after the answer threw', e));
    // Never awaited: the answer must not wait on what Auth does with the address.
    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime) EdgeRuntime.waitUntil(work);
    else console.error('no EdgeRuntime: the work after this answer may not finish');
  }
  return answer(out.status, out.body);
});
