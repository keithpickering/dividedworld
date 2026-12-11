/**
 * The Trading Post, a glass page at /trading (the Trading Post plan, Task 7; its design, section 7): where a player with too much of one thing swaps it for what they want, or browses for an offer they can fill. It is plain
 * glass, as the owner asked: the glass's own parts, the items drawn with the faces the hand, the wardrobe and the machine already draw, and at most a nod to a physical thing (a small TRADED stamp). It is out of character
 * and never names a character or an account: an offer belongs to an account, and the page shows only what it gives and what it asks.
 *
 * Three tabs, a real tablist the keys move along (`?tab=mine|recent` names the other two, Open offers by default; an alert about the player's own offer opens Mine):
 *   Open offers       a list of every open offer, newest first, 25 to a page ("Show more offers"), filtered by an item and by "Only ones I can fill". The reader's own are marked Yours and have no Take. A row the reader's hand
 *                     fills says so in words.
 *   Mine              the reader's own open offers with the time each has left and Withdraw, which asks once; and how many of the most they hold open.
 *   Recently traded   what went for what, how long ago, with a TRADED stamp, and no one.
 * "Post an offer" opens the composer (PostOffer.tsx), off with the reason at the cap; a row's Take opens the Take dialog (TakeOffer.tsx). Nothing here is live: the list is read when the page loads and when the player changes
 * tab or filter, and a stale Take is answered "no longer open", which closes the dialog, says so, and reads the list again. With "Only ones I can fill" one read looks at a bounded number of offers, so a page may be short or
 * empty with more to read: the page reads on until it has a row or the list ends, and offers "Keep looking" if that takes more than a few reads.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import { fillOffer, type Item as TradeItem } from '../../rules/trades.ts';
import { useKayfa } from '../context.tsx';
import type { TradeCursor, TradedOffer, TradeOffer } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { Tabs, tabsPanelId, tabsTabId } from '../glass/Tabs.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import type { TradingDoc, TradingTab } from '../glass-docs.ts';
import { Ago, SignInPrompt } from '../mini.tsx';
import { usePlayer } from '../player.tsx';
import { shortTime } from '../postbit/dates.ts';
import { useNavigate } from '../router.tsx';
import { PageTitle } from '../title.ts';
import { tradingAt } from './address.ts';
import { HandContext, useHand } from './hand.ts';
import { Side, shownLines, wantLines } from './Lines.tsx';
import { useTradeNames, type TradeNames } from './names.tsx';
import { PostOffer } from './PostOffer.tsx';
import { TakeOffer } from './TakeOffer.tsx';
import './trading.css';

/** How many reads one look makes, at most, while the page it asked for is empty and more is left (each call looks at a bounded set of offers): after that the reader is asked whether to keep looking. */
const LOOK_MOST = 8;

const TABS: readonly { readonly id: TradingTab; readonly label: string }[] = [
  { id: 'open', label: 'Open offers' },
  { id: 'mine', label: 'Mine' },
  { id: 'recent', label: 'Recently traded' },
];

/** What the reader asked of the list. */
interface Ask { readonly item: TradeItem | null; readonly fill: boolean }

interface View extends Ask {
  readonly doc: TradingDoc;
  readonly rows: readonly TradeOffer[];
  readonly traded: readonly TradedOffer[];
  readonly next: TradeCursor | null;
  readonly open: number;
  readonly openMost: number | null;
  readonly loading: boolean;
  readonly failed: boolean;
}

const fresh = (doc: TradingDoc): View => ({ doc, rows: doc.rows, traded: doc.traded, next: doc.next, open: doc.open, openMost: doc.openMost, item: null, fill: false, loading: false, failed: false });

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

function Row({ offer, names, fills, onTake }: { readonly offer: TradeOffer; readonly names: TradeNames; readonly fills: boolean; readonly onTake: (offer: TradeOffer, opener: HTMLElement) => void }) {
  const said = `${names.shown(offer.give)} for ${names.wanted(offer.want)}`;
  return (
    <li className="kb-trade-row kb-glass-cut-panel" data-kb-offer={offer.id} data-kb-yours={offer.mine || undefined} data-kb-fills={fills || undefined}>
      <div className="kb-trade-row-body">
        <Side label="Gives" lines={shownLines(offer.give, names)} />
        <Side label="Wants" lines={wantLines(offer.want, names)} />
        <div className="kb-trade-row-act">
          {offer.mine ? <span className="kb-trade-tag">Yours</span> : (
            <GlassButton kind={fills ? 'primary' : 'secondary'} aria-label={`Take: ${said}`} onClick={(e: MouseEvent<HTMLButtonElement>) => onTake(offer, e.currentTarget)}>Take</GlassButton>
          )}
          {fills && <span className="kb-trade-tag" data-kb-tone="fill">You have what it asks</span>}
        </div>
      </div>
    </li>
  );
}

function MineRow({ offer, names, onWithdrawn, onGone }: { readonly offer: TradeOffer; readonly names: TradeNames; readonly onWithdrawn: (offer: TradeOffer) => void; readonly onGone: () => void }) {
  const { api } = useKayfa();
  const player = usePlayer();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const once = useRef(false);
  const now = api.now();
  const said = `${names.shown(offer.give)} for ${names.wanted(offer.want)}`;
  const comes = plural(offer.give.map((g) => ({ n: g.n }))) ? 'come' : 'comes';
  const withdraw = async () => {
    if (busy || once.current) return;
    once.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await player.withdrawOffer(offer.id);
      if (answer.ok) { onWithdrawn(offer); return; }
      if (answer.uncertain === true) { setRefusal('No answer came back, so the offer may have been withdrawn. Look at your hand before you try again.'); once.current = false; return; }
      if (/no such open offer/iu.test(answer.error)) { onGone(); return; }
      setRefusal(answer.error);
      once.current = false;
    } catch {
      setRefusal('That could not be sent. Check your connection and look at your hand before you try again.');
      once.current = false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="kb-trade-row kb-glass-cut-panel" data-kb-offer={offer.id}>
      <div className="kb-trade-row-body">
        <Side label="Gives" lines={shownLines(offer.give, names)} />
        <Side label="Wants" lines={wantLines(offer.want, names)} />
        <div className="kb-trade-row-act">
          <p className="kb-trade-time">{`Ends ${shortTime(offer.endsAt, now)} · ${timeLeft(offer.endsAt, now)} left`}</p>
          {asking ? (
            <div role="group" aria-label="Withdraw this offer?" className="kb-trade-ask">
              <p>{`Withdraw this offer? ${names.shown(offer.give)} ${comes} back to your hand.`}</p>
              {refusal !== null && <RefusalLine className="kb-trade-failure">{refusal}</RefusalLine>}
              <ButtonRow>
                <GlassButton size="s" kind="primary" busy={busy} onClick={() => void withdraw()}>Withdraw it</GlassButton>
                <GlassButton size="s" onClick={() => { setAsking(false); setRefusal(null); }}>Keep it open</GlassButton>
              </ButtonRow>
            </div>
          ) : (
            <GlassButton size="s" aria-label={`Withdraw: ${said}`} onClick={() => setAsking(true)}>Withdraw</GlassButton>
          )}
        </div>
      </div>
    </li>
  );
}

function TradedRow({ trade, names }: { readonly trade: TradedOffer; readonly names: TradeNames }) {
  return (
    <li className="kb-trade-row kb-glass-cut-panel" data-kb-offer={trade.id}>
      <div className="kb-trade-row-body">
        <Side label="Gave" lines={shownLines(trade.give, names)} />
        <Side label="Got" lines={shownLines(trade.got, names)} />
        <div className="kb-trade-row-act">
          <span className="kb-trade-stamp">Traded</span>
          <Ago at={trade.at} />
        </div>
      </div>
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
  const navigate = useNavigate();
  const ids = useId();
  const tab = doc.tab;
  const [view, setView] = useState<View>(() => fresh(doc));
  /* What the page last said, and the tab it is for: a line is about the list it was said over, so another tab starts without it, and a post (which moves the player to Mine) says its line for Mine. */
  const [spoken, setSpoken] = useState<{ readonly text: string; readonly on: TradingTab }>({ text: '', on: tab });
  const said = spoken.on === tab ? spoken.text : '';
  const setSaid = (text: string, on: TradingTab = tab) => setSpoken({ text, on });
  /* A new document (a tab, or a reload the router made) starts the page over. */
  if (view.doc !== doc) { setView(fresh(doc)); if (spoken.on !== doc.tab) setSpoken({ text: '', on: doc.tab }); }
  const [composing, setComposing] = useState(false);
  const [taking, setTaking] = useState<TradeOffer | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const post = useRef<HTMLButtonElement>(null);
  const generation = useRef(0);
  /* A new document (another tab, a reload) drops any read still out for the one before: its answer is for a list that is no longer shown. */
  useEffect(() => { generation.current++; }, [doc]);
  /* Where focus goes once a withdrawn row has left the list: the row that took its place, or the panel where none is left. */
  const refocus = useRef<number | null>(null);

  /** Reads the list from `before` (the start where null) for `ask`. A newer read, a change of tab or an unmount drops this one's answer. */
  const read = useCallback(async (ask: Ask, before: TradeCursor | null) => {
    const mine = ++generation.current;
    setView((v) => ({ ...v, ...ask, loading: true, failed: false }));
    try {
      if (tab === 'recent') {
        const page = await api.tradesRecent(before);
        if (mine !== generation.current) return;
        setView((v) => ({ ...v, traded: before === null ? page.rows : [...v.traded, ...page.rows], next: page.next, loading: false }));
        return;
      }
      let cursor = before;
      let got: readonly TradeOffer[] = [];
      let page = await api.tradingPage(tab, ask.item, ask.fill, cursor);
      for (let reads = 1; ; reads++) {
        if (mine !== generation.current) return;
        got = [...got, ...page.rows];
        cursor = page.next;
        if (!ask.fill || cursor === null || got.length > 0 || reads >= LOOK_MOST) break;
        page = await api.tradingPage(tab, ask.item, ask.fill, cursor);
      }
      const last = page;
      const next = cursor;
      setView((v) => {
        const known = new Set(before === null ? [] : v.rows.map((r) => r.id));
        return { ...v, rows: before === null ? got : [...v.rows, ...got.filter((r) => !known.has(r.id))], next, open: last.open, openMost: last.openMost, loading: false };
      });
    } catch {
      if (mine === generation.current) setView((v) => ({ ...v, loading: false, failed: true }));
    }
  }, [api, tab]);
  const again = () => read(view, null);

  const asked = view.item !== null || view.fill;
  const atCap = view.openMost !== null && view.open >= view.openMost;
  const capReason = atCap ? `You have ${view.open} of ${view.openMost} offers open. Withdraw one on the Mine tab, or wait for one to end.` : null;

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
    void read({ item: key === '' ? null : item === 'card' ? { item: 'card', card: k } : item === 'gear' ? { item: 'gear', gear: k } : { item: 'pack', kind: k }, fill: view.fill }, null);
  };

  useEffect(() => {
    const at = refocus.current;
    if (at === null || view.loading) return;
    refocus.current = null;
    const panel = document.getElementById(tabsPanelId(ids));
    const rowsNow = panel?.querySelectorAll<HTMLElement>('[data-kb-offer]');
    const row = rowsNow && rowsNow.length > 0 ? rowsNow[Math.min(at, rowsNow.length - 1)] : undefined;
    (row?.querySelector<HTMLElement>('button, a[href]') ?? panel)?.focus();
  }, [view, ids]);

  const closeDialogs = () => { setComposing(false); setTaking(null); };
  const focusBack = () => (opener.current?.isConnected ? opener.current : post.current);

  const empty = tab === 'recent' ? view.traded.length === 0 : view.rows.length === 0;

  return (
    <HandContext.Provider value={hand}>
    <div className="kb-trading">
      <PageHead
        title={ui.copy.tradingPostName}
        tabs={<Tabs as="tablist" label={ui.copy.tradingPostName} id={ids} items={TABS.map((t) => ({ id: t.id, label: t.label, to: tradingAt(t.id) }))} current={tab} />}
        actions={(
          <GlassButton
            ref={post} kind="primary" aria-disabled={atCap || undefined} aria-describedby={atCap ? `${ids}-cap` : undefined}
            onClick={(e: MouseEvent<HTMLButtonElement>) => { if (atCap) return; opener.current = e.currentTarget; setComposing(true); }}
          >Post an offer</GlassButton>
        )}
      />
      <CalmRegion className="kb-trade-panel" role="tabpanel" tabIndex={-1} id={tabsPanelId(ids)} aria-labelledby={tabsTabId(ids, tab)} aria-busy={view.loading || undefined}>
        {capReason !== null && <p id={`${ids}-cap`} className="kb-trade-hint">{capReason}</p>}
        <div role="status" className="kb-trade-status">{said}</div>
        {tab !== 'recent' && (
          <div className="kb-trade-filter">
            <div className="kb-trade-filter-field">
              <label htmlFor={`${ids}-item`}>Item</label>
              <select id={`${ids}-item`} className="kb-trade-field" value={itemKey(view.item)} onChange={(e) => chooseItem(e.target.value)}>
                <option value="">Any item</option>
                <optgroup label="Cards">{instance.cards.filter((c) => names.catalog.cards.includes(c.key)).map((c) => <option key={c.key} value={`card:${c.key}`}>{c.name}</option>)}</optgroup>
                {instance.gear.length > 0 && <optgroup label="Gear">{instance.gear.map((g) => <option key={g.key} value={`gear:${g.key}`}>{g.name}</option>)}</optgroup>}
                {instance.packs.length > 0 && <optgroup label="Packs">{instance.packs.map((p) => <option key={p.key} value={`pack:${p.key}`}>{optionName(`pack:${p.key}`)}</option>)}</optgroup>}
              </select>
            </div>
            {tab === 'open' && (
              <label className="kb-trade-check">
                <input type="checkbox" checked={view.fill} onChange={(e) => void read({ item: view.item, fill: e.target.checked }, null)} />
                Only ones I can fill
              </label>
            )}
          </div>
        )}
        {tab === 'mine' && <p className="kb-trade-count-line">{view.openMost === null ? `${view.open} open` : `${view.open} of ${view.openMost} open`}</p>}
        {view.failed && (
          <div className="kb-trade-failure-row">
            <RefusalLine className="kb-trade-failure">The offers could not be read.</RefusalLine>
            <GlassButton size="s" onClick={() => void again()}>Try again</GlassButton>
          </div>
        )}
        {!empty && (
          <ul className="kb-trade-list" aria-label="Offers">
            {tab === 'recent' ? view.traded.map((t) => <TradedRow key={t.id} trade={t} names={names} />)
              : tab === 'mine' ? view.rows.map((o) => (
                <MineRow
                  key={o.id} offer={o} names={names}
                  onWithdrawn={(w) => { refocus.current = view.rows.findIndex((r) => r.id === w.id); setSaid(sentence(`Withdrawn. ${names.shown(w.give)} ${plural(w.give.map((g) => ({ n: g.n }))) ? 'are' : 'is'} back in your hand`)); void read(view, null); }}
                  onGone={() => { refocus.current = view.rows.findIndex((r) => r.id === o.id); setSaid('This offer is no longer open.'); void read(view, null); }}
                />
              ))
                : view.rows.map((o) => <Row key={o.id} offer={o} names={names} fills={fills.has(o.id)} onTake={(offer, from) => { opener.current = from; setTaking(offer); }} />)}
          </ul>
        )}
        {empty && !view.loading && !view.failed && view.next === null && (
          <div className="kb-trade-empty">
            {tab === 'recent' ? <p>Nothing has been traded yet.</p>
              : asked ? (
                <>
                  <p>{tab === 'open' ? 'No open offers match.' : 'None of your offers match.'}</p>
                  <GlassButton size="s" onClick={() => void read({ item: null, fill: false }, null)}>Clear the filter</GlassButton>
                </>
              )
                : tab === 'mine' ? <p>You have no open offers.</p> : <p>No open offers. Post the first.</p>}
          </div>
        )}
        {view.next !== null && !view.failed && (
          <div className="kb-trade-more">
            {empty && <p className="kb-trade-note">None of the offers looked at so far is one you can fill.</p>}
            <ButtonRow>
              <GlassButton size="s" busy={view.loading} onClick={() => void read(view, view.next)}>{empty ? 'Keep looking' : 'Show more offers'}</GlassButton>
            </ButtonRow>
          </div>
        )}
      </CalmRegion>
      {composing && (
        <PostOffer
          open={view.open} openMost={view.openMost} returnFocusTo={focusBack} onClose={closeDialogs}
          onPosted={(posted) => {
            closeDialogs();
            setSaid(`Posted. It stays open until ${shortTime(posted.endsAt, api.now())}.`, 'mine');
            if (tab === 'mine') void read(view, null); else navigate(tradingAt('mine'));
          }}
        />
      )}
      {taking !== null && (
        <TakeOffer
          offer={taking} returnFocusTo={focusBack} onClose={closeDialogs}
          onTaken={(offer) => { closeDialogs(); setSaid(sentence(`You took the offer. You received ${names.shown(offer.give)}`)); void read(view, null); }}
          onGone={() => { closeDialogs(); setSaid('This offer is no longer open.'); void read(view, null); }}
          onUncertain={() => { closeDialogs(); setSaid('No answer came back, so the take may have gone through. Look at your hand before you try again.'); void read(view, null); }}
        />
      )}
    </div>
    </HandContext.Provider>
  );
}
