/**
 * A real play on a take's posts, for the takes to land again (docs/plans/2026-12-21-effects-deck-plan.md, Task 11: "A real play is landed again with
 * its own caster, config, seed and id"): where the world holds one, a take lands it with `deck.replay` in the place of its own first play on that
 * post. The sample world holds none on these takes' posts.
 */

/**
 * The plays of `card` on the posts `keys` name, in the world's order, each with the `key` of its post. `ids` maps a key (a snapshot Act id, or one
 * `writePost` registered) to the backend's Act id, which is what a play of `__kbDeck.plays` names its post by.
 * @param {readonly { id: string, card: string, post: string, config: Record<string, any>, drawn: string | null }[]} plays
 * @param {string} card @param {Readonly<Record<string, string>>} ids @param {readonly string[]} keys
 */
export function pickRealPlays(plays, card, ids, keys) {
  const keyOf = new Map(keys.filter((key) => ids[key] !== undefined).map((key) => [ids[key], key]));
  return plays.filter((p) => p.card === card && keyOf.has(p.post)).map((p) => ({ ...p, key: /** @type {string} */ (keyOf.get(p.post)) }));
}

/** `pickRealPlays` on the stage's own world. @param {any} deck @param {string} card @param {readonly string[]} keys */
export async function realPlays(deck, card, keys) {
  const world = await deck.cam.evaluate(`({ plays: window.__kbDeck.plays, ids: { ...window.__kbDeck.ids.acts, ...window.__deckWritten } })`);
  return pickRealPlays(world.plays, card, world.ids, keys);
}
