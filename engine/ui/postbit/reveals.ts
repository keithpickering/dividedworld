/**
 * What a character's postbit says of its class: the latest statement its player made public
 * (`class_reveals`), a bar reading "Heel", while that statement is current; the profile adds its date. An announced Turn
 * made after the reveal clears it, so the character has no entry until it reveals again; a Turn
 * from before the reveal, or at its exact moment (a Turn announced with its new class writes both
 * rows at one instant), changes nothing, and a Turn with no reveal says nothing about a class. A
 * silent Turn is never read: only `turns_announced` reaches here. An adoption out of the Pound
 * (`placements_public`) clears a reveal made before it in the same way: the class shown was the last
 * holder's to say, so there is no entry until whoever holds the character reveals. A placement at the
 * reveal's exact moment, or with no placements, changes nothing.
 */
import type { ClassReveal, Id, TurnAnnounced } from '../data/api.ts';

export interface Statement {
  readonly revealed: { readonly class: string; readonly at: string } | null;
}

/** One entry for each character whose latest reveal no announced Turn and no placement came after. */
export function reveals(revealed: readonly ClassReveal[], turns: readonly TurnAnnounced[], placements: readonly { readonly character: Id; readonly at: string }[] = []): Map<Id, Statement> {
  const latest = new Map<Id, ClassReveal>();
  for (const r of revealed) {
    const was = latest.get(r.character);
    if (!was || Date.parse(r.at) >= Date.parse(was.at)) latest.set(r.character, r);
  }
  const placed = new Map<Id, number>();
  for (const p of placements) placed.set(p.character, Math.max(Date.parse(p.at), placed.get(p.character) ?? -Infinity));
  const out = new Map<Id, Statement>();
  for (const [character, r] of latest) {
    if (turns.some((t) => t.character === character && Date.parse(t.at) > Date.parse(r.at))) continue;
    if ((placed.get(character) ?? -Infinity) > Date.parse(r.at)) continue;
    out.set(character, { revealed: { class: r.class, at: r.at } });
  }
  return out;
}
