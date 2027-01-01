/** The avatar function's edge, index.ts itself, run under Node with Deno's two calls stood in: which files of the form reach core.ts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const env: Record<string, string> = { SUPABASE_URL: 'https://p.example', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_s"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_p"}', KAYFABB_WHERE: 'dev' };
let serve!: (request: Request) => Promise<Response>;
Object.assign(globalThis, { Deno: { serve: (handler: typeof serve) => { serve = handler; }, env: { get: (name: string) => env[name] } } });
await import('./index.ts');

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...u32(body.length), ...body]);
};
const vp8l = (w: number, h: number) => chunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14)), 0]);
const moving = (w: number, h: number) => {
  const frame = chunk('ANMF', [...u24(0), ...u24(0), ...u24(w - 1), ...u24(h - 1), ...u24(100), 0x02, ...vp8l(w, h)]);
  return riff([chunk('VP8X', [0x02, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]), chunk('ANIM', [0, 0, 0, 0, 0, 0]), frame, frame]);
};

const files = { square: riff([vp8l(256, 256)]), portrait: riff([vp8l(256, 384)]), movingSquare: moving(192, 192), movingPortrait: moving(256, 384) };

/** One form sent to the function; the answer, and how many files it stored. */
async function send(names: readonly (keyof typeof files)[]) {
  const form = new FormData();
  form.set('character', '22222222-2222-4222-8222-222222222222');
  form.set('frames', JSON.stringify({ square: { x: 0, y: 0, w: 1, h: 0.5 }, portrait: { x: 0, y: 0, w: 0.5, h: 1 } }));
  for (const name of names) form.set(name, new File([files[name]], `${name}.webp`, { type: 'image/webp' }));
  const built = new Request('https://p.example/functions/v1/avatar', { method: 'POST', body: form });
  const body = await built.arrayBuffer();
  const request = new Request(built.url, { method: 'POST', body, headers: { 'Content-Type': built.headers.get('Content-Type')!, 'Content-Length': String(body.byteLength), Authorization: 'Bearer player' } });
  let stored = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const { pathname } = new URL(url);
    if (pathname.startsWith('/storage/')) { stored += 1; return new Response('{}'); }
    const answer = pathname.endsWith('/whoami') ? '11111111-1111-4111-8111-111111111111' : { profile: { saved: true }, replaced: [] };
    return new Response(JSON.stringify(answer));
  }) as unknown as typeof globalThis.fetch;
  try {
    const response = await serve(request);
    return { status: response.status, body: await response.json() as { field?: string }, stored };
  } finally { globalThis.fetch = real; }
}

test('the moving files of the form are passed on beside the stills; a form with neither is a still avatar', async () => {
  assert.deepEqual(await send(['square', 'portrait', 'movingSquare', 'movingPortrait']), { status: 200, body: { saved: true }, stored: 4 });
  assert.deepEqual(await send(['square', 'portrait']), { status: 200, body: { saved: true }, stored: 2 });
});

test('one moving file without the other is refused by the field that is missing', async () => {
  for (const [sent, missing] of [['movingSquare', 'movingPortrait'], ['movingPortrait', 'movingSquare']] as const) {
    const out = await send(['square', 'portrait', sent]);
    assert.deepEqual([out.status, out.body.field, out.stored], [400, missing, 0], `only ${sent}`);
  }
});
