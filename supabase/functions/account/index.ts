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
import { runAccount, type DoorDeps } from './core.ts';
import { DEFAULT_DOOR, doorOf } from '../../../engine/rules/instance.ts';
import { renderDoorMail } from '../../../engine/mail/door.ts';
import { renderHtml, renderText } from '../../../engine/mail/render.ts';
import { chooseInstance, mailTheme } from '../_shared/instance.ts';
import { resendMailer } from '../_shared/mail/resend.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { gotrue } from '../_shared/gotrue.ts';
import { postgrest } from '../_shared/rpc.ts';
import { CORS, boundedJson, environment } from '../_shared/serve.ts';

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

const clock = { now: () => performance.now(), sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)) };

/**
 * The key the IP is made into a name with (HMAC-SHA-256, so the raw address is never stored): DOOR_IP_SECRET where it is set, and otherwise
 * the service's own secret key under a label, so the door works with no new setting. Neither is ever logged or sent.
 */
const ipSecret = (own: string, secret: string) => own !== '' ? own : `door-ip:${secret}`;

/** The one address the trusted header names: the last of a list, which is the one the nearest proxy wrote, not one the caller could have sent. */
const ipOf = (header: string | null, request: Request): string | null => {
  if (header === null) return null;
  const value = request.headers.get(header)?.split(',').pop()?.trim() ?? '';
  return value === '' || value.length > 64 ? null : value;
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return answer(405, { error: 'these are posted' });
  const env = environment((name) => Deno.env.get(name));
  const { tooLong, body } = await boundedJson(request, 4 * 1024);
  if (tooLong) return answer(413, { error: 'that request is too long' });
  const service = postgrest({ url: env.url, key: env.secret });
  // The settings once per request. Where the rows cannot be read the door's defaults hold (and say so), so a sign-in never fails on them.
  let door: NonNullable<DoorDeps['door']> = DEFAULT_DOOR;
  let replyTo: string | null = null;
  try {
    const settings = (await withDatabaseSettings(chooseInstance(Deno.env.get('KAYFABB_PROFILE')), service)).settings;
    door = doorOf(settings);
    replyTo = settings.conduct.adminAddress;
  } catch (e) {
    console.error('account: the settings could not be read, so the door uses its defaults', e instanceof Error ? e.message : 'unknown');
  }
  const out = await runAccount({
    auth: gotrue({ url: env.url, key: env.publishable }),
    service,
    door,
    ip: ipOf(door.ipHeader, request),
    secret: ipSecret(Deno.env.get('DOOR_IP_SECRET') ?? '', env.secret),
    // The same mailer and reply-to the mail function uses (mail/handler.ts), so "reply to this email" reaches the admins. Built only when a variant is sent.
    sendVariant: async (address) => {
      if (replyTo === null) throw new Error('Settings.conduct.adminAddress is not set, so the variant email is not sent');
      const mail = renderDoorMail('variantAddress');
      await resendMailer({ env: (name) => Deno.env.get(name) }).send({ to: address, replyTo, subject: mail.subject, text: renderText(mail), html: renderHtml(mailTheme, mail, { goTemplate: false }), idempotencyKey: `kayfabb-door-${crypto.randomUUID()}` });
    },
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
