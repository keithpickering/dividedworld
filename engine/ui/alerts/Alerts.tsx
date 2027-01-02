/**
 * Alerts at /alerts (the alerts plan, Task 9; the alerts design, sections 2, 4, 9 and 12; board docs/research/2026-11-02-alerts/02-alerts.html): a glass
 * page under the menu bar for the player's own alerts and the two kinds every player gets (an update, season news), newest first. Filters: All and one
 * per character, as My log has them. A divider at the account's mark ("new since you last looked") with what arrived after it above and Earlier below;
 * the divider is drawn at the mark as it stood when the page opened, and stays there while the page is open though opening moves the mark. Each row is
 * its alert's icon in the ink of how it went (icons.ts), the line, its link or way out, the character it concerns (or whose it is) and when (UTC). Cards played on one target among
 * the new rows are one row. Older reads the next page.
 *
 * The tag of a row about one of the player's characters starts with that character's face, from the player's own faces
 * (own-faces.ts; docs/plans/2026-12-17-list-faces-design.md, section 3).
 *
 * A followed thread's row offers Unfollow, the way out of a follow ("No player is ever stuck"); the thread page offers the same. An alert is a nudge and
 * not a state: the list is a read, and what is new falls away by opening it.
 *
 * Plain and true ("The fiction may lie; the log never does"): the words are words.ts's, and nothing here names a caster or a reactor, or says anything the
 * board does not. Which filter is open is the page's own state, never the address: an address that named one of the player's characters would say whose
 * they are to anyone it reached.
 */
import { useEffect, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import type { Alert, AlertsPage, Character, Id } from '../data/api.ts';
import { utcWhen } from '../log/lines.ts';
import { SignInPrompt } from '../mini.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { GlassButton } from '../glass/Button.tsx';
import { Tabs } from '../glass/Tabs.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { ListFace } from '../glass/ListFace.tsx';
import { Tag } from '../glass/Tag.tsx';
import { useOwnFaces } from '../own-faces.ts';
import { usePlayer } from '../player.tsx';
import { GlassLink } from '../glass/Link.tsx';
import { AlertIcon } from './AlertIcon.tsx';
import { lookOf, type AlertLook } from './icons.ts';
import { ENTERING, useEnterAdded } from '../glass/enter.ts';
import { rowKey, useAlerts, type AlertsRead } from './useAlerts.ts';
import { batchWords, targetKey, wordsFor, type Part, type Said, type WordsContext } from './words.ts';
import './alerts.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { PageTitle } from '../title.ts';
import { LitSwap, waitAttrs } from '../glass/press.tsx';
import { waitsLit } from '../wait.ts';

/** The filter toggles' ids: All, and a character by its id (`characterTab`, in Alerts), so no character's id can be All's. */
const ALL = 'all';

/** One line of the list: a single alert, or the cards played on one target among the new. */
interface Item { readonly key: string; readonly rows: readonly Alert[] }

/** The rows in order, with the cards on one target among the new ones (`fresh`) gathered into the place of the newest. */
export function itemsOf(rows: readonly Alert[], ctx: WordsContext, fresh: (row: Alert) => boolean): Item[] {
  const items: { key: string; rows: Alert[] }[] = [];
  const batches = new Map<string, { key: string; rows: Alert[] }>();
  for (const r of rows) {
    const target = fresh(r) ? targetKey(r, ctx) : null;
    const batch = target === null ? undefined : batches.get(target);
    if (batch) { batch.rows.push(r); continue; }
    const item = { key: rowKey(r), rows: [r] };
    items.push(item);
    if (target !== null) batches.set(target, item);
  }
  return items;
}

const Words = ({ parts }: { readonly parts: readonly Part[] }) => (
  <>{parts.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <i key={i}>{p.em}</i>))}</>
);

interface RowProps {
  readonly item: Item;
  readonly said: Said;
  readonly look: AlertLook;
  readonly fresh: boolean;
  /** The player's character the row is tagged with, or null for a row that is no character's. */
  readonly character: Id | null;
  /** That character's face; null for a row that is no character's, or while it is not read. */
  readonly face: Character | null;
  readonly note: string | undefined;
  /** This row's unfollow is out. */
  readonly out: boolean;
  readonly onUnfollow: (thread: Id) => void;
  /** True in the render that adds the row on a press of Older (found by `useEnterAdded`, which makes it enter). */
  readonly entering?: true;
}

function Row({ item, said, look, fresh, character, face, note, out, onUnfollow, entering }: RowProps) {
  const row = item.rows[0]!;
  return (
    <li className="kb-alerts-row" tabIndex={-1} data-kb-kind={row.kind} data-kb-alert-ink={look.ink} data-kb-new={fresh ? '' : undefined} data-kb-key={item.key} {...(entering ? { [ENTERING]: '' } : {})}>
      <AlertIcon look={look} className="kb-alerts-ico" />
      <div>
        <p className="kb-alerts-line"><Words parts={said.line} /></p>
        <p className="kb-alerts-detail">
          <Words parts={said.detail} />
          {said.ways.map((w, i) => (
            <span key={w.to + w.text}>
              {i === 0 && said.detail.length > 0 ? ' ' : i > 0 ? ' · ' : ''}
              <GlassLink to={w.to} state={w.state}>{w.text}</GlassLink>
            </span>
          ))}
          {row.kind === 'followed' && row.thread !== null && (
            <span>{said.ways.length > 0 || said.detail.length > 0 ? ' · ' : ''}<button type="button" className="kb-alerts-unfollow" aria-label={row.title ? `Unfollow \u2018${row.title}\u2019` : 'Unfollow this thread'} {...waitAttrs(waitsLit() && out)} onClick={() => onUnfollow(row.thread!)}><LitSwap on={out}><span className="kb-alerts-word">Unfollow</span></LitSwap></button></span>
          )}
        </p>
        {note !== undefined && <RefusalLine className="kb-alerts-note">{note}</RefusalLine>}
      </div>
      <Tag tone="outline" className={character === null ? 'kb-alerts-who kb-alerts-who-all' : 'kb-alerts-who'} lead={face && <ListFace src={face.avatarSquare} name={face.name} own />}>{said.who}</Tag>
      <time dateTime={row.at}>{utcWhen(row.at)} UTC</time>
    </li>
  );
}

export interface AlertsProps {
  readonly data: AlertsRead;
  readonly older: 'idle' | 'loading' | 'failed';
  readonly onOlder: () => void;
  /** Unfollows the thread; says whether it was, so focus can move on from the row that left. */
  readonly onUnfollow: (thread: Id) => Promise<boolean>;
  /** Why an Unfollow was refused, by the row's thread. */
  readonly notes: ReadonlyMap<Id, string>;
}

/** The page, handed what was read. */
export function Alerts({ data, older, onOlder, onUnfollow, notes }: AlertsProps) {
  const { instance, ui, settings } = useKayfa();
  const [picked, setPicked] = useState<Id | null>(null);
  /* The filters in the order the characters debuted, then by name, as My log's tabs are. */
  const since = (c: { readonly debutedAt: string | null }) => (c.debutedAt === null ? Infinity : Date.parse(c.debutedAt));
  const mine = [...data.mine].sort((a, b) => since(a) - since(b) || a.name.localeCompare(b.name));
  const faceOf = useOwnFaces(data.mine.map((c) => c.id));
  const current = mine.find((c) => c.id === picked) ?? null;
  /* A character's toggle id. It lives in the render and not at the module's top: there, evaluated once at import, the mutation job reported its
     mutant a survivor, though the filters' tests kill it when it is applied by hand; here it runs on every render. */
  const characterTab = (id: Id) => `c:${id}`;
  /* A followed thread is the character's that started it, where one of the player's did. */
  const startedBy = new Map([...data.started].flatMap(([thread, c]) => { const name = data.mine.find((m) => m.id === c)?.name; return name === undefined ? [] : [[thread, name] as const]; }));
  const characterOf = (r: Alert): Id | null => r.character ?? (r.kind === 'followed' && r.thread !== null ? data.started.get(r.thread) ?? null : null);
  const ctx: WordsContext = {
    instance, ui, acts: data.acts, names: data.names, staff: data.staff, staffNames: data.staffNames, boards: data.boards, threadTitles: data.threadTitles, reading: data.reading, startedBy, perPage: settings.postsPerPage,
    newestSettlement: data.rows.find((r) => r.kind === 'settlement')?.sub ?? null,
  };
  const shown = current === null ? data.rows : data.rows.filter((r) => characterOf(r) === current.id);
  /* Without the mark nothing is new: no divider, and no batching, which is only among the new. An account that has never looked counts
     from when it joined (issue #148), as the HUD's count does (0066). */
  const from = data.mark ?? data.joined;
  const isFresh = (r: Alert) => data.markKnown && (from === null || Date.parse(r.at) > Date.parse(from));
  const items = itemsOf(shown, ctx, isFresh);
  const fresh = items.filter((i) => isFresh(i.rows[0]!));
  const earlier = items.filter((i) => !isFresh(i.rows[0]!));
  const sinceWords = data.mark !== null ? `since you last looked, ${utcWhen(data.mark)} UTC` : data.joined !== null ? `since you joined, ${utcWhen(data.joined)} UTC` : null;

  /*
   * Focus follows what the player did. After Older it goes to the first row that was loaded, so the keyboard is where the new rows begin; after an
   * Unfollow it goes to the first control of the row that took the place of the one that left (else the one before it), or the list when none is
   * left. It is never left on the control that is gone, nor sent to the top of the page.
   */
  const list = useRef<HTMLDivElement>(null);
  const known = useRef<ReadonlySet<string> | null>(null);
  const added = useEnterAdded(list, older === 'loading');
  /* Where focus goes for each unfollow that is out, by its thread, in the order they were pressed. */
  const pending = useRef(new Map<Id, string | null>());
  /* The threads whose unfollow is out, each on its own. The ref is the guard, since a second press in one tick comes before the state is drawn. */
  const taken = useRef(new Set<Id>());
  const [out, setOut] = useState<ReadonlySet<Id>>(() => new Set());
  useEffect(() => {
    const root = list.current;
    if (!root) return;
    const lis = [...root.querySelectorAll<HTMLElement>('li[data-kb-key]')];
    const gone = [...pending.current].filter(([thread]) => !data.rows.some((r) => r.kind === 'followed' && r.thread === thread));
    if (gone.length > 0) {
      for (const [thread] of gone) pending.current.delete(thread);
      /* Focus on a control still in the list (another unfollow that is out, say) stays there. */
      const active = document.activeElement;
      if (active === root || !root.contains(active)) {
        const [, key] = gone[gone.length - 1]!;
        /* The row it was to go to may have left too (two unfollows out, each the other's neighbor): then the first that is left. */
        const li = lis.find((l) => l.getAttribute('data-kb-key') === key) ?? lis[0];
        (li?.querySelector<HTMLElement>('a, button') ?? li ?? root).focus();
      }
    } else if (known.current) {
      const before = known.current;
      known.current = null;
      lis.find((l) => !before.has(l.getAttribute('data-kb-key')!))?.focus();
    }
  }, [data.rows]);
  /* A page that could not be read leaves nothing to move focus to, and must not claim a later change of rows. */
  useEffect(() => { if (older === 'failed') known.current = null; }, [older]);
  const unfollow = async (thread: Id) => {
    if (taken.current.has(thread)) return;
    taken.current.add(thread);
    setOut(new Set(taken.current));
    const order = [...fresh, ...earlier];
    const at = order.findIndex((i) => i.rows[0]!.kind === 'followed' && i.rows[0]!.thread === thread);
    const next = order[at + 1] ?? order[at - 1];
    /* Only a row that is on the page leaves it, so only then is there focus to move on. */
    if (at >= 0) pending.current.set(thread, next === undefined ? null : next.key);
    try {
      if (!await onUnfollow(thread)) pending.current.delete(thread);
    } finally {
      taken.current.delete(thread);
      setOut(new Set(taken.current));
    }
  };

  const rowsOf = (group: readonly Item[], fresh: boolean) => (
    <ul className="kb-alerts-list">
      {group.map((item) => {
        const first = item.rows[0]!;
        const said = item.rows.length > 1 ? batchWords(item.rows, ctx) : wordsFor(first, ctx);
        const character = characterOf(first);
        return <Row key={item.key} entering={added.entering(item.key)} item={item} said={said} look={lookOf(item.rows, { instance, ui, acts: data.acts })} fresh={fresh} character={character} face={character === null ? null : faceOf(character)} note={first.thread === null ? undefined : notes.get(first.thread)} out={first.thread !== null && out.has(first.thread)} onUnfollow={(t) => void unfollow(t)} />;
      })}
    </ul>
  );

  return (
    <div className="kb-alerts">
      <PageHead
        title="Alerts"
        tabs={mine.length > 1 && (
          <CalmRegion as="nav" aria-label="Whose alerts">
            <Tabs
              as="toggles" label="Characters" current={current === null ? ALL : characterTab(current.id)} onSelect={(id) => setPicked(mine.find((c) => characterTab(c.id) === id)?.id ?? null)}
              items={[{ id: ALL, label: 'All' }, ...mine.map((c) => ({ id: characterTab(c.id), label: c.name }))]}
            />
          </CalmRegion>
        )}
      />
      <CalmRegion ref={list} role="group" aria-label="Your alerts" className="kb-alerts-board" tabIndex={-1}>
        {data.rows.length === 0 && <p className="kb-alerts-empty">Nothing here yet. When something happens to one of your characters, or the game has news, it shows up here.</p>}
        {data.rows.length > 0 && current !== null && shown.length === 0 && <p className="kb-alerts-empty">Nothing for {current.name} yet. All shows everyone&apos;s.</p>}
        {fresh.length > 0 && (
          <>
            <h2 className="kb-alerts-divider">{sinceWords === null ? 'New since you last looked' : `New ${sinceWords}`}</h2>
            {rowsOf(fresh, true)}
          </>
        )}
        {fresh.length === 0 && shown.length > 0 && data.markKnown && sinceWords !== null && <p className="kb-alerts-nothing">Nothing is new {sinceWords}.</p>}
        {earlier.length > 0 && (
          <>
            {data.markKnown && <h2 className="kb-alerts-divider kb-alerts-earlier">Earlier</h2>}
            {rowsOf(earlier, false)}
          </>
        )}
        {data.more && (
          <p className="kb-alerts-older">
            <GlassButton size="s" busy={older === 'loading'} onClick={() => { known.current = new Set(items.map((i) => i.key)); added.arm(known.current); onOlder(); }}>Older</GlassButton>
            {/* refusal-line: the screen's own sentence, never server text */}
            {older === 'failed' && <span className="kb-alerts-older-failed" role="alert"> The older alerts could not be read. Try again.</span>}
          </p>
        )}
      </CalmRegion>
    </div>
  );
}

/** Alerts at /alerts: the document's newest page, with the mark moved to its newest row once it is drawn. */
export function AlertsScreen({ doc }: { readonly doc: ScreenDoc<AlertsPage> }) {
  if (isSignedOutDoc(doc)) return <div className="kb-alerts"><CalmRegion className="kb-alerts-empty"><PageTitle page="Alerts" /><SignInPrompt /></CalmRegion></div>;
  return <AlertsPageView page={doc} />;
}

function AlertsPageView({ page }: { readonly page: AlertsPage }) {
  const { api } = useKayfa();
  const { characters } = usePlayer();
  const { data, older, onOlder, dropFollowed } = useAlerts(api, page, characters);
  const [notes, setNotes] = useState<ReadonlyMap<Id, string>>(new Map());
  const note = (thread: Id, text: string | null) => setNotes((was) => { const next = new Map(was); if (text === null) next.delete(thread); else next.set(thread, text); return next; });
  const unfollow = async (thread: Id): Promise<boolean> => {
    note(thread, null);
    try {
      const a = await api.follow(thread, false);
      if (a.ok) { dropFollowed(thread); return true; }
      note(thread, a.error);
    } catch { note(thread, 'That did not go through. Try again.'); }
    return false;
  };
  return <Alerts data={data} older={older} onOlder={onOlder} onUnfollow={unfollow} notes={notes} />;
}
