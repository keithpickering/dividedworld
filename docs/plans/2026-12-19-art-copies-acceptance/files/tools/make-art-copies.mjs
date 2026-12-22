/**
 * The smaller copies of every raster art (docs/plans/2026-12-19-art-copies-plan.md, Task 1). A stub: it makes nothing yet.
 */

/**
 * Writes art-324.webp and art-648.webp beside every raster art (art.webp) under `root`'s instances
 * (ui/cards/<key>/, ui/packs/<key>/, ui/card-back/), and each instance's ui/art-copies.json.
 * Resolves to the repository-relative paths it wrote, sorted.
 * @param {string} _root
 * @returns {Promise<{ readonly written: readonly string[] }>}
 */
export async function makeArtCopies(_root) {
  throw new Error('makeArtCopies: not built yet');
}
