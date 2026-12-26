/**
 * The trial of a Claude call with no Anthropic key (README.md beside this file): one Edge Function, deployed by hand for
 * the trial and deleted after it. It is not product code: nothing imports it and no release deploys it.
 *
 * It signs the robot login in with the secret key the platform gives every function, trades that login's token for a
 * short-lived Anthropic one, and makes one small call. It answers only a caller with the kayfabb_jobs key. The answer
 * says how each step went and how long it took. No key, token, or link hash is ever in it or in a log.
 */
export const ROBOT = { id: 'e9bbcd26-794c-43c6-b994-b5034484fac6', email: 'claude-robot@divided-world.invalid' } as const;
const ANTHROPIC = 'https://api.anthropic.com';

export interface Keys { url: string; secret: string; publishable: string; jobs: string }
/** The rule's ids, from the Claude Console. They are names, not secrets. */
export interface Rule { organization: string; rule: string; workspace?: string }
interface Step { step: string; ok: boolean; status: number; ms: number; note?: unknown }

class Stopped extends Error {}

function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const part = (token: string, at: number): Record<string, unknown> => {
  const text = token.split('.')[at].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(text.padEnd(Math.ceil(text.length / 4) * 4, '=')));
};

export async function trial(keys: Keys, rule: Rule, fetcher: typeof fetch = fetch): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  /** One request, recorded. `note` picks what may be shown; a refusal shows its error code or message, never the body whole. */
  async function ask(step: string, url: string, headers: Record<string, string>, body: unknown, note?: (a: any) => unknown, passes: (status: number, a: any) => boolean = (s) => s < 300): Promise<any> {
    const start = Date.now();
    let status = 0;
    let answer: any = {};
    let failure: string | undefined;
    try {
      const response = await fetcher(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
      status = response.status;
      answer = await response.json().catch(() => ({}));
    } catch { failure = 'no answer'; } // fetch's own words can repeat a header, so they are dropped
    const ok = failure === undefined && passes(status, answer);
    const refusal = failure ?? answer?.error_code ?? answer?.error?.message ?? answer?.error?.type ?? 'refused';
    steps.push({ step, ok, status, ms: Date.now() - start, note: ok ? (status < 300 ? note?.(answer) : refusal) : refusal });
    if (!ok) throw new Stopped();
    return answer;
  }
  const auth = `${keys.url}/auth/v1`;
  try {
    // The login is made once, with its id chosen beforehand so the Console's rule can name it. A second run finds it there.
    await ask('make the robot login', `${auth}/admin/users`, { apikey: keys.secret }, { id: ROBOT.id, email: ROBOT.email, email_confirm: true },
      (a) => ({ idAsAsked: a.id === ROBOT.id }), (s, a) => (s < 300 && a.id === ROBOT.id) || a.error_code === 'email_exists' || a.error_code === 'user_already_exists');
    // Auth hands the link's hash back here and sends no email.
    const link = await ask('ask for a sign-in', `${auth}/admin/generate_link`, { apikey: keys.secret }, { type: 'magiclink', email: ROBOT.email },
      () => undefined, (s, a) => s < 300 && typeof a.hashed_token === 'string');
    const session = await ask('sign in', `${auth}/verify`, { apikey: keys.publishable }, { type: 'email', token_hash: link.hashed_token }, (a) => {
      const head = part(a.access_token, 0);
      const c = part(a.access_token, 1) as Record<string, any>;
      return { alg: head.alg, hasKid: typeof head.kid === 'string', iss: c.iss, aud: c.aud, subIsRobot: c.sub === ROBOT.id, lifetimeSeconds: c.exp - c.iat, hasJti: 'jti' in c };
    }, (s, a) => s < 300 && typeof a.access_token === 'string');
    const trade = () => ({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: session.access_token,
      federation_rule_id: rule.rule, organization_id: rule.organization, ...(rule.workspace ? { workspace_id: rule.workspace } : {}),
    });
    const shown = (a: any) => ({ expiresIn: a.expires_in, scope: a.scope });
    const granted = await ask('trade it for an Anthropic token', `${ANTHROPIC}/v1/oauth/token`, {}, trade(), shown, (s, a) => s < 300 && typeof a.access_token === 'string');
    await ask('call Claude', `${ANTHROPIC}/v1/messages`, { authorization: `Bearer ${granted.access_token}`, 'anthropic-version': '2023-06-01' },
      { model: 'claude-haiku-5-5', max_tokens: 512, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Reply with the single word: keyless' }] },
      (a) => ({ model: a.model, stop: a.stop_reason, usage: a.usage, words: (a.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').slice(0, 80) }));
    // Ends the robot's session, so sign-ins leave no pile of them.
    await ask('sign out', `${auth}/logout?scope=local`, { apikey: keys.publishable, authorization: `Bearer ${session.access_token}` }, {});
    return { ok: true, steps };
  } catch (e) {
    if (!(e instanceof Stopped)) steps.push({ step: 'read an answer', ok: false, status: 0, ms: 0, note: 'an answer had an unexpected shape' });
    return { ok: false, steps };
  }
}

/** Deletes the robot login, and nothing else: the id is this file's own. */
export async function remove(keys: Keys, fetcher: typeof fetch = fetch): Promise<{ ok: boolean; status: number }> {
  const response = await fetcher(`${keys.url}/auth/v1/admin/users/${ROBOT.id}`, { method: 'DELETE', headers: { apikey: keys.secret }, signal: AbortSignal.timeout(20_000) });
  await response.body?.cancel();
  return { ok: response.ok, status: response.status };
}

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function handle(request: Request, keys: Keys, fetcher: typeof fetch = fetch): Promise<Response> {
  if (!keys.jobs || !same(request.headers.get('apikey') ?? '', keys.jobs)) return answer(401, { error: 'this trial answers the kayfabb_jobs key alone' });
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  if (body.remove === true) return answer(200, await remove(keys, fetcher));
  if (typeof body.organization !== 'string' || typeof body.rule !== 'string' || !body.rule.startsWith('fdrl_')) return answer(400, { error: 'organization and rule are needed' });
  return answer(200, await trial(keys, { organization: body.organization, rule: body.rule, workspace: typeof body.workspace === 'string' ? body.workspace : undefined }, fetcher));
}

const deno = (globalThis as any).Deno;
if (deno) {
  const named = (name: string) => JSON.parse(deno.env.get(name) ?? '{}') as Record<string, string>;
  const secrets = named('SUPABASE_SECRET_KEYS');
  const keys = { url: deno.env.get('SUPABASE_URL') ?? '', secret: secrets.default, publishable: named('SUPABASE_PUBLISHABLE_KEYS').default, jobs: secrets.kayfabb_jobs };
  deno.serve((request: Request) => handle(request, keys));
}
