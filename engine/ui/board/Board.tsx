/**
 * A board's thread list: the threads in bump order, twenty to a page, with NEW from the player's
 * own reading rows, HOT from the instance's setting, replies, hourly views, the characters who
 * started and last posted, pages, "first unread" and "spun from". On a phone each row is a card.
 *
 * Everything a row shows is public or the player's own reading row: NEW says only that this player
 * has posts to read, and no row marks a thread as the player's own ("A response never proves a
 * private fact"). Views are the hourly character views, the same number for every signed-in player.
 *
 * The page is `?page=N`; a page past the end shows the last. Twenty threads to a page is this
 * screen's own constant: `postsPerPage` counts posts inside a thread, and a list of threads is paged
 * for a different reason (the list's weight on a phone), so the two do not share a setting.
 *
 * The list is live but never reorders under the reader: `api.subscribeBoard` sends a thread's row
 * whenever a placed Act lands in it. A row the page shows takes the new replies, Last post, HOT and
 * NEW in place; a thread off the page, or one whose bump would put it above the row shown before it,
 * counts toward the bar above the list ("N threads have new posts"), whose Show reads the page again.
 * Pins and stickies never count, and neither does a moved-thread stub.
 *
 * The board's topic also sends `moved` when a thread leaves for another board: the stub the board's next read would list. A thread the page
 * shows (row, pin or sticky) leaves the list and leaves the bar's count, and the stub is drawn with the page's other stubs, newest first, on
 * the first page, where board_page lists them; a stub is its own group below the rows, so it cannot take the row's place there. A row that
 * reaches this board's topic after a stub the page shows (the document's, or a live `moved`) is newer, since one channel delivers in send
 * order: the thread was moved back, and the next read would draw it as a thread. So a row for its thread means the thread is back: the stub
 * goes, and the thread counts toward the bar as an off-page thread, drawn as a row from Show.
 *
 * `gone` (a thread left and this board lists no stub for it) takes its row, pin, sticky, stub and waiting entry off the page; `changed` (more than 50
 * threads moved at once, so no per-thread events) makes the bar say "This board has changed" in place of the count, with the same Show.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useKayfa } from '../context.tsx';
import { lowerFirst } from '../copy-words.ts';
import type { Act, Board, BoardClosed, BoardPage, BoardStub, Character, Id, PinnedThread, ThreadSummary } from '../data/api.ts';
import { useUntil } from '../cards/Effects.tsx';
import { LensProvider } from '../cards/Lens.tsx';
import { PostMarks } from '../cards/Marks.tsx';
import { useReachShown } from '../cards/PlayActions.tsx';
import { createPlays, duelCards, effectCards, homeOf, hydrate, livePlays, playOf, readEffects, type Plays } from '../cards/plays.ts';
import { createMine, type Mine } from '../reactions/mine.ts';
import { OriginLink } from '../spin/OriginLink.tsx';
import { SpinForm, useSpinDrafts } from '../spin/SpinForm.tsx';
import { createTallies, type Tallies } from '../thread/tallies.ts';
import type { SpinOrigin } from '../thread/Post.tsx';
import { Ago, Byline, pageList, useIsAdmin, useSignedIn } from '../mini.tsx';
import { RandomEvent } from '../events/RandomEvent.tsx';
import { FrontDoor } from '../front-door/FrontDoor.tsx';
import { Link, useRouterInternals } from '../router.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { MoveNotice } from './MoveNotice.tsx';
import { PresenceBox } from '../presence/PresenceBox.tsx';
import { NewThread } from './NewThread.tsx';
import { Folder, folderState } from './Icons.tsx';
import './board.css';
import { BoardButton } from '../button/BoardButton.tsx';
import { PageTitle } from '../title.ts';

/** Threads to a page of a board's list. */
export const THREADS_PER_PAGE = 20;

interface Loaded {
  readonly board: Board;
  readonly threads: readonly ThreadSummary[];
  readonly total: number;
  readonly page: number;
  readonly reading: Readonly<Record<Id, number>>;
  readonly views: Readonly<Record<Id, number>>;
  readonly characters: ReadonlyMap<Id, Character>;
  /** Page 1's pinned threads (Main Event's kind): drawn above its rows, taking none of its slots. Empty on every other page. */
  readonly pins: readonly PinnedThread[];
  /** Page 1 of the staff board's pinned staff threads (an announcement's sticky): drawn first, taking none of its slots, and left out of the rows below. Empty on every other page. */
  readonly stickies: readonly ThreadSummary[];
  /** The threads moved away within the instance's `movedStubDays`, drawn under the board's own rows on page one (the later pages have none). */
  readonly stubs: readonly BoardStub[];
}

const threadHref = (thread: Id, page: number, seq?: number) => `/t/${thread}?page=${page}${seq === undefined ? '' : `#post-${seq}`}`;
const pageOf = (seq: number, perPage: number) => Math.max(1, Math.ceil(seq / perPage));

/**
 * The board screen draws its document (the forum-load plan, Task 13): the page the router loaded, whole on the first frame. A page turn is a
 * navigation, so the old page stays until the next has landed and this screen is given the next page's document. Signed out, the loader's
 * marker is the front door.
 */
export function BoardScreen({ slug, doc }: { readonly slug: string; readonly doc: ScreenDoc<BoardPage> }) {
  if (isSignedOutDoc(doc)) return <FrontDoor />;
  if (doc.closed) return <ClosedBoard key={slug} board={doc.board} closed={doc.closed} />;
  return <BoardView key={slug} slug={slug} doc={doc} />;
}

/**
 * A closed board (merged into another, or made by a move that was reversed): its name, and one plain line that links to the board that took its threads. No list, no New Thread
 * and no description: there is nothing to do here but go on, and the line says where. It is the glass's own plain words, never in character ("The fiction may lie; the log never does").
 */
export function ClosedBoard({ board, closed }: { readonly board: Board; readonly closed: BoardClosed }) {
  const go = (to: { readonly slug: string; readonly name: string }) => <Link to={`/b/${encodeURIComponent(to.slug)}`}>{to.name}</Link>;
  /* The words say what happened (merged into X) and, when X was closed too, where its threads are now (the first open board). */
  const open = closed.goesTo;
  const first = closed.mergedInto ?? closed.fallback;
  let line: React.ReactNode;
  if (closed.mergedInto) line = <>This board was merged into {go(closed.mergedInto)}.{open && open.id !== closed.mergedInto.id && <> That board was closed too; its threads are in {go(open)}.</>}</>;
  else if (open ?? first) line = <>This board was closed. Its threads are in {go((open ?? first)!)}.</>;
  else line = <>This board was closed. Its threads were moved to other boards; look for them on the <Link to="/">index</Link>.</>;
  return (
    <div className="kb-board kb-board-closed" data-kb-board={board.slug}>
      <p className="kb-crumb"><Link to="/">Index</Link> › {board.name}</p>
      <PageTitle page={board.name} />
      <h1 className="kb-heading kb-board-title">{board.name}</h1>
      <p className="kb-board-closed-line">{line}</p>
    </div>
  );
}

function BoardView({ slug, doc }: { readonly slug: string; readonly doc: BoardPage }) {
  const { api, settings, ui, instance } = useKayfa();
  /* The board's own card plays (its banner's) and its pins' plays, with their tallies and the reader's reactions, for their marks and the Lens. */
  const plays = useMemo(() => createPlays(duelCards(instance)), [instance]);
  const tallies = useMemo(() => createTallies(), []);
  const mine = useMemo(() => createMine(), []);
  const effects = useMemo(() => effectCards(ui), [ui]);
  /* A play's Spin, from the banner's Lens or a pin's: its form opens under the banner. */
  const [spinOrigin, setSpinOrigin] = useState<SpinOrigin | null>(null);
  const drafts = useSpinDrafts();
  /* Only an admin's Lens offers "End this card": the page asks once. */
  const signedIn = useSignedIn(api);
  const admin = useIsAdmin(api, signedIn);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownPage = useRef<number | null>(null);

  /*
   * The document into the stores: the banner's and the pins' plays with their states, tallies and the reader's reactions. The first frame is
   * whole, so the first document goes in during the first render, into stores nothing listens to yet. A later document (a page turn) goes in
   * in a layout effect, before paint: a store with listeners notifies as it is written, which a render must not do.
   */
  const hydrated = useRef<BoardPage | null>(null);
  const hydrate1 = (d: BoardPage) => {
    const marked: readonly Act[] = [...d.banner.map((p) => p.act), ...d.pins.map((p) => p.act)];
    /* A board page's plays are board- and thread-reach (banner, pins), which `post_kinds` never counts: no counts are passed, and the store counts the plays it holds. */
    hydrate(plays, marked, d.states, d.releases);
    for (const [id, t] of Object.entries(d.tallies)) tallies.merge(id, t);
    for (const a of marked) mine.merge(a.id, d.mine.filter((r) => r.act === a.id));
  };
  if (hydrated.current === null) { hydrated.current = doc; hydrate1(doc); }
  useLayoutEffect(() => {
    if (hydrated.current === doc) return;
    hydrated.current = doc;
    hydrate1(doc);
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps -- the stores are this view's own and never change
  /* The rows the board's topic has sent since this document (`row`), by thread: a row the page shows takes the newer one in place. A new document starts over. */
  const [live, setLive] = useState<{ readonly doc: BoardPage; readonly rows: ReadonlyMap<Id, ThreadSummary>; readonly waiting: ReadonlySet<Id>; readonly moved: ReadonlyMap<Id, BoardStub>; readonly back: ReadonlySet<Id>; readonly gone: ReadonlySet<Id>; readonly changed: boolean }>(() => ({ doc, rows: new Map(), waiting: new Set(), moved: new Map(), back: new Set(), gone: new Set(), changed: false }));
  const fresh = live.doc === doc ? live : { doc, rows: new Map<Id, ThreadSummary>(), waiting: new Set<Id>(), moved: new Map<Id, BoardStub>(), back: new Set<Id>(), gone: new Set<Id>(), changed: false };
  /* The document's characters by id: built when the document changes, not on each row. */
  const byId = useMemo(() => new Map(doc.characters.map((c) => [c.id, c] as const)), [doc]);
  const state = useMemo<Loaded>(() => {
    const take = (t: ThreadSummary) => fresh.rows.get(t.id) ?? t;
    const here = (t: ThreadSummary) => !fresh.moved.has(t.id) && !fresh.back.has(t.id) && !fresh.gone.has(t.id);
    return {
      board: doc.board, threads: doc.threads.filter(here).map(take), total: doc.total, page: doc.page, reading: doc.reading, views: doc.views,
      characters: byId, pins: doc.pins.filter((p) => here(p.thread)).map((p) => (fresh.rows.has(p.thread.id) ? { ...p, thread: take(p.thread) } : p)), stickies: doc.stickies.filter(here).map(take),
      stubs: fresh.moved.size === 0 && fresh.back.size === 0 && fresh.gone.size === 0 ? doc.stubs : [...(doc.page === 1 ? [...fresh.moved.values()].reverse() : []), ...doc.stubs.filter((s) => !fresh.moved.has(s.thread) && !fresh.back.has(s.thread) && !fresh.gone.has(s.thread))],
    };
  }, [doc, byId, fresh.rows, fresh.moved, fresh.back, fresh.gone]);
  /* A page turn is a navigation to the next page's document: what a spin form held open belonged to the page before. */
  useEffect(() => setSpinOrigin(null), [doc]);

  /* Characters named by a live play, beside the document's. */
  const [extra, setExtra] = useState<ReadonlyMap<Id, Character>>(() => new Map());
  const characters = useMemo(() => (extra.size === 0 ? byId : new Map([...byId, ...extra])), [byId, extra]);
  const loaded = useMemo<Loaded>(() => ({ ...state, characters }), [state, characters]);

  /* A board card is announced on `reach`, which every signed-in page hears, and not on this board's own topic: this banner keeps the
     plays on its board and drops the rest. The caster is read first, so the mark names them as the banner reads one on load. */
  const boardId = doc.board.id;
  useEffect(() => api.subscribeReach({
    onPlay(a) {
      /* The end of a play names only its play: the store marks it if it is one this banner keeps, and holds it otherwise. */
      if (a.kind === 'card_end') { plays.add([a]); return; }
      if (a.kind !== 'card' || a.payload.reach !== 'board' || a.payload.board !== boardId) return;
      void (async () => {
        const who = a.character === null ? [] : await api.characters([a.character]).catch(() => []);
        if (who.length) setExtra((m) => new Map([...m, ...who.map((c) => [c.id, c] as const)]));
        plays.add([a]);
        await readEffects(api, plays, [a], effects);
      })().catch(() => { /* the next read of the board shows it */ });
    },
  }), [api, boardId, plays, effects]);

  /*
   * The board's topic sends a thread's row as it is listed, on each post. A thread the page shows (a row, a pin or a sticky) takes it in
   * place and never moves; one the page does not show, or one whose Last post is now later than the row shown before it, would sit
   * elsewhere in a new read, so it waits behind the bar (a pin or a sticky never waits: it is drawn above the list wherever it falls).
   * A row may come twice or out of order: the one with the later Last post is kept, and a tie keeps the later arrival (a row's Last post only
   * moves up and one channel delivers in send order, so a row equal in Last post is the same post with newer words, counts or characters).
   * The subscription lives as long as the board: a document that lands (a Show) is read from refs, so no row is lost in a resubscribe.
   */
  const asked = useRef<Set<Id>>(new Set());
  const docRef = useRef(doc);
  const extraRef = useRef(extra);
  useLayoutEffect(() => { docRef.current = doc; extraRef.current = extra; });
  useEffect(() => {
    asked.current = new Set();
    return api.subscribeBoard(boardId, {
      onRow(row) {
        const doc = docRef.current;
        setLive((cur) => {
          const base = cur.doc === doc ? cur : { doc, rows: new Map<Id, ThreadSummary>(), waiting: new Set<Id>(), moved: new Map<Id, BoardStub>(), back: new Set<Id>(), gone: new Set<Id>(), changed: false };
          /* A row after a stub, from the document's read or after a live `moved`, is newer (one channel delivers in send order): the thread was moved
             back, and the next read would draw it as a thread. The stub goes, and the thread counts on the bar as one off the page, whatever its Last post. */
          if (base.back.has(row.id)) return base;
          if (base.moved.has(row.id) || base.gone.has(row.id) || doc.stubs.some((s) => s.thread === row.id)) {
            const moved = new Map(base.moved);
            moved.delete(row.id);
            const gone = new Set(base.gone);
            gone.delete(row.id);
            return { ...base, doc, waiting: new Set(base.waiting).add(row.id), moved, gone, back: new Set(base.back).add(row.id) };
          }
          const held = base.rows.get(row.id) ?? [...doc.threads, ...doc.stickies, ...doc.pins.map((p) => p.thread)].find((t) => t.id === row.id);
          if (held && (Date.parse(held.lastAt) > Date.parse(row.lastAt) || (held.lastAt === row.lastAt && held.lastSeq > row.lastSeq))) return base;
          const rows = new Map(base.rows);
          const waiting = new Set(base.waiting);
          const slot = doc.threads.findIndex((t) => t.id === row.id);
          const fixed = doc.pins.some((p) => p.thread.id === row.id) || doc.stickies.some((t) => t.id === row.id);
          if (fixed) rows.set(row.id, row);
          else if (slot < 0) { if (base.waiting.has(row.id)) return base; waiting.add(row.id); }
          else {
            rows.set(row.id, row);
            /* The row before it, as shown now. The first row of page 2 and after has no row above it to compare with (the earlier pages are other
               documents), so any bump of it counts: a known over-count, where the bump may leave it below the last row of the page before. */
            const above = slot > 0 ? base.rows.get(doc.threads[slot - 1]!.id) ?? doc.threads[slot - 1]! : null;
            if (above ? Date.parse(row.lastAt) > Date.parse(above.lastAt) : doc.page > 1) waiting.add(row.id);
          }
          return { ...base, doc, rows, waiting };
        });
        /* A character the page does not know is read once by id, as a live play's is. */
        const named = [...new Set([row.firstCharacter, row.lastCharacter])].filter((c): c is Id => c !== null && !asked.current.has(c) && !doc.characters.some((k) => k.id === c) && !extraRef.current.has(c));
        if (named.length === 0) return;
        for (const c of named) asked.current.add(c);
        void api.characters(named).then((who) => { if (who.length) setExtra((m) => new Map([...m, ...who.map((c) => [c.id, c] as const)])); }, () => { for (const c of named) asked.current.delete(c); });
      },
      onMoved(stub) {
        const doc = docRef.current;
        setLive((cur) => {
          const base = cur.doc === doc ? cur : { doc, rows: new Map<Id, ThreadSummary>(), waiting: new Set<Id>(), moved: new Map<Id, BoardStub>(), back: new Set<Id>(), gone: new Set<Id>(), changed: false };
          const waiting = new Set(base.waiting);
          waiting.delete(stub.thread);
          /* The stub is drawn on the first page only, where board_page lists them; a thread the page shows leaves its row, pin or sticky either way. */
          const shown = doc.page === 1 && !doc.stubs.some((s) => s.thread === stub.thread && s.movedAt === stub.movedAt);
          const moved = new Map(base.moved);
          moved.delete(stub.thread);
          const back = new Set(base.back);
          back.delete(stub.thread);
          const gone = new Set(base.gone);
          gone.delete(stub.thread);
          if (shown || [...doc.threads, ...doc.stickies, ...doc.pins.map((p) => p.thread)].some((t) => t.id === stub.thread)) moved.set(stub.thread, stub);
          return { ...base, doc, waiting, moved, back, gone };
        });
      },
      /* The thread left this board and no stub of it is listed: its row, pin, sticky, stub and waiting entry go. A row for it later is a thread come back. */
      onGone(id) {
        const doc = docRef.current;
        setLive((cur) => {
          const base = cur.doc === doc ? cur : { doc, rows: new Map<Id, ThreadSummary>(), waiting: new Set<Id>(), moved: new Map<Id, BoardStub>(), back: new Set<Id>(), gone: new Set<Id>(), changed: false };
          const rows = new Map(base.rows);
          rows.delete(id);
          const waiting = new Set(base.waiting);
          waiting.delete(id);
          const moved = new Map(base.moved);
          moved.delete(id);
          const back = new Set(base.back);
          back.delete(id);
          return { ...base, doc, rows, waiting, moved, back, gone: new Set(base.gone).add(id) };
        });
      },
      /* More than 50 threads moved at once and no per-thread event came: the page says so, and Show reads it again. */
      onChanged() {
        const doc = docRef.current;
        setLive((cur) => {
          const base = cur.doc === doc ? cur : { doc, rows: new Map<Id, ThreadSummary>(), waiting: new Set<Id>(), moved: new Map<Id, BoardStub>(), back: new Set<Id>(), gone: new Set<Id>(), changed: false };
          return base.changed ? base : { ...base, changed: true };
        });
      },
    });
  }, [api, boardId]);
  const { retry } = useRouterInternals();
  /*
   * Show reads the shown address again, in place (the router's own re-read: a navigation to the address already shown moves nothing and reads
   * nothing). The old page stays drawn until the new document lands, and that document starts the bar over; focus then lands on the heading,
   * since the button it was on has gone. Page and address are kept, so a reader on page 2 stays on page 2. `refocus` holds the document shown
   * when Show was pressed: only a different document landing after that press takes focus, and only if focus was lost (on the page's body,
   * as it is when the button goes) and not moved by the reader since, so a claim never outlives the press it came from: a read that
   * fails commits a failure page in this board's place (this view and its claim go), and a document that lands is always a new one. It scrolls nothing: the reader is where they were.
   */
  const refocus = useRef<BoardPage | null>(null);
  const show = () => { refocus.current = doc; retry(); };
  useEffect(() => {
    const asked = refocus.current;
    if (asked === null || asked === doc) return;
    refocus.current = null;
    const at = document.activeElement;
    if (at === null || at === document.body) heading.current?.focus({ preventScroll: true });
  }, [doc]);
  const waiting = fresh.waiting.size;
  const changed = fresh.changed;

  /* After a page turn, focus goes to the board's heading, so a keyboard starts the new page at its top, never on the page's body. */
  useEffect(() => {
    if (shownPage.current !== null && shownPage.current !== doc.page) heading.current?.focus();
    shownPage.current = doc.page;
  }, [doc.page]);

  const { board, threads, total, page } = state;
  const pages = Math.max(1, Math.ceil(total / THREADS_PER_PAGE));
  const pager = (where: 'top' | 'bottom') => pages > 1 && <Pager slug={slug} page={page} pages={pages} where={where} />;

  const nameOf = (id: Id | null) => (id === null ? ui.copy.staffWord : characters.get(id)?.name ?? 'A character');
  const faceOf = (id: Id | null) => (id === null ? null : characters.get(id)?.avatarSquare ?? null);
  return (
    <div className="kb-board" data-kb-board={board.slug}>
      <RandomEvent />
      <LensProvider admin={admin}>
      <p className="kb-crumb"><Link to="/">Index</Link> › {board.name}</p>
      <BoardBanner board={board} plays={plays} tallies={tallies} mine={mine} nameOf={nameOf} faceOf={faceOf} heading={heading} onSpin={setSpinOrigin} />
      {spinOrigin && (
        <SpinForm
          key={spinOrigin.id} origin={spinOrigin.id} label={spinOrigin.label}
          draft={drafts.get(spinOrigin.id)} onDraft={(d) => drafts.set(spinOrigin.id, d)}
          onClose={() => { const back = spinOrigin.opener; setSpinOrigin(null); back?.focus(); }}
        />
      )}
      <p className="kb-board-description kb-muted">{board.description}</p>
      {board.moveAct !== null && <MoveNotice key={board.moveAct} act={board.moveAct} />}
      {board.isSystem
        ? <p className="kb-board-readonly kb-small">Only {lowerFirst(ui.copy.staffWord)} post here. You can react to what they say, and spin a thread from it.</p>
        : <NewThread key={board.slug} board={board.slug} boardId={board.id} />}
      {/* Always drawn, so a screen reader hears the count when it is first filled. */}
      <div className="kb-board-new" role="status">
        {(changed || waiting > 0) && (
          <>
            <span>{changed ? 'This board has changed' : waiting === 1 ? '1 thread has new posts' : `${waiting} threads have new posts`}</span>
            <BoardButton glyph="refresh" type="button" size="small" onClick={show}>Show</BoardButton>
          </>
        )}
      </div>
      {threads.length === 0 && state.pins.length === 0 && state.stickies.length === 0 && state.stubs.length === 0 ? (
        <p className="kb-board-empty">No threads here yet.</p>
      ) : (
        <>
          {pager('top')}
          <div className="kb-thread-list-fold">
          <table className="kb-table kb-thread-list" role="table">
            <caption className="kb-visually-hidden">Threads on {board.name}, most recently posted first</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col" className="kb-thread-flags-head"><span className="kb-visually-hidden">Status</span></th>
                <th role="columnheader" scope="col">Thread</th>
                <th role="columnheader" scope="col">Replies</th>
                <th role="columnheader" scope="col">Views<span className="kb-visually-hidden">. Characters that have read it, counted hourly</span></th>
                <th role="columnheader" scope="col">Last post</th>
              </tr>
            </thead>
            <Stickies loaded={loaded} perPage={settings.postsPerPage} hot={settings.hotReplies} />
            <Pinned loaded={loaded} plays={plays} tallies={tallies} mine={mine} nameOf={nameOf} faceOf={faceOf} perPage={settings.postsPerPage} hot={settings.hotReplies} onSpin={setSpinOrigin} />
            <tbody role="rowgroup">
              {threads.filter((t) => !state.pins.some((p) => p.thread.id === t.id) && !state.stickies.some((k) => k.id === t.id)).map((t) => <ThreadRow key={t.id} t={t} loaded={loaded} perPage={settings.postsPerPage} hot={settings.hotReplies} />)}
            </tbody>
            <Stubs stubs={state.stubs} />
          </table>
          </div>
          <Legend hot={settings.hotReplies} />
          {pager('bottom')}
        </>
      )}
      <PresenceBox place={{ kind: 'board', board: board.id }} heading="Users browsing this board" snapshot={doc.presence} />
      </LensProvider>
    </div>
  );
}

/**
 * The board's banner: its name, and its live board card as a mark beside it, with the armed board card's ghost there (the card
 * mechanic's design, section 7). A board card's Act sits in The System's announcements thread; its Lens offers Spin, whose form opens
 * under the banner.
 */
function BoardBanner({ board, plays, tallies, mine, nameOf, faceOf, heading, onSpin }: {
  readonly board: Board; readonly plays: Plays; readonly tallies: Tallies; readonly mine: Mine; readonly nameOf: (id: Id | null) => string; readonly faceOf: (id: Id | null) => string | null;
  readonly heading: React.RefObject<HTMLHeadingElement | null>; readonly onSpin: (origin: SpinOrigin) => void;
}) {
  const to = `/b/${board.slug}`;
  const shown = useReachShown(plays, board.id, 'board');
  return (
      <div className="kb-board-banner">
        <PageTitle page={board.name} />
        <h1 ref={heading} tabIndex={-1} className="kb-heading kb-board-title">{board.name}</h1>
        {shown && <span className="kb-board-banner-marks">
          <PostMarks
            post={board.id} plays={plays} compare={false} to={to} nameOf={nameOf} faceOf={faceOf} tallies={tallies} mine={mine}
            reachAt={{ reach: 'board', target: board.id, name: board.name, fromPost: null, thread: null, board: null, title: board.name, to, plays, know: async () => {}, focusBack: () => heading.current }}
            onSpin={(play, label, opener) => onSpin({ id: play.id, label, opener })}
          />
        </span>}
      </div>
  );
}

/**
 * The staff board's stickies: the threads an announcement pinned, oldest pin first, above the card pins and the rows, each a row like any other with "Sticky:" in bold before its title. Like the
 * card pins they take none of the page's slots, and the rows below leave them out. A sticky's way out is the admin's Unpin on the Machine screen, or the end of its season.
 */
function Stickies({ loaded, perPage, hot }: { readonly loaded: Loaded; readonly perPage: number; readonly hot: number }) {
  const { ui } = useKayfa();
  if (loaded.stickies.length === 0) return null;
  return (
    <tbody role="rowgroup" className="kb-thread-pinned kb-thread-stickies" data-kb-stickies="">
      {loaded.stickies.map((t) => <ThreadRow key={t.id} t={t} loaded={loaded} perPage={perPage} hot={hot} prefix={ui.copy.stickyPrefix} />)}
      <tr role="presentation" aria-hidden="true" className="kb-thread-gap"><td role="presentation" colSpan={5} /></tr>
    </tbody>
  );
}

/**
 * Page 1's pinned threads, above its rows, each with its pin's mark: each pin's play is drawn until it ends, by itself, with no reread
 * (its way out). They take none of the page's slots and move none of the pager's numbers: a pinned thread is still in its bump place on
 * the page that holds it, and only moved up here when that is page 1.
 */
function Pinned({ loaded, plays, tallies, mine, nameOf, faceOf, perPage, hot, onSpin }: {
  readonly loaded: Loaded; readonly plays: Plays; readonly tallies: Tallies; readonly mine: Mine; readonly nameOf: (id: Id | null) => string; readonly faceOf: (id: Id | null) => string | null;
  readonly perPage: number; readonly hot: number; readonly onSpin: (origin: SpinOrigin) => void;
}) {
  const pins = useMemo(() => loaded.pins.map((p) => playOf(p.act)).filter((p) => p !== null), [loaded.pins]);
  /* A pin an admin ended is marked reversed in the store when its card_end is heard (the read of the board no longer lists it), and one a cutting card ended is marked cut: it goes at once. */
  const subscribeEnds = useCallback((wake: () => void) => {
    const offs = pins.map((p) => plays.subscribe(homeOf(p), wake));
    return () => { for (const off of offs) off(); };
  }, [pins, plays]);
  const endedPins = useSyncExternalStore(subscribeEnds, () => pins.filter((p) => plays.get(homeOf(p)).plays.some((q) => q.id === p.id && (q.reversed || q.opened || q.cut !== undefined))).map((p) => p.id).join(','));
  const standing = useMemo(() => pins.map((p) => (endedPins.split(',').includes(p.id) ? { ...p, reversed: true as const } : p)), [pins, endedPins]);
  const now = useUntil(standing);
  const live = new Set(livePlays(standing, now).map((p) => p.id));
  const shown = loaded.pins.filter((p) => live.has(p.play));
  if (shown.length === 0) return null;
  return (
    <tbody role="rowgroup" className="kb-thread-pinned" data-kb-pinned="">
      {shown.map((p) => (
        <ThreadRow
          key={p.thread.id} t={p.thread} loaded={loaded} perPage={perPage} hot={hot}
          mark={<PostMarks post={p.thread.id} where="thread" plays={plays} compare={false} to={threadHref(p.thread.id, 1)} nameOf={nameOf} faceOf={faceOf} tallies={tallies} mine={mine} onSpin={(play, label, opener) => onSpin({ id: play.id, label, opener })} />}
        />
      ))}
      {/* A 4px row in the third gray splits the pins from the rest; it is paint, so it is out of the reading order. */}
      <tr role="presentation" aria-hidden="true" className="kb-thread-gap"><td role="presentation" colSpan={5} /></tr>
    </tbody>
  );
}

/**
 * The threads that were moved away from this board lately: one quiet row each, under the board's own, "Moved: <title>" linking to the thread, and the board it is on now. A
 * stub is a pointer and no thread (no folder, no counts), and it goes by itself when the instance's `movedStubDays` pass: it is the board's own page that stops listing it.
 */
function Stubs({ stubs }: { readonly stubs: readonly BoardStub[] }) {
  if (stubs.length === 0) return null;
  return (
    <tbody role="rowgroup" className="kb-thread-stubs" data-kb-stubs="">
      {stubs.map((s) => (
        <tr key={s.thread} role="row" className="kb-thread-stub">
          <td role="cell" colSpan={5} className="kb-thread-stub-cell">
            <Link to={threadHref(s.thread, 1)} className="kb-thread-title">Moved: {s.title}</Link>
            <span className="kb-thread-stub-where kb-small kb-muted"> · now on <Link to={`/b/${encodeURIComponent(s.movedTo.slug)}`}>{s.movedTo.name}</Link>, moved <Ago at={s.movedAt} /></span>
          </td>
        </tr>
      ))}
    </tbody>
  );
}

/**
 * The key under the list: the folders, in plain words, on a row in the third gray. "Hot" takes its number from the setting. The pin has no
 * line here: a mark in the legend would say what pressing it says, and break the illusion in the board's own world. It is layout, not data.
 */
function Legend({ hot }: { readonly hot: number }) {
  return (
    <table className="kb-table kb-thread-legend" role="presentation">
      <tbody>
        <tr>
          <td className="kb-legend">
            <span><Folder isNew={true} isHot={false} /> New posts</span>
            <span><Folder isNew={false} isHot={false} /> No new posts</span>
            <span><Folder isNew={false} isHot /> Hot: {hot} {hot === 1 ? 'reply' : 'replies'} this week</span>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function ThreadRow({ t, loaded, perPage, hot, mark = null, prefix }: { readonly t: ThreadSummary; readonly loaded: Loaded; readonly perPage: number; readonly hot: number; readonly mark?: React.ReactNode; readonly prefix?: string }) {
  const { ui } = useKayfa();
  const { reading, views, characters } = loaded;
  const read = reading[t.id] ?? 0;
  const isNew = read < t.lastSeq;
  const firstUnread = read + 1;
  const isHot = t.repliesThisWeek >= hot;
  const pagesInThread = pageOf(t.lastSeq, perPage);
  const name = (id: Id | null) => (id === null ? null : characters.get(id)?.name ?? 'A character');
  const starter = name(t.firstCharacter);
  const last = name(t.lastCharacter);
  const shownPages = pageList(1, pagesInThread);

  return (
    <tr role="row" className="kb-thread-row" data-kb-new={isNew ? '' : undefined} data-kb-hot={isHot ? '' : undefined}>
      <td role="cell" className="kb-thread-flags">
        <Folder isNew={isNew} isHot={isHot} />
        <span className="kb-visually-hidden">{folderState(isNew, isHot)}</span>
      </td>
      <td role="cell" className="kb-thread-main">
        <Link to={threadHref(t.id, 1)} className="kb-thread-title"><b>{prefix === undefined ? t.title : `${prefix} ${t.title}`}</b></Link>
        {mark && <span className="kb-thread-pin-mark">{mark}</span>}
        {t.originActId !== null && (
          <span className="kb-thread-spun kb-small">
            ↳ spun from <OriginLink place={t.origin} here={t.board} perPage={perPage} />
          </span>
        )}
        <div className="kb-thread-meta kb-small">
          <span className="kb-thread-started">
            <Byline character={t.firstCharacter ? characters.get(t.firstCharacter) : undefined} id={t.firstCharacter} name={starter ?? undefined} link />
          </span>
          {isNew && (
            <> · <Link to={threadHref(t.id, pageOf(firstUnread, perPage), firstUnread)} aria-label={`First unread post in ${t.title}`}>first unread</Link></>
          )}
          {pagesInThread > 1 && (
            <span className="kb-thread-pages">
              {' '}· pages:{' '}
              {shownPages.map((p, i) => p === null
                ? <span key={`gap${i}`} aria-hidden="true">… </span>
                : <span key={p}><Link to={threadHref(t.id, p)} aria-label={`Page ${p} of ${t.title}`}>{p}</Link>{' '}</span>)}
            </span>
          )}
        </div>
      </td>
      <td role="cell" className="kb-thread-replies kb-num"><span className="kb-num">{t.replies}</span><span className="kb-thread-unit">{t.replies === 1 ? ' reply' : ' replies'}</span></td>
      <td role="cell" className="kb-thread-views kb-num"><span className="kb-thread-sep" aria-hidden="true"> · </span><span className="kb-num">{views[t.id] ?? 0}</span><span className="kb-thread-unit">{(views[t.id] ?? 0) === 1 ? ' view' : ' views'}</span></td>
      <td role="cell" className="kb-thread-last kb-small">
        <span className="kb-thread-last-label">last: </span>
        {/* The name, the comma and the date are one unit (board.css): the fold moves them whole, and hangs the comma where the date takes a line of its own. */}
        <span className="kb-thread-last-by">
          <Byline character={t.lastCharacter ? characters.get(t.lastCharacter) : undefined} id={t.lastCharacter} name={last ?? undefined} link />
          <span className="kb-thread-last-when">
            <span className="kb-thread-sep" aria-hidden="true">, </span>
            <br />
            <Link to={threadHref(t.id, pagesInThread, t.lastSeq)} className="kb-thread-last-link kb-muted"><Ago at={t.lastAt} /><span className="kb-visually-hidden"> — latest post in {t.title}</span></Link>
          </span>
        </span>
      </td>
    </tr>
  );
}

function Pager({ slug, page, pages, where }: { readonly slug: string; readonly page: number; readonly pages: number; readonly where: 'top' | 'bottom' }) {
  const href = (p: number) => `/b/${slug}?page=${p}`;
  return (
    <nav className="kb-pager kb-small" aria-label={`Pages, ${where}`}>
      <span className="kb-pager-where">Page {page} of {pages}</span>
      {page > 1 && <Link to={href(page - 1)} rel="prev">Previous</Link>}
      {pageList(page, pages).map((p, i) => p === null
        ? <span key={`gap${i}`} aria-hidden="true">…</span>
        : p === page
          ? <span key={p} className="kb-pager-here" aria-current="page">{p}</span>
          : <Link key={p} to={href(p)} aria-label={`Page ${p}`}>{p}</Link>)}
      {page < pages && <Link to={href(page + 1)} rel="next">Next</Link>}
    </nav>
  );
}
