/** The edge of the application door, index.ts run under Node as a dev function (KAYFABB_WHERE), where the application-form flag is lit. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';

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

/** What console.error printed while `work` ran. */
async function printed(work: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [];
  const real = console.error;
  console.error = (...a: unknown[]) => { lines.push(inspect(a, { depth: 5 })); };
  try { await work(); } finally { console.error = real; }
  return lines.join('\n');
}

async function run(body: unknown, answers: Record<string, unknown> = {}) {
  const sent: { url: URL; body: any; headers: Headers }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const at = new URL(url);
    sent.push({ url: at, body: typeof init.body === 'string' ? JSON.parse(init.body) : null, headers: new Headers(init.headers) });
    if (at.host !== 'p.example') return new Response('{"id":"m"}');
    const rpc = at.pathname.split('/').pop()!;
    const all: Record<string, unknown> = { instance_settings: { economy: instance.settings.economy }, invite_open: 'opens', register_attempt: true, door_check: 'none', name_open: true, ...answers };
    const given = rpc in all ? all[rpc] : {};
    return given instanceof Response ? given : new Response(JSON.stringify(given));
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
  assert.match(mails[0]!.headers.get('Idempotency-Key')!, /^kayfabb-door-[0-9a-f-]{36}$/);
  assert.ok(!sent.some((s) => s.url.pathname === '/auth/v1/otp'));
});

test('a database error after the answer is logged without its details', async () => {
  const failed = new Response(JSON.stringify({ code: '23514', message: 'a check failed', details: 'Failing row contains (a@b.c)', hint: null }), { status: 400 });
  const seen = await printed(() => run({ action: 'requestCode', email: 'a@b.c' }, { door_check: failed }));
  assert.match(seen, /account work after the answer threw/);
  assert.match(seen, /a check failed/);
  assert.doesNotMatch(seen, /Failing row|a@b\.c/);
});
