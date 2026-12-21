/**
 * The deck's world (docs/plans/2026-12-21-effects-deck-plan.md, Task 7; docs/plans/2026-12-21-effects-deck-design.md, section 2): the threads of a
 * snapshot (tools/deck/snapshot.ts) seeded on the in-memory backend, so the deck's stage draws them as a reader sees them, and the film's five
 * seats beside them, so a take can be played as any of the cast (`FILM_CAST`, the hype stage's).
 *
 * Three groups of people, and none shares a player with another:
 *  - the seats: one player for each `FILM_CAST` key, holding that one character, who may play cards as it does;
 *  - `others`: one stand-in player who holds every character of the snapshot, so a seat is never the author of a post it reads;
 *  - the reader the stage is opened as, who holds nothing (the caller signs them in).
 * A snapshot character is made with no reveal and no turn, so a reader's view of it shows no class: the snapshot was read by a reader, who could not
 * see one, and a class is private (CLAUDE.md, "A response never proves a private fact"). The snapshot's own class Acts (an unmask) are therefore not seeded;
 * only the words are. The snapshot's plays are kept as data and none is landed: a take lands each live, so its landing draws and its sting sounds.
 */
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import type { DeckSnapshot } from '../../../../tools/deck/snapshot.ts';
import { FILM_CAST } from '../hype/stage-world.ts';

const HOUR = 3_600_000;

/** One play of the snapshot, kept as data: the post it was on, who cast it, and everything a take needs to land it again alike. */
export interface DeckPlay {
  readonly id: string;
  readonly post: string;
  readonly caster: string;
  readonly card: string;
  readonly config: Readonly<Record<string, unknown>>;
  /** The play's own seed where it kept one (a card's drawing derives from it and the id), else null. */
  readonly seed: unknown;
}

/** What seeding made, for the stage and the takes. Every id is the fake's own. */
export interface DeckWorld {
  /** The snapshot's threads, in its order, as seeded. */
  readonly threads: readonly string[];
  /** Each `FILM_CAST` key's player and character. */
  readonly seats: Readonly<Record<string, { readonly account: string; readonly character: string }>>;
  /** The account that holds every snapshot character. */
  readonly others: string;
  /** The snapshot's plays, none of them landed. */
  readonly plays: readonly DeckPlay[];
  /** The snapshot's own ids to the fake's: a character, a post's Act and a play, for a take that names what the snapshot named. */
  readonly ids: { readonly characters: Readonly<Record<string, string>>; readonly acts: Readonly<Record<string, string>> };
}

/** A class the snapshot's characters are made with: it is never revealed, so no reader's view shows it. */
const HIDDEN_CLASS = 'jabroni';

export function seedDeck(fake: Fake, snapshot: DeckSnapshot): DeckWorld {
  /* The backend's clock is brought to the page's, so what a take does is dated now (as the hype stage's is). */
  const now = Date.now();
  fake.clock.advance(now - fake.clock.now());
  const times = snapshot.threads.flatMap((t) => t.pages.flatMap((p) => p.acts.map((a) => Date.parse(a.createdAt))));
  const first = times.length > 0 ? Math.min(...times) : now;
  fake.seed.season({ number: 1, startsAt: new Date(Math.min(first, now) - 30 * 24 * HOUR).toISOString() });

  const seats: Record<string, { account: string; character: string }> = {};
  FILM_CAST.forEach((c, i) => {
    const account = fake.seed.account(`deck-seat-${c.key}`, { seasoned: true });
    const character = fake.seed.character(account, c.name, c.revealed?.class ?? HIDDEN_CLASS, { at: now - (29 * 24 - i) * HOUR });
    fake.seed.avatar(character, { square: c.avatarSquare, portrait: c.avatarPortrait });
    seats[c.key] = { account, character };
  });

  const others = fake.seed.account('deck-others', { seasoned: true });
  const characters: Record<string, string> = {};
  const acts: Record<string, string> = {};
  const threads: string[] = [];
  const plays: DeckPlay[] = [];
  const made = (snapId: string, name: string, at: number): string => {
    const have = characters[snapId];
    if (have !== undefined) return have;
    const id = fake.seed.character(others, name, HIDDEN_CLASS, { at });
    characters[snapId] = id;
    return id;
  };

  for (const t of snapshot.threads) {
    const posts = t.pages.flatMap((p) => p.acts).filter((a) => a.kind === 'post' && a.character !== null).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    const nameOf = (c: string) => t.profiles[c]?.character.name ?? 'Unknown poster';
    const joinedOf = (c: string) => Date.parse(t.profiles[c]?.character.joined ?? '') || Date.parse(t.thread.createdAt) - 24 * HOUR;
    const [head, ...rest] = posts;
    if (head === undefined) continue;
    const opened = fake.seed.thread('general', made(head.character!, nameOf(head.character!), joinedOf(head.character!)), t.thread.title, (head.currentPayload as { body: string }).body, { at: Date.parse(head.createdAt) });
    threads.push(opened.thread);
    acts[head.id] = opened.act;
    for (const a of rest) {
      acts[a.id] = fake.seed.post(opened.thread, made(a.character!, nameOf(a.character!), joinedOf(a.character!)), (a.currentPayload as { body: string }).body, { at: Date.parse(a.createdAt) });
    }
  }

  /* The plays are kept with the fake's own ids for the post and the caster where the snapshot's names are known, and the snapshot's own where they are not. */
  const seen = new Set<string>();
  for (const t of snapshot.threads) {
    for (const page of t.pages) {
      for (const p of page.plays) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        const payload = p.currentPayload as { card: string; config?: Record<string, unknown>; seed?: unknown };
        const config = payload.config ?? {};
        plays.push({
          id: p.id,
          post: acts[p.targetActId ?? ''] ?? p.targetActId ?? '',
          caster: characters[p.character ?? ''] ?? p.character ?? '',
          card: payload.card,
          config,
          seed: payload.seed ?? config['seed'] ?? null,
        });
      }
    }
  }
  return { threads, seats, others, plays, ids: { characters, acts } };
}
