/**
 * Opens an address a player posted (design §3), so a stranger chooses where the server connects. Only https on its usual
 * port to a public name, with each redirect judged the same way, within OPEN's time and size, and only a picture is kept.
 *
 * What it cannot see: fetch resolves the name itself, so a public name that resolves to a private address, or whose
 * answer changes after any check, gets through here. What is left is that https needs a valid certificate for the name,
 * and that nothing but a picture is read.
 */
export type Why = 'address' | 'redirects' | 'gone' | 'refused' | 'size' | 'time' | 'kind' | 'network';

export type Opened =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'; readonly hash: string }
  | { readonly ok: false; readonly why: Why; readonly again: boolean };

export const OPEN = { bytes: 8_388_608, ms: 15_000, redirects: 3 } as const;

/** Names that lead inside a network: the design's list, and more that no public name ends in. */
const PRIVATE = ['localhost', 'local', 'internal', 'lan', 'home.arpa', 'localdomain', 'svc', 'intranet', 'home', 'corp'];
const HEADERS = { accept: 'image/jpeg,image/png,image/gif,image/webp', 'user-agent': 'KayfaBB picture reader' };
const KINDS = [
  ['image/jpeg', /^\xff\xd8\xff/],
  ['image/png', /^\x89PNG\r\n\x1a\n/],
  ['image/gif', /^GIF8[79]a/],
  ['image/webp', /^RIFF[\s\S]{4}WEBP/],
] as const;

const no = (why: Why): Opened => ({ ok: false, why, again: why === 'time' || why === 'network' });

/**
 * The address as a URL, or null where it may not be opened. The parser has already lowercased the name and written any
 * form of an IPv4 address as four numbers, so those are what is judged. An IPv6 address has no dot.
 */
function allowed(address: string, base?: URL): URL | null {
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return null;
  const host = url.hostname.replace(/\.$/, '');
  const labels = host.split('.');
  // An empty label is a second final dot or a doubled one, which would hide a name from the checks below.
  if (labels.length < 2 || labels.includes('') || /^\d+(\.\d+){3}$/.test(host)) return null;
  return PRIVATE.some((name) => host === name || host.endsWith(`.${name}`)) ? null : url;
}

type Bytes = Uint8Array<ArrayBuffer>;

async function picture(bytes: Bytes): Promise<Opened> {
  const head = String.fromCharCode(...bytes.subarray(0, 12));
  const type = KINDS.find(([, start]) => start.test(head))?.[0];
  if (type === undefined) return no('kind');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return { ok: true, bytes, type, hash: Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') };
}

/** The final answer's bytes, counted as they arrive whatever the headers claim. `check` throws once it is late. */
async function read(response: Response, signal: AbortSignal, check: () => void): Promise<Bytes | Opened> {
  if (response.status === 404 || response.status === 410) return no('gone');
  if (response.status === 401 || response.status === 403 || response.status === 451) return no('refused');
  if (!response.ok) return no('network');
  if (Number(response.headers.get('content-length')) > OPEN.bytes) return no('size');
  // One buffer of the limit's size, so that many tiny chunks pile up nothing. Memory is only used as it is written.
  const held = new Uint8Array(OPEN.bytes);
  let size = 0;
  const reader = response.body?.getReader();
  // Not awaited: the far end's cancel may hang or fail. openPicture aborts once it has any answer.
  signal.addEventListener('abort', () => reader?.cancel().catch(() => {}));
  while (reader) {
    const { done, value } = await reader.read();
    check();
    if (done) break;
    if (size + value.length > OPEN.bytes) return no('size');
    held.set(value, size);
    size += value.length;
  }
  return held.slice(0, size);
}

/** The address, or where its redirects lead. */
async function follow(address: string, get: typeof fetch, signal: AbortSignal, check: () => void): Promise<Bytes | Opened> {
  let url = allowed(address);
  for (let hop = 0; url !== null; hop++) {
    const response = await get(url.href, { method: 'GET', redirect: 'manual', signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: HEADERS });
    check();
    if (![301, 302, 303, 307, 308].includes(response.status)) return read(response, signal, check);
    const location = response.headers.get('location');
    if (location === null) return no('gone');
    if (hop === OPEN.redirects) return no('redirects');
    url = allowed(location, url);
  }
  return no('address');
}

export async function openPicture(address: string, deps: { readonly fetch: typeof fetch; readonly now?: () => number }): Promise<Opened> {
  const now = deps.now ?? Date.now;
  const deadline = now() + OPEN.ms;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), OPEN.ms);
  // A fetch or a body may ignore the signal, so the whole of the work is raced against it: once, since each race would hold on to what its step gave.
  const late = new Promise<Opened>((resolve) => stop.signal.addEventListener('abort', () => resolve(no('time'))));
  const check = () => {
    // The timer waits its turn behind a body that never lets go of the thread, so the clock is read too.
    if (now() >= deadline) stop.abort();
    stop.signal.throwIfAborted();
  };
  try {
    const work = follow(address, deps.fetch, stop.signal, check).catch(() => no(now() >= deadline ? 'time' : 'network'));
    const got = await Promise.race([late, work]);
    return got instanceof Uint8Array ? await picture(got) : got;
  } finally {
    clearTimeout(timer);
    // Closes whatever is still open: a redirect's body, a refused one, a connection given up on.
    stop.abort();
  }
}
