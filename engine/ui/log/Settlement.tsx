/**
 * The settlement's summary, as the Settlement board draws it (docs/research/2026-10-29-two-worlds/09-settlement.html;
 * the web plan's glass amendment to Task 8; the design, section 8): "While you were away", on the
 * player's first load after a settlement they have not seen. A results screen with no menu bar: a tab
 * per character, the wallet before and after with the orbs filling to it, each reason in the log's own
 * words with its amount, a rank change and a Turn that took effect, then Open my log and Back to the
 * board, and Esc, which goes back as Back does (the glass plan, section 9, choice 8).
 *
 * It reads the same rows as the log (useLog.ts, lines.ts) and says nothing the log does not: its
 * reasons are the breakdown's reasons with the same totals, its rank and Turn the log's lines for the
 * same settlement, its wallet and what the cap or the floor held back the settlement's own row's. It
 * gains no breakdown of its own; Open my log opens the log on this settlement's row, open (the log
 * shares design, section 4).
 *
 * `SettlementOnLoad` opens it: once the session is known, where the app says a load may be met by it
 * (a board page, not a glass page the player went to), it asks when the last settlement was
 * (`lastSettledAt`, public) and, if the account has not marked it seen, reads the log;
 * a settlement that holds a line of the player's opens the summary, and one that holds nothing of
 * theirs is marked seen without opening. (A Turn that took effect in a window none of the player's characters scored in is on
 * the roster alone: the log's settlements are the ones the player has lines in, my_ledger's.) The mark is the account's
 * (`settlement_seen`, only ever forward; the alerts design, section 4), so a second device does not show it again; it was this
 * device's alone (`kb-settled-seen:<account>`), a key that is no longer read or written. It is set as the summary shows, so it
 * does not show again after either way out.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { ENGINE_DEFAULT_PRONOUNS, words as pronounWords } from '../../rules/pronouns.ts';
import { useBoot } from '../boot.tsx';
import { useKayfa } from '../context.tsx';
import { withArticle } from '../copy-words.ts';
import type { Id } from '../data/api.ts';
import { micros } from '../data/log-page.ts';
import { backHref, boardPlace, useBackToBoard } from '../glass/back.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Pane } from '../glass/Pane.tsx';
import { Stat, Stats } from '../glass/Stat.tsx';
import { Tabs } from '../glass/Tabs.tsx';
import { isLeaving } from '../glass/Held.tsx';
import { pageEscape, plainClick } from '../glass/keys.ts';
import { usePendingControl } from '../glass/claims.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { SignInPrompt } from '../mini.tsx';
import { PageTitle } from '../title.ts';
import type { LogDoc } from '../glass-docs.ts';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { Orbs } from '../orbs/Orbs.tsx';
import { usePlayer } from '../player.tsx';
import { useNavigate } from '../router.tsx';
import { waitsLit } from '../wait.ts';
import { GlassLink } from '../glass/Link.tsx';
import { pageOf, threadHref } from '../thread/pages.ts';
import { crowdRows, heldBack, inOrder, plain, rankChanges, scoredAs, signed, timesWords, turnsTaken, utcDay, utcWhen, type LogData, type Words } from './lines.ts';
import { Said, tabsOf, type LogOpening } from './Log.tsx';
import { useLog } from './useLog.ts';
import { economyNow, paramsOf } from '../economy.ts';
import './settlement.css';
import { CalmRegion } from '../glass/Calm.tsx';

/** The character whose tab the summary shows: the one picked, else the first with a line in the newest settlement, else the first. */
function shownTab(data: LogData, tab: Id | null) {
  const s = data.log.settlements[0]!;
  const tabs = tabsOf(data);
  return tabs.find((c) => c.id === tab) ?? tabs.find((c) => s.lines.some((l) => l.character === c.id)) ?? tabs[0];
}

/** The summary of the newest settlement in `data`, for one character's tab: the ready state's content, inside the page's ways out. */
export function Summary({ data, tab, onTab }: { readonly data: LogData; readonly tab: Id | null; readonly onTab: (tab: Id) => void }) {
  const { api, instance, ui, settings } = useKayfa();
  const words: Words = { instance, ui, postsPerPage: settings.postsPerPage, economy: economyNow(instance.settings, settings.economy), now: api.now() };
  const s = data.log.settlements[0]!;
  const tabs = tabsOf(data);
  const current = shownTab(data, tab);
  const lines = inOrder(s.lines.filter((l) => l.character === current?.id));
  const settlementEvent = data.log.wallet.find((e) => e.kind === 'settlement' && e.settlement === s.id);
  /* Crowd pay is the wallet's own, after the settlement's own moves: the wallet's move is both together, and the line is the log's, in every tab. */
  const crowd = crowdRows(data, words).find((r) => r.key === `crowd:${s.id}`);
  const crowdEvent = data.log.wallet.find((e) => e.kind === 'crowd' && e.settlement === s.id);
  const event = settlementEvent && crowdEvent ? { balanceAfter: crowdEvent.balanceAfter, change: settlementEvent.change + crowdEvent.change } : settlementEvent ?? crowdEvent;
  const cls = scoredAs(lines, instance);
  const rank = (rankChanges(data, instance).get(s.id) ?? []).find((r) => r.character === current?.id);
  /* A rank change is a row only where the rank moved (`rankChanges`), so it rose or it fell; the earned bloom is for a rise (the owner's answer on #1644). */
  const rose = rank !== undefined && rank.rankNow > rank.rankWas;
  const turn = (turnsTaken(data, instance).get(s.id) ?? []).find((t) => t.character === current?.id);
  const held = heldBack(settlementEvent, settings.walletCap);
  const className = (key: string) => instance.classes.find((c) => c.key === key)?.name ?? key;
  const why = `Why, in plain words${cls ? ` · scored as ${withArticle(className(cls))}` : ''}${typeof s.multiplier === 'number' ? ` · at ${timesWords(s.multiplier)}` : ''}`;
  const turnAct = turn?.announced ? data.acts.get(turn.announced.act) : undefined;
  const turnTitle = turnAct ? data.titles.get(turnAct.thread) : undefined;
  return (
    <>
      <PageHead
        eyebrow={`Settled ${utcWhen(s.endsAt)} UTC`}
        title="While you were away"
        tabs={tabs.length > 0 && (
          <CalmRegion as="nav" aria-label="Your characters">
            <Tabs
              as="toggles" label="Characters" current={current?.id ?? null} onSelect={(id) => onTab(id)}
              items={tabs.map((c) => ({ id: c.id, label: c.name }))}
            />
          </CalmRegion>
        )}
      />

      <CalmRegion className="kb-settled-body">
        <section aria-label="Wallet" className="kb-settled-wallet">
          {event
            ? (
              <>
                <div className="kb-settled-orbs">
                  <Orbs settled={event.balanceAfter} pending={0} cap={settings.walletCap} figures={false} cascadeFrom={event.balanceAfter - event.change} label={`Wallet now ${plain(event.balanceAfter)} of ${plain(settings.walletCap)}`} />
                </div>
                <p className="kb-settled-move">
                  <span className="kb-settled-was">{plain(event.balanceAfter - event.change)} →</span>
                  <span className="kb-settled-now kb-glass-display">{plain(event.balanceAfter)}</span>
                  <span className="kb-settled-change" data-kb-sign={Math.sign(event.change)}>{signed(event.change)}</span>
                  {/* The wallet is the account's, every character's lines together; the reasons below are this tab's character's. */}
                  <span className="kb-settled-across">all your characters</span>
                </p>
              </>
            )
            : <p className="kb-settled-move">Your wallet did not move.</p>}
          {lines.length > 0
            ? (
              <div className="kb-settled-why">
                <h2 className="kb-settled-why-head" id="kb-settled-why">{why}</h2>
                <Stats label={why} className="kb-settled-lines">
                  {lines.map((l) => (
                    <Stat
                      key={`${l.reason}:${l.params?.['card'] ?? ''}`}
                      label={<span data-kb-reason="">{ui.reasonWords(l.reason, paramsOf(l, words.economy), l.amount)}</span>}
                      value={<span className="kb-settled-amount" data-kb-amount="" data-kb-sign={Math.sign(l.amount)}>{signed(l.amount)}</span>}
                    />
                  ))}
                </Stats>
                {held && <p className="kb-settled-held">{held}</p>}
              </div>
            )
            : <p className="kb-settled-why">Nothing was settled for {current?.name ?? 'you'} in this window.</p>}
          {crowd && <p className="kb-settled-crowd" data-kb-crowd=""><Said parts={crowd.details} /></p>}
        </section>

        <div className="kb-settled-cards">
          {rank && (
            <Pane as="section" cut="dialog" aria-label={rose ? 'Rank up' : 'Rank down'} className="kb-settled-rank">
              <div className="kb-settled-card-label">{rose ? 'New rank' : 'Rank down'}</div>
              <div className="kb-settled-rank-was">{instance.ranks[rank.rankWas]?.name}</div>
              <div className={rose ? 'kb-settled-rank-now kb-glass-display kb-glass-earned' : 'kb-settled-rank-now kb-glass-display'}>{instance.ranks[rank.rankNow]?.name}</div>
              <div className="kb-settled-pips" role="img" aria-label={`Rank: ${rank.rankNow + 1} of ${instance.ranks.length} pips`}>
                {instance.ranks.map((_, i) => <span key={i} className={i === rank.rankNow && rose ? 'kb-settled-pip kb-glass-earned' : 'kb-settled-pip'} data-kb-pip={i < rank.rankNow ? 'full' : i === rank.rankNow ? 'new' : 'empty'} />)}
              </div>
              <p className="kb-settled-card-words">Season standing {plain(rank.before)} → {plain(rank.after)}. Every post of {current?.name}'s now shows the new rank.</p>
            </Pane>
          )}
          {turn && (
            <Pane as="section" cut="none" aria-label="Turn" className="kb-settled-turn" style={{ '--kb-settled-class': `var(--kb-glass-class-${turn.classNow}-fill, var(--kb-glass-neon))`, '--kb-settled-class-large': `var(--kb-glass-class-${turn.classNow}-large)` } as CSSProperties}>
              <div className="kb-settled-turn-classes">
                {turn.classWas && <><span className="kb-settled-turn-was kb-glass-display">{className(turn.classWas)}</span><span className="kb-settled-turn-arrow" aria-hidden="true" /></>}
                <span className="kb-settled-turn-now kb-glass-display kb-glass-earned">{className(turn.classNow)}</span>
              </div>
              <p className="kb-settled-card-words">
                {current?.name}'s Turn took effect. From the {utcDay(s.endsAt)} settlement {pronounWords(current?.pronouns ?? ENGINE_DEFAULT_PRONOUNS).they} score{pronounWords(current?.pronouns ?? ENGINE_DEFAULT_PRONOUNS).s} as {withArticle(className(turn.classNow))}.{' '}
                {turn.announced
                  ? <>It was announced in {turnAct && turnTitle ? <GlassLink to={turnAct.seq !== null ? threadHref(turnAct.thread, pageOf(turnAct.seq, settings.postsPerPage), turnAct.seq) : threadHref(turnAct.thread, 1)}>{turnTitle}</GlassLink> : 'the board'}{turn.announced.was ? ', with the old class' : ''}.</>
                  : 'It was a silent Turn: no one else was told.'}
              </p>
            </Pane>
          )}
        </div>
      </CalmRegion>

    </>
  );
}

/** A document for a screen that is signed out and so draws none of it. */
const EMPTY_DOC: LogDoc = { estimate: null, page: { log: { settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], falls: [], before: null }, acts: [], states: {}, people: [], threads: [], boards: [], standings: {}, turns: [], season: null } };

/** The summary at /log/settlement: the newest settlement of the player's, the HUD's character's tab first; Esc goes back. */
export function SettlementScreen({ doc }: { readonly doc: ScreenDoc<LogDoc> }) {
  const signedOut = isSignedOutDoc(doc);
  const { api } = useKayfa();
  const { session, hudCharacter, characters } = usePlayer();
  const boot = useBoot();
  /* The summary is of the newest settlement, which a very busy day's first page stops short of: the document's `settled` holds it then. */
  const drawn = useMemo(() => (signedOut ? EMPTY_DOC : doc.settled ? { ...doc, page: doc.settled } : doc), [signedOut, doc]);
  const { data } = useLog(api, drawn, characters, boot?.nextSettlementAt ?? null);
  const [picked, setPicked] = useState<Id | undefined>(undefined);
  /* Back names its load's source, so that it can say the load is out, after a press or Esc alike. */
  const backControl = usePendingControl();
  const back = useBackToBoard(backControl.source);
  const root = useRef<HTMLDivElement>(null);

  /* No menu bar here, so the page answers Esc itself, as the bar does elsewhere (MenuBar.tsx). */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!pageEscape(e) || isLeaving(root.current)) return;
      e.preventDefault();
      back();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [back]);

  /* Seen once the summary is drawn: a write on landing, never part of the load, so a hover on the Log tab marks nothing. */
  const newest = signedOut ? undefined : data.log.settlements[0];
  const newestEnds = newest?.endsAt;
  useEffect(() => {
    if (newestEnds && session.account) void api.seeSettlement(newestEnds).catch(() => { /* unmarked, it shows again on a later load: no harm */ });
  }, [api, newestEnds, session.account]);

  /*
   * The page owns its ways out, so every state draws Back to the board: with no menu bar here, and no Esc on a touch screen, a
   * state without it would be a dead end (#90). Open my log joins it once there is a settlement to open.
   */
  const tab = picked ?? hudCharacter?.id ?? null;
  const ready = newest ? data : undefined;
  const opening: LogOpening | undefined = ready && newest ? { open: newest.id, character: shownTab(ready, tab)?.id } : undefined;
  const content = signedOut
    ? <CalmRegion><PageTitle page="While you were away" /><SignInPrompt /></CalmRegion>
    : ready
      ? <Summary data={ready} tab={tab} onTab={setPicked} />
      : <CalmRegion as="p">Nothing has settled for you yet.</CalmRegion>;
  return (
    <div ref={root} className="kb-settled">
      {content}
      <CalmRegion className="kb-settled-ways">
        <ButtonRow>
          {opening && <GlassButton to="/log" state={opening}>Open my log</GlassButton>}
          <GlassButton
            to={backHref(boardPlace())}
            early={false}
            kind="primary"
            busy={waitsLit() && backControl.pending}
            aria-keyshortcuts="Escape"
            onClick={(e: MouseEvent<HTMLAnchorElement>) => { if (!plainClick(e)) return; e.preventDefault(); back(); }}
          >
            Back to the board
          </GlassButton>
        </ButtonRow>
      </CalmRegion>
    </div>
  );
}

/**
 * What this load has done, by backend: a load is one backend, made once (web/src/main.tsx). `looked` holds the accounts this load has
 * finished looking for an unseen settlement for; `begun`, those it began a look for on a board page, finished or not.
 */
let loads = new WeakMap<object, { readonly looked: Set<Id>; readonly begun: Set<Id> }>();

/** Forgets what this load has looked for, as a new page load starts afresh: for a test that loads twice on one backend. */
export function startLoad(): void {
  loads = new WeakMap();
}

/**
 * Opens the summary on the first load after a settlement the account has not seen. `active` is the app's word that
 * the load may be met by it (a board page); it looks once per load and account, and a look dropped before it finished is made again
 * on the next board page.
 */
export function SettlementOnLoad({ active }: { readonly active: boolean }) {
  const { api } = useKayfa();
  const { session, sessionKnown } = usePlayer();
  const navigate = useNavigate();
  const boot = useBoot();
  useEffect(() => {
    const account = session.account;
    if (!sessionKnown || !account) return undefined;
    const load = loads.get(api) ?? { looked: new Set<Id>(), begun: new Set<Id>() };
    loads.set(api, load);
    if (load.looked.has(account)) return undefined;
    /*
     * Once per load and account. A load that met a glass page first is not met by it later, on a move to the board. A look begun on a
     * board page and dropped (the page left, or the board's word turned off, while its read was on its way) marks nothing, so the next
     * board page of the same load asks again (#89): a dropped read is never the end of the summary.
     */
    if (!active) {
      if (!load.begun.has(account)) load.looked.add(account);
      return undefined;
    }
    load.begun.add(account);
    let live = true;
    const done = () => { if (live) load.looked.add(account); };
    void (async () => {
      /* Boot holds all three answers (the first load read them once); a session that changed after boot asks for each. */
      const last = boot ? boot.lastSettledAt : await api.lastSettledAt();
      if (!live) return;
      if (!last) return done();
      const seen = boot ? boot.preferences.settlementSeen : (await api.preferences()).settlementSeen;
      if (!live) return;
      if (seen !== null && micros(seen) >= micros(last)) return done();
      const newestEnds = boot ? boot.newestSettlement : (await api.logPage(null)).newestSettlement?.endsAt;
      if (!live) return;
      done();
      void api.seeSettlement(last).catch(() => { /* unmarked, it shows again on a later load: no harm */ });
      /* The summary is of a settlement the player has lines in; one that scored nothing of theirs is only marked. */
      if (newestEnds && micros(newestEnds) === micros(last)) navigate('/log/settlement');
    })().catch(() => { done(); /* a load the summary could not be read for opens as it would have */ });
    return () => { live = false; };
  }, [active, api, boot, navigate, session.account, sessionKnown]);
  return null;
}
