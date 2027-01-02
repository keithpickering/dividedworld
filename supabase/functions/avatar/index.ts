/**
 * A character's avatar, one entry point: the work is core.ts; this is the edge: the session, which
 * whoami() reads as the player; the secret key, for the bucket and the write; a bound on the body
 * before it is read; and the multipart form the browser sends (character, frames as JSON, and the
 * files square and portrait, portrait left out for a recrop, and for an avatar that moves,
 * movingSquare and movingPortrait beside them). The original stays with the player:
 * a form carrying a source is passed on as carrying one, for core.ts to refuse in its words, and
 * one whose source makes it longer than the crops and their moving files can be is refused by its length first.
 *
 * The gate: with verify_jwt off (supabase/config.toml), any caller reaches this handler. So nothing is
 * done as the service before whoami(), read with the caller's session, names an account; a session the
 * database does not take is answered 401, the same words whoever the target is. core.test.ts holds it.
 * What comes before it is the caller's own request, read within its bound, and nothing else.
 */
import { LIMITS, runAvatar } from './core.ts';
import { MOVING } from '../../../engine/rules/moving-avatar.ts';
import { postgrest } from '../_shared/rpc.ts';
import { supabaseStorage } from '../_shared/storage.ts';
import { CORS, environment } from '../_shared/serve.ts';

/** The four files at their largest, and the form around them. */
const MOST_BYTES = LIMITS.square.bytes + LIMITS.portrait.bytes + MOVING.square.bytes + MOVING.portrait.bytes + 16 * 1024;

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

const file = async (form: FormData, name: string): Promise<Uint8Array | null> => {
  const f = form.get(name);
  return f instanceof File ? new Uint8Array(await f.arrayBuffer()) : null;
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return answer(405, { error: 'an avatar is sent with a POST' });
  const env = environment((name) => Deno.env.get(name));
  const session = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!session) return answer(401, { error: 'sign in to set an avatar' });
  const declared = Number(request.headers.get('Content-Length') ?? 'NaN');
  if (!(declared <= MOST_BYTES)) return answer(413, { error: 'that request is too long, or does not say how long it is' });
  let form: FormData;
  try { form = await request.formData(); } catch { return answer(400, { error: 'an avatar is sent as a form' }); }
  let frames: unknown = null;
  try { frames = JSON.parse(String(form.get('frames') ?? 'null')); } catch { /* refused below as missing */ }
  const movingSquare = await file(form, 'movingSquare');
  const movingPortrait = await file(form, 'movingPortrait');
  // One of the two alone is passed on, for core.ts to refuse by the field that is missing.
  const moving = movingSquare || movingPortrait ? { square: movingSquare as Uint8Array, portrait: movingPortrait } : null;
  const out = await runAvatar(
    // The write is sent once: one repeated after it committed would answer that it replaced nothing.
    { player: postgrest({ url: env.url, key: env.publishable, bearer: session }), service: postgrest({ url: env.url, key: env.secret, safeToRepeat: (fn) => fn !== 'set_avatar' }) },
    supabaseStorage({ url: env.url, key: env.secret, bucket: 'avatars' }),
    { character: String(form.get('character') ?? ''), frames: frames as never, source: form.has('source') ? true : null, square: (await file(form, 'square')) as Uint8Array, portrait: await file(form, 'portrait'), moving },
  );
  return answer(out.status, out.body);
});
