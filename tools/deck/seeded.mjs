/**
 * Seeded takes: the deck's pages are filmed and photographed with every source of chance replaced by one stream, so a take is the same
 * take each time it is shot.
 *
 * `seededScript(seed)` is the SOURCE of a script (the camera's `init` hands it to the page before the page's own scripts). Run in a
 * global scope with `Math` and `crypto`, it replaces `Math.random`, `crypto.getRandomValues` and `crypto.randomUUID` on that scope's own
 * objects, all three drawing from ONE stream: mulberry32, seeded by the 32-bit FNV-1a hash of the seed. The seed is hashed over its
 * UTF-8 bytes (so the same text seeds the same stream whatever the platform's string encoding), here, in Node; the script carries the
 * resulting number, never the seed's text, so no seed can break out of the script's source.
 *
 *  - Math.random: the next 32-bit word / 2^32, so in [0, 1).
 *  - getRandomValues(a): fills every byte of the typed array's own view (any integer kind, Int32 and its negatives included), drawing
 *    32-bit words and writing each little-endian; returns `a`.
 *  - randomUUID(): 16 bytes of the stream with the version (4) and variant (10xx) bits set.
 */

/** The 32-bit FNV-1a hash of `text`'s UTF-8 bytes. */
export function fnv1a32(text) {
  let h = 0x811c9dc5;
  for (const byte of Buffer.from(text, 'utf8')) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h;
}

/** The runtime of the script. It runs in the page, so it is source text: no imports, nothing from this file's scope. */
function install(state) {
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  const bytes = (n) => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i += 4) { const w = next(); for (let j = 0; j < 4 && i + j < n; j++) out[i + j] = (w >>> (8 * j)) & 255; }
    return out;
  };
  Math.random = () => next() / 4294967296;
  crypto.getRandomValues = (a) => {
    const view = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    view.set(bytes(view.length));
    return a;
  };
  crypto.randomUUID = () => {
    const b = bytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
}

/** @param {string} seed */
export function seededScript(seed) {
  return `(${install.toString()})(${JSON.stringify(fnv1a32(String(seed)))});`;
}
