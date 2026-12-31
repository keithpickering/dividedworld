/** The edge of the application door, index.ts run under Node as a dev function (KAYFABB_WHERE), where the application-form flag is lit. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const env: Record<string, string> = {
  SUPABASE_URL: 'https://p.example', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_s"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_p"}',
  KAYFABB_WHERE: 'dev', RESEND_API_KEY: 're_test', MAIL_FROM: 'door@p.example',
};
let serve!: (request: Request) => Promise<Response>;
const after: Promise<unknown>[] = [];
Object.assign(globalThis, {
  Deno: { serve: (handler: typeof serve) => { serve = handler; }, env: { get: (name: string) => env[name] } },
  EdgeRuntime: { waitUntil: (work: Promise<unknown>) => { after.push(work); } },
});
await import('./index.ts');
const { chooseInstance } = await import('../_shared/instance.ts');
const instance = chooseInstance(undefined);

async function run(body: unknown, answers: Record<string, unknown> = {}) {
  const sent: { url: URL; body: any }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const at = new URL(url);
    sent.push({ url: at, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    if (at.host !== 'p.example') return new Response('{"id":"m"}');
    const rpc = at.pathname.split('/').pop()!;
    const all: Record<string, unknown> = { instance_settings: { economy: instance.settings.economy }, invite_open: 'opens', register_attempt: true, door_check: 'none', name_open: true, ...answers };
    return new Response(JSON.stringify(rpc in all ? all[rpc] : {}));
  }) as unknown as typeof globalThis.fetch;
  try {
    const response = await serve(new Request('https://p.example/functions/v1/account', { method: 'POST', body: JSON.stringify(body) }));
    await Promise.all(after.splice(0));
    return { status: response.status, sent };
  } finally { globalThis.fetch = real; }
}

test('a form is taken with the instance\'s classes', async () => {
  const application = { name: 'Gloomba', class: instance.classes[0]!.key, pronouns: { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false } };
  const { status, sent } = await run({ action: 'requestCode', email: 'a@b.c', shownFor: 60_000, application });
  assert.equal(status, 202);
  assert.ok(sent.some((s) => s.url.pathname.endsWith('/save_application')));
});

test('Sign in for an address with no account sends the no-account email by the mailer', async () => {
  const { status, sent } = await run({ action: 'requestCode', email: 'a@b.c' });
  assert.equal(status, 202);
  const mails = sent.filter((s) => s.url.host !== 'p.example');
  assert.equal(mails.length, 1);
  assert.match(mails[0]!.body.subject, /^Signing in to /);
  assert.ok(!sent.some((s) => s.url.pathname === '/auth/v1/otp'));
});
