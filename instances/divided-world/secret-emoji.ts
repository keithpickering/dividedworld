import type { SecretEmoji } from '../../engine/rules/types.ts';

/**
 * Divided World's secret emoji pool (docs/plans/2026-11-29-secret-emoji-design.md, section 2): each entry is the hash of a codeword
 * (`codewordHash`), the spoken name of its picture and the quadrant it scores in. The codewords are kept by the owner and are never
 * written in this repository; the pictures are filed beside the interface under their hashes (ui/secret-emoji/art/). The pool is
 * added to only by `npm run secret-emoji -- add ...` (tools/secret-emoji.mjs), one entry to a line, and tools/check-secret-emoji.mjs
 * holds it. It ships empty.
 */
export const secretEmoji: readonly SecretEmoji[] = [
];
