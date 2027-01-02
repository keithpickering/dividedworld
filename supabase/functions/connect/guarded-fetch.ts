/**
 * The fetch for a server a player chose (design §3): https on its usual port, to a name all of whose addresses are
 * public, no redirect, and within BOUNDS' time and size, the body read whole so that a caller can hang on neither.
 *
 * What it cannot see: fetch resolves the name itself, so an answer that changes between the lookup and the call gets
 * through. What is left is that https needs a valid certificate for the name.
 */
import { publicUrl } from '../_shared/public-url.ts';

export const BOUNDS = { bytes: 524_288, ms: 5_000 } as const;
export const DOH = 'https://cloudflare-dns.com/dns-query';

/** Whether a DNS answer's Status is an answer: 0, or 3, which says there is no such name. Any other is a lookup that failed. */
export const answered = (status: unknown): boolean => status === 0 || status === 3;

type Input = Parameters<typeof globalThis.fetch>[0];

/** IPv4 ranges that are not the public internet, each as its first address and the bits that fix it. */
const BARRED = (
  [
    [0, 0, 0, 8], [10, 0, 0, 8], [100, 64, 0, 10], [127, 0, 0, 8], [169, 254, 0, 16], [172, 16, 0, 12], [192, 0, 0, 24],
    [192, 168, 0, 16], [198, 18, 0, 15], [224, 0, 0, 4], [240, 0, 0, 4],
  ] as const
).map(([a, b, c, bits]) => [((a << 24) | (b << 16) | (c << 8)) >>> 0, 32 - bits] as const);

const BYTE = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${BYTE}\\.${BYTE}\\.${BYTE}\\.${BYTE}$`);
const GROUP = /^[0-9a-f]{1,4}$/i;

/** An IPv6 address's first two groups, or null for what does not parse. One ending in dotted IPv4 is not taken. */
function ipv6(address: string): [number, number] | null {
  const halves = address.split('::');
  const [head = [], tail = []] = halves.map((half) => (half === '' ? [] : half.split(':')));
  const count = head.length + tail.length;
  const whole = halves.length === 1 ? count === 8 : halves.length === 2 && count < 8;
  if (!whole || ![...head, ...tail].every((group) => GROUP.test(group))) return null;
  return [parseInt(head[0] ?? '0', 16), parseInt(head[1] ?? '0', 16)];
}

function isPublic(address: string): boolean {
  const four = IPV4.exec(address);
  if (four) {
    const n = four.slice(1).reduce((sum, byte) => sum * 256 + Number(byte), 0);
    return !BARRED.some(([first, rest]) => n >>> rest === first >>> rest);
  }
  // Public IPv6 is 2000::/3, less Teredo (2001::/32) and 6to4 (2002::/16), which carry an IPv4 address. That one rule
  // also bars ::, ::1, fc, fe and ff, an IPv4-mapped address and 64:ff9b.
  const six = ipv6(address);
  if (six === null) return false;
  const [first, second] = six;
  return first >= 0x2000 && first <= 0x3fff && first !== 0x2002 && !(first === 0x2001 && second === 0);
}

/** The whole body, counted as it arrives whatever the headers claim, as a new answer. */
async function whole(response: Response, signal: AbortSignal): Promise<Response> {
  const reader = response.body?.getReader();
  // Not awaited: the far end's cancel may hang or fail.
  const drop = () => void reader?.cancel().catch(() => {});
  const tooLong = () => {
    drop();
    return new TypeError('the answer is too long');
  };
  if (Number(response.headers.get('content-length')) > BOUNDS.bytes) throw tooLong();
  signal.addEventListener('abort', drop);
  // One buffer of the limit's size, so that many tiny chunks pile up nothing.
  const held = new Uint8Array(BOUNDS.bytes);
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > BOUNDS.bytes) throw tooLong();
    held.set(value, size);
    size += value.length;
  }
  const headers = new Headers(response.headers);
  // The bytes are decoded by now, so these two would describe something else.
  if (headers.has('content-encoding')) {
    headers.delete('content-encoding');
    headers.delete('content-length');
  }
  const { status, statusText } = response;
  return new Response([204, 205, 304].includes(status) ? null : held.slice(0, size), { status, statusText, headers });
}

/** `fetch` with no redirect and within BOUNDS, or `ms` in place of its time. `allow` is asked first, inside that time, and throws to refuse. */
export function bounded(
  fetch: typeof globalThis.fetch,
  { allow, ms = BOUNDS.ms }: { allow?: (input: Input) => Promise<void>; ms?: number } = {},
): typeof globalThis.fetch {
  return async (input, init) => {
    const stop = new AbortController();
    const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = caller ? AbortSignal.any([caller, stop.signal]) : stop.signal;
    signal.throwIfAborted();
    const timer = setTimeout(() => stop.abort(new DOMException('no answer in time', 'TimeoutError')), ms);
    // A fetch, a lookup or a body may ignore the signal, so the whole of the work is raced against it.
    const late = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    const work = async () => {
      await allow?.(input);
      signal.throwIfAborted();
      return whole(await fetch(input, { ...init, redirect: 'error', signal }), signal);
    };
    try {
      return await Promise.race([late, work()]);
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Its refusals never say the address: they may be logged. */
export function guardedFetch(options: {
  fetch: typeof globalThis.fetch;
  /** A name's addresses. */
  resolve: (host: string) => Promise<readonly string[]>;
}): typeof globalThis.fetch {
  const allow = async (input: Input) => {
    const url = publicUrl(input instanceof Request ? input.url : String(input));
    if (url === null) throw new TypeError('the address may not be opened');
    const addresses = await options.resolve(url.hostname).catch(() => []);
    if (addresses.length === 0 || !addresses.every(isPublic)) throw new TypeError('the name has no public address');
  };
  return bounded(options.fetch, { allow });
}

/** The real `resolve`: A and AAAA by DNS over HTTPS. Where either lookup fails there is no address, since the one missed may be private. */
export function dnsAddresses(fetch: typeof globalThis.fetch): (host: string) => Promise<readonly string[]> {
  const get = bounded(fetch);
  const lookup = async (host: string, type: 'A' | 'AAAA', code: number): Promise<string[]> => {
    const response = await get(`${DOH}?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: 'application/dns-json' } });
    const { Status, Answer = [] } = (await response.json()) as { Status?: unknown; Answer?: { type: unknown; data: unknown }[] };
    if (!response.ok || !answered(Status)) throw new TypeError('the lookup failed');
    const found = Answer.filter((record) => record.type === code).map((record) => record.data);
    if (!found.every((data) => typeof data === 'string')) throw new TypeError('the lookup failed');
    return found;
  };
  return (host) =>
    Promise.all([lookup(host, 'A', 1), lookup(host, 'AAAA', 28)]).then(
      ([a, aaaa]) => [...a, ...aaaa],
      () => [],
    );
}
