/**
 * Discord's adapter (docs/plans/2027-01-01-connected-accounts-plan.md, Task 4): plain OAuth with PKCE. The token is used
 * for one question, who signed in, and kept nowhere.
 */
import { createHash, randomBytes } from 'node:crypto';
import { CONNECT_PATH } from '../../../engine/rules/providers.ts';
import { bounded } from './guarded-fetch.ts';
import type { Provider } from './provider.ts';

const API = 'https://discord.com/api';

export function discordProvider(options: {
  site: string;
  clientId: string;
  clientSecret: string;
  fetch: typeof globalThis.fetch;
  random?: () => string;
}): Provider {
  const { clientId, clientSecret, random = () => randomBytes(32).toString('base64url') } = options;
  const redirect = `${options.site}${CONNECT_PATH}`;
  const get = bounded(options.fetch, { ms: 10_000 });
  // Discord asks this form of every client, and may block one without it.
  const headers = { accept: 'application/json', 'user-agent': `DiscordBot (${options.site}, 1.0)` };

  /** One request's JSON object, or why there is none. Of what Discord answered, nothing is logged. */
  async function ask(url: string, init: RequestInit): Promise<Record<string, unknown> | 'failed' | 'noAnswer'> {
    let response: Response;
    try {
      response = await get(url, init);
    } catch {
      return 'noAnswer';
    }
    if (response.status >= 500 || response.status === 429) return 'noAnswer';
    const body: unknown = response.ok ? await response.json().catch(() => null) : null;
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : 'failed';
  }

  const failed = (step: 'token' | 'me') => {
    console.warn('connect: discord', step);
    return { refused: 'failed' } as const;
  };

  return {
    async begin() {
      const state = random();
      const verifier = random();
      const query = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        scope: 'identify',
        redirect_uri: redirect,
        prompt: 'none',
        state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
      });
      return { url: `https://discord.com/oauth2/authorize?${query}`, state, data: verifier };
    },

    async finish({ params, data, signal }) {
      // The state is not compared here: `data` is the verifier alone, and the attempt was found by the state's digest.
      if (typeof data !== 'string' || data === '') return { refused: 'failed' };
      const { error, code } = params;
      if (error !== undefined) return { refused: error === 'access_denied' ? 'canceled' : 'failed' };
      if (typeof code !== 'string' || code === '') return { refused: 'failed' };

      const form = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirect,
        code_verifier: data,
        client_id: clientId,
        client_secret: clientSecret,
      });
      const token = await ask(`${API}/oauth2/token`, { method: 'POST', headers, body: form, signal });
      if (token === 'noAnswer') return { refused: token };
      // Visible ASCII: anything else would throw as a header and read as no answer.
      const access = token === 'failed' ? undefined : token.access_token;
      if (typeof access !== 'string' || !/^[\x21-\x7e]+$/.test(access)) return failed('token');

      const me = await ask(`${API}/users/@me`, { headers: { ...headers, authorization: `Bearer ${access}` }, signal });
      if (me === 'noAnswer') return { refused: me };
      // A JSON number has lost digits by now.
      const id = me === 'failed' ? undefined : me.id;
      return typeof id === 'string' && /^\d{1,20}$/.test(id) ? { subject: id } : failed('me');
    },
  };
}
