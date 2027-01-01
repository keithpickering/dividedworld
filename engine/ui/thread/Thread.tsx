/**
 * A thread: its Acts in pages of `postsPerPage`, live.
 *
 * A page is a range of seqs (pages.ts), and an address is `?page=N#post-M` and nothing else: no
 * character, the HUD's included, is ever in it. "Continue to page N" reads the next page and puts
 * it below, in place, and the address follows without scrolling. A permalink to a post opens the
 * page it is on, at it; a page opened with no post asked opens at its top, and a page the reader
 * moves to opens at its first post. Reading is remembered on the server: the highest seq that has
 * come into view, sent debounced and never lower than what was sent (and never lower on the server either).
 *
 * Live (the thread's channel): on the last page with the reader at the bottom a new Act slides in
 * (not under reduced motion). A post that lands there, the reader's own reply included, plays the
 * instance's stamp and is shown at the stamp's moment (use-stamp.ts). Otherwise the page never moves by itself: a bar above the HUD says
 * how many are waiting ("3 new posts", or "3 new posts on page 7" from an earlier page) and shows
 * them when clicked, or when the reader gets to the bottom. Tallies and edits update in place. One
 * polite live region says "New post by <name>" once per new post, and nothing about a reaction or
 * an edit. The bar's way out: click it, or read on.
 *
 * Back from the glass (engine/ui/glass/back.ts) reopens the thread at the post the reader was at,
 * with what it showed and knew of then (in history.state, never the address): the posts that came
 * while the reader was away wait behind the same bar, as live posts do, and the reader is not moved.
 * Everything shown is read again, so a post edited or splatted meanwhile shows as it is now. The
 * thread says what it knows of (`data-kb-known`) so the move into the glass can keep it.
 *
 * The head is the Main board's: the title with the pages beside it, then the table's Author and
 * Message column head over side-by-side posts.
 *
 * Cost: a page is one read of the Acts, one each of its characters, stats, standings, reveals,
 * turns, placements and tallies for the characters and Acts it holds, never one per post; a character that
 * first appears live costs the same, once. Tallies live in a keyed store, so a storm of them
 * re-renders the posts it lands on and not the page.
 */
import { createPortal } from 'react-dom';
import { Fragment, useContext, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactElement } from 'react';
import { lowerFirst } from '../copy-words.ts';
import { billPost, drawnOf } from '../cards/billing.ts';
import { CueProvider } from '../cards/Cue.tsx';
import type { CueMemory } from '../cards/cues.ts';
import { LensProvider } from '../cards/Lens.tsx';
import { takeInOrigin } from '../spin/Origin.tsx';
import { barMoves } from '../cards/discipline.ts';
import { createPlays, duelCards, effectCards, hydrate, keepingKeys, openingOf, readEffects, readRewinds, readSurface, rewindCards, rewoundOf, rereadSurfaces, TIMER_MOST, usePlays, useRewound } from '../cards/plays.ts';
import { landingsOf } from '../cards/landings.ts';
import { Composer, SystemBoardNote, type ComposerHandle } from '../composer/Composer.tsx';
import { useKayfa } from '../context.tsx';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';
import { isPost } from '../../rules/types.ts';
import type { Act, BoardName, Character, DemandProgress, EffectState, Id, MoveEnd, MoveNow, PageOrigin, Rewind, ThreadListener, ThreadPage, ThreadSummary, Seen, Visit } from '../data/api.ts';
import { pageList, useIsAdmin } from '../mini.tsx';
import { useBoot } from '../boot.tsx';
import { GlassHostCtx } from '../frame/glass-host.ts';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { FrontDoor } from '../front-door/FrontDoor.tsx';
import { RandomEvent } from '../events/RandomEvent.tsx';
import { usePlayer } from '../player.tsx';
import { landPage } from '../shine/landing.ts';
import { PresenceBox } from '../presence/PresenceBox.tsx';
import type { PostbitLayout, PostbitPerson } from '../postbit/Postbit.tsx';
import { reveals } from '../postbit/reveals.ts';
import { returnsOf, type Adoption, type HeardAct, type ReadBasis, type Returns } from './returns.ts';
import { Link, useLocation, useNavigate, useNavigation } from '../router.tsx';
import { returnOf, type ThreadReturn } from '../glass/back.ts';
import { emptyFeed, endsVeil, feedReducer, isVeilPlay, newer, nextVeilEnd, ordered, shownEnd, veilCards, VEIL_READ_GRACE_MS, waitingPosts, type Feed, type FeedAction } from './feed.ts';
import { ActIndex, actLoader, type Located } from './locate.tsx';
import { asksLastPost, pageEndsThread, pageOf, pageRange, seqOfHash, threadHref } from './pages.ts';
import { FollowControl } from './Follow.tsx';
import { ActArticle, BoardCardLine, quoteStopped, ThreadHead } from './Post.tsx';
import { SelectionQuote } from './SelectionQuote.tsx';
import { ThreadCtx, type ThreadContext, type Under, type Veiled } from './context.ts';
import { mergeSeen, seenOf } from './seen.tsx';
import { text } from './lines.tsx';
import { createMine } from '../reactions/mine.ts';
import { spunCount, spunLoader, type Spun } from '../spin/spun.ts';
import { createTallies } from './tallies.ts';
import { createPolls } from '../polls/store.ts';
import { useShowOpenThread } from './open.tsx';
import { postLandings } from './post-landing.ts';
import { useStamp } from './use-stamp.ts';
import './thread.css';
import { BoardButton } from '../button/BoardButton.tsx';
import { askAgain, type Asking, GAP_FILL_MS, GAP_RETRY_MAX_MS } from './ask-again.ts';

/** The casters of the cards in these rewinds' pictures: people the screen must know by name, though no page may hold their play. */
const picturedBy = (rewinds: readonly Rewind[]): (Id | null)[] => rewinds.flatMap((r) => r.picture?.layers.map((l) => l.act.character) ?? []);

/** How long a reader's position settles before it is sent. */
export const READ_DEBOUNCE_MS = 400;
export { GAP_FILL_MS, GAP_RETRY_MAX_MS };
/** The announcer keeps the last few lines; a screen reader hears what is added. */
const ANNOUNCED = 4;

/**
 * The thread screen draws its document (the forum-load plan, Task 13): the page the router loaded, whole on the first frame. Signed out, the
 * loader's marker is the front door.
 */
export function ThreadScreen({ thread, doc }: { readonly thread: Id; readonly doc: ScreenDoc<ThreadPage> }) {
  if (isSignedOutDoc(doc)) return <FrontDoor />;
  return <ThreadView key={thread} thread={thread} doc={doc} />;
}

/** The feed's first (or a new) page, from a document: the Acts it holds and whether they reach the thread's last. */
function loadedFrom(page: ThreadPage, perPage: number, back: ThreadReturn | null): FeedAction {
  const { start, end } = pageRange(page.page, perPage);
  const ends = pageEndsThread(page.acts.length, { start, end }, page.thread.lastSeq);
  return { type: 'loaded', summary: page.thread, firstPage: page.page, lastPage: page.page, acts: page.acts, tailLoaded: ends, through: ends ? page.thread.lastSeq : end, back, start, cut: page.cut.map((c) => c.seq) };
}

const keyOf = (l: { query: URLSearchParams; hash: string }) => `${l.query.toString() ? `?${l.query.toString()}` : ''}${l.hash ? `#${l.hash}` : ''}`;

function ThreadView({ thread, doc }: { readonly thread: Id; readonly doc: ThreadPage }) {
  const { api, settings, ui, instance } = useKayfa();
  const P = settings.postsPerPage;
  const player = usePlayer();
  /* The page is a landing place for glitter while a thread is on screen (docs/plans/2026-11-11-shake-design.md section 5); leaving sweeps it. */
  useEffect(() => landPage(), []);
  /* Only an admin's Lens offers "End this card": the page asks once, as Updates does. */
  const admin = useIsAdmin(api, player.session.signedIn);
  const navigate = useNavigate();
  const { track } = useNavigation();
  const loc = useLocation();
  const boot = useBoot();

  const feedRef = useRef<Feed>(emptyFeed);
  /* The thread's board, known from the document's summary before the feed holds it: what the page's board card is read on. */
  const boardOf = useRef<Id | null>(doc.thread.board);
  /* The preferences boot brought; a screen with no boot (a story, a sign-in on this page) reads them once, after it has landed. */
  const [layout, setLayout] = useState<PostbitLayout>(boot?.preferences.postbit ?? 'side');
  const [busy, setBusy] = useState(false);
  const [atBottom, setAtBottom] = useState(() => typeof IntersectionObserver === 'undefined');
  const [lines, setLines] = useState<readonly { readonly key: number; readonly text: string }[]>([]);
  const tallies = useMemo(() => createTallies(), []);
  /* The polls on the posts on screen, taken from each page read and from the poll, ballot and close events heard (polls/store.ts). */
  const polls = useMemo(() => createPolls(() => ++tickets.current), []);
  const mine = useMemo(() => createMine(), []);
  /* The cards that duel: a play of one is kept under both its characters (`homesOf`). */
  const duels = useMemo(() => duelCards(instance), [instance]);
  /* The card plays on the posts on screen (engine/ui/cards/plays.ts), and which cards the instance draws an effect for: only theirs have a state to read. */
  const plays = useMemo(() => createPlays(duels), [duels]);
  /*
   * The ORIGIN box's own store of plays (docs/plans/2026-11-14-origin-in-page-design.md, section 5): the box's plays are Acts of another thread, so they are not in `plays`, and the page's
   * saved states and releases for them are given to this store, here, so `ThreadPage` stays a plain mirror of the document. `origin` is the newest origin the pages read carried
   * (the ticket of the read that carried it is `originTicket`).
   */
  const originPlays = useMemo(() => createPlays(), []);
  /* The polls of a thread spun from a poll or a ballot: the origin's poll and its voters, in a store apart from the page's (the box is the origin thread's). */
  const originPolls = useMemo(() => createPolls(() => ++tickets.current), []);
  const originTicket = useRef(-1);
  /* A post's `now` at its first billing while this thread is open: a re-read or a catch-up judges spent at that time,
     so a clock never moves a mark (cards/billing.ts). */
  const billedAt = useRef(new Map<Id, number>());
  const [origin, setOrigin] = useState<PageOrigin | null>(() => doc.origin);
  /* The board cards written in this thread (they sit on no post; thread_page's `boardCards`, 0438), by id, from every page read; each is drawn as a line under the newest post before it. */
  const [boardCards, setBoardCards] = useState<ReadonlyMap<Id, Act>>(() => new Map(doc.boardCards.map((c) => [c.id, c])));
  const effects = useMemo(() => effectCards(ui), [ui]);
  const rewinding = useMemo(() => rewindCards(instance.cards), [instance.cards]);
  const effectList = useMemo(() => [...effects], [effects]);
  /* The cards whose plays veil a post's author or totals: a play of one arriving, or ending, means the page is read again (feed.ts). */
  const veils = useMemo(() => veilCards(instance.cards), [instance.cards]);
  /* The reader's own veiled posts on the pages shown, as the pages read carried them (`ThreadPage.veiled`); one that moved redraws the posts. */
  const veiledHeld = useRef(new Map<Id, Veiled>());
  const [veilTick, setVeilTick] = useState(0);
  /* Wakes the veil's timer when plays that end it are added. */
  const [veilClock, setVeilClock] = useState(0);
  /* Whether this is a thread of The System's board, where replies are spins and there is no reply box. */
  const [systemBoard, setSystemBoard] = useState<boolean | null>(() => (doc.board ? doc.board.isSystem : null));
  /* The boards could not be read, so which kind of board this is is unknown: neither the reply box nor the System's note is shown. */
  const [boardUnread, setBoardUnread] = useState(() => !doc.board);
  const composer = useRef<ComposerHandle>(null);

  /* The player, read by callbacks that must not change when it does. */
  const hud = useRef<Id | null>(null);
  hud.current = player.hudCharacter?.id ?? null;
  const own = useRef<ReadonlySet<Id>>(new Set());
  own.current = new Set(player.characters.map((c) => c.id));
  /* The player's characters carry their lockouts (`my_characters.lockouts`): a lockout of one of them sprung or ended here is read again, so the reply box and the play form follow it at once. */
  const refreshPlayer = useRef(player.refresh);
  refreshPlayer.current = player.refresh;
  const reactionLanded = useRef(player.reactionLanded);
  reactionLanded.current = player.reactionLanded;

  /* ------------------------------------------------------------------------ people ---- */
  const people = useRef(new Map<Id, PostbitPerson>());
  /* The adoptions heard live, by the adopted character (`adopted`): laid beside what every read says, so one asked before the placement was written does not put the old class back. */
  const heardPlaced = useRef(new Map<Id, string>());
  const placedLive = useCallback(() => [...heardPlaced.current].map(([character, at]) => ({ character, at })), []);
  const asked = useRef(new Map<Id, Promise<void>>());
  /*
   * The re-debut (returns.ts): what the last read of each person said and which adoptions it knew, and what has been heard live since of any character, held or not: its adoptions and its posts, spins,
   * reveals and announced Turns. A person's returns are computed from the two, so a read answered before a post was written does not take its band back, and they are laid on the person once it is held.
   */
  const readOf = useRef(new Map<Id, ReadBasis>());
  const heardAdoptions = useRef(new Map<Id, Map<Id, Adoption>>());
  const heardActs = useRef(new Map<Id, Map<Id, HeardAct>>());
  const returnsFor = useCallback((who: Id): Returns => {
    const read = readOf.current.get(who);
    return read ? returnsOf(read, [...heardAdoptions.current.get(who)?.values() ?? []], [...heardActs.current.get(who)?.values() ?? []]) : { returns: [], returning: false };
  }, []);
  /** Lays what is known of a held person's returns on them, and redraws where it moved. */
  const settleReturns = useCallback((who: Id) => {
    const held = people.current.get(who);
    if (!held || !readOf.current.has(who)) return;
    const next = returnsFor(who);
    if (JSON.stringify({ returns: held.returns, returning: held.returning }) === JSON.stringify(next)) return;
    people.current.set(who, { ...held, ...next });
    bump((n) => n + 1);
  }, [returnsFor]);
  /** An Act heard live, as it bears on its author's return: heard wherever `enter` hears an entrance. */
  const hearReturn = useCallback((a: Act) => {
    if (a.character === null || (a.kind !== 'post' && a.kind !== 'spin' && a.kind !== 'unmask' && a.kind !== 'announce')) return;
    const heardOf = heardActs.current.get(a.character) ?? new Map<Id, HeardAct>();
    heardActs.current.set(a.character, heardOf.set(a.id, { id: a.id, kind: a.kind, createdAt: a.createdAt }));
    settleReturns(a.character);
  }, [settleReturns]);
  const [, bump] = useState(0);
  /* A character's lockout from this thread is the latest end of every live lockout: the one the page was read with (`lockedUntil`, the server's own latest), and each spring heard since, but for the ones an admin has ended
     (a `card_end` may arrive before its spring, so the ended springs are kept as ids). */
  const lockouts = useRef(new Map<Id, { readonly who: Id; readonly until: string }>());
  const pageLocks = useRef(new Map<Id, string>());
  const endedSprings = useRef(new Set<Id>());
  const latestLock = useCallback((who: Id): string | undefined => {
    const now = api.now();
    const ends = [...lockouts.current].filter(([spring, l]) => l.who === who && !endedSprings.current.has(spring)).map(([, l]) => l.until);
    const page = pageLocks.current.get(who);
    if (page !== undefined) ends.push(page);
    const ahead = ends.filter((u) => Date.parse(u) > now);
    return ahead.length > 0 ? ahead.reduce((x, y) => (Date.parse(y) > Date.parse(x) ? y : x)) : undefined;
  }, [api]);
  /** Put on a person the latest lockout end known for them, or take the stamp off when none is left ahead. A person not read yet takes it when they are (the page's own read says it too). */
  const markLocked = useCallback((who: Id) => {
    const held = people.current.get(who);
    if (!held) return;
    const until = latestLock(who);
    if (held.character.lockedUntil === until) return;
    const { lockedUntil: _was, ...rest } = held.character;
    people.current.set(who, { ...held, character: until === undefined ? rest : { ...rest, lockedUntil: until } });
    bump((n) => n + 1);
  }, [latestLock]);
  const ensurePeople = useCallback(async (ids: readonly (Id | null)[]): Promise<void> => {
    const wanted = [...new Set(ids.filter((c): c is Id => c !== null))];
    const need = wanted.filter((id) => !asked.current.has(id));
    if (need.length > 0) {
      const batch = (async () => {
        /* Where each entered (the debut band design, section 4); a character the read does not name has entered, so no post of theirs draws a band. */
        const [chars, stats, standings, revealed, turns, entrances, placed] = await Promise.all([
          api.characters(need), api.characterStats(need), api.standingAmounts(need), api.classReveals(need), api.turnsAnnounced(need), api.entrances(need), api.placements(need),
        ]);
        const said = reveals(revealed, turns, [...placed, ...placedLive()]);
        const entered = new Map(entrances.map((e) => [e.character, e] as const));
        for (const c of chars) {
          const statement = said.get(c.id);
          const entry = entered.get(c.id);
          if (entry) readOf.current.set(c.id, { returns: entry.returns, returning: entry.returning, entered: entry.entered, adoptions: placed.filter((p) => p.character === c.id) });
          else readOf.current.delete(c.id);
          people.current.set(c.id, {
            character: c, posts: stats[c.id]?.posts ?? 0, standing: standings[c.id] ?? null,
            revealed: statement?.revealed ?? null, turns: turns.filter((t) => t.character === c.id),
            entrance: entry?.entrance ?? null, entered: entry?.entered ?? true, ...returnsFor(c.id),
          });
        }
        bump((n) => n + 1);
      })().catch(() => { /* a character that could not be read shows as "A character"; the post is not lost */ });
      for (const id of need) asked.current.set(id, batch);
    }
    await Promise.all(wanted.map((id) => asked.current.get(id)));
  }, [api, placedLive, returnsFor]);

  const heldAct = useCallback((id: Id) => feedRef.current.shown.get(id) ?? feedRef.current.held.get(id), []);

  /*
   * An adoption heard live (a placement that placed the character; one that chose nobody changes no class): a class the adopted character had revealed before it is no longer said on its postbit (`reveals`). The character is the author of the give-up the placement rules on: taken from the thread's own Acts,
   * where a failed read cannot lose it, or else read by id through the batching loader, so a give-up on another page is found too. It also makes the character returning (the re-debut), by the placement's own id and time.
   */
  const adopted = useCallback(async (giveUp: Id, at: string, placement: Id): Promise<void> => {
    const mask = (heldAct(giveUp) ?? await actLoader(api).ask(giveUp))?.character;
    if (!mask) return;
    const adoptions = heardAdoptions.current.get(mask) ?? new Map<Id, Adoption>();
    heardAdoptions.current.set(mask, adoptions.set(placement, { act: placement, at }));
    settleReturns(mask);
    const was = heardPlaced.current.get(mask);
    if (was === undefined || Date.parse(at) > Date.parse(was)) heardPlaced.current.set(mask, at);
    const held = people.current.get(mask);
    if (!held?.revealed || Date.parse(held.revealed.at) >= Date.parse(at)) return;
    people.current.set(mask, { ...held, revealed: null });
    bump((n) => n + 1);
  }, [api, heldAct, settleReturns]);

  /*
   * An Act heard live, as it bears on its author's entrance (the debut band design, section 4), once its author is held. An author held as not entered enters by their first post or spin, which then draws
   * the band, or by an unmask or an announced Turn, which draw none. The author's read may have been answered before their post was written, or after: either way the first post heard is the entrance, and
   * a post of theirs heard after it is not. Two arriving close together are put in order by number: the entrance an author was given live moves to an earlier post of theirs heard after it. What a page read says
   * of an author who has entered replaces all of this (`absorb`). No read is made: the entrance is known from the Act. An entrance by an unmask or a Turn is kept the same way, with no post (`id` null), so
   * that a read answered before it does not make the author unentered again.
   */
  const liveEntrance = useRef(new Map<Id, { readonly id: Id | null; readonly seq: number | null }>());
  const enter = useCallback((a: Act) => {
    if (a.character === null) return;
    const who = a.character;
    const held = people.current.get(who);
    if (!held) return;
    const given = liveEntrance.current.get(who);
    const current = given !== undefined && given.id !== null && held.entrance === given.id ? given : undefined;
    const earlier = current !== undefined && a.seq !== null && (current.seq === null || a.seq < current.seq);
    if (a.kind === 'unmask' || a.kind === 'announce') {
      if (held.entered !== false && !earlier) return;
      liveEntrance.current.set(who, { id: null, seq: a.seq });
      people.current.set(who, { ...held, entrance: null, entered: true });
    } else if (a.kind === 'post' || a.kind === 'spin') {
      if (held.entered === false) liveEntrance.current.set(who, { id: a.id, seq: a.seq });
      else if (earlier) liveEntrance.current.set(who, { id: a.id, seq: a.seq });
      else return;
      people.current.set(who, { ...held, entrance: a.id, entered: true });
    } else return;
    bump((n) => n + 1);
  }, []);

  /*
   * Read these characters again, for what a play changed on their postbits as it landed (a heart's warn points, an unban's ban: `barMoves`). Only the character is read: its posts,
   * standing and reveal are as the page held them, and a lockout heard since stays laid over it. A read asked later wins over an earlier one that answers after it.
   */
  const relearnTicket = useRef(new Map<Id, number>());
  const relearns = useRef(0);
  const knowAgain = useCallback(async (ids: readonly (Id | null)[]): Promise<void> => {
    const wanted = [...new Set(ids.filter((c): c is Id => c !== null))];
    if (wanted.length === 0) return;
    const ticket = ++relearns.current;
    for (const id of wanted) relearnTicket.current.set(id, ticket);
    const chars = await api.characters(wanted);
    let moved = false;
    for (const c of chars) {
      const held = people.current.get(c.id);
      if (!held || relearnTicket.current.get(c.id) !== ticket) continue;
      const until = latestLock(c.id);
      const { lockedUntil: _read, ...rest } = c;
      const person: PostbitPerson = { ...held, character: until === undefined ? rest : { ...rest, lockedUntil: until } };
      if (JSON.stringify(held) === JSON.stringify(person)) continue;
      people.current.set(c.id, person);
      moved = true;
    }
    if (moved) bump((n) => n + 1);
  }, [api, latestLock]);

  /* An author already on the page announced a Turn live: their announced Turns are read again, so a band that says a Turn takes effect can say it took effect once it has. Only the Turns are replaced. */
  const relearnTurns = useCallback(async (who: Id): Promise<void> => {
    if (!people.current.has(who)) return;
    const turns = await api.turnsAnnounced([who]);
    const held = people.current.get(who);
    if (!held || JSON.stringify(held.turns) === JSON.stringify(turns)) return;
    people.current.set(who, { ...held, turns });
    bump((n) => n + 1);
  }, [api]);

  /* The casters of a page of older plays the Lens read (`kindPlays`' `cast`): people the thread knows by name and face from now on. One the thread already holds is left as its page read it, with its counts. */
  const takeCast = useCallback((cast: readonly Character[]) => {
    let moved = false;
    for (const c of cast) {
      if (people.current.has(c.id)) continue;
      people.current.set(c.id, { character: c, posts: 0, standing: null, revealed: null });
      moved = true;
    }
    if (moved) bump((n) => n + 1);
  }, []);

  /* Who passed over each post, as the pages read so far and the channel said (thread/seen.tsx): only added to, by Act. A post whose rows did not change keeps its list. */
  const seenHeld = useRef(new Map<Id, readonly Seen[]>());
  const [seenTick, setSeenTick] = useState(0);
  const takeSeen = useCallback((rows: readonly Seen[]) => {
    let moved = false;
    for (const row of rows) {
      const held = seenHeld.current.get(row.post) ?? [];
      const next = mergeSeen(held, [row]);
      if (next !== held) { seenHeld.current.set(row.post, next); moved = true; }
    }
    if (moved && mounted.current) setSeenTick((n) => n + 1);
  }, []);
  /* Each post's latest visit as the pages read so far carried it (Visit.tsx); a visit that changed on a page read again redraws the posts. */
  const visitsHeld = useRef(new Map<Id, Visit>());
  /* The same visits by the outcome posts that answer them (`Visit.answers`): an outcome post on this page carries the mark of a visit whose post may be on another. */
  const answersHeld = useRef(new Map<Id, Visit>());
  /* The author of the post each outcome post answers, by the outcome post's id: the visited post may be on another page, and the mark's Lens names whom the visit landed on. */
  const authorsHeld = useRef(new Map<Id, Id | null>());
  /* The visited posts whose author is known, and those asked for (a page read again does not ask again for one in flight). */
  const visitedAuthors = useRef(new Map<Id, Id | null>());
  const authorsAsked = useRef(new Set<Id>());
  const [visitTick, setVisitTick] = useState(0);
  const mounted = useRef(false);
  /* An author read that landed before the screen mounted is shown when it does. */
  const unshownAuthors = useRef(false);
  useEffect(() => {
    mounted.current = true;
    if (unshownAuthors.current) { unshownAuthors.current = false; setVisitTick((n) => n + 1); }
    return () => { mounted.current = false; };
  }, []);

  /*
   * The replies a play in force draws under a post (a card that replies), by the post's id: beside the feed and never in it, since each takes a number of
   * its own that is left empty on the page it falls on (the feed's `cut`). Filled by a page's `under` (`absorb`) and by the `under` event, emptied by the
   * end of its play, when the reply goes to the feed as the post it is. An edit of one, a card on it and a tally on it come as they do for any post: an
   * edit finds the reply by its id here (`nestedBy`), the plays and tallies stores are keyed by id and know no difference.
   */
  const nested = useRef<ReadonlyMap<Id, Under>>(new Map());
  const [, setNestedTick] = useState(0);
  /* The feed's dispatch, for what a page read says of the replies and the numbers (`absorb` is made before the reducer). */
  const feedDispatch = useRef<(a: FeedAction) => void>(() => {});
  const nestedBy = useCallback((act: Id): { readonly parent: Id; readonly under: Under } | undefined => {
    for (const [parent, under] of nested.current) if (under.act.id === act) return { parent, under };
    return undefined;
  }, []);
  const putNested = useCallback((parent: Id, play: Id, act: Act) => {
    const held = nested.current.get(parent);
    const next: Under = { play, act: held && held.act.id === act.id ? newer(held.act, act) : act };
    if (held && held.play === play && JSON.stringify(held.act) === JSON.stringify(next.act)) return;
    nested.current = new Map(nested.current).set(parent, next);
    if (mounted.current) setNestedTick((n) => n + 1);
  }, []);
  /* The play ended (or a read says it is over): the reply is no longer under its post. Returns what was there. */
  const dropNested = useCallback((play: Id): Under | undefined => {
    for (const [parent, under] of nested.current) {
      if (under.play !== play) continue;
      const rest = new Map(nested.current);
      rest.delete(parent);
      nested.current = rest;
      if (mounted.current) setNestedTick((n) => n + 1);
      return under;
    }
    return undefined;
  }, []);

  /* A character's name as the thread knows it: read before the posts that name it are drawn. */
  const nameOf = useCallback((id: Id | null) => (id === null ? ui.copy.staffWord : people.current.get(id)?.character.name ?? 'A character'), [ui.copy.staffWord]);
  const standIn = useCallback((id: Id | null) => (id === null ? false : people.current.get(id)?.character.office === 'anonymous'), []);
  const staffOf = useCallback((id: Id | null) => id === null || people.current.get(id)?.character.staff !== undefined, []);
  const faceOf = useCallback((id: Id | null) => (id === null ? null : people.current.get(id)?.character.avatarSquare ?? null), []);
  const personOf = useCallback((id: Id | null) => (id === null ? undefined : people.current.get(id)), []);
  const pronounsOf = useCallback((id: Id | null) => (id === null ? ENGINE_DEFAULT_PRONOUNS : people.current.get(id)?.character.pronouns ?? ENGINE_DEFAULT_PRONOUNS), []);

  /*
   * The plays above the posts that each page number's latest read held, so a later read of the same page can tell which have left it. Each
   * read takes a ticket when it is asked (the first document's is 0), and only a read asked after the one remembered is compared and
   * remembered: answers arrive in any order, and an older one must not end what a newer one saw.
   */
  const aboveOf = useRef(new Map<number, { readonly ticket: number; readonly ids: ReadonlySet<Id> }>());
  const tickets = useRef(0);
  /* The same rule for the replies under posts: the ticket taken when an `under` event or a play's `card_end` was heard, by the play and by the reply's number. A read asked before it
     saw the play as it was, and must not undo what the event said (un-nest a reply, or put it back after its play ended). */
  const heardPlay = useRef(new Map<Id, number>());
  const heardSeq = useRef(new Map<number, number>());
  /* The reply Acts whose plays were heard to end, by number: a read asked before the end that left their numbers empty gets them back (`absorb` returns the page so). */
  const endedBy = useRef(new Map<number, Act>());
  const heard = useCallback((play: Id, seq: number | null, ended?: Act) => {
    const at = ++tickets.current;
    heardPlay.current.set(play, at);
    if (seq !== null) heardSeq.current.set(seq, at);
    if (ended && ended.seq !== null) endedBy.current.set(ended.seq, ended);
  }, []);
  /*
   * The moves the pages shown carry (`ThreadPage.moves`), by the move's id, for the bands at the moves and the strips at their ends and keeps (the move band design, section 3). An end or a keep heard live
   * is kept apart, as the debut's live entrance is: a page read that answers before the Act was written does not hold it, and must not undo it, so what is read is laid under what was heard, until a read
   * holds that end or keep or a later one. The characters a move names (its keeper, the one a group move names) are read so the band can name them.
   */
  const movesHeld = useRef(new Map<Id, MoveNow>());
  const liveEnds = useRef(new Map<Id, NonNullable<MoveNow['end']>>());
  const liveKeeps = useRef(new Map<Id, NonNullable<MoveNow['keep']>>());
  const [moveTick, setMoveTick] = useState(0);
  const takeMoves = useCallback((list: readonly MoveNow[]) => {
    let moved = false;
    const who: Id[] = [];
    for (const m of list) {
      let next = m;
      const end = liveEnds.current.get(m.act);
      if (end) {
        if (m.end && (m.end.act === end.act || Date.parse(m.end.at) >= Date.parse(end.at))) liveEnds.current.delete(m.act);
        else next = { ...next, end, progress: null };
      }
      const keep = liveKeeps.current.get(m.act);
      if (keep) {
        if (m.keep && (m.keep.act === keep.act || Date.parse(m.keep.at) >= Date.parse(keep.at))) liveKeeps.current.delete(m.act);
        else next = { ...next, keep };
      }
      const held = movesHeld.current.get(m.act);
      if (held && JSON.stringify(held) === JSON.stringify(next)) continue;
      movesHeld.current.set(m.act, next);
      moved = true;
      if (next.keep) who.push(next.keep.character);
      if (typeof next.params['character'] === 'string') who.push(next.params['character']);
      if (next.character !== null) who.push(next.character);
    }
    if (moved && mounted.current) setMoveTick((n) => n + 1);
    /* A character not held is read, and the band names them once it is. */
    const unread = who.filter((id) => !people.current.has(id));
    if (moved && unread.length > 0) void ensurePeople(unread).then(() => { if (mounted.current) setMoveTick((n) => n + 1); }, () => {});
  }, [ensurePeople]);
  /* The moves being read, so one id asked for twice before the first answer is read once. */
  const movesAsked = useRef(new Set<Id>());
  const readMoves = useCallback((ids: readonly Id[]) => {
    const fresh = ids.filter((id) => !movesAsked.current.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) movesAsked.current.add(id);
    void api.movesNow(fresh).then(takeMoves, () => {}).finally(() => { for (const id of fresh) movesAsked.current.delete(id); });
  }, [api, takeMoves]);
  /* The boards' names, which a move's sentence names its boards by: read once, when the screen first holds a move (a thread of none reads nothing for them). */
  const [boardNames, setBoardNames] = useState<readonly BoardName[]>([]);
  /**
   * A `move`, `move_end` or `move_keep` heard live, as it bears on the moves held. An end sets its move's `end` from the Act (its why, by, time and the count the end recorded, which is the move's own at its end) and
   * leaves the move no live count; a keep sets its `keep`. A move the page does not hold, or one that has just landed, is read with `movesNow` and laid under what was heard. No page's read is waited for.
   */
  const heardMove = useCallback((a: Act) => {
    const target = a.targetActId;
    if (a.kind === 'move') {
      if (!movesHeld.current.has(a.id)) readMoves([a.id]);
      return;
    }
    if (target === null || (a.kind !== 'move_end' && a.kind !== 'move_keep')) return;
    if (a.kind === 'move_end') {
      const p = a.payload.progress as Partial<DemandProgress> | null | undefined;
      const progress: DemandProgress | null = p && typeof p === 'object' && typeof p.done === 'number' && typeof p.of === 'number' && typeof p.met === 'boolean'
        ? { done: p.done, of: p.of, met: p.met, checkedAt: typeof p.checkedAt === 'string' ? p.checkedAt : null, ...(typeof p.error === 'string' ? { error: p.error } : {}) }
        : null;
      liveEnds.current.set(target, { act: a.id, why: text(a.payload.why) as MoveEnd['why'], by: text(a.payload.by), at: a.createdAt, progress });
    } else if (a.character !== null) liveKeeps.current.set(target, { act: a.id, character: a.character, at: a.createdAt });
    else return;
    const held = movesHeld.current.get(target);
    if (held) takeMoves([held]);
    else readMoves([target]);
  }, [takeMoves, readMoves]);

  /*
   * A page document taken into the stores: its authors, the plays on its posts and above them with their saved states, the player's releases
   * and card backs, the tallies, the player's own reactions and the threads spun from them, all ready to show, and each post's plays billed
   * (cards/billing.ts), once for this page: a live count moves no tag. No read: the document holds what a page used to read in a dozen.
   */
  const absorb = useCallback((page: ThreadPage, ticket: number): ThreadPage => {
    takeMoves(page.moves);
    takeSeen(page.seen ?? []);
    const said = reveals(page.people.flatMap((p) => p.reveals), page.people.flatMap((p) => p.turns), [...page.people.flatMap((p) => p.placements), ...placedLive()]);
    const ownVeiled = new Set(page.veiled.map((v) => v.post));
    const shownAs = new Map([...page.acts, ...page.above.map((x) => x.act), ...page.kept.map((x) => x.act)].map((a) => [a.id, a.character] as const));
    const veiledFor = (post: Id, author: Id) => ownVeiled.has(post) || (shownAs.has(post) && shownAs.get(post) !== author);
    /* A post heard live that this read holds as veiled is no return of its author, as it is no entrance: what was heard of it is dropped, before the returns are computed. */
    const veiledHeard = new Set<Id>();
    for (const [who, heardOf] of heardActs.current) {
      for (const id of heardOf.keys()) if (veiledFor(id, who)) { heardOf.delete(id); veiledHeard.add(who); }
    }
    for (const p of page.people) {
      const statement = said.get(p.character.id);
      /* The page's own lockout is kept apart, and what the screen holds of springs heard since is laid over it. */
      if (p.character.lockedUntil !== undefined) pageLocks.current.set(p.character.id, p.character.lockedUntil); else pageLocks.current.delete(p.character.id);
      const lockedUntil = latestLock(p.character.id);
      const { lockedUntil: _page, ...unlocked } = p.character;
      /* An entrance given by an Act heard live stays until a read says the author has entered: one answered before that Act was written says they had not. A read that holds the post as veiled (the reader's
         own under a veil, or the stand-in's for any other) says what the server says, that the post is no entrance of its author: the live entrance is dropped and the read taken. */
      const given = liveEntrance.current.get(p.character.id);
      const veiledPost = given?.id != null && veiledFor(given.id, p.character.id);
      if (given !== undefined && (p.entered || veiledPost)) liveEntrance.current.delete(p.character.id);
      const kept = given !== undefined && !p.entered && !veiledPost;
      readOf.current.set(p.character.id, { returns: p.returns, returning: p.returning, entered: p.entered, adoptions: p.placements });
      const person: PostbitPerson = {
        character: lockedUntil === undefined ? unlocked : { ...unlocked, lockedUntil }, posts: p.posts, standing: p.standing,
        revealed: statement?.revealed ?? null, turns: p.turns, entrance: kept ? given.id : p.entrance, entered: kept || p.entered, ...returnsFor(p.character.id),
      };
      /* A person read again who is as they were stays the same object, so a page read again redraws no post for it. */
      const held = people.current.get(p.character.id);
      if (!held || JSON.stringify(held) !== JSON.stringify(person)) people.current.set(p.character.id, person);
      asked.current.set(p.character.id, Promise.resolve());
    }
    /* An author whose live entrance, or a post heard of them, is now a veiled post and who is no person of this page (the stand-in wrote it there) is read again, for what the server gives them now. */
    for (const [who, given] of [...liveEntrance.current]) {
      if (given.id === null || page.people.some((p) => p.character.id === who) || !veiledFor(given.id, who)) continue;
      liveEntrance.current.delete(who);
      veiledHeard.add(who);
    }
    /* So is a person held from an earlier read, not of this page, whose entrance or a return is now a veiled post: what is held of them would keep that post as theirs. */
    for (const [who, held] of people.current) if ([held.entrance, ...held.returns ?? []].some((id) => id && veiledFor(id, who))) veiledHeard.add(who);
    for (const who of veiledHeard) {
      if (page.people.some((p) => p.character.id === who)) continue;
      asked.current.delete(who);
      void ensurePeople([who]);
    }
    /* The plays a thread-reach card keeps on this page's posts after its time came with it, as the plays above them do. */
    const played = [...page.plays, ...page.above.map((x) => x.act), ...page.kept.map((x) => x.act)];
    hydrate(plays, played, page.states, page.releases, page.faces, page.surfaces, page.spent ?? [], page.counts, page.rewinds);
    /* A picture's card may have worn off since and be on no page: its caster is read, so its Lens row has a name. */
    void ensurePeople(picturedBy(page.rewinds));
    /* The origin of a spun thread, on the page that holds its first Act: the newer read's is kept (an answer asked before the one held is not taken, as for `above`), and a page without one leaves what is held.
       Its plays' saved states and releases are in the page's own lists; the box's store is given those of its plays. */
    let tookOrigin: PageOrigin | null = null;
    if (page.origin && ticket > originTicket.current) {
      tookOrigin = page.origin;
      originTicket.current = ticket;
      const ours = new Set(page.origin.plays.map((a) => a.id));
      originPlays.setStates(Object.fromEntries(Object.entries(page.states).filter(([id]) => ours.has(id))) as Record<Id, EffectState>);
      originPlays.setReleased(page.releases.filter((id) => ours.has(id)));
      if (mounted.current) setOrigin(page.origin);
    }
    /* A wall whose Acts are drawn and whose live list this page says has changed (a read again after a rejoin) reads them again. */
    void rereadSurfaces(api, plays, page.surfaces);
    /* A play leaves a page's `above` when an admin ended it, when its thread moved, or when its time ran out (the server drops a play past its
       end; a reach play past its time is already hidden by the clock, so marking it changes nothing a reader sees), and sends no `card_end`
       with it: a page read again says so by what it no longer holds. Only a read asked after the remembered one says so. */
    const was = aboveOf.current.get(page.page);
    if (!was || ticket > was.ticket) {
      const above = new Set([...page.above, ...page.kept].map((x) => x.act.id));
      if (was) {
        const gone = [...was.ids].filter((id) => !above.has(id));
        plays.setEnded(gone);
        /* A box its post's author opened leaves the list as an admin's end does, and a page cannot say which: the ends themselves can (`cardEnds` reads an open as well), so a box an open ended is marked opened, never ended by an admin. */
        if (gone.length > 0) void api.cardEnds(gone).then((ends) => { const opens = ends.filter((e) => e.kind === 'open_gift' && e.targetActId !== null); if (opens.length > 0) plays.setOpened(opens.map((e) => e.targetActId!), Object.fromEntries(opens.flatMap((e) => { const o = openingOf(e); return o ? [[e.targetActId!, o]] : []; }))); }).catch(() => {});
      }
      aboveOf.current.set(page.page, { ticket, ids: above });
    }
    /* The replies drawn under this page's posts are posts of the page, read with it: their reactions, spins and plays are the page's. A post of the page that no reply is drawn under now
       has none: its play ended, and the reply goes to its number. A number the page holds an Act for that the feed holds cut is the same end seen from its own page; a number it leaves
       empty is cut. */
    /* A read asked before an `under` or an end of a play that was heard since is older than it: what it says of that play, and of that number, is not taken. */
    const stale = (play: Id | null, seq: number | null) => (play !== null && ticket < (heardPlay.current.get(play) ?? 0)) || (seq !== null && ticket < (heardSeq.current.get(seq) ?? 0));
    for (const u of page.under) if (!stale(u.play, u.act.seq)) putNested(u.parent, u.play, u.act);
    const drawn = new Set(page.under.map((u) => u.parent));
    const onPage = new Set(page.acts.map((a) => a.id));
    const live = feedRef.current.ready;
    for (const [parent, under] of nested.current) {
      if (!onPage.has(parent) || drawn.has(parent) || stale(under.play, under.act.seq)) continue;
      dropNested(under.play);
      if (live) feedDispatch.current({ type: 'uncut', act: under.act });
    }
    if (live) {
      for (const a of page.acts) if (a.seq !== null && feedRef.current.cut.has(a.seq) && !stale(null, a.seq)) feedDispatch.current({ type: 'uncut', act: a });
      for (const c of page.cut) if (!stale(null, c.seq)) feedDispatch.current({ type: 'cut', seq: c.seq });
    }
    const under = page.under.map((u) => u.act);
    const posts = [...page.acts, ...under].filter((a) => isPost(a.kind)).map((a) => a.id);
    /* The origin's Act and its plays are Acts of the page's document too: their reactions and spins are the page's, which the box reads from the same stores. */
    const ids = [...new Set([...page.acts.map((a) => a.id), ...under.map((a) => a.id), ...played.map((a) => a.id), ...page.boardCards.map((a) => a.id), ...(page.origin?.act ? [page.origin.act.id] : []), ...page.polls.map((x) => x.act.id), ...(page.origin?.plays ?? []).filter((a) => a.kind !== 'card_end').map((a) => a.id)])];
    for (const [id, t] of Object.entries(page.tallies)) tallies.merge(id, t);
    polls.take(page, ticket, posts);
    for (const id of ids) mine.merge(id, page.mine.filter((r) => r.act === id));
    if (mounted.current && page.boardCards.length > 0) setBoardCards((held) => new Map([...held, ...page.boardCards.map((c): [Id, Act] => [c.id, c])]));
    const loader = spunLoader(api);
    const from = new Map<Id, ThreadSummary[]>();
    for (const t of page.spun) if (t.originActId !== null) from.set(t.originActId, [...(from.get(t.originActId) ?? []), t]);
    const spun = new Map<Id, Spun>();
    for (const id of ids) { loader.seed(id, from.get(id) ?? []); spun.set(id, loader.peek(id)!); }
    const over = { now: api.now(), keeps: keepingKeys(instance.cards), billedAt: billedAt.current };
    /* The origin's plays join the box's store and are billed here, once for this read and outside any render, from the tallies and spins this page just put in the thread's stores. */
    /* The ORIGIN post's rewind comes with the page, in the box's own store, so its first frame is already rewound. */
    if (tookOrigin && page.thread.originActId) takeInOrigin(tookOrigin, page.thread.originActId, originPlays, tallies, spun, over, originPolls, ticket);
    /* After the origin's plays, so a picture's card the box's page also holds is billed as any other (`setRewinds` keeps the rest unbilled). */
    if (page.thread.originActId) originPlays.setRewinds(page.rewinds.filter((r) => r.post === page.thread.originActId));
    for (const post of posts) billPost(plays, post, spun, (play) => drawnOf(tallies.get(play), spunCount(spun.get(play)!)), over);
    let moved = false;
    /* The visited posts' authors for the page's outcome posts: from the page's own Acts where the visited post is on it, and the rest in one read for the whole page. */
    const onThisPage = new Map([...page.acts, ...under].map((a) => [a.id, a] as const));
    const missing = new Set<Id>();
    const authored = (answers: readonly Id[], author: Id | null) => {
      for (const a of answers) if (!authorsHeld.current.has(a) || authorsHeld.current.get(a) !== author) { authorsHeld.current.set(a, author); moved = true; }
    };
    for (const v of page.visits) {
      const was = visitsHeld.current.get(v.post);
      if (!was || was.id !== v.id || was.end?.act !== v.end?.act || was.answers.join() !== v.answers.join()) moved = true;
      visitsHeld.current.set(v.post, v);
      for (const a of v.answers) {
        const held = answersHeld.current.get(a);
        if (!held || held.id !== v.id || held.end?.act !== v.end?.act || held.answers.join() !== v.answers.join()) moved = true;
        answersHeld.current.set(a, v);
      }
      if (v.answers.length === 0) continue;
      const visited = onThisPage.get(v.post);
      if (visited) visitedAuthors.current.set(v.post, visited.character);
      const known = visitedAuthors.current.get(v.post);
      if (known !== undefined) authored(v.answers, known);
      else if (!authorsAsked.current.has(v.post)) missing.add(v.post);
    }
    if (moved && mounted.current) setVisitTick((n) => n + 1);
    if (missing.size > 0) {
      const wanted = [...missing];
      for (const id of wanted) authorsAsked.current.add(id);
      void (async () => {
        const got = await api.actsById(wanted);
        await ensurePeople(got.map((a) => a.character));
        let changed = false;
        /* A post visited twice has an outcome post for each visit, and `answersHeld` holds them all; a visited post `actsById` cannot return stays asked and shows "The author". */
        for (const a of got) { visitedAuthors.current.set(a.id, a.character); for (const [answer, v] of answersHeld.current) if (v.post === a.id && authorsHeld.current.get(answer) !== a.character) { authorsHeld.current.set(answer, a.character); changed = true; } }
        if (changed) { if (mounted.current) setVisitTick((n) => n + 1); else unshownAuthors.current = true; }
      })().catch(() => { for (const id of wanted) authorsAsked.current.delete(id); /* the author stays unnamed: "The author" */ });
    }
    /* The page says which of its posts are the reader's own under a veil; what it says of the posts it holds replaces what was held of them. */
    let veilMoved = false;
    const own = new Map<Id, Veiled>(page.veiled.map((v) => [v.post, { character: v.character, play: v.play, endsAt: v.endsAt }]));
    for (const id of new Set([...page.acts.map((a) => a.id), ...own.keys()])) {
      const was = veiledHeld.current.get(id);
      const now = own.get(id);
      if (was?.character === now?.character && was?.play === now?.play && was?.endsAt === now?.endsAt) continue;
      veilMoved = true;
      if (now) veiledHeld.current.set(id, now); else veiledHeld.current.delete(id);
    }
    if (mounted.current && (veilMoved || page.plays.some((a) => isVeilPlay(a, veils)))) {
      if (veilMoved) setVeilTick((n) => n + 1);
      setVeilClock((n) => n + 1);
    }
    /* What this read says of the numbers the page leaves empty, less what an end heard since it was asked has undone: a number whose reply's play ended is not left empty, and the reply's Act
       takes it (from what was heard, or from the page's own `under` for a play the screen holds no reply for). The caller draws the page returned. */
    const nestedPlays = new Set([...nested.current.values()].map((x) => x.play));
    const back = new Map<number, Act>();
    for (const c of page.cut) if (stale(null, c.seq)) { const a = endedBy.current.get(c.seq); if (a) back.set(c.seq, a); }
    for (const u of page.under) if (u.act.seq !== null && stale(u.play, u.act.seq) && !nestedPlays.has(u.play) && (heardPlay.current.get(u.play) ?? 0) > ticket && !feedRef.current.shown.has(u.act.id)) back.set(u.act.seq, u.act);
    if (back.size === 0) return page;
    const acts = [...page.acts, ...[...back.values()].filter((a) => !onPage.has(a.id))].sort((x, y) => (x.seq ?? 0) - (y.seq ?? 0));
    return { ...page, acts, cut: page.cut.filter((c) => !back.has(c.seq)) };
  }, [api, instance.cards, tallies, mine, plays, polls, originPlays, originPolls, veils, putNested, dropNested, latestLock, ensurePeople, takeMoves, takeSeen, placedLive, returnsFor]);

  /* The first page: from the document, before the first render, so the first frame is whole. */
  /* What the thread showed and knew of when the reader left for the glass, when Back brought them here; the first page only. */
  const back = useRef(returnOf(loc.state));
  const [feed, dispatch] = useReducer(feedReducer, undefined, () => {
    absorb(doc, 0);
    return feedReducer(emptyFeed, loadedFrom(doc, P, back.current));
  });
  feedRef.current = feed;
  feedDispatch.current = dispatch;
  const stamp = useStamp(dispatch);
  /* The number of the reader's own reply whose page is not shown yet: while this screen is up, the page that holds it takes its stamp, and no other the reader opens first. */
  const awaited = useRef<number | null>(null);
  /* Left before that page showed: its stamp is forgotten, so a page of the thread opened soon after does not play it. */
  useEffect(() => () => { postLandings.take(thread, performance.now()); }, [thread]);
  /* The first page shown, from the document: a form that made this thread is answered with its stamp here. */
  useEffect(() => { stamp.opened(thread); }, [stamp.opened, thread]);

  /* A page read from the server (a next page, a gap, a move to a page not shown): one request, on the meter. */
  /* How many times the catch-up has been asked to run by a join (both channels joined), and the way to ask it for one more run. */
  const joins = useRef(0);
  const askCatchUp = useRef<() => void>(() => {});
  /* The ask is made after the render that follows the read, once the caller has put the page in the feed and `feedRef` shows the range as it now stands. */
  const [lateRead, setLateRead] = useState(0);
  const readPage = useCallback(async (at: { readonly page?: number | null; readonly seq?: number | null }): Promise<ThreadPage> => {
    const ticket = ++tickets.current;
    const noted = joins.current;
    const page = await track(api.threadPage(thread, at, P, effectList));
    if (!page) throw new Error('the thread could not be read');
    const taken = absorb(page, ticket);
    /* A read the server answered before a join and that landed after it may have run after that join's catch-up finished, so its page was read
       before the channel heard anything and no run reads it again: ask for one more, through the same one-at-a-time path. A read with no join
       between its asking and its answer, or answered before the first join, asks for nothing. */
    if (joins.current !== noted) setLateRead((n) => n + 1);
    return taken;
  }, [api, thread, P, effectList, track, absorb]);

  /* ----------------------------------------------------------------- where to scroll ---- */
  const scrollTo = useRef<{ readonly seq: number; readonly scroll: boolean; readonly focus: boolean } | null>(null);
  /* An address this screen wrote itself: the location effect leaves it alone. */
  const selfNav = useRef<string | null>(null);
  const goal = useRef<{ page: number | null; seq: number | null }>({
    page: Number.parseInt(loc.query.get('page') ?? '', 10) || null,
    seq: seqOfHash(loc.hash) ?? (asksLastPost(loc.query) ? doc.thread.lastSeq : null),
  });
  const [loadKey, setLoadKey] = useState(0);
  /* The cards whose cue this account closed or followed (cards/cues.ts), as boot brought them. */
  const [cues, setCues] = useState<{ readonly closed: readonly string[]; readonly followed: readonly string[] } | null>(() => boot ? { closed: boot.preferences.cuesClosed, followed: boot.preferences.cuesFollowed } : null);
  /* The provider's memory is the same object while the read is: a new one is a new read (`CueProvider`). A visitor has none, so no cue is due. */
  const signedIn = player.session.signedIn;
  const cueMemory = useMemo<CueMemory | null>(() => (signedIn && cues ? { kind: 'account', closed: cues.closed, followed: cues.followed } : null), [signedIn, cues]);

  /* ---------------------------------------------------------------------- reading ---- */
  /* How far the reader has read, as the document says; never lower than what was sent. */
  const sent = useRef(doc.reading[thread] ?? 0);
  const seen = useRef(0);
  /* The numbers of the replies drawn under a post that have come into view: seeing one reads it only when it is the next unread number, so one seen early waits here until the reader reads up to it. */
  const seenCut = useRef(new Set<number>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (seen.current > sent.current) {
      const was = sent.current;
      sent.current = seen.current;
      /* A read that could not be sent (the reader signed out, the network went) is not sent: the next position, or this one again, is. */
      const at = seen.current;
      const unsent = () => { if (sent.current === at) sent.current = was; };
      Promise.resolve(api.markRead(thread, at, hud.current)).then((ok) => { if (!ok) unsent(); }, unsent);
    }
  }, [api, thread]);
  const [observer] = useState<IntersectionObserver | null>(() => {
    if (typeof IntersectionObserver === 'undefined') return null;
    return new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const { kbSeq, kbCutSeq } = (e.target as HTMLElement).dataset;
        /* A reply drawn under a post carries its own number as `data-kb-cut-seq`, not `data-kb-seq`: seeing it reads that number only when it is the next one the reader has not read
           (the numbers between, if any, all cut), so a reply on page one never marks the pages between as read. */
        if (kbCutSeq !== undefined) {
          const at = Number(kbCutSeq);
          if (Number.isFinite(at)) seenCut.current.add(at);
          continue;
        }
        const seq = Number(kbSeq);
        if (Number.isFinite(seq) && seq > seen.current) seen.current = seq;
      }
      /* Reads on over the replies the reader has seen: the numbers right after what is read that are replies cut in under a post and have come into view. A reply not seen holds the line, and so does
         an ordinary post: only a number that is cut and seen is read for the reader, and the numbers cut that no reply on screen stands for (its post is on a page not loaded) are passed over only on the way to one that was. */
      const drawn = new Set([...nested.current.values()].map((u) => u.act.seq));
      let reach = 0;
      for (let n = Math.max(seen.current, sent.current) + 1; feedRef.current.cut.has(n) || drawn.has(n); n++) {
        if (drawn.has(n) && !seenCut.current.has(n)) break;
        if (seenCut.current.has(n)) reach = n;
      }
      if (reach > seen.current) seen.current = reach;
      if (seen.current > sent.current && !timer.current) timer.current = setTimeout(flush, READ_DEBOUNCE_MS);
    });
  });
  useEffect(() => () => { flush(); observer?.disconnect(); }, [flush, observer]);

  /* The bottom: a sentinel below the last post says whether the reader is there. */
  const [bottomObserver] = useState<IntersectionObserver | null>(() => {
    if (typeof IntersectionObserver === 'undefined') return null;
    return new IntersectionObserver((entries) => {
      for (const e of entries) setAtBottom(e.isIntersecting);
    }, { rootMargin: '0px 0px 120px 0px' });
  });
  const endRef = useCallback((el: HTMLDivElement | null) => {
    if (!bottomObserver) return;
    bottomObserver.disconnect();
    if (el) bottomObserver.observe(el);
  }, [bottomObserver]);
  useEffect(() => () => bottomObserver?.disconnect(), [bottomObserver]);

  /* -------------------------------------------------------------------------- load ---- */
  /*
   * Where a page landed: its canonical address (the page, and the post when one was asked for) and where to scroll. The first page is
   * the document's, drawn already; a later one is the reader's own move, and lands at it.
   */
  const settle = useCallback((page: ThreadPage, first: boolean) => {
    const seq = goal.current.seq !== null && goal.current.seq <= page.thread.lastSeq ? goal.current.seq : null;
    const to_ = threadHref(thread, page.page, seq ?? undefined);
    selfNav.current = to_.slice(to_.indexOf('?'));
    navigate(to_, { replace: true });
    /* A page opened with no post asked stays at its top, where its title and pages are. */
    scrollTo.current = { seq: seq ?? pageRange(page.page, P).start, scroll: seq !== null || !first, focus: seq !== null || !first };
  }, [thread, P, navigate]);

  /* The document has landed: its address, made canonical, and its place. Nothing is read, unless the address names a number the page leaves empty (a reply drawn under a post elsewhere):
     then the page of the post it is under is read (`first` is the document, for the read below to start from). */
  const first = useRef<ThreadPage | null>(null);
  useEffect(() => {
    if (goal.current.seq !== null && doc.cut.some((c) => c.seq === goal.current.seq)) {
      first.current = doc;
      setLoadKey((k) => k + 1);
      return;
    }
    settle(doc, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the document the screen was given
  }, []);

  /* A screen with no boot reads the preferences it draws by, once, after it has landed. */
  useEffect(() => {
    if (boot) return undefined;
    let live = true;
    void api.preferences().then((prefs) => { if (live) { setLayout(prefs.postbit); setCues({ closed: prefs.cuesClosed, followed: prefs.cuesFollowed }); } }, () => { /* the defaults stand */ });
    return () => { live = false; };
  }, [api, boot]);

  /* A move to a page that is not on screen (an address the reader chose): one read, replacing the pages shown. */
  useEffect(() => {
    if (loadKey === 0) return undefined;
    let live = true;
    setBusy(true);
    void (async () => {
      let page = first.current ?? await readPage({ page: goal.current.page, seq: goal.current.seq });
      /* The number asked for is cut in under a post: its reply is on that post's page, which is read and shown, at the reply. One more read, and only for a link to a cut reply. */
      const under = goal.current.seq === null ? undefined : page.cut.find((c) => c.seq === goal.current.seq);
      if (under) page = await readPage({ seq: under.parentSeq });
      if (!live) return;
      first.current = null;
      boardOf.current = page.thread.board;
      sent.current = Math.max(sent.current, page.reading[thread] ?? 0);
      /* Known before the first post is drawn, so the reply box and the posts' Quote links do not change the page after it. */
      setSystemBoard(page.board ? page.board.isSystem : null);
      setBoardUnread(!page.board);
      /* The pages shown are replaced, and with them what was waiting to come in. */
      stamp.cancel();
      dispatch(loadedFrom(page, P, null));
      /* A reply whose page was not loaded lands here, within the screen already mounted. */
      if (awaited.current !== null && page.acts.some((a) => a.seq === awaited.current)) {
        awaited.current = null;
        stamp.opened(thread);
      }
      /* The pages shown are replaced, so are the board cards drawn among them: a line of a page no longer shown goes with it (a read that adds a page merges, in readPage). */
      setBoardCards(new Map(page.boardCards.map((c): [Id, Act] => [c.id, c])));
      settle(page, false);
    })().catch(() => { /* the address stays as it is; the reader can try again */ }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new read is asked for by loadKey
  }, [loadKey]);

  /* The address changed by the reader (a link, back, a pager): show it, reading more only when it is not on screen. */
  const handled = useRef(loc);
  useEffect(() => {
    /* The address the screen opened at is the document's: nothing to do for it. */
    if (handled.current === loc) return;
    handled.current = loc;
    const f = feedRef.current;
    if (!f.ready) return;
    const key = keyOf(loc);
    if (selfNav.current === key) { selfNav.current = null; return; }
    const seq = seqOfHash(loc.hash);
    /* The thread's last post, asked for while the thread is open: its own address is written in place of the one asked, and is then shown as any post's is. */
    if (seq === null && asksLastPost(loc.query)) { navigate(threadHref(thread, pageOf(f.knownLast, P), f.knownLast), { replace: true }); return; }
    const page = seq !== null ? pageOf(seq, P) : Number.parseInt(loc.query.get('page') ?? '', 10) || 1;
    /* A reply drawn under a post that is on screen is on screen, wherever its number falls. */
    const under = seq === null ? undefined : [...nested.current].find(([, n]) => n.act.seq === seq);
    if (under && f.shown.has(under[0])) {
      scrollTo.current = { seq: seq!, scroll: true, focus: true };
      bump((n) => n + 1);
      return;
    }
    const loaded = page >= f.firstPage && page <= f.lastPage && (seq === null || [...f.shown.values()].some((a) => a.seq === seq));
    if (loaded) {
      scrollTo.current = { seq: seq ?? Math.max(pageRange(page, P).start, ordered(f.shown)[0]?.seq ?? 1), scroll: true, focus: seq !== null };
      bump((n) => n + 1);
      return;
    }
    goal.current = { page, seq };
    setLoadKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to the address only
  }, [loc]);

  /* After a render that has what the reader asked to see: scroll to it. Never smooth: an address is a jump. */
  useEffect(() => {
    const want = scrollTo.current;
    if (!want) return;
    const el = document.getElementById(`post-${want.seq}`);
    if (!el) return;
    scrollTo.current = null;
    if (want.scroll) el.scrollIntoView?.({ block: 'start', behavior: 'auto' });
    if (want.focus) el.focus({ preventScroll: true });
  });

  /* ---------------------------------------------------------------------- the pages ---- */
  const more = useRef(false);
  const continueTo = useCallback(async () => {
    const f = feedRef.current;
    if (more.current || f.tailLoaded) return;
    more.current = true;
    setBusy(true);
    try {
      const page = f.lastPage + 1;
      const { start, end } = pageRange(page, P);
      const read = await readPage({ page });
      const acts = read.acts;
      /* Posts held behind a return's bar that the run now passes come in before the page read. What
         is shown and held is read as it stands after the read, not as it stood when the reader asked. */
      const now = feedRef.current;
      const from = shownEnd(now) + 1;
      const heldNext = [...now.held.values()].some((a) => a.seq === from);
      const ends = pageEndsThread(acts.length, { start, end }, f.serverLast);
      dispatch({ type: 'more', page, acts, tailLoaded: ends, through: ends ? f.serverLast : end, cut: read.cut.map((c) => c.seq) });
      const href = threadHref(thread, page);
      selfNav.current = href.slice(href.indexOf('?'));
      navigate(href, { replace: true });
      /* Focus moves to the first new post and nothing scrolls: it is just below what the reader had. */
      const first = heldNext ? from : acts[0]?.seq;
      if (first != null) scrollTo.current = { seq: first, scroll: false, focus: true };
      /* Nothing more after all: the link that had focus is gone, so focus stays with the last post. */
      else { const last = ordered(feedRef.current.shown).at(-1)?.seq; if (last != null) scrollTo.current = { seq: last, scroll: false, focus: true }; }
    } catch {
      /* The link is still there to try again. */
    } finally {
      more.current = false;
      setBusy(false);
    }
  }, [thread, P, readPage, navigate]);

  /*
   * The window between the server reading the document and this screen's channels being joined: whatever lands in it is neither in the
   * document nor heard, and so is whatever lands while a dropped channel is rejoining. Not only posts: a card played, set face down or
   * sprung, an admin's end of a play, an edit, a reaction, a saved effect state and a play beyond a post take no place in the thread, and
   * nothing a summary says moves for them. So once both channels have said they are joined (and again each time either rejoins) the
   * pages the screen draws are read again, as the router read them: a page is everything it draws, so each kind it draws is caught up, and
   * a kind it comes to draw is caught up with no change here. Every store takes a page in idempotently; an Act already shown or held is
   * given to the feed as it is now (an edit is the newer version), and a post it has not met is held behind the bar, as a live one is. A
   * play above the posts that a page no longer holds is marked ended (`absorb`). The drawn pages are read quietly, one after another,
   * since the reader asked for nothing; pages beyond the drawn tail, for posts that landed in the window, are read on the meter as a gap
   * is. Nothing moves under the reader: no scroll, no focus, and a post already announced is not announced again. One catch-up runs at a
   * time, and joins that arrive during one make exactly one more. A read that fails is asked again twice, at the gap's pace, and then the
   * run is left: a reload, or the next join, reads it.
   */
  const joined = useRef({ thread: false, reach: false });
  const running = useRef({ going: false, again: false });
  const sleeping = useRef(new Set<() => void>());
  const catchUpWith = useRef<() => Promise<void>>(async () => {});
  catchUpWith.current = async () => {
    const tried = async <T,>(read: () => Promise<T | null>): Promise<T | null> => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (!mounted.current) return null;
        try {
          const got = await read();
          if (got) return got;
        } catch { /* asked again below */ }
        if (attempt < 2) await new Promise<void>((resolve) => {
          const wake = () => { clearTimeout(timer); sleeping.current.delete(wake); resolve(); };
          const timer = setTimeout(wake, Math.min(GAP_FILL_MS * 2 ** attempt, GAP_RETRY_MAX_MS));
          sleeping.current.add(wake);
        });
      }
      return null;
    };
    const start = feedRef.current;
    if (!start.ready) return;
    /* The pages this run reads are the ones drawn when it began. A read that was asked before the join and lands during the run (a next page, a jump) moves them,
       and its window is not caught up by this run: it stops and asks for one more, which reads the range as it now stands. The run's own `fill` moves neither end. */
    const moved = () => {
      if (feedRef.current.firstPage === start.firstPage && feedRef.current.lastPage === start.lastPage) return false;
      running.current.again = true;
      return true;
    };
    let lastSeq = start.serverLast;
    for (let page = start.firstPage; page <= start.lastPage; page++) {
      let ticket = 0;
      const got = await tried(() => { ticket = ++tickets.current; return api.threadPage(thread, { page }, P, effectList); });
      if (!got || !mounted.current) return;
      const read = absorb(got, ticket);
      if (moved()) return;
      lastSeq = Math.max(lastSeq, read.thread.lastSeq);
      const fresh: Act[] = [];
      for (const a of read.acts) {
        const f = feedRef.current;
        const was = f.shown.get(a.id) ?? f.held.get(a.id);
        if (!was) fresh.push(a);
        else if (JSON.stringify(was) !== JSON.stringify(a)) dispatch({ type: 'live', act: a });
      }
      if (fresh.length > 0 && feedRef.current.tailLoaded) dispatch({ type: 'fill', acts: fresh });
    }
    /* Posts on pages beyond the drawn tail: read as a gap is, on the meter. */
    for (let from = pageRange(feedRef.current.lastPage, P).end + 1; feedRef.current.tailLoaded && from <= lastSeq; ) {
      const at = from;
      const read = await tried(async () => { try { return await readPage({ seq: at }); } catch { return null; } });
      if (!read || !mounted.current) return;
      if (moved()) return;
      lastSeq = Math.max(lastSeq, read.thread.lastSeq);
      if (feedRef.current.tailLoaded) dispatch({ type: 'fill', acts: read.acts.filter((a) => a.seq !== null && a.seq >= at) });
      const next = pageRange(read.page, P).end + 1;
      if (next <= from) break;
      from = next;
    }
  };
  /* The names' reads, until the screen no longer wants them: a join asks again for those left unread, and nothing of one answered. */
  const namesAsked = useRef(new Set<Asking>());
  const askNames = useCallback((ask: () => Promise<boolean>, onLeft?: () => void) => {
    const asking = askAgain(ask, 0, onLeft);
    namesAsked.current.add(asking);
    return () => { asking.stop(); namesAsked.current.delete(asking); };
  }, []);
  const joinedAt = useCallback((which: 'thread' | 'reach') => {
    joined.current[which] = true;
    if (!joined.current.thread || !joined.current.reach || !mounted.current) return;
    joins.current++;
    askCatchUp.current();
    for (const asking of namesAsked.current) asking.again();
  }, []);
  askCatchUp.current = () => {
    if (!mounted.current) return;
    const run = running.current;
    if (run.going) { run.again = true; return; }
    run.going = true;
    void (async () => {
      try {
        do {
          run.again = false;
          await catchUpWith.current().catch(() => { /* left for the next join */ });
        } while (run.again && mounted.current);
      } finally { run.going = false; }
    })();
  };
  useEffect(() => { if (lateRead > 0) askCatchUp.current(); }, [lateRead]);
  useEffect(() => () => { for (const wake of [...sleeping.current]) wake(); }, []);

  /* ----------------------------------------------------------------------- live ---- */
  /* A live Act's follow-up read that goes wrong is dropped: the next read of the page shows what it would have, and nothing is thrown at the page. */
  const quietly = () => {};
  const announcedIds = useRef(new Set<Id>());
  /* Acts whose characters are being read, with the latest version of each that has arrived since. */
  const inflight = useRef(new Map<Id, Act>());
  const lineKey = useRef(0);
  useEffect(() => {
    const announce = (a: Act) => {
      /* New posts only: an unmask or a tally still appears, and is not announced. */
      if (a.kind !== 'post' || announcedIds.current.has(a.id)) return;
      announcedIds.current.add(a.id);
      const name = a.character === null ? lowerFirst(ui.copy.staffWord) : people.current.get(a.character)?.character.name ?? 'a character';
      setLines((l) => [...l, { key: ++lineKey.current, text: `New post by ${name}` }].slice(-ANNOUNCED));
    };
    const listener: ThreadListener = {
      onAct(a) {
        /* A draw or a wash is no post and no line of the thread: the surface it is on is told on its own event (`onSurface`). */
        if (a.kind === 'draw' || a.kind === 'wash') return;
        /* A persona's pass is no place in the thread either: it joins the post's eye, once the persona is known by name. One for a post not on screen is held until it is. */
        if (a.kind === 'seen') {
          const row = seenOf(a);
          if (row !== null) void ensurePeople([row.by]).then(() => takeSeen([row])).catch(quietly);
          return;
        }
        if (a.kind === 'announce' && a.character !== null) void relearnTurns(a.character).catch(quietly);
        if (a.kind === 'placement' && a.payload.verdict === 'placed' && a.targetActId !== null) void adopted(a.targetActId, a.createdAt, a.id).catch(quietly);
        /* A move landing, ending or kept is read into the moves the bands draw from (`heardMove`); the Act then goes its way into the thread. */
        heardMove(a);
        /* A poll, a ballot and a close are no place in the thread: each changes the one poll it names. A voter the poll does not name yet is read once, for the name alone. */
        if (a.kind === 'poll') { polls.pollAct(a); return; }
        if (a.kind === 'poll_close') { polls.closeAct(a); return; }
        if (a.kind === 'ballot') {
          const stranger = polls.ballotAct(a, own.current);
          if (stranger !== null && !people.current.has(stranger)) void api.characters([stranger]).then((found) => polls.named(found), quietly);
          return;
        }
        /* A card play is a tag on its post, never a place in the thread: it is added to the post it names, wherever that post is, once its caster is known. */
        if (a.kind === 'card') {
          void ensurePeople([a.character]).then(() => {
            plays.add([a], { arrived: true });
            /* A rewind that lands while the reader is here comes without its view: read once, kept by its play; the post shows as it was until it is in, then rewound (`readRewinds`). */
            void readRewinds(api, plays, [a], rewinding, () => askCatchUp.current()).then(() => (a.targetActId === null ? undefined : ensurePeople(picturedBy(plays.get(a.targetActId).rewinds))));
            /* A veil on a post of this screen changes who wrote it (or what its row shows) for every reader: the page is read again, and the end is waited for. */
            const f = feedRef.current;
            if (isVeilPlay(a, veils) && a.targetActId !== null && (f.shown.has(a.targetActId) || f.held.has(a.targetActId))) { askCatchUp.current(); setVeilClock((n) => n + 1); }
            return readEffects(api, plays, [a], effects);
          }).catch(quietly);
          return;
        }
        /* An admin's end of a play is no tag: it marks its play reversed in the store, wherever the play is (or waits for it). The end of a veil changes the page the same way. */
        if (a.kind === 'card_end') {
          plays.add([a]);
          /* The end of a lockout spring lifts the stamp it put on; the back it sprang from is ended with it. */
          if (typeof a.targetActId === 'string') {
            const spring = a.targetActId;
            /* Remembered whether or not its spring has been heard: the end may come first, and a spring that arrives ended locks no one. */
            endedSprings.current.add(spring);
            const held = lockouts.current.get(spring);
            if (held) { markLocked(held.who); if (own.current.has(held.who)) void refreshPlayer.current(); }
            else {
              void api.actsById([spring]).then(([found]) => {
                if (!found || found.kind !== 'spring' || found.payload.did !== 'lockedOut' || typeof found.payload.locks !== 'string') return;
                /* A spring the page was read with: if its end is the one the page carries, that lockout is over (any other the page held is not known to be, and stays). */
                if (pageLocks.current.get(found.payload.locks) === found.payload.until) pageLocks.current.delete(found.payload.locks);
                markLocked(found.payload.locks);
                if (own.current.has(found.payload.locks)) void refreshPlayer.current();
              }, quietly);
            }
          }
          if (endsVeil(plays, feedRef.current.shown.keys(), veils, a)) askCatchUp.current();
          /* The end of a play that drew a reply under a post sets the reply on its number: the feed takes it where its number is shown. */
          const ended = typeof a.targetActId === 'string' ? dropNested(a.targetActId) : undefined;
          if (typeof a.targetActId === 'string') heard(a.targetActId, ended?.act.seq ?? null, ended?.act);
          if (ended) dispatch({ type: 'uncut', act: ended.act });
          return;
        }
        /* The post's author opened a box: it is over for every reader, the opening is public, and the box's mark says so (`cardEnds` reads the same Act after a page is read again). */
        if (a.kind === 'open_gift') {
          const opening = openingOf(a);
          if (typeof a.targetActId === 'string') plays.setOpened([a.targetActId], opening ? { [a.targetActId]: opening } : {});
          return;
        }
        /* A card set face down is a back on its post; a spring reveals the back in its place, moving no mark (the card mechanic's design). */
        if (a.kind === 'set' || a.kind === 'spring') {
          /* A lockout spring stamps LOCKED OUT on the character it locks, for this thread, until its time (or an admin's end of it). */
          if (a.kind === 'spring' && a.payload.did === 'lockedOut' && typeof a.payload.locks === 'string' && typeof a.payload.until === 'string') {
            const who = a.payload.locks;
            lockouts.current.set(a.id, { who, until: a.payload.until });
            if (own.current.has(who)) void refreshPlayer.current();
            void ensurePeople([who]).then(() => markLocked(who), quietly);
          }
          void ensurePeople([a.character]).then(() => {
            plays.add([a], { arrived: true });
            if (a.kind === 'set') return api.myFaceDown([a.id]).then((faces) => { plays.setFaces(faces); }, () => {});
            return undefined;
          }).catch(quietly);
          return;
        }
        /* An edit of a reply drawn under a post, or any Act about it, is the reply again under its own id. */
        const under = nestedBy(a.id);
        if (under) { putNested(under.parent, under.under.play, a); return; }
        const f = feedRef.current;
        if (f.shown.has(a.id) || f.held.has(a.id)) { dispatch({ type: 'live', act: a }); return; }
        if (a.seq === null) return;
        if (f.ready && a.seq <= f.baseEnd) return;
        const pending = inflight.current.get(a.id);
        if (pending) { inflight.current.set(a.id, newer(pending, a)); return; }
        inflight.current.set(a.id, a);
        void ensurePeople([a.character]).then(() => {
          const latest = inflight.current.get(a.id)!;
          inflight.current.delete(a.id);
          enter(latest);
          hearReturn(latest);
          dispatch({ type: 'live', act: latest });
          if (feedRef.current.ready) announce(latest);
        }).catch(() => { inflight.current.delete(a.id); });
      },
      onUnder(parent, play, a) {
        /* The reply is drawn under its post and never at the tail: it is heard on this event alone, never as an Act, and its number is left empty. */
        void ensurePeople([a.character]).then(() => {
          /* A post like any other to its author's entrance and return, whether it is drawn under its post or has its number back: its number orders it. */
          enter(a);
          hearReturn(a);
          if (plays.get(parent).plays.some((p) => p.id === play && (p.reversed || p.opened || p.cut !== undefined))) { dispatch({ type: 'live', act: a }); return; }
          heard(play, a.seq);
          putNested(parent, play, a);
          if (a.seq !== null) dispatch({ type: 'cut', seq: a.seq });
          const at = feedRef.current.shown.get(parent)?.seq;
          if (at === undefined || announcedIds.current.has(a.id)) return;
          announcedIds.current.add(a.id);
          const name = a.character === null ? lowerFirst(ui.copy.staffWord) : people.current.get(a.character)?.character.name ?? 'a character';
          setLines((l) => [...l, { key: ++lineKey.current, text: `New post by ${name}, cut in under post ${at}` }].slice(-ANNOUNCED));
        }).catch(quietly);
      },
      onEffect(play) {
        /* A saved state is read where it is kept, by the play it names: the post author's newest version is what every reader loads. */
        void api.effectStates([play]).then((saved) => plays.setStates(saved), () => { /* the next save is heard again */ });
      },
      onSurface(play, covered) {
        /* A draw or a wash landed: the cells it covers now, for every wall of the page; the live Acts of the play alone, and only if they are drawn (a wall that was near). */
        plays.setSurfaces({ [play]: { covered } });
        if (plays.wantsSurface(play)) void readSurface(api, plays, play);
      },
      onJoined() { joinedAt('thread'); },
      onPoll(e) { polls.counts(e); },
      onTally(act, t) {
        const grew = tallies.merge(act, t);
        if (!grew) return;
        const f = feedRef.current;
        const here = f.shown.get(act) ?? f.held.get(act) ?? nestedBy(act)?.under.act;
        const landed = (character: Id | null) => { if (character !== null && own.current.has(character)) reactionLanded.current(); };
        if (here) { landed(here.character); return; }
        /* An Act on another page: who wrote it is read through the batching, bounded loader shared with the quotes. */
        void actLoader(api).ask(act).then((x) => landed(x?.character ?? null));
      },
    };
    const off = api.subscribeThread(thread, listener);
    return () => { off(); joined.current.thread = false; };
  }, [api, thread, ensurePeople, enter, hearReturn, tallies, polls, plays, effects, rewinding, veils, ui.copy.staffWord, joinedAt, nestedBy, putNested, dropNested, heard, markLocked, relearnTurns, heardMove, adopted, takeSeen]);

  /* A play beyond a post is announced on `reach`, which every signed-in page hears, since it is played from a post in some other thread
     as often as this one (a character's) and on The System's announcements thread (a board's). This page keeps the plays whose target it
     shows: this thread, this thread's board, or a character with a post in view; the rest are dropped, so its memory is its screen's.
     It then reads the play as it reads one on its own thread (the caster's name first), so the mark is drawn the same. */
  useEffect(() => {
    const off = api.subscribeReach({
    onJoined() { joinedAt('reach'); },
    onPlay(a) {
      /* The end of a play beyond a post names only its play: the store marks it if the play is one this page keeps, and holds it otherwise. */
      if (a.kind === 'card_end') { plays.add([a]); return; }
      if (a.kind !== 'card') return;
      const reach = a.payload.reach;
      const shown = reach === 'thread' ? a.payload.thread === thread
        : reach === 'board' ? boardOf.current !== null && a.payload.board === boardOf.current
        /* A duel is on its caster too, so a page showing either of the two takes it. */
        : reach === 'character' ? typeof a.payload.character === 'string' && (people.current.has(a.payload.character) || (a.character !== null && duels.has(String(a.payload.card)) && people.current.has(a.character))) : false;
      if (!shown) return;
      /* A heart or an unban changed the character's postbit as it landed: read it again, so its warn bar and ban are drawn as they stand. */
      if (reach === 'character' && barMoves(instance.cards.find((c) => c.key === a.payload.card))) void knowAgain([a.payload.character as Id]).catch(quietly);
      void ensurePeople([a.character]).then(() => { plays.add([a], { arrived: true }); return readEffects(api, plays, [a], effects); }).catch(quietly);
    },
    });
    return () => { off(); joined.current.reach = false; };
  }, [api, thread, ensurePeople, knowAgain, instance.cards, plays, duels, effects, joinedAt]);

  /* The page's one timer for veils: when the soonest veil still up ends, the page is read again, since nothing says so on the channel. Re-armed as plays come and go. */
  useEffect(() => {
    if (veils.size === 0) return undefined;
    const next = nextVeilEnd(plays, feed.shown.keys(), veils, api.now());
    if (next === null) return undefined;
    const timer = setTimeout(() => { askCatchUp.current(); setVeilClock((n) => n + 1); }, Math.min(TIMER_MOST, Math.max(0, next - api.now()) + VEIL_READ_GRACE_MS));
    return () => clearTimeout(timer);
  }, [api, veils, plays, feed.shown, veilClock]);

  /* At the bottom of the last page, held Acts come in, sliding. */
  useEffect(() => {
    if (feed.ready && atBottom && feed.tailLoaded && feed.held.size > 0) stamp.release(feed, false);
  }, [feed, atBottom, stamp.release]);

  /* A gap that does not fill (a broadcast that never came) is read from the server. The effect depends
     on where the gap starts and nothing that a live Act changes, so a busy thread does not restart its
     timer with every Act; where it ends is read when it fires. */
  const gapStart = useMemo(() => {
    if (!feed.ready || !feed.tailLoaded || feed.held.size === 0) return null;
    const first = ordered(feed.held)[0]!.seq!;
    const end = shownEnd(feed);
    return first > end + 1 ? end + 1 : null;
  }, [feed]);
  /* Which gap has waited its time: only then does the bar offer the held posts, so an Act a moment ahead of its predecessor does not flash it. */
  const [gapWaited, setGapWaited] = useState<number | null>(null);
  const readGap = useCallback(async (start: number) => {
    /* The gap is read from the page that holds its start; a gap longer than a page takes a read for each page it spans. */
    const acts: Act[] = [];
    for (let from = start; from <= feedRef.current.knownLast; ) {
      const read = await readPage({ seq: from });
      acts.push(...read.acts.filter((a) => a.seq !== null && a.seq >= from && a.seq <= feedRef.current.knownLast));
      const next = pageRange(read.page, P).end + 1;
      if (next <= from) break;
      from = next;
    }
    dispatch({ type: 'fill', acts });
  }, [P, readPage]);
  const gapAsked = useRef<Asking | null>(null);
  useEffect(() => {
    if (gapStart === null) { setGapWaited(null); return; }
    /* One that came back short is asked again; leaving or filling the gap ends it. One the server refuses is left (`askAgain`): the bar still offers the held posts, and pressing it, the next join, or a new post past the gap (below) reads the gap. */
    const asking = askAgain(() => {
      setGapWaited(gapStart);
      return readGap(gapStart).then(() => false);
    }, GAP_FILL_MS);
    gapAsked.current = asking;
    return () => { asking.stop(); gapAsked.current = null; };
  }, [gapStart, readGap]);
  /* Another post held past a gap that was left asks for it once more (so does one taken out of the held, which costs one paced read). */
  useEffect(() => { gapAsked.current?.once(); }, [feed.held.size]);

  /* ---------------------------------------------------------------- derived things ---- */
  const index = useCallback((id: Id): Located | undefined => {
    const a = feedRef.current.shown.get(id) ?? feedRef.current.held.get(id) ?? nestedBy(id)?.under.act;
    return a && a.seq !== null ? { thread: a.thread, seq: a.seq } : undefined;
  }, [nestedBy]);
  /* The words a post shows now: its rewound version's while a rewind is live and has landed (Time Machine design, 4.4: a quote is of what the reader sees), else its own. */
  const keeps = useMemo(() => keepingKeys(instance.cards), [instance.cards]);
  const quote = useCallback((a: Act) => composer.current?.quote(a.id, text((rewoundOf(plays.get(a.id), api.now(), keeps, landingsOf(plays).state(a.id).withheld)?.rewind.version ?? a).currentPayload.body)), [plays, api, keeps]);
  /* Highlight-to-quote: a selection's words go in as typed, and the post is found by the number its article carries. */
  const quoteSelected = useCallback((a: Act, words: string) => composer.current?.quote(a.id, words, true), []);
  const changed = useCallback((a: Act) => {
    const under = nestedBy(a.id);
    if (under) putNested(under.parent, under.under.play, a);
    else dispatch({ type: 'live', act: a });
  }, [nestedBy, putNested]);
  const catchUp = useCallback(() => askCatchUp.current(), []);
  const underOf = useCallback((id: Id) => nestedBy(id)?.parent, [nestedBy]);
  const canReply = systemBoard === false;
  /* The HUD's Reveal starts on this thread, except on The System's board (and until the board is known), where a meta act is not made. It is cleared when the screen goes. */
  useShowOpenThread(systemBoard === false && feed.summary ? { id: thread, title: feed.summary.title, board: feed.summary.board } : null);
  const seenByPost = useMemo<ReadonlyMap<Id, readonly Seen[]>>(() => new Map(seenHeld.current), [seenTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const visits = useMemo<ReadonlyMap<Id, Visit>>(() => new Map(visitsHeld.current), [visitTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const answered = useMemo<ReadonlyMap<Id, Visit>>(() => new Map(answersHeld.current), [visitTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const authorOf = useMemo<ReadonlyMap<Id, Id | null>>(() => new Map(authorsHeld.current), [visitTick]); // eslint-disable-line react-hooks/exhaustive-deps
  /* What the bands draw from: the moves held, as a map made again when one moves. Made after the first page is absorbed (the reducer's initializer), so the first frame holds the moves it carried. */
  const moves = useMemo<ReadonlyMap<Id, MoveNow>>(() => new Map(movesHeld.current), [moveTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const holdsMoves = moves.size > 0;
  /* A sentence names its boards by these; left unread (`askAgain`), it says "a board". */
  useEffect(() => {
    if (!holdsMoves) return;
    let live = true;
    const stop = askNames(() => api.boardNames().then((names) => { if (live) setBoardNames(names); return true; }));
    return () => { live = false; stop(); };
  }, [api, holdsMoves, askNames]);
  /* The debuted staff's names, which a nomination's sentence names its nominee by: read once, when the screen first holds a nomination, and asked again as the boards' names are. Left unread, the sentence names no one (`staffUnread`), and goes on doing so while a join asks again. */
  const holdsNomination = [...moves.values()].some((m) => m.kind === 'nameSuccessor');
  const [staffNames, setStaffNames] = useState<ThreadContext['staffNames']>(undefined);
  const [staffUnread, setStaffUnread] = useState(false);
  useEffect(() => {
    if (!holdsNomination) return;
    let live = true;
    const stop = askNames(() => api.staffNames().then((names) => { if (live) setStaffNames(names); return true; }), () => setStaffUnread(true));
    return () => { live = false; stop(); };
  }, [api, holdsNomination, askNames]);
  const veiled = useMemo<ReadonlyMap<Id, Veiled>>(() => new Map(veiledHeld.current), [veilTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const context = useMemo<ThreadContext | null>(
    () => (feed.summary ? { thread, perPage: P, summary: feed.summary, tallies, polls, mine, plays, origin, originPlays, originPolls, seen: seenByPost, visits, answered, authorOf, veiled, moves, boardNames, staffNames, staffUnread, underOf, heldAct, nameOf, standIn, staffOf, faceOf, personOf, pronounsOf, know: ensurePeople, knowAgain, catchUp, observer, quote: canReply ? quote : null, changed } : null),
    [thread, P, feed.summary, tallies, polls, mine, plays, origin, originPlays, originPolls, seenByPost, visits, answered, authorOf, veiled, moves, boardNames, staffNames, staffUnread, underOf, heldAct, nameOf, standIn, staffOf, faceOf, personOf, pronounsOf, ensurePeople, knowAgain, catchUp, observer, canReply, quote, changed],
  );
  const shown = useMemo(() => ordered(feed.shown), [feed.shown]);
  /* Each board card goes under the newest shown Act written before it (the first, for one older than every Act shown). */
  const cardsAfter = useMemo(() => {
    const out = new Map<Id, Act[]>();
    if (boardCards.size === 0 || shown.length === 0) return out;
    /* A card older than every Act shown is on an earlier page, unless the first page is the one shown: it opens the thread, so a card before its first post is its. */
    const opens = feed.firstPage <= 1;
    for (const c of [...boardCards.values()].sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt) || (x.id < y.id ? -1 : 1))) {
      const at = Date.parse(c.createdAt);
      if (at < Date.parse(shown[0]!.createdAt) && !opens) continue;
      let under = shown[0]!;
      for (const a of shown) if (Date.parse(a.createdAt) <= at) under = a;
      out.set(under.id, [...(out.get(under.id) ?? []), c]);
    }
    return out;
  }, [boardCards, shown, feed.firstPage]);
  const quotableAt = useCallback((seq: number) => {
    /* A reply drawn under a post is a post of the screen as any, found by its own number. */
    const a = shown.find((x) => x.seq === seq) ?? [...nested.current.values()].find((u) => u.act.seq === seq)?.act;
    /* A post under a live no-quote offers nothing to quote: read from the plays as they are when the selection is made. */
    return a && (a.kind === 'post' || a.kind === 'spin') && !quoteStopped(plays.get(a.id).plays, instance) ? a : undefined;
  }, [shown, plays, instance]);

  /* The last post shown, to quote from the toolbar (the thread's latest only when its tail is on screen). */
  const lastPost = useMemo(() => {
    for (let i = shown.length - 1; i >= 0; i--) {
      const a = shown[i]!;
      if (a.kind === 'post' || a.kind === 'spin') return a;
    }
    return null;
  }, [shown]);
  /* Drawn again when the last post's plays change, so a no-quote that lands or is reversed there takes the toolbar's Quote away or gives it back; one that merely runs out is seen at the next such draw or page read, not at its end. The server's guard decides a quote regardless. */
  const lastPlays = usePlays(plays, lastPost?.id ?? '');
  /* The last post's words as it shows them: its rewound version's while a rewind is live, redrawn at the rewind's end. */
  const lastRewound = useRewound(plays, lastPost?.id ?? '');
  const latest = useMemo(
    () => (lastPost && !quoteStopped(lastPlays.plays, instance) ? { id: lastPost.id, body: text((lastRewound?.rewind.version ?? lastPost).currentPayload.body) } : null),
    [lastPost, lastPlays, lastRewound, instance],
  );

  /* A reply the player just made: it lands at the foot (use-stamp.ts), or, when the foot is not loaded, its page is opened. Focus goes to it once it shows, and the polite region says so at once.
     `pressed`: a button sent it, and that press has sounded the click for the move. `quiet`: a reply found later, so it takes its place and nothing moves to it, neither focus nor the page. */
  const posted = async (a: Act, pressed: boolean, quiet: boolean) => {
    const heardOf = announcedIds.current.has(a.id);
    announcedIds.current.add(a.id);
    if (!quiet || !heardOf) setLines((l) => [...l, { key: ++lineKey.current, text: 'Reply posted' }].slice(-ANNOUNCED));
    try { await ensurePeople([a.character]); } catch { /* shown as "A character"; the post is not lost */ }
    enter(a);
    hearReturn(a);
    dispatch({ type: 'live', act: a });
    if (a.seq !== null && !quiet) scrollTo.current = { seq: a.seq, scroll: false, focus: true };
    /* The feed does not hold this Act yet: the release is judged against the one that will. */
    if (feedRef.current.tailLoaded) stamp.release(feedReducer(feedRef.current, { type: 'live', act: a }), true);
    else if (a.seq !== null && !quiet) {
      awaited.current = a.seq;
      postLandings.expect(thread, performance.now());
      navigate(threadHref(thread, pageOf(a.seq, P), a.seq), { clicked: pressed });
    }
  };
  /* Which kind of board this is, read again after it could not be. */
  const readBoard = async () => {
    try {
      const boardId = feedRef.current.summary?.board;
      const board = boardId ? await api.board(boardId) : null;
      setSystemBoard(board ? board.isSystem : null);
      setBoardUnread(!board);
    } catch { setBoardUnread(true); }
  };

  /* The bar is fixed, so it is mounted in the frame, outside every jolted part (frame/glass-host.ts); with no frame it stays in place. */
  const glassHost = useContext(GlassHostCtx);
  const drawBar = (el: ReactElement) => glassHost ? createPortal(el, glassHost) : el;

  /* The bar's way out: read what is missing before the held posts if there is a gap (and show them anyway if it cannot be read). */
  const showHeld = async () => {
    const f = feedRef.current;
    let first = ordered(f.held)[0]?.seq ?? null;
    if (gapStart !== null) {
      try { await readGap(gapStart); first = gapStart; } catch { /* shown as they are; a reload reads the rest */ }
    }
    dispatch({ type: 'release', slide: false, force: true });
    if (first !== null) scrollTo.current = { seq: first, scroll: true, focus: false };
  };

  /* ------------------------------------------------------------------------- render ---- */
  if (!context || !feed.summary) return <div className="kb-thread" aria-busy="true" />;

  const summary = feed.summary;
  const lastPage = pageOf(feed.knownLast, P);
  const waiting = waitingPosts(feed);
  let bar: { readonly href: string | null; readonly text: string } | null = null;
  /* Whenever posts are held and the screen is not about to show them by itself: at the bottom with no gap it does, and after a gap has waited its time it does not. A release waiting for its stamp is about to show them wherever the reader is. */
  const comesByItself = atBottom && feed.tailLoaded && (gapStart === null || gapWaited !== gapStart);
  if (waiting && !comesByItself && !stamp.coming) {
    const noun = `${waiting.count} new ${waiting.count === 1 ? 'post' : 'posts'}`;
    if (feed.tailLoaded) bar = { href: null, text: noun };
    else {
      /* On an earlier page: say which page the new posts are on, and lead there. */
      const lo = pageOf(waiting.first, P);
      const hi = pageOf(waiting.last, P);
      bar = { href: threadHref(thread, lo, waiting.first), text: `${noun} on ${hi === lo ? `page ${lo}` : `pages ${lo} to ${hi}`}` };
    }
  }

  /* The board's name for the crumb: the page's own board, or the frame's list of boards (boot's) by the thread's board. Neither known, the crumb leaves it out. */
  const crumbBoard = doc.board ?? boot?.boards.find((b) => b.id === summary.board) ?? null;

  /* "Jump to latest" leads to the last number that is an ordinary post: a cut number is a reply drawn under a post elsewhere, and the page of its number has no post of it. Known cuts are the feed's and those of the replies drawn. */
  const drawnSeqs = new Set([...nested.current.values()].map((u) => u.act.seq));
  let newest = feed.knownLast;
  while (newest > 1 && (feed.cut.has(newest) || drawnSeqs.has(newest))) newest--;

  const pager = (where: 'top' | 'bottom') => lastPage > 1 && (
    <nav className="kb-pager kb-small" aria-label={`Pages, ${where}`}>
      <span className="kb-pager-where">{feed.lastPage > feed.firstPage ? `Pages ${feed.firstPage} to ${feed.lastPage}` : `Page ${feed.firstPage}`} of {lastPage}</span>
      {pageList(feed.firstPage, lastPage).map((p, i) => p === null
        ? <span key={`gap${i}`} aria-hidden="true">…</span>
        : p === feed.firstPage && feed.lastPage === feed.firstPage
          ? <span key={p} className="kb-pager-here" aria-current="page">{p}</span>
          : <Link key={p} to={threadHref(thread, p)} aria-label={`Page ${p}`}>{p}</Link>)}
      <Link to={threadHref(thread, pageOf(newest, P), newest)} onClick={() => dispatch({ type: 'release', slide: false, force: true })}>Jump to latest</Link>
    </nav>
  );

  return (
    <div className="kb-thread" data-kb-thread={thread} data-kb-known={feed.knownLast} aria-busy={busy || undefined}>
      <RandomEvent />
      <p className="kb-crumb"><Link to="/">Index</Link> › {crumbBoard && <><Link to={`/b/${crumbBoard.slug}`}>{crumbBoard.name}</Link> › </>}{summary.title}</p>
      <ActIndex.Provider value={index}>
        <ThreadCtx.Provider value={context}>
          <CueProvider memory={cueMemory}>
          <LensProvider admin={admin} onCast={takeCast}>
            <ThreadHead pager={pager('top')} />
            <div className="kb-acts">
              {/* The 2003 table's column head, over side-by-side posts; each article names its own author for a screen reader. */}
              {layout === 'side' && (
                <div className="kb-acts-head" aria-hidden="true">
                  <span>Author</span>
                  <span>Message</span>
                </div>
              )}
              {shown.map((a) => {
                const under = nested.current.get(a.id);
                return <Fragment key={a.id}><ActArticle act={a} person={a.character ? people.current.get(a.character) : undefined} layout={layout} slid={feed.slid.has(a.id)} nested={under} nestedPerson={under?.act.character ? people.current.get(under.act.character) : undefined} />{(cardsAfter.get(a.id) ?? []).map((c) => <BoardCardLine key={c.id} card={c} />)}</Fragment>;
              })}
            </div>
          </LensProvider>
          </CueProvider>
        </ThreadCtx.Provider>
      </ActIndex.Provider>
      {canReply && <SelectionQuote actOf={quotableAt} quote={quoteSelected} />}
      <div ref={endRef} className="kb-thread-end" data-kb-end="" aria-hidden="true" />
      {!feed.tailLoaded && (
        <p className="kb-thread-continue">
          <Link
            to={threadHref(thread, feed.lastPage + 1)}
            onClick={(e) => { e.preventDefault(); void continueTo(); }}
          >Continue to page {feed.lastPage + 1}</Link>
        </p>
      )}
      {/* Follow sits after the last post, where a reader decides whether to keep up (the board draws no control above the thread), in the bottom pager's row, at its right. */}
      <div className="kb-thread-below">
        {pager('bottom')}
        {player.session.signedIn && <FollowControl thread={thread} following={doc.following} />}
      </div>
      {systemBoard !== null && (
        <ActIndex.Provider value={index}>
          <ThreadCtx.Provider value={context}>
            {systemBoard ? <SystemBoardNote /> : <Composer ref={composer} thread={thread} board={summary.board} latest={latest} onPosted={(a, pressed, quiet) => void posted(a, pressed, quiet)} />}
          </ThreadCtx.Provider>
        </ActIndex.Provider>
      )}
      {systemBoard === null && boardUnread && (
        <p className="kb-composer-note kb-notice" data-kb-tone="refusal">
          The board this thread is on could not be read, so the reply box is left out. <button type="button" className="kb-link-button" onClick={() => void readBoard()}>Try again</button>
        </p>
      )}
      <PresenceBox place={{ kind: 'thread', thread }} heading="Users browsing this thread" snapshot={doc.presence} />
      <div className="kb-visually-hidden" role="status" aria-live="polite" aria-atomic="false">
        {lines.map((l) => <p key={l.key}>{l.text}</p>)}
      </div>
      {bar && drawBar(
        <div className="kb-new-bar">
          {bar.href
            ? <BoardButton glyph="down" primary to={bar.href}>{bar.text}</BoardButton>
            : <BoardButton glyph="down" type="button" primary onClick={() => void showHeld()}>{bar.text}</BoardButton>}
        </div>,
      )}
    </div>
  );
}
