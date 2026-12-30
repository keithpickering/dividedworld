/**
 * Who passed over a post, as a screen holds it, and the eye drawn for one post (SeenMark.tsx). A `seen` is an Act, and Acts are only ever added, so what a page
 * read and what is heard live are kept together and nothing is taken out: a read under a veil lists none, and `SeenEye` is what draws none then.
 */
import { authorVeiled, useAt, usePlays, type Plays } from '../cards/plays.ts';
import { useKayfa } from '../context.tsx';
import type { Act, Id, Seen } from '../data/api.ts';
import type { PostbitPerson } from '../postbit/Postbit.tsx';
import { SeenMark } from './SeenMark.tsx';

/** A live `seen` Act as a page's own row of it; null for one that names no post or no persona. */
export const seenOf = (a: Act): Seen | null => (a.targetActId === null || a.character === null ? null : { act: a.id, post: a.targetActId, by: a.character, at: a.createdAt });

/** The rows held with more added, oldest first and one for each Act: the held list itself where there is nothing new, so what draws from it is not drawn again. */
export function mergeSeen(held: readonly Seen[], more: readonly Seen[]): readonly Seen[] {
  const have = new Set(held.map((r) => r.act));
  const added = more.filter((r) => !have.has(r.act));
  if (added.length === 0) return held;
  return [...held, ...added].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.act < b.act ? -1 : 1));
}

/**
 * The eye of one post: none where nobody passed, while a veil hides the post's author, or while who it is drawn under is not known. `person` is the postbit the
 * post is drawn under, the stand-in's under a veil (a rewind's too, thread/byline.ts); the plays say a veil stands from the moment its play is heard, before the
 * page is read again, and `useAt` draws the post again as the veil's time passes. A persona not yet read is not named until it is.
 */
export function SeenEye({ plays, post, rows, person, nameOf }: {
  readonly plays: Plays; readonly post: Id; readonly rows: readonly Seen[] | undefined;
  readonly person: PostbitPerson['character'] | undefined; readonly nameOf: (persona: Id) => string | undefined;
}) {
  const { api, instance } = useKayfa();
  const here = usePlays(plays, post).plays;
  useAt(here.flatMap((p) => (p.ends === undefined ? [] : [Date.parse(p.ends)])));
  if (rows === undefined || person === undefined || person.office === 'anonymous' || authorVeiled(here, instance.cards, api.now())) return null;
  return <SeenMark names={rows.flatMap((r) => nameOf(r.by) ?? [])} />;
}
