/** index.ts under Node for its test, with Deno's two calls stood in. `env` is read at each request. Not a test itself. */
const keys = { SUPABASE_URL: 'https://p.example', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_s"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_p"}' };

export async function edge(env: Record<string, string>) {
  Object.assign(env, keys);
  let serve!: (request: Request) => Promise<Response>;
  Object.assign(globalThis, { Deno: { serve: (handler: typeof serve) => { serve = handler; }, env: { get: (name: string) => env[name] } } });
  await import('./index.ts');
  const { chooseInstance } = await import('../_shared/instance.ts');
  /** The settings rows as a seeded instance has them. */
  const rows = { economy: chooseInstance(undefined).settings.economy };

  /** One request, and every call index.ts made for it. `answers` by the last part of a call's path, as JSON unless it is a Response of its own; `lost` names one whose first answer never comes. */
  return async function post(body: unknown, { method = 'POST', headers = {}, answers = {}, lost }: { method?: string; headers?: Record<string, string>; answers?: Record<string, unknown>; lost?: string } = {}) {
    const calls: { url: URL; headers: Headers; body: string }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const sent = new Request(input, init);
      const url = new URL(sent.url);
      calls.push({ url, headers: sent.headers, body: await sent.text() });
      const name = url.pathname.split('/').pop()!;
      if (name === lost && calls.filter((c) => c.url.pathname === url.pathname).length === 1) throw new TypeError('the answer was lost');
      const all: Record<string, unknown> = { instance_settings: rows, connection_counted: true, ...answers };
      const answer = all[name];
      return answer instanceof Response ? answer.clone() : new Response(JSON.stringify(answer ?? null), { headers: { 'content-type': 'application/json' } });
    }) as typeof globalThis.fetch;
    try {
      const response = await serve(new Request('https://p.example/functions/v1/connect', { method, headers, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }));
      return { status: response.status, headers: response.headers, text: await response.text(), calls };
    } finally { globalThis.fetch = real; }
  };
}
