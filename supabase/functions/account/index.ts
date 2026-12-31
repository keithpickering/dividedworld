/**
 * Signing in, passwordless, one entry point: asking for a code and signing in with it. The work
 * is core.ts, which holds every answer to the same words and the same time whatever the
 * address; this is the edge: the publishable key Supabase Auth checks a code or a link with, the
 * secret key that asks Auth for a code (its CAPTCHA skips that key alone, _shared/gotrue.ts) and
 * asks the database to count the ask, whether an invite opens anything, whether a name is open, to
 * hold an application and what the door makes of the address, a player's session for opening their
 * account, the clock, and the work handed on to run after the answer. It also says whether
 * applications are taken here (the application-form flag), with which classes. With either key missing,
 * environment() throws before any of it, so every posted request fails alike.
 *
 * This guards the client that uses it. Supabase Auth's own endpoints stay reachable with the
 * public key: no login holds a password (supabase/migrations/0012_passwordless.sql), so its
 * password sign-in fails for every address. Whether its endpoints answer an address it knows as
 * they answer one it does not (its /otp asked to make no login may refuse an unknown address
 * outright; its failures may differ in time) is Auth's, measured on the owner's test project (#3).
 */
import { ipFrom, ipSecretOf, logged, noAccountSender, runAccount, variantMail, type DoorDeps } from './core.ts';
import { engineFlags } from '../../../engine/flags.ts';
import { DEFAULT_DOOR, doorOf } from '../../../engine/rules/instance.ts';
import { chooseInstance, instance, mailTheme } from '../_shared/instance.ts';
import { WHERE } from '../_shared/where.ts';
import { resendMailer } from '../_shared/mail/resend.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { gotrue } from '../_shared/gotrue.ts';
import { postgrest } from '../_shared/rpc.ts';
import { CORS, boundedJson, environment } from '../_shared/serve.ts';
import type { MailMessage } from '../../../engine/system/mail.ts';

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

const clock = { now: () => performance.now(), sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)) };

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return answer(405, { error: 'these are posted' });
  const env = environment((name) => Deno.env.get(name));
  const { tooLong, body } = await boundedJson(request, 4 * 1024);
  if (tooLong) return answer(413, { error: 'that request is too long' });
  const service = postgrest({ url: env.url, key: env.secret });
  // The settings once per request. Where the rows cannot be read the door's defaults hold (and say so), so a sign-in never fails on them.
  let door: NonNullable<DoorDeps['door']> = DEFAULT_DOOR;
  let mode: DoorDeps['mode'];
  // undefined until the settings are read: variantMail sends nothing while it is unknown whether an admin address is set.
  let replyTo: string | null | undefined;
  // The instance the profile chooses; the default where the profile is refused.
  let chosen = instance;
  try {
    chosen = chooseInstance(Deno.env.get('KAYFABB_PROFILE'));
    const settings = (await withDatabaseSettings(chosen, service)).settings;
    door = doorOf(settings);
    mode = settings.registrationMode;
    replyTo = settings.conduct.adminAddress;
  } catch (e) {
    console.error('account: the settings could not be read, so the door uses its defaults', e instanceof Error ? e.message : 'unknown');
  }
  const send = (message: MailMessage) => resendMailer({ env: (name) => Deno.env.get(name) }).send(message);
  const out = await runAccount({
    auth: gotrue({ url: env.url, publishable: env.publishable, secret: env.secret }),
    service,
    door,
    ...(mode === undefined ? {} : { mode }),
    ip: ipFrom(door.ipHeader, request.headers),
    secret: ipSecretOf(Deno.env.get('DOOR_IP_SECRET'), env.secret),
    // The same mailer and reply-to the mail function uses (mail/handler.ts), so "reply to this email" reaches the admins; with no admin address the email is still sent, in the wording with no reply line; with the settings unread it is not sent.
    sendVariant: variantMail(replyTo, send, () => crypto.randomUUID(), mailTheme),
    applies: engineFlags.lit('application-form', WHERE),
    classes: chosen.classes.map((c) => c.key),
    sendNoAccount: noAccountSender(replyTo, mode, send, () => crypto.randomUUID(), mailTheme),
    player: (token) => postgrest({ url: env.url, key: env.publishable, bearer: token }),
    clock,
    site: mailTheme.site,
  }, body);
  if (out.later) {
    const work = out.later().catch((e) => console.error('account work after the answer threw', logged(e)));
    // Never awaited: the answer must not wait on what Auth does with the address.
    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime) EdgeRuntime.waitUntil(work);
    else console.error('no EdgeRuntime: the work after this answer may not finish');
  }
  return answer(out.status, out.body);
});
