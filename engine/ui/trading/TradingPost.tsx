/**
 * The Trading Post, a glass page at /trading (the Trading Post plan, Task 7; the look design, section 4): where a player with too much of one thing swaps it for what they want, or browses for an offer they can fill. It is plain
 * glass, as the owner asked: the glass's own parts, the items drawn with the faces the hand, the wardrobe and the machine already draw. It is out of character and never names a character or an account: an offer belongs to an
 * account, and the page shows only what it gives and what it asks.
 *
 * Three parts, read side by side on every load (`TradingDoc`), drawn together at the boards' width and one at a time on the phone:
 *   the list          every open offer, newest first, 25 to a page ("Show more offers"), filtered by an item and by "Only ones I can fill". Each row is a glass pane: Gives, a swap mark, Wants and the row's one action. The
 *                     reader's own are marked Yours and have no Take. A row the reader's hand fills says so in words.
 *   Your offers       the rail's first pane: the reader's own open offers, 25 to a page ("Show more"), with the time each has left and Withdraw, which asks once, and how many of the most they hold open.
 *   Recently traded   the rail's second pane: what went for what, how long ago, and no one. Five show, and "Show more" reads on.
 * "Post an offer" (the rail's top, off with the reason at the cap) opens the composer (PostOffer.tsx); a row's Take opens the Take dialog (TakeOffer.tsx). Nothing here is live: a part is read when the page loads and again when a move
 * changes it (a post or a withdrawal reads the list and Your offers; a take reads all three and the hand), and a stale Take is answered "no longer open", which closes the dialog, says so, and reads again. With "Only ones I can fill"
 * one read looks at a bounded number of offers, so a page may be short or empty with more to read: the page reads on until it has a row or the list ends, and offers "Keep looking" if that takes more than a few reads.
 *
 * A post, a take or a withdrawal with no answer is kept (useOnce.ts, the one press plan's Task 6), and pressing it again never does it twice. The page also asks by itself what came of it: the open dialog for it says so, and
 * where none holds it the page does, and reads the lists again.
 *
 * The phone is one column: Post an offer, then a switch of three (a real tablist: Open, Yours with the count, Traded) over one part. `?tab=mine` and `?tab=recent` (an alert about the player's own offer opens `?tab=mine`) pick the switch's
 * part there; at the boards' width, where all three are on the screen, they move focus to that part's heading once the page has drawn. A part whose read failed says "That didn't load." in itself, with Try again, and the other two stand.
 */
import { type CSSProperties, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { fillOffer, type Item as TradeItem } from '../../rules/trades.ts';
import { useKayfa } from '../context.tsx';
import { presses } from '../data/unanswered.ts';
import type { TradeCursor, TradedOffer, TradeOffer } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { didNotGo, SAFE_AGAIN, wentThrough } from '../once-words.ts';
import { endOf, useHeard, useOnce, useWaiting, type Earlier } from '../useOnce.ts';
import { CalmRegion } from '../glass/Calm.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Pane } from '../glass/Pane.tsx';
import { LitSwap, waitAttrs } from '../glass/press.tsx';
import { RefusalLine, sentence as refused, useRefusalNames } from '../glass/RefusalLine.tsx';
import { Tabs, tabsPanelId, tabsTabId } from '../glass/Tabs.tsx';
import { Tag } from '../glass/Tag.tsx';
import { useBoard } from '../glass/useBoard.ts';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { tradingTab, type TradingDoc, type TradingTab } from '../glass-docs.ts';
import { Ago, SignInPrompt } from '../mini.tsx';
import { usePlayer } from '../player.tsx';
import { shortTime } from '../postbit/dates.ts';
import { useLocation } from '../router.tsx';
import { waitsLit } from '../wait.ts';
import { PageTitle } from '../title.ts';
import { HandContext, useHand } from './hand.ts';
import { RailSide, Side, shownLines, wantLines } from './Lines.tsx';
import { ART_WIDTH, SwapMark, useTradeNames, type TradeNames } from './names.tsx';
import { PostOffer } from './PostOffer.tsx';
import { TakeOffer } from './TakeOffer.tsx';
import './trading.css';

/** How many reads one look makes, at most, while the page it asked for is empty and more is left (each call looks at a bounded set of offers): after that the reader is asked whether to keep looking. */
const LOOK_MOST = 8;

/** How many trades Recently traded shows at first, and how many more each "Show more" shows (the page's own read is 25). */
const TRADED_FIRST = 5;
const TRADED_MORE = 25;

/** The phone's three parts, as the switch words them; Yours says how many offers the reader holds open. */
const partLabel = (part: TradingTab, open: number | null): string => (part === 'open' ? 'Open' : part === 'mine' ? (open === null ? 'Yours' : `Yours · ${open}`) : 'Traded');

/** What the reader asked of the list. */
interface Ask { readonly item: TradeItem | null; readonly fill: boolean }

/** What the page shows of its three parts; a part whose read failed has its flag set and the rows it had, if any. */
interface View extends Ask {
  readonly doc: TradingDoc;
  readonly rows: readonly TradeOffer[];
  readonly next: TradeCursor | null;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly mine: readonly TradeOffer[];
  readonly mineNext: TradeCursor | null;
  readonly open: number;
  readonly openMost: number | null;
  readonly mineLoading: boolean;
  readonly mineFailed: boolean;
  /** A "Show more" that failed: the rows read before it stay. */
  readonly mineMoreFailed: boolean;
  readonly traded: readonly TradedOffer[];
  readonly tradedNext: TradeCursor | null;
  readonly tradedShown: number;
  readonly tradedLoading: boolean;
  readonly tradedFailed: boolean;
}

const fresh = (doc: TradingDoc): View => ({
  doc, item: null, fill: false,
  rows: doc.rows ?? [], next: doc.next, loading: false, failed: doc.rows === null,
  mine: doc.mine?.rows ?? [], mineNext: doc.mine?.next ?? null, open: doc.mine?.open ?? 0, openMost: doc.mine?.openMost ?? null, mineLoading: false, mineFailed: doc.mine === null, mineMoreFailed: false,
  traded: doc.traded ?? [], tradedNext: doc.tradedNext, tradedShown: TRADED_FIRST, tradedLoading: false, tradedFailed: doc.traded === null,
});

/** How long an offer has left, as a line says it ("7 days", "3 hours", "12 min"). */
export function timeLeft(endsAt: string, nowMs: number): string {
  const ms = Date.parse(endsAt) - nowMs;
  if (!(ms > 60_000)) return 'less than a minute';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return hours === 1 ? '1 hour' : `${hours} hours`;
  return `${Math.floor(hours / 24)} days`;
}

/** "are"/"is" and "come"/"comes" for what an offer gave: a sentence that says several things says "are". */
const plural = (xs: readonly { readonly n: number }[]): boolean => xs.length > 1 || xs.some((x) => x.n > 1);
const sentence = (text: string): string => `${text}.`;

/** What a "Show more" says of its read: the wait's attributes, and before the flag busy and dimmed. */
const loadingAttrs = (loading: boolean) => (waitsLit() ? waitAttrs(loading) : { 'aria-busy': loading || undefined, 'aria-disabled': loading || undefined });

/** A part's failure: said in the part, with the way out. */
function Failed({ retry }: { readonly retry: () => void }) {
  return (
    <div className="kb-trade-failure-row">
      <RefusalLine className="kb-trade-failure">{"That didn't load."}</RefusalLine>
      <GlassButton size="s" onClick={retry}>Try again</GlassButton>
    </div>
  );
}

function Row({ offer, names, fills, onTake }: { readonly offer: TradeOffer; readonly names: TradeNames; readonly fills: boolean; readonly onTake: (offer: TradeOffer, opener: HTMLElement) => void }) {
  const said = `${names.shown(offer.give)} for ${names.wanted(offer.want)}`;
  return (
    <Pane as="li" cut="panel" className="kb-trade-row" data-kb-offer={offer.id} data-kb-yours={offer.mine || undefined} data-kb-fills={fills || undefined}>
      <div className="kb-trade-row-body">
        <Side big label="Gives" lines={shownLines(offer.give, names)} />
        <SwapMark />
        <Side big label="Wants" lines={wantLines(offer.want, names)} />
        <div className="kb-trade-row-act">
          {offer.mine ? <Tag tone="yours">Yours</Tag> : (
            <GlassButton kind={fills ? 'primary' : 'secondary'} aria-label={`Take: ${said}`} onClick={(e: MouseEvent<HTMLButtonElement>) => onTake(offer, e.currentTarget)}>Take</GlassButton>
          )}
          {fills && <span className="kb-trade-fills">You have what it asks</span>}
        </div>
      </div>
    </Pane>
  );
}

function MineRow({ offer, names, onWithdrawn, onGone }: { readonly offer: TradeOffer; readonly names: TradeNames; readonly onWithdrawn: (offer: TradeOffer) => void; readonly onGone: () => void }) {
  const { api } = useKayfa();
  const player = usePlayer();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const once = useRef(false);
  const press = useOnce();
  const waiting = useWaiting('withdraw', offer.id);
  const refusalNames = useRefusalNames();
  const now = api.now();
  const said = `${names.shown(offer.give)} for ${names.wanted(offer.want)}`;
  const comes = plural(offer.give.map((g) => ({ n: g.n }))) ? 'come' : 'comes';
  const withdraw = async () => {
    if (busy || once.current) return;
    once.current = true;
    setBusy(true);
    setRefusal(null);
    const end = endOf(await press({ kind: 'withdraw', about: offer.id, said: 'withdraw', changed: 'stop', send: () => player.withdrawOffer(offer.id) }));
    /* Once withdrawn, a press on a row still on its way out asks nothing more. */
    once.current = end.how === 'done';
    setBusy(false);
    if (end.how === 'done') { onWithdrawn(offer); return; }
    if (end.how === 'stopped') { setRefusal(SAFE_AGAIN); return; }
    /* One that waits has its line from `waiting`. */
    if (end.how !== 'refused') return;
    if (/no such open offer/iu.test(end.error)) { onGone(); return; }
    setRefusal(end.after ? `${didNotGo('withdrawal')} ${refused(end.error, refusalNames)}` : end.error);
  };
  const line = refusal ?? (waiting && !busy ? SAFE_AGAIN : null);
  return (
    <li className="kb-trade-rail-row" data-kb-offer={offer.id}>
      <RailSide label="Gives" lines={shownLines(offer.give, names)} />
      <SwapMark />
      <RailSide label="Wants" lines={wantLines(offer.want, names)} />
      <div className="kb-trade-rail-meta">
        {asking ? (
          <div role="group" aria-label="Withdraw this offer?" className="kb-trade-ask">
            <p>{`Withdraw this offer? ${names.shown(offer.give)} ${comes} back to your hand.`}</p>
            {line !== null && <RefusalLine className="kb-trade-failure">{line}</RefusalLine>}
            <ButtonRow>
              <GlassButton size="s" kind="primary" busy={busy} onClick={() => void withdraw()}>Withdraw it</GlassButton>
              <GlassButton size="s" held={waitsLit() && busy} onClick={() => { setAsking(false); setRefusal(null); }}>Keep it open</GlassButton>
            </ButtonRow>
          </div>
        ) : (
          <>
            <span className="kb-trade-time">{`${timeLeft(offer.endsAt, now)} left`}</span>
            <GlassButton size="s" aria-label={`Withdraw: ${said}`} onClick={() => setAsking(true)}>Withdraw</GlassButton>
          </>
        )}
      </div>
    </li>
  );
}

function TradedRow({ trade, names }: { readonly trade: TradedOffer; readonly names: TradeNames }) {
  return (
    <li className="kb-trade-rail-row" data-kb-offer={trade.id}>
      <RailSide label="Gave" lines={shownLines(trade.give, names)} />
      <SwapMark />
      <RailSide label="Got" lines={shownLines(trade.got, names)} />
      <div className="kb-trade-rail-meta"><Ago at={trade.at} /></div>
    </li>
  );
}

export function TradingScreen({ doc }: { readonly doc: ScreenDoc<TradingDoc> }) {
  const { ui } = useKayfa();
  if (isSignedOutDoc(doc)) return <div className="kb-trading"><CalmRegion className="kb-trading-empty"><PageTitle page={ui.copy.tradingPostName} /><SignInPrompt /></CalmRegion></div>;
  return <TradingPage doc={doc} />;
}

function TradingPage({ doc }: { readonly doc: TradingDoc }) {
  const { api, instance, ui } = useKayfa();
  const names = useTradeNames();
  const hand = useHand();
  const player = usePlayer();
  const ids = useId();
  const { board } = useBoard();
  const phone = board === 'phone';
  const asked = tradingTab(useLocation().query);
  const [view, setView] = useState<View>(() => fresh(doc));
  /* The part the phone shows. The address names it, and a post (which lands in Yours) and the switch move it. */
  const [part, setPartNow] = useState<TradingTab>(asked);
  /* What the page last said. A line is about the part it was said over, so choosing another part starts without it. */
  const [said, setSaid] = useState('');
  const setPart = (next: TradingTab) => { setPartNow(next); setSaid(''); };
  /* A new document (a reload the router made) starts the page over. */
  if (view.doc !== doc) { setView(fresh(doc)); setSaid(''); }
  const [composing, setComposing] = useState(false);
  const [taking, setTaking] = useState<TradeOffer | null>(null);
  /* The open dialog's own telling of what the page finds by asking on its own. */
  const composerHeard = useRef<((came: Earlier) => boolean) | null>(null);
  const takeHeard = useRef<((came: Earlier) => boolean) | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const post = useRef<HTMLButtonElement>(null);
  /* One generation for each part: a newer read, a new document or an unmount drops the answer of a read still out for the one before. */
  const listGen = useRef(0);
  const mineGen = useRef(0);
  const tradedGen = useRef(0);
  useEffect(() => { listGen.current++; mineGen.current++; tradedGen.current++; }, [doc]);
  /* An unmount drops every read still out. */
  useEffect(() => () => { listGen.current++; mineGen.current++; tradedGen.current++; }, []);
  /* What the list was last asked, read by the moves that read it again after an await (their closures hold the render they were made in), and the cursor of a list read that failed, which Try again retries. */
  const askRef = useRef<Ask>({ item: null, fill: false });
  const failedFrom = useRef<TradeCursor | null>(null);
  useEffect(() => { askRef.current = { item: null, fill: false }; failedFrom.current = null; }, [doc]);
  /* Where focus goes once a withdrawn row has left Your offers: the row that took its place, or the pane's heading where none is left. */
  const refocus = useRef<number | null>(null);
  const mineHead = useRef<HTMLHeadingElement>(null);
  const tradedHead = useRef<HTMLHeadingElement>(null);
  const minePane = useRef<HTMLElement>(null);
  const mineMore = useRef<HTMLButtonElement>(null);
  /* How many of the reader's own are shown, for a read that starts after an await. */
  const mineShown = useRef(0);
  mineShown.current = view.mine.length;
  const phoneNow = useRef(phone);
  phoneNow.current = phone;

  /* The address picks the phone's part; at the boards' width, where all three are on the screen, it moves focus to that part's heading once the page has drawn. */
  const drawn = useRef(false);
  useEffect(() => {
    setPartNow(asked);
    /* The address changed from inside the page (an alert's link): the router keeps the same document, so the part it names is read again. */
    if (drawn.current) { if (asked === 'mine') void readMine(); else if (asked === 'recent') void readTraded(null); }
    drawn.current = true;
    if (phoneNow.current || asked === 'open') return;
    (asked === 'mine' ? mineHead : tradedHead).current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  /** Reads the list from `before` (the start where null) for `ask`. A newer read or an unmount drops this one's answer. */
  const readList = useCallback(async (ask: Ask, before: TradeCursor | null) => {
    const mine = ++listGen.current;
    askRef.current = ask;
    setView((v) => ({ ...v, item: ask.item, fill: ask.fill, loading: true, failed: false }));
    try {
      let cursor = before;
      let got: readonly TradeOffer[] = [];
      let page = await api.tradingPage('open', ask.item, ask.fill, cursor);
      for (let reads = 1; ; reads++) {
        if (mine !== listGen.current) return;
        got = [...got, ...page.rows];
        cursor = page.next;
        if (!ask.fill || cursor === null || got.length > 0 || reads >= LOOK_MOST) break;
        page = await api.tradingPage('open', ask.item, ask.fill, cursor);
      }
      const next = cursor;
      failedFrom.current = null;
      setView((v) => {
        const known = new Set(before === null ? [] : v.rows.map((r) => r.id));
        return { ...v, rows: before === null ? got : [...v.rows, ...got.filter((r) => !known.has(r.id))], next, loading: false };
      });
    } catch {
      if (mine === listGen.current) { failedFrom.current = before; setView((v) => ({ ...v, loading: false, failed: true })); }
    }
  }, [api]);

  /** Reads Your offers again, with how many are open: as many pages as it takes to show no fewer rows than it does now (an account holds at most 50 open, so two at most). */
  const readMine = useCallback(async () => {
    const mine = ++mineGen.current;
    setView((v) => ({ ...v, mineLoading: true, mineFailed: false, mineMoreFailed: false }));
    try {
      let page = await api.tradingPage('mine', null, false, null);
      let got = page.rows;
      while (mine === mineGen.current && page.next !== null && got.length < mineShown.current) {
        page = await api.tradingPage('mine', null, false, page.next);
        got = [...got, ...page.rows];
      }
      if (mine !== mineGen.current) return;
      setView((v) => ({ ...v, mine: got, mineNext: page.next, open: page.open, openMost: page.openMost, mineLoading: false }));
    } catch {
      if (mine === mineGen.current) setView((v) => ({ ...v, mineLoading: false, mineFailed: true }));
    }
  }, [api]);

  /** "Show more" in Your offers: the next page, after the rows shown. */
  const moreMine = async () => {
    if (view.mineLoading || view.mineNext === null) return;
    const mine = ++mineGen.current;
    const from = view.mine.length;
    setView((v) => ({ ...v, mineLoading: true, mineMoreFailed: false }));
    try {
      const page = await api.tradingPage('mine', null, false, view.mineNext);
      if (mine !== mineGen.current) return;
      /* The last page takes the button with it: focus that was on it goes to the first row it brought. */
      if (page.next === null && mineMore.current === document.activeElement) refocus.current = from;
      setView((v) => ({ ...v, mine: [...v.mine, ...page.rows], mineNext: page.next, open: page.open, openMost: page.openMost, mineLoading: false }));
    } catch {
      if (mine === mineGen.current) setView((v) => ({ ...v, mineLoading: false, mineMoreFailed: true }));
    }
  };

  /** Reads Recently traded from `before` (the start where null). */
  const readTraded = useCallback(async (before: TradeCursor | null) => {
    const mine = ++tradedGen.current;
    setView((v) => ({ ...v, tradedLoading: true, tradedFailed: false }));
    try {
      const page = await api.tradesRecent(before);
      if (mine !== tradedGen.current) return;
      setView((v) => {
        const known = new Set(before === null ? [] : v.traded.map((t) => t.id));
        return { ...v, traded: before === null ? page.rows : [...v.traded, ...page.rows.filter((t) => !known.has(t.id))], tradedNext: page.next, tradedLoading: false };
      });
    } catch {
      if (mine === tradedGen.current) setView((v) => ({ ...v, tradedLoading: false, tradedFailed: true }));
    }
  }, [api]);

  /** "Show more" in Recently traded: what was read and is not shown yet, then the next page by the cursor. */
  const moreTraded = () => {
    if (view.tradedLoading) return;
    const unseen = view.traded.length > view.tradedShown;
    setView((v) => ({ ...v, tradedShown: v.tradedShown + TRADED_MORE }));
    if (!unseen && view.tradedNext !== null) void readTraded(view.tradedNext);
  };

  const again = () => readList(askRef.current, failedFrom.current);
  const asking = view.item !== null || view.fill;
  const atCap = view.openMost !== null && view.open >= view.openMost;
  const capReason = atCap ? `You have ${view.open} of ${view.openMost} offers open. Withdraw one in Your offers, or wait for one to end.` : null;

  const fills = useMemo(() => new Set(!hand.loaded ? [] : view.rows.filter((o) => !o.mine && fillOffer(o.want, hand.holdings).missing.every((m) => m === 0)).map((o) => o.id)), [hand.loaded, hand.holdings, view.rows]);

  const optionName = (key: string): string => {
    const [item, ...rest] = key.split(':');
    const k = rest.join(':');
    return item === 'card' ? names.card(k) : item === 'gear' ? names.gear(k) : names.pack(k);
  };
  const itemKey = (item: TradeItem | null): string => (item === null ? '' : item.item === 'card' ? `card:${item.card}` : item.item === 'gear' ? `gear:${item.gear}` : `pack:${item.kind}`);
  const chooseItem = (key: string) => {
    const [item, ...rest] = key.split(':');
    const k = rest.join(':');
    void readList({ item: key === '' ? null : item === 'card' ? { item: 'card', card: k } : item === 'gear' ? { item: 'gear', gear: k } : { item: 'pack', kind: k }, fill: view.fill }, null);
  };

  useEffect(() => {
    const at = refocus.current;
    if (at === null || view.mineLoading) return;
    refocus.current = null;
    const rowsNow = minePane.current?.querySelectorAll<HTMLElement>('[data-kb-offer]');
    const row = rowsNow && rowsNow.length > 0 ? rowsNow[Math.min(at, rowsNow.length - 1)] : undefined;
    (row?.querySelector<HTMLElement>('button, a[href]') ?? mineHead.current)?.focus();
  }, [view]);

  /* The rail stays in view while the list scrolls, until it is taller than the window: then it scrolls with the page. */
  const rail = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  useLayoutEffect(() => {
    const el = rail.current;
    if (el === null) return undefined;
    const measure = () => {
      const bar = parseFloat(getComputedStyle(el).top) || 0;
      setTall(el.offsetHeight > globalThis.innerHeight - bar);
    };
    measure();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    watch?.observe(el);
    globalThis.addEventListener?.('resize', measure);
    return () => { watch?.disconnect(); globalThis.removeEventListener?.('resize', measure); };
  }, [phone]);

  const closeDialogs = () => { setComposing(false); setTaking(null); };
  const focusBack = () => (opener.current?.isConnected ? opener.current : post.current);
  /* A move that changes the list and Your offers: a post, a withdrawal. A take changes all three. */
  const reload = (all = false) => { void readList(askRef.current, null); void readMine(); if (all) void readTraded(null); };

  /* What the page found by asking on its own: said once, by the dialog that holds the press, else here. A press that landed changed the lists and the hand. */
  const found = (came: Earlier, what: string, all: boolean, dialog: ((came: Earlier) => boolean) | null): boolean => {
    if (came.landed) { void player.refresh(); reload(all); }
    if (!dialog?.(came)) setSaid(came.landed ? wentThrough(what) : didNotGo(what));
    return true;
  };
  useHeard('offer', (came) => found(came, 'offer', false, composerHeard.current));
  useHeard('take', (came) => found(came, 'trade', true, came.about === taking?.id ? takeHeard.current : null));
  useHeard('withdraw', (came) => found(came, 'withdrawal', false, null));
  /* A dialog closed with no answer yet has nobody to say what came of it: the page asks then. */
  const { account } = player.session;
  const postWaiting = useWaiting('offer');
  const takeWaiting = useWaiting('take');
  const unsaid = (postWaiting || takeWaiting) && !composing && taking === null;
  useEffect(() => { if (unsaid && account !== null) presses(api).ask(account); }, [api, account, unsaid]);
  const posted = (endsAt: string) => `Posted. It stays open until ${shortTime(endsAt, api.now())}.`;

  const postButton = (
    <div className="kb-trade-post">
      <GlassButton
        ref={post} kind="primary" aria-disabled={atCap || undefined} aria-describedby={atCap ? `${ids}-cap` : undefined}
        onClick={(e: MouseEvent<HTMLButtonElement>) => { if (atCap) return; opener.current = e.currentTarget; setComposing(true); }}
      >Post an offer</GlassButton>
      {capReason !== null && <CalmRegion as="p" id={`${ids}-cap`} className="kb-trade-hint">{capReason}</CalmRegion>}
    </div>
  );

  /* On the phone the shown part is the switch's one panel; at the boards' width each part is a region of its own. */
  const frame = (which: TradingTab) => (phone ? { role: 'tabpanel', id: tabsPanelId(ids), 'aria-labelledby': tabsTabId(ids, which), tabIndex: -1 } as const : {});
  const empty = view.rows.length === 0;

  const list = (
    <section className="kb-trade-main" aria-busy={view.loading || undefined} {...frame('open')}>
      <h2 id={`${ids}-open`} className="kb-visually-hidden">Open offers</h2>
      <CalmRegion className="kb-trade-bar">
        <label htmlFor={`${ids}-item`} className="kb-trade-show">Show</label>
        <select id={`${ids}-item`} className="kb-glass-select kb-trade-select" value={itemKey(view.item)} onChange={(e) => chooseItem(e.target.value)}>
          <option value="">Any item</option>
          <optgroup label="Cards">{instance.cards.filter((c) => names.catalog.cards.includes(c.key)).map((c) => <option key={c.key} value={`card:${c.key}`}>{c.name}</option>)}</optgroup>
          {instance.gear.length > 0 && <optgroup label="Gear">{instance.gear.map((g) => <option key={g.key} value={`gear:${g.key}`}>{g.name}</option>)}</optgroup>}
          {instance.packs.length > 0 && <optgroup label="Packs">{instance.packs.map((p) => <option key={p.key} value={`pack:${p.key}`}>{optionName(`pack:${p.key}`)}</option>)}</optgroup>}
        </select>
        <label className="kb-trade-check">
          <input type="checkbox" checked={view.fill} onChange={(e) => void readList({ item: view.item, fill: e.target.checked }, null)} />
          Only ones I can fill
        </label>
      </CalmRegion>
      {view.failed && <Failed retry={() => void again()} />}
      {!empty && (
        <ul className="kb-trade-list" aria-labelledby={`${ids}-open`}>
          {view.rows.map((o) => <Row key={o.id} offer={o} names={names} fills={fills.has(o.id)} onTake={(offer, from) => { opener.current = from; setTaking(offer); }} />)}
        </ul>
      )}
      {empty && !view.loading && !view.failed && view.next === null && (
        <CalmRegion className="kb-trade-empty">
          <p>{asking ? 'No offers match. Try another item.' : 'No open offers. Post the first.'}</p>
        </CalmRegion>
      )}
      {view.next !== null && !view.failed && (
        <CalmRegion className="kb-trade-more">
          {empty && <p className="kb-trade-note">None of the offers looked at so far is one you can fill.</p>}
          <ButtonRow>
            <GlassButton size="s" busy={view.loading} onClick={() => void readList(askRef.current, view.next)}>{empty ? 'Keep looking' : 'Show more offers'}</GlassButton>
          </ButtonRow>
        </CalmRegion>
      )}
    </section>
  );

  const mine = (
    <Pane as="section" cut="panel" className="kb-trade-pane" aria-labelledby={`${ids}-mine`} aria-busy={view.mineLoading || undefined} ref={minePane} {...frame('mine')}>
      <div className="kb-trade-pane-head">
        <h2 id={`${ids}-mine`} ref={mineHead} tabIndex={-1} className="kb-trade-pane-title">Your offers</h2>
        {!view.mineFailed && <span className="kb-trade-pane-count">{view.openMost === null ? `${view.open} open` : `${view.open} of ${view.openMost} open`}</span>}
      </div>
      {view.mineFailed ? <Failed retry={() => void readMine()} />
        : view.mine.length === 0 ? <p className="kb-trade-pane-empty">You have no open offers.</p>
          : (
            <ul className="kb-trade-rail-rows" aria-label="Your offers">
              {view.mine.map((o) => (
                <MineRow
                  key={o.id} offer={o} names={names}
                  onWithdrawn={(w) => { refocus.current = view.mine.findIndex((r) => r.id === w.id); setSaid(sentence(`Withdrawn. ${names.shown(w.give)} ${plural(w.give.map((g) => ({ n: g.n }))) ? 'are' : 'is'} back in your hand`)); reload(); }}
                  onGone={() => { refocus.current = view.mine.findIndex((r) => r.id === o.id); setSaid('This offer is no longer open.'); reload(); }}
                />
              ))}
            </ul>
          )}
      {!view.mineFailed && view.mineMoreFailed && <Failed retry={() => void moreMine()} />}
      {!view.mineFailed && !view.mineMoreFailed && view.mineNext !== null && (
        <button ref={mineMore} type="button" className="kb-trade-fold kb-trade-pane-more" {...loadingAttrs(view.mineLoading)} onClick={() => void moreMine()}><LitSwap on={view.mineLoading}><span className="kb-trade-pane-word">Show more</span></LitSwap></button>
      )}
    </Pane>
  );

  const tradedMore = view.traded.length > view.tradedShown || view.tradedNext !== null;
  const traded = (
    <Pane as="section" cut="panel" className="kb-trade-pane" aria-labelledby={`${ids}-traded`} aria-busy={view.tradedLoading || undefined} {...frame('recent')}>
      <div className="kb-trade-pane-head">
        <h2 id={`${ids}-traded`} ref={tradedHead} tabIndex={-1} className="kb-trade-pane-title">Recently traded</h2>
      </div>
      {view.tradedFailed && <Failed retry={() => void readTraded(null)} />}
      {view.traded.length > 0 && (
        <ul className="kb-trade-rail-rows" aria-label="Recently traded">
          {view.traded.slice(0, view.tradedShown).map((t) => <TradedRow key={t.id} trade={t} names={names} />)}
        </ul>
      )}
      {view.traded.length === 0 && !view.tradedFailed && !view.tradedLoading && <p className="kb-trade-pane-empty">Nothing has been traded yet.</p>}
      {tradedMore && !view.tradedFailed && (
        <button type="button" className="kb-trade-fold kb-trade-pane-more" {...loadingAttrs(view.tradedLoading)} onClick={moreTraded}><LitSwap on={view.tradedLoading}><span className="kb-trade-pane-word">Show more</span></LitSwap></button>
      )}
    </Pane>
  );

  return (
    <HandContext.Provider value={hand}>
    <div className="kb-trading" style={{ '--kb-trade-rail-face': `${ART_WIDTH.rail}px` } as CSSProperties}>
      <PageHead title={ui.copy.tradingPostName} />
      <div role="status" className="kb-trade-status">{said}</div>
      {phone ? (
        <div className="kb-trade-phone">
          {postButton}
          <Tabs
            as="tablist" className="kb-trade-switch" label={ui.copy.tradingPostName} id={ids} current={part} onSelect={(id) => setPart(id as TradingTab)}
            items={(['open', 'mine', 'recent'] as const).map((id) => ({ id, label: partLabel(id, id === 'mine' && !view.mineFailed ? view.open : null) }))}
          />
          {part === 'open' ? list : part === 'mine' ? mine : traded}
        </div>
      ) : (
        <div className="kb-trade-grid">
          <div className="kb-trade-rail" ref={rail} data-kb-tall={tall || undefined}>
            {postButton}
            {mine}
            {traded}
          </div>
          {list}
        </div>
      )}
      {composing && (
        <PostOffer
          open={view.open} openMost={view.openMost} returnFocusTo={focusBack} onClose={closeDialogs}
          heard={composerHeard} onMoved={() => reload()}
          onPosted={(offer, open) => {
            if (open) { closeDialogs(); setPartNow('mine'); }
            setSaid(posted(offer.endsAt));
            reload();
          }}
        />
      )}
      {taking !== null && (
        <TakeOffer
          offer={taking} returnFocusTo={focusBack} onClose={closeDialogs} heard={takeHeard}
          onTaken={(offer, open) => { if (open) closeDialogs(); setSaid(sentence(`You took the offer. You received ${names.shown(offer.give)}`)); reload(true); }}
          onGone={(open) => { if (open) closeDialogs(); setSaid('This offer is no longer open.'); reload(); }}
        />
      )}
    </div>
    </HandContext.Provider>
  );
}
