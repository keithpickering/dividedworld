/**
 * The deck's world (docs/plans/2026-12-21-effects-deck-plan.md, Task 7; docs/plans/2026-12-21-effects-deck-design.md, section 2): the threads of a
 * snapshot (tools/deck/snapshot.ts) seeded on the in-memory backend, so the deck's stage draws them as a reader sees them, and the film's five
 * seats beside them, so a take can be played as any of the cast (`DECK_CAST`: the hype stage's `FILM_CAST`, its `tweener` the Front Door's Reply Guy).
 *
 * Four groups of people, and none shares a player with another:
 *  - the seats: one player for each `DECK_CAST` key, holding that one character, who may play cards as it does;
 *  - the five real characters of the owner's instance (`PICTURES` names them), each with a player of its own, so a take that sits as one (`authors`) shows
 *    Edit on no other's post and lists no other in the mask picker: nothing on film says who holds a character (#2447);
 *  - `others`: one stand-in player who holds every other character of the snapshot (all of the sample's, who are invented), so a seat is never the author
 *    of a post it reads. A take may sit as this player too, with one of its characters in the HUD, so it and the five have been welcomed as the seats have;
 *  - the reader the stage is opened as, who holds nothing (the caller signs them in).
 * A snapshot character is made with no reveal and no turn, so a reader's view of it shows no class: the snapshot was read by a reader, who could not
 * see one, and a class is private (CLAUDE.md, "A response never proves a private fact"). The snapshot's own class Acts (an unmask) are therefore not seeded;
 * only the words are. A page's `under` replies, a spin's opening and a post's quoted target are not seeded either (the deck's takes write their own where a segment
 * needs one). The snapshot's plays are kept as data and none is landed: a take lands each live, so its landing draws and its sting sounds. A take replays one under its
 * own id (tools/deck/stage.mjs's `replay`), since a card's drawing is rolled from it, so a snapshot's play ids must not be in the fake's own sequence
 * (`00000000-0000-4000-8000-<counter>`), which this world's Acts have already taken from.
 *
 * What the snapshot cannot hold is put in as it is seeded (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 1): a character's pictures, by name
 * (./pictures.ts); the bundled Wiggler sheet's address in place of its file's name, which is all a file written by plain Node can say; and the seeded
 * post's id in a `[quote=…]` that names a post of the snapshot. The posts are seeded in order of time, so that a quoted post is there before the post
 * that quotes it, whichever thread is listed first. Last comes a thread the film never opens, holding an earlier post of each character: the backend
 * takes a character's first post as its debut and draws a plate for it (`entrancesOf`, engine/ui/data/fake.ts), and no character here is new.
 */
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import type { Character, StaffProfile } from '../../../../engine/ui/data/api.ts';
import type { DeckSnapshot } from '../../../../tools/deck/snapshot.ts';
import type { FrontDoorCharacter } from '../../../../engine/ui/types.ts';
import { frontDoor } from '../front-door.ts';
import sheet from '../front-door/wiggler-sheet.gif?url';
import { FILM_CAST } from '../hype/stage-world.ts';
import { PICTURES } from './pictures.ts';

const HOUR = 3_600_000;
/** The Aura each player a take can sit as starts with, in hundredths: a HUD on film shows some, and it is what stage.mjs's `play` gives a caster. */
const AURA = 500;

/**
 * The deck's seats: the film's cast, but its `tweener` is Reply Guy as the Front Door has him (#2486). The hype and commentary films find him by his old
 * name, D-Guy, so `FILM_CAST` keeps it; the key stays `tweener`, which the run sheet and the takes sit as.
 */
export const DECK_CAST: readonly FrontDoorCharacter[] = Object.freeze(FILM_CAST.map((c) =>
  (c.key === 'tweener' ? Object.freeze({ ...frontDoor.cast.find((f) => f.key === 'replyguy')!, key: c.key }) : c)));

/** One play of the snapshot, kept as data: the post it was on, who cast it, and everything a take needs to land it again alike. */
export interface DeckPlay {
  readonly id: string;
  readonly post: string;
  readonly caster: string;
  readonly card: string;
  readonly config: Readonly<Record<string, unknown>>;
  /** The play's own seed where it kept one (a card's drawing derives from it and the id), else null. */
  readonly seed: unknown;
  /** The key the server drew for the play where its card draws one (Feelin' Fab's finish), else null. */
  readonly drawn: string | null;
  /** The caster's message with the play, as the play kept it (empty where it had none). */
  readonly message: string;
}

/** What seeding made, for the stage and the takes. Every id is the fake's own. */
export interface DeckWorld {
  /** The snapshot's threads, in its order, as seeded. */
  readonly threads: readonly string[];
  /** Each `DECK_CAST` key's player and character. */
  readonly seats: Readonly<Record<string, { readonly account: string; readonly character: string }>>;
  /** The account that holds every snapshot character but the five real ones, who have their own (`authors`). */
  readonly others: string;
  /** Each snapshot character that is no staff, by its name: the account that holds it (its own for one of the five real ones, else `others`) and the character, for a take that sits as it. */
  readonly authors: Readonly<Record<string, { readonly account: string; readonly character: string }>>;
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
  DECK_CAST.forEach((c, i) => {
    const account = fake.seed.account(`deck-seat-${c.key}`, { seasoned: true });
    const character = fake.seed.character(account, c.name, c.revealed?.class ?? HIDDEN_CLASS, { at: now - (29 * 24 - i) * HOUR });
    fake.seed.avatar(character, { square: c.avatarSquare, portrait: c.avatarPortrait });
    fake.seed.wallet(account, AURA);
    seats[c.key] = { account, character };
  });

  /** A player a take can sit as an author of: welcomed, with some Aura. */
  const player = (name: string) => {
    const account = fake.seed.account(name, { seasoned: true });
    fake.seed.wallet(account, AURA);
    return account;
  };
  const others = player('deck-others');
  /** Each character of the snapshot that is no staff, by the fake's id, and the account that holds it. */
  const holders: Record<string, string> = {};
  const characters: Record<string, string> = {};
  const acts: Record<string, string> = {};
  const plays: DeckPlay[] = [];

  /* Everyone the snapshot names, by its id: a profile's character, else a page's person (a caster who wrote nothing is only in `people`). */
  const known = new Map<string, Character>();
  const staffProfiles = new Map<string, StaffProfile | null>();
  for (const t of snapshot.threads) {
    for (const page of t.pages) for (const p of page.people) if (!known.has(p.character.id)) known.set(p.character.id, p.character);
    for (const [id, profile] of Object.entries(t.profiles)) if (profile !== null) known.set(id, profile.character);
    for (const [key, profile] of Object.entries(t.staff)) if (!staffProfiles.has(key) || staffProfiles.get(key) === null) staffProfiles.set(key, profile);
  }

  /**
   * The fake's character for a snapshot id. A staff character (its `staff` key set) is seeded once as staff, with its office, title and signature from the snapshot
   * (a Mod Bot, `mod`, where the office is none the fake knows) and its staff profile: it has no player. Any other has the hidden class, and is held by `others`, or by a player of its own where it is one of the five real characters.
   * An id the snapshot names nowhere stays itself.
   */
  const resolve = (snapId: string, fallbackName = 'Unknown poster'): string => {
    const have = characters[snapId];
    if (have !== undefined) return have;
    const c = known.get(snapId);
    const at = (c !== undefined ? Date.parse(c.joined) : NaN) || first - 24 * HOUR;
    let id: string;
    if (c?.staff !== undefined) {
      const office = c.office === 'boss' || c.office === 'mod' || c.office === 'member' || c.office === 'benched' ? c.office : 'mod';
      id = fake.seed.staff(c.staff, c.name, office, { title: c.title, signature: c.signature, at });
      const sp = staffProfiles.get(c.staff);
      if (sp) fake.seed.staffProfile(c.staff, { interests: sp.interests, mood: sp.mood, signature: sp.signature, at: Date.parse(sp.at) || at });
    } else {
      const name = c?.name ?? fallbackName;
      const pictures = Object.hasOwn(PICTURES, name) ? PICTURES[name]! : null;
      const account = pictures === null ? others : player(`deck-author-${name.toLowerCase().replaceAll(' ', '-')}`);
      id = fake.seed.character(account, name, HIDDEN_CLASS, { at });
      holders[id] = account;
      if (pictures !== null) fake.seed.avatar(id, pictures);
    }
    characters[snapId] = id;
    return id;
  };
  const isStaff = (snapId: string) => known.get(snapId)?.staff !== undefined;

  const words = (act: { readonly currentPayload: unknown }) => (act.currentPayload as { body: string }).body
    .replace(/\[quote=([^\]]+)\]/g, (whole, id: string) => (Object.hasOwn(acts, id) ? `[quote=${acts[id]}]` : whole))
    .replaceAll('[img]wiggler-sheet.gif[/img]', `[img]${sheet}[/img]`);

  /* Each thread's posts in its own order, and the threads taken from as their next post's time comes (the first listed, where two are alike). */
  const queues = snapshot.threads.filter((t, i) => snapshot.threads.findIndex((o) => o.id === t.id) === i).map((t) => ({
    title: t.thread.title,
    posts: t.pages.flatMap((p) => p.acts).filter((a) => a.kind === 'post' && a.character !== null).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)),
    next: 0,
    opened: '',
  })).filter((q) => q.posts.length > 0);
  const nextAt = (q: (typeof queues)[number]) => Date.parse(q.posts[q.next]!.createdAt);
  for (;;) {
    let q: (typeof queues)[number] | undefined;
    for (const other of queues) if (other.next < other.posts.length && (q === undefined || nextAt(other) < nextAt(q))) q = other;
    if (q === undefined) break;
    const a = q.posts[q.next++]!;
    const at = Date.parse(a.createdAt);
    const who = resolve(a.character!);
    if (q.opened === '') {
      const opened = fake.seed.thread('general', who, q.title, words(a), { at });
      q.opened = opened.thread;
      acts[a.id] = opened.act;
    } else acts[a.id] = isStaff(a.character!) ? fake.seed.staffPost(who, q.opened, words(a), { at }) : fake.seed.post(q.opened, who, words(a), { at });
  }
  const threads = queues.map((q) => q.opened);

  /* The plays are kept with the fake's own ids for the post and the caster where the snapshot's names are known, and the snapshot's own where they are not. */
  const seen = new Set<string>();
  for (const t of snapshot.threads) {
    for (const page of t.pages) {
      for (const p of page.plays) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        const payload = p.currentPayload as { card: string; config?: Record<string, unknown>; seed?: unknown; drawn?: string; message?: string };
        const config = payload.config ?? {};
        plays.push({
          id: p.id,
          post: acts[p.targetActId ?? ''] ?? p.targetActId ?? '',
          caster: p.character !== null && known.has(p.character) ? resolve(p.character) : p.character ?? '',
          card: payload.card,
          config,
          seed: payload.seed ?? config['seed'] ?? null,
          drawn: payload.drawn ?? null,
          message: typeof payload.message === 'string' ? payload.message : '',
        });
      }
    }
  }
  /* After the plays, so a character who only cast one is here too, and no id above moves. */
  const authors: Record<string, { account: string; character: string }> = {};
  for (const [snapId, c] of known) {
    if (c.staff !== undefined) continue;
    const character = resolve(snapId);
    authors[c.name] = { account: holders[character]!, character };
  }

  /* The earlier posts, after everything whose ids a take may be pinned to: dated before every post of the snapshot. */
  const writers = Object.entries(characters).filter(([snapId]) => !isStaff(snapId)).map(([, id]) => id);
  let earlier = '';
  const at = first - HOUR;
  for (const character of writers) {
    if (earlier === '') earlier = fake.seed.thread('general', character, 'Before the film', 'Hi.', { at }).thread;
    else fake.seed.post(earlier, character, 'Hi.', { at });
  }

  return { threads, seats, others, authors, plays, ids: { characters, acts } };
}
