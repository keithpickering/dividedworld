/**
 * The accounts it is settled for whether the welcome is shown, kept for the app's life (by its api) and not a component's: a move into the
 * glass swaps the shell, and boot's preferences, read before the welcome was seen, must not send the account that has just left it back.
 */
const decisions = new WeakMap<object, Set<string>>();

export function decidedFor(api: object): Set<string> {
  const known = decisions.get(api) ?? new Set<string>();
  decisions.set(api, known);
  return known;
}
