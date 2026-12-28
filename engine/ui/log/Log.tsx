/**
 * My log, as the Log board draws it (docs/research/2026-10-29-two-worlds/12-log.html; the web plan's
 * Task 8 with its glass amendment; the log shares plan's Task 5): a glass page under the menu bar, one
 * row per line with when (UTC), what, the details with the Act's link, the Aura moved and the wallet
 * after; a toggle for All and one per character (the glass's `Tabs` as toggles, in a navigation of the same name; the row that scrolls on the phone is the part's). The open window's estimate comes first, each reaction's
 * own amount at its own time, labeled as an estimate.
 *
 * Beside the lead, or under it where they cannot stand side by side (log.css), what the open window counts by, where it counts by a multiplier
 * (`useAuraMultiplier`). Each settlement's row says what it counted by.
 *
 * A settlement's row carries one Show posts control (the design, section 4) that opens a breakdown
 * under the row, inside the table: each reason with its exact total, its shares beneath it with the
 * post's link, the quadrant's label and the share, then what a share is. A reason the estimate valued
 * on no post says so; a settlement made before shares were kept has no control and says why on its
 * row. The breakdown closes by the same control (Hide posts), by Esc on it or inside it, which returns
 * focus to it, or by leaving the page; nothing about it is kept.
 *
 * A character's tab that holds few of its own lines reads older pages by itself (useLog.ts's `useFill`), its button busy meanwhile.
 *
 * Out of character and true ("The fiction may lie; the log never does"): every line is the player's
 * own rows (lines.ts), and nothing names who reacted or anyone's class but the player's own. Which tab
 * is open, and which settlement opens, come with the navigation's state, never in the address
 * (router.tsx): an address that named one of the player's characters would say whose they are to
 * anyone it reached.
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { words as pronounWords, type PronounSet } from '../../rules/pronouns.ts';
import { useKayfa } from '../context.tsx';
import { BanAppeal } from '../cards/Forms.tsx';
import { SpinForm, useSpinDrafts } from '../spin/SpinForm.tsx';
import type { SpinOrigin } from '../thread/Post.tsx';
import type { Id, LogSettlement } from '../data/api.ts';
import { CONTACT_PATH } from '../contact/Contact.tsx';
import { SignInPrompt } from '../mini.tsx';
import { useBoot } from '../boot.tsx';
import type { LogDoc } from '../glass-docs.ts';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { GlassButton } from '../glass/Button.tsx';
import { Tabs } from '../glass/Tabs.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { usePlayer } from '../player.tsx';
import { CharactersFailed } from '../characters/CharactersFailed.tsx';
import { useLocation } from '../router.tsx';
import { GlassLink } from '../glass/Link.tsx';
import { actLink, inOrder, logRows, MOVES_ARE, multiplierWords, NO_SHARES, plain, reasonName, SHARES_ARE, signed, timesWords, utcWhen, type LogData, type LogRow, type Segment, type Words } from './lines.ts';
import { useAuraMultiplier } from './useAuraMultiplier.ts';
import { useFill, useLog } from './useLog.ts';
import { micros } from '../data/log-page.ts';
import { ENTERING, useEnterAdded } from '../glass/enter.ts';
import { economyNow, paramsOf } from '../economy.ts';
import { untilWords } from '../characters/format.ts';
import './log.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { PageTitle } from '../title.ts';

/** The filter toggles' ids: All, and a character by its id (`characterTab`, in Log), so no character's id can be All's. */
const ALL = 'all';

/** What a navigation into the log may carry (router.tsx's state): the tab to open, and a settlement to open on its row. */
export interface LogOpening {
  readonly character?: Id;
  readonly open?: number;
}

const openingOf = (state: unknown): LogOpening => {
  if (typeof state !== 'object' || state === null) return {};
  const s = state as Record<string, unknown>;
  return { character: typeof s.character === 'string' ? s.character : undefined, open: typeof s.open === 'number' ? s.open : undefined };
};

export function Said({ parts }: { readonly parts: readonly Segment[] }) {
  return <>{parts.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <GlassLink key={i} to={p.href}>{p.text}</GlassLink>))}</>;
}

/** The characters a log has tabs for: the player's own that have debuted or have a line, in the order they debuted, as the boards and the roster list them. */
export function tabsOf(data: LogData) {
  const lined = new Set(data.log.settlements.flatMap((s) => s.lines.map((l) => l.character)));
  const since = (c: { readonly debutedAt: string | null }) => (c.debutedAt === null ? Infinity : Date.parse(c.debutedAt));
  return data.mine.filter((c) => c.debutedAt !== null || lined.has(c.id)).sort((a, b) => since(a) - since(b) || a.name.localeCompare(b.name));
}

/** One settlement's breakdown: each reason with its exact total and its shares, the player's whose tab it is (all of them on All). */
function Breakdown({ settlement, data, words, tab, id, open, onClose }: { readonly settlement: LogSettlement; readonly data: LogData; readonly words: Words; readonly tab: Id | null; readonly id: string; readonly open: boolean; readonly onClose: () => void }) {
  const lines = inOrder(settlement.lines.filter((l) => tab === null || l.character === tab));
  const nameOf = (c: Id) => data.mine.find((m) => m.id === c)?.name ?? '';
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Escape' || e.repeat || e.defaultPrevented) return;
    e.preventDefault();
    onClose();
  };
  return (
    <tr id={id} className="kb-log-breakdown" onKeyDown={onKey} hidden={!open}>
      <td colSpan={5}>
        <div className="kb-log-breakdown-body">
          {lines.map((l) => (
            <section key={`${l.character}:${l.reason}:${l.params?.['card'] ?? ''}`} className="kb-log-reason" aria-label={`${tab === null ? `${nameOf(l.character)}, ` : ''}${reasonName(words.ui.reasonWords(l.reason, paramsOf(l, words.economy), l.amount))}`}>
              <h2 className="kb-log-reason-head">
                <span>
                  {tab === null && <span className="kb-log-reason-who">{nameOf(l.character)} · </span>}
                  <span data-kb-reason="">{words.ui.reasonWords(l.reason, paramsOf(l, words.economy), l.amount)}</span>
                </span>
                <span className="kb-log-num" data-kb-column="aura" data-kb-amount="" data-kb-sign={Math.sign(l.amount)}>{signed(l.amount)}</span>
                <span className="kb-log-wallet" data-kb-column="wallet" aria-hidden="true" />
              </h2>
              {l.shares.length === 0
                ? <p className="kb-log-reason-none">{NO_SHARES}</p>
                : (
                  <ul className="kb-log-shares">
                    {l.shares.map((sh) => {
                      const link = actLink(data.acts.get(sh.act), data, words, l.character);
                      return (
                        <li key={`${sh.act}:${sh.quadrant ?? ''}`} className="kb-log-share">
                          <span className="kb-log-share-post">{link === null ? 'an Act' : <Said parts={[link]} />}</span>
                          <span className="kb-log-share-quadrant">{sh.quadrant ? words.ui.quadrantLabels[sh.quadrant] : 'No quadrant'}</span>
                          <span className="kb-log-num" data-kb-column="aura" data-kb-sign={Math.sign(sh.amount)}>{signed(sh.amount)}</span>
                          <span className="kb-log-wallet" data-kb-column="wallet" aria-hidden="true" />
                        </li>
                      );
                    })}
                  </ul>
                )}
            </section>
          ))}
          <p className="kb-log-shares-are">{SHARES_ARE}</p>
          {typeof settlement.multiplier === 'number' && <p className="kb-log-moves-are">{MOVES_ARE}</p>}
        </div>
      </td>
    </tr>
  );
}

function Row({ row, data, words, tab, open, onToggle, entering, onSpin }: { readonly onSpin: (o: SpinOrigin) => void; readonly entering?: true; readonly row: LogRow; readonly data: LogData; readonly words: Words; readonly tab: Id | null; readonly open: boolean; readonly onToggle: (id: number, to?: boolean) => void }) {
  const base = useId();
  const breakdown = `${base}-posts`;
  const button = useRef<HTMLButtonElement>(null);
  const s = row.settlement;
  const close = () => { if (s) onToggle(s.id, false); button.current?.focus(); };
  return (
    <>
      <tr data-kb-kind={row.kind} data-kb-estimate={row.kind === 'estimate' ? '' : undefined} {...(entering ? { [ENTERING]: '' } : {})}>
        <td className="kb-log-when" data-kb-label="When (UTC)">{utcWhen(row.at)}</td>
        <td className="kb-log-what" data-kb-label="What">{row.what}</td>
        <td className="kb-log-details" data-kb-label="Details">
          <Said parts={row.details} />
          {row.appealBan && <p className="kb-log-ban-appeal"><BanAppeal glass character={row.appealBan.character} ban={row.appealBan} onSpin={(id, label, opener) => onSpin({ id, label, opener })} /></p>}
          {row.spinAnswer && (
            <p className="kb-log-spin-answer">
              <button type="button" className="kb-link-button" aria-label={`Spin thread from ${row.spinAnswer.label}`} onClick={(e) => onSpin({ id: row.spinAnswer!.id, label: row.spinAnswer!.label, opener: e.currentTarget })}>Spin thread</button>
            </p>
          )}
          {s?.sharesKept && (
            <div className="kb-log-posts-row">
              <GlassButton
                ref={button}
                size="s"
                className="kb-log-posts"
                data-kb-enter="control"
                aria-expanded={open}
                aria-controls={breakdown}
                onClick={() => onToggle(s.id)}
                onKeyDown={(e) => { if (e.key === 'Escape' && open && !e.repeat) { e.preventDefault(); close(); } }}
              >
                {open ? 'Hide posts' : 'Show posts'}
              </GlassButton>
            </div>
          )}
        </td>
        <td className="kb-log-num" data-kb-label="Aura" data-kb-sign={Math.sign(row.aura)} data-kb-enter="figure">{row.kind === 'estimate' ? `up to ${signed(row.aura)}` : signed(row.aura)}</td>
        <td className="kb-log-num" data-kb-label="Wallet">{row.wallet === null ? '—' : plain(row.wallet)}</td>
      </tr>
      {/* Drawn closed as well as open, hidden, so the control always names the row it opens. */}
      {s?.sharesKept && <Breakdown settlement={s} data={data} words={words} tab={tab} id={breakdown} open={open} onClose={close} />}
    </>
  );
}

/** What the open window counts by, the same on every tab (docs/research/2026-12-27-aura-multiplier/). */
function Readout({ multiplier }: { readonly multiplier: number }) {
  return (
    <CalmRegion as="section" className="kb-log-pays" aria-label="Aura multiplier">
      <div className="kb-log-pays-figure">
        <p className="kb-log-pays-label">Aura pays</p>
        <p className="kb-log-pays-times kb-glass-display-face">{timesWords(multiplier)}</p>
      </div>
      <p className="kb-log-pays-words">{multiplierWords(multiplier)}</p>
    </CalmRegion>
  );
}

/**
 * What a log says while nothing has settled for it. A settlement writes a line only for a character it scored (a quiet one gets none), so the words promise
 * a line when a settlement scores it, never that the next one writes it; the next settlement's time is said where it is known and still ahead. `name` is the
 * open tab's character; All says "you" and "one of your characters".
 */
export function nothingSettled(name: string | null, next: string | null, now: number, pronouns: PronounSet | null = null): string {
  const until = next === null ? null : untilWords(next, now);
  const head = name === null ? 'Nothing has settled for you yet.' : `Nothing has settled for ${name} yet.`;
  const scored = name === null || pronouns === null ? 'one of your characters' : pronounWords(pronouns).them;
  return until === null ? `${head} A line comes here when a settlement scores ${scored}.` : `${head} A line comes here when a settlement scores ${scored}; the next is ${until}.`;
}

/** The one row of a log with nothing in it (board 30): the table keeps its shape, and the row says when the next settlement is and what a line here will be. */
function NothingYet({ name, next, now, pronouns }: { readonly name: string | null; readonly next: string | null; readonly now: number; readonly pronouns: PronounSet | null }) {
  return (
    <tr data-kb-kind="nothing">
      <td className="kb-log-when" data-kb-label="When (UTC)">{next !== null && untilWords(next, now) !== null ? utcWhen(next) : '—'}</td>
      <td className="kb-log-what" data-kb-label="What">Nothing yet</td>
      <td className="kb-log-details" data-kb-label="Details">{nothingSettled(name, next, now, pronouns)}</td>
      <td className="kb-log-num" data-kb-label="Aura" />
      <td className="kb-log-num" data-kb-label="Wallet">—</td>
    </tr>
  );
}

export interface LogProps {
  readonly data: LogData;
  /** The tab open: one of the player's characters, or null for All. */
  readonly tab: Id | null;
  readonly onTab: (tab: Id | null) => void;
  /** The settlements whose breakdowns are open. */
  readonly open: ReadonlySet<number>;
  /** Opens or closes a settlement's breakdown: to `to` where given, else the other way. */
  readonly onToggle: (settlement: number, to?: boolean) => void;
  /** Reads the next page, answering false where it started no read; absent when nothing older is left. */
  readonly onOlder?: () => unknown;
  readonly older?: 'idle' | 'loading' | 'failed';
  /** A settlement the navigation asked to open: the log reads on until it is read. */
  readonly seek?: number;
  /** The document the pages were read from: a new one starts the tab's filling anew. */
  readonly of?: object;
  /** What the open window counts by (`useAuraMultiplier`): a readout beside the lead where it is a number. */
  readonly auraMultiplier?: number | null;
}

export function Log({ data, tab, onTab, open, onToggle, onOlder, older = 'idle', seek, of, auraMultiplier }: LogProps) {
  const { api, instance, ui, settings } = useKayfa();
  /* Some rows are made from the player's characters (rank changes, Turns), so with them unread an empty log is not known to be empty. */
  const { charactersFailed } = usePlayer();
  const words: Words = { instance, ui, postsPerPage: settings.postsPerPage, economy: economyNow(instance.settings, settings.economy), now: api.now() };
  const [spinOrigin, setSpinOrigin] = useState<SpinOrigin | null>(null);
  const drafts = useSpinDrafts();
  const tabs = tabsOf(data);
  const current = tabs.find((c) => c.id === tab) ?? null;
  /* A character's toggle id. It lives in the render and not at the module's top: there, evaluated once at import, the mutation job reported its
     mutant a survivor, though the filters' tests kill it when it is applied by hand; here it runs on every render (as Alerts' does). */
  const characterTab = (id: Id) => `c:${id}`;
  /* With the player's characters unread, none of a conduct line's authors is known to be somebody else's. */
  const rows = logRows(charactersFailed ? { ...data, conductAuthors: undefined } : data, words, settings.walletCap, current?.id ?? null);
  /* Something has settled where a settlement is read, or where the document says there is one on an older page. */
  const settled = data.log.settlements.length > 0 || !!data.newestSettlement;
  /* Show older lines goes once the last page is read: focus moves to the table it filled, never to the page's top. A press's read moves it
     there; a read the tab made by itself moves it only where the button held focus as it went. */
  const table = useRef<HTMLTableElement>(null);
  const reading = useRef(false);
  const lost = useRef(false);
  /* Its cleanup runs while the button is still in the page, which is the last moment its focus can be seen. */
  const olderButton = useCallback((button: HTMLButtonElement | null) => () => { if (button && document.activeElement === button) lost.current = true; }, []);
  const last = data.log.before === null;
  /* The lines a press adds enter; lines that arrive any other way do not. */
  const added = useEnterAdded(table, older === 'loading');
  useEffect(() => {
    if (last && (reading.current || lost.current)) table.current?.focus();
    if (last) lost.current = false;
    if (older !== 'loading') reading.current = false;
  }, [last, older]);
  /* The settlement asked for is read once it has lines, or once the pages read reach past its end: a copy made from its crowd pay alone may still have lines on an older one. */
  const sought = data.log.settlements.find((s) => s.id === seek);
  const reached = data.log.before === null || (sought !== undefined && (sought.lines.length > 0 || micros(sought.endsAt) > micros(data.log.before)));
  const seeking = seek !== undefined && !reached;
  useFill({
    of, tab: current?.id ?? null, seeking, older, onOlder: data.log.before === null ? undefined : onOlder, scope: table,
    own: rows.filter((r) => current !== null && r.characters.includes(current.id)).length,
  });
  return (
    <div className="kb-log">
      <PageHead
        title="My log"
        tabs={tabs.length > 0 && (
          <CalmRegion as="nav" aria-label="Whose log">
            <Tabs
              as="toggles" label="Characters" current={current === null ? ALL : characterTab(current.id)} onSelect={(id) => onTab(tabs.find((c) => characterTab(c.id) === id)?.id ?? null)}
              items={[{ id: ALL, label: 'All' }, ...tabs.map((c) => ({ id: characterTab(c.id), label: c.name }))]}
            />
          </CalmRegion>
        )}
      />
      {/* The lead keeps its place and its width with a readout or without (log.css). */}
      <div className="kb-log-top">
        <CalmRegion as="p" className="kb-log-lead">
          Everything on this page is true. Each line names the Act that did it, what it changed and how much Aura moved. It never says who reacted, or
          any character's class but your own.
        </CalmRegion>
        {typeof auraMultiplier === 'number' && <Readout multiplier={auraMultiplier} />}
      </div>
      {spinOrigin && (
        <SpinForm
          key={spinOrigin.id} origin={spinOrigin.id} label={spinOrigin.label}
          draft={drafts.get(spinOrigin.id)} onDraft={(d) => drafts.set(spinOrigin.id, d)}
          onClose={() => { const back = spinOrigin.opener; setSpinOrigin(null); (back?.isConnected ? back : table.current)?.focus(); }}
        />
      )}
      <CalmRegion className="kb-log-board">
        <table ref={table} className="kb-log-table" tabIndex={-1}>
          <caption className="kb-visually-hidden">{current ? `${current.name}'s log` : 'Your log'}, newest first</caption>
          <thead>
            <tr>
              <th scope="col" className="kb-log-when">When (UTC)</th>
              <th scope="col" className="kb-log-what">What</th>
              <th scope="col">Details</th>
              <th scope="col" className="kb-log-num">Aura</th>
              <th scope="col" className="kb-log-num">Wallet</th>
            </tr>
          </thead>
          <tbody>
            {!settled && rows.length === 0 && charactersFailed && <tr><td colSpan={5}><CharactersFailed className="kb-log-empty" /></td></tr>}
            {!settled && rows.length === 0 && !charactersFailed && <NothingYet name={current?.name ?? null} pronouns={current?.pronouns ?? null} next={data.nextSettlement} now={words.now} />}
            {rows.map((r) => <Row key={r.key} entering={added.entering(r.key)} row={r} data={data} words={words} tab={current?.id ?? null} open={r.settlement !== undefined && open.has(r.settlement.id)} onToggle={onToggle} onSpin={setSpinOrigin} />)}
          </tbody>
        </table>
        {!settled && rows.length > 0 && <p className="kb-log-empty">{nothingSettled(current?.name ?? null, data.nextSettlement, words.now, current?.pronouns ?? null)}</p>}
        {settled && rows.length === 0 && charactersFailed && <CharactersFailed className="kb-log-empty" />}
        {settled && rows.length === 0 && !charactersFailed && <p className="kb-log-empty">Nothing on these pages is {current?.name ?? 'yours'}'s yet.</p>}
        {onOlder && data.log.before !== null && (
          <p className="kb-log-older">
            <GlassButton ref={olderButton} size="s" busy={older === 'loading'} onClick={() => { reading.current = true; added.arm(rows.map((r) => r.key)); onOlder(); }}>Show older lines</GlassButton>
            {older === 'failed' && <span className="kb-log-older-failed"> The older lines could not be read. Try again.</span>}
          </p>
        )}
      </CalmRegion>
      <CalmRegion as="p" className="kb-log-foot">If a line here looks wrong, that is a bug and not the game. <GlassLink to={CONTACT_PATH}>Tell an admin</GlassLink>.</CalmRegion>
    </div>
  );
}

/** My log at /log: the document's newest page, the HUD's character's tab unless the navigation chose one, and a settlement open where it asked. */
export function LogScreen({ doc }: { readonly doc: ScreenDoc<LogDoc> }) {
  if (isSignedOutDoc(doc)) return <div className="kb-log"><CalmRegion className="kb-log-empty"><PageTitle page="My log" /><SignInPrompt /></CalmRegion></div>;
  return <LogPageView doc={doc} />;
}

function LogPageView({ doc }: { readonly doc: LogDoc }) {
  const { api } = useKayfa();
  const { hudCharacter, characters } = usePlayer();
  const boot = useBoot();
  const auraMultiplier = useAuraMultiplier(doc);
  const { state: carried } = useLocation();
  const opening = openingOf(carried);
  const { data, older, olderState } = useLog(api, doc, characters, boot?.nextSettlementAt ?? null, boot?.lastSettledAt ?? null);
  /* Undefined until the player picks: the navigation's choice, else the HUD's character. */
  const [picked, setPicked] = useState<Id | null | undefined>(undefined);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(opening.open === undefined ? [] : [opening.open]));
  const tab = picked !== undefined ? picked : (opening.character ?? hudCharacter?.id ?? null);
  const toggle = (id: number, to?: boolean) => setOpen((now) => {
    const next = new Set(now);
    if (to ?? !now.has(id)) next.add(id); else next.delete(id);
    return next;
  });
  return <Log data={data} tab={tab} onTab={setPicked} open={open} onToggle={toggle} onOlder={older} older={olderState} seek={opening.open} of={doc} auraMultiplier={auraMultiplier} />;
}
