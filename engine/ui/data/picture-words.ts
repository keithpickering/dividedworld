/** `pictureWords` over a client: the SQL function `picture_words` looks at the first 200 addresses of a call, and refuses a caller who is signed out, so none is made for one. */
import type { KayfaApi, PictureDescription } from './api.ts';

const MOST = 200;

const described = (v: unknown): v is PictureDescription => typeof v === 'object' && v !== null
  && ['address', 'description', 'motion', 'words'].every((k) => typeof (v as Record<string, unknown>)[k] === 'string');

export function pictureWordsThrough(signedIn: () => Promise<boolean>, call: (addresses: readonly string[]) => Promise<unknown>): KayfaApi['pictureWords'] {
  return async (addresses) => {
    if (!(await signedIn())) return [];
    const out: PictureDescription[] = [];
    for (let i = 0; i < addresses.length; i += MOST) {
      const rows = await call(addresses.slice(i, i + MOST));
      if (Array.isArray(rows)) out.push(...rows.filter(described));
    }
    return out;
  };
}
