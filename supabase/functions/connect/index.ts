/**
 * Signing in with a provider, and connecting and disconnecting one: the edge of core.ts. It is a function of its own,
 * not part of `account`, so that a fault in its package never stops the emailed code
 * (docs/plans/2027-01-01-connected-accounts-design.md, section 3). It holds the secret key for the database and for
 * Auth's one-time link, the publishable key to check that link and to ask who a caller is, and Discord's id and secret
 * where the instance has them; without them Discord says it is not working and atproto carries on. While its flag is
 * dark it reads no settings and makes no adapter, and every action is 404.
 */
import { runConnect, type ConnectDeps } from './core.ts';
import { atprotoProvider } from './atproto.ts';
import { discordProvider } from './discord.ts';
import { dnsAddresses } from './guarded-fetch.ts';
import { ipFrom, ipSecretOf, named } from '../account/core.ts';
import { DEFAULT_DOOR, doorOf } from '../../../engine/rules/instance.ts';
import { engineFlags } from '../../../engine/flags.ts';
import { chooseInstance, instance, mailTheme } from '../_shared/instance.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { gotrue } from '../_shared/gotrue.ts';
import { postgrest } from '../_shared/rpc.ts';
import { CORS, boundedJson, environment } from '../_shared/serve.ts';
import { WHERE } from '../_shared/where.ts';

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

const clock = { now: () => performance.now(), sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)) };

/** Writes with no earlier effect of their own to find, so one whose answer was lost is not sent again. */
const ONCE_ONLY = new Set(['begin_connection', 'take_connection', 'hold_claim', 'claim_connection', 'connection_counted']);

/** 32 random bytes, safe in a URL. */
const random = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return answer(405, { error: 'these are posted' });
  const env = environment((name) => Deno.env.get(name));
  const { tooLong, body } = await boundedJson(request, 16 * 1024);
  if (tooLong) return answer(413, { error: 'that request is too long' });
  const lit = engineFlags.lit('connected-accounts', WHERE);
  const service = postgrest({ url: env.url, key: env.secret, safeToRepeat: (fn) => !ONCE_ONLY.has(fn) });
  // The instance the profile chooses, and the header the door trusts for an address; the defaults where either cannot be read.
  let chosen = instance;
  let ipHeader = DEFAULT_DOOR.ipHeader;
  const adapters: ConnectDeps['adapters'] = {};
  if (lit) {
    try {
      chosen = chooseInstance(Deno.env.get('KAYFABB_PROFILE'));
      ipHeader = doorOf((await withDatabaseSettings(chosen, service)).settings).ipHeader;
    } catch (e) {
      console.error('connect: the settings could not be read, so the door uses its defaults', named(e));
    }
    const { site, name } = mailTheme;
    adapters.atproto = atprotoProvider({ site, name, fetch: globalThis.fetch, resolve: dnsAddresses(globalThis.fetch) });
    const clientId = Deno.env.get('DISCORD_CLIENT_ID');
    const clientSecret = Deno.env.get('DISCORD_CLIENT_SECRET');
    if (clientId && clientSecret) adapters.discord = discordProvider({ site, clientId, clientSecret, fetch: globalThis.fetch });
  }
  const session = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const out = await runConnect({
    lit,
    providers: chosen.providers ?? [],
    adapters,
    auth: gotrue({ url: env.url, publishable: env.publishable, secret: env.secret }),
    service,
    player: (token) => postgrest({ url: env.url, key: env.publishable, bearer: token }),
    clock,
    ip: ipFrom(ipHeader, request.headers),
    // The account function's key, since both count and note a network under it.
    secret: ipSecretOf(Deno.env.get('DOOR_IP_SECRET'), env.secret),
    random,
  }, body, session || null);
  return answer(out.status, out.body);
});
