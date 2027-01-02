/**
 * The admin queue, a glass page at /admin/queue (the system plan, Task 12; mock-s3-admin-queue.html B), reached from the ADMIN tab of
 * the pause menu, which only an admin sees. The Boss's moves are not signed by a person, so what bounds The System in play is that
 * an admin sees a structural move coming, can hold it before it lands, and can reverse any move after it lands. Three groups, by
 * what an admin can do with them (and, above them, a To do group, below; after In force, the Mod Bots' cards):
 *
 *   To do             a handover that changed the Boss (the staff roster design, section 11): "Season 4 opens with Comptroller", the handover's
 *                     plain facts, and a link to Write an update with those facts filled in. It is the admin's to write, and no model writes any
 *                     of it. It goes away when an update is posted after the handover, or when an admin dismisses it.
 *   Waiting to land   queued moves, soonest first: the countdown and time, the full proposal (the move in the engine's words, its new
 *                     subject, its demand, the description, which is the Boss's own words) and the Boss's own `why`, quoted as its words;
 *                     a move the tick could not land says why. HOLD, on these and nowhere else.
 *   In force          landed moves with no end: since and until, the demand with a progress bar and its why. REVERSE, on these
 *                     and nowhere else.
 *   Mod Bots' cards   the face-up cards of staff characters still in force (last 30 days): the card, its persona, whom it was played on, and
 *                     where. END, on these and nowhere else, asks first (the Lens's confirm) and takes the card's layer off for everyone.
 *   Ended             folded; the last 30 days, with how each ended: its demand met, run out, reversed, held or refused (never landed).
 *
 * A bundle (the parts of one idea, queued together) is drawn inside its group as one group headed by the bundle's name, each part still its own card with its own HOLD or
 * REVERSE: an admin may hold or reverse any one part, and what builds on it follows (the dialog says so). The group sits where its first part sits.
 *
 * Under the groups, ruled off, stands How players reach you (AdminContact.tsx): the links the public Reach a person page shows, which only an admin sets.
 *
 * Plain text throughout. The glass never speaks as the Boss: what it says of a move is the engine's catalog (engine/system/moves.ts,
 * demands.ts), and what the Boss wrote (`why`, the description) is quoted and named as its words.
 *
 * HOLD and REVERSE ask first, in a glass overlay as the Turn and the Reveal do: it names the move, says what the act does and that
 * a hold cannot be taken back, and a refusal comes back in the server's words in the dialog. Either way the queue is read again, so
 * a stale row never stays. Focus then goes to the heading of the group the move left, since its button is gone.
 *
 * Cost: one read, capped on the server (100 a group, `more` says a group was cut), with the in-force moves' progress read from what the
 * tick stored (so each says when it was counted, or that it has not been) and none counted by the read itself.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ENGINE_DEFAULT_PRONOUNS, words, type PronounSet } from '../../rules/pronouns.ts';
import { demandAsk, demandKind, demandWords } from '../../system/demands.ts';
import { moveKind } from '../../system/moves.ts';
import { MoveSentence } from '../board/MoveSentence.tsx';
import { useMoveCharacters } from '../board/use-move-characters.ts';
import { demandNeeds, moveBoardNames } from '../board/move-words.ts';
import { dayAndTime } from '../characters/format.ts';
import { useKayfa } from '../context.tsx';
import { EndCardDialog } from '../cards/Lens.tsx';
import type { Answer, BoardName, BoardSummary, HandoverTodo, MoveEnded, MoveInForce, QueuedMove, QueuePage, StaffCardPlay } from '../data/api.ts';
import { isNotAdminDoc, type NotAdminDoc, type QueuePageDoc } from '../glass-docs.ts';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { waitOf } from '../glass/press.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { Pane } from '../glass/Pane.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { shortDate } from '../postbit/dates.ts';
import { todoFacts, todoHandoff, todoSentence, todoTitle } from './handover-words.ts';
import { AdminContact } from './AdminContact.tsx';
import { AdminPages } from './AdminPages.tsx';
import './queue.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { Layers } from '../glass/layer.tsx';
import { shortTime } from '../postbit/dates.ts';
import { useJobLate } from '../jobs/useJobHealth.ts';
import { RefusalLine, sentence, useRefusalNames } from '../glass/RefusalLine.tsx';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** "IN 17 HOURS": how far off a time is, in the biggest whole unit, in capitals; a time that has come is said so. */
export function countdown(at: string, now: number): string {
  const ms = Date.parse(at) - now;
  if (!Number.isFinite(ms)) return '';
  if (ms < MINUTE) return 'ANY MINUTE NOW';
  const plural = (n: number, unit: string) => `IN ${n} ${unit}${n === 1 ? '' : 'S'}`;
  if (ms < HOUR) return plural(Math.round(ms / MINUTE), 'MINUTE');
  if (ms < 48 * HOUR) return plural(Math.round(ms / HOUR), 'HOUR');
  return plural(Math.round(ms / (24 * HOUR)), 'DAY');
}

/**
 * `countdown`, except that a move whose time has come, with the tick that lands moves stopped, says so in place of "ANY MINUTE NOW" (job health design, section 4). `countdown` itself
 * stays pure: it is a function of two times, and which job is running is not.
 */
function WaitingCountdown({ at, now }: { readonly at: string; readonly now: number }) {
  const late = useJobLate('kayfabb-system-tick');
  const said = countdown(at, now);
  if (late === null || said !== 'ANY MINUTE NOW') return <>{said}</>;
  return <>{late.since === null ? 'Late: the tick that lands moves has not run yet.' : `Late: the tick that lands moves has not run since ${shortTime(late.since, now)}.`}</>;
}

/** A Boss of the roster: its staff key and its name. */
type Roster = { readonly staff: string; readonly name: string; readonly pronouns: PronounSet };

type Asked = { readonly kind: 'hold'; readonly row: QueuedMove } | { readonly kind: 'reverse'; readonly row: MoveInForce };

/** What a button says of its move: the board it makes or renames, else the part of its bundle it is, else the move. */
function partLabel(row: { readonly kind: string; readonly params: Readonly<Record<string, unknown>>; readonly role: string | null; readonly bundleName: string | null }, boards: readonly BoardName[] = []): string {
  const name = row.params['name'];
  if (typeof name === 'string' && name !== '') return name;
  if (row.kind === 'nameSuccessor') return 'the naming of a successor';
  if (row.role !== null && row.bundleName !== null) return `the part "${row.role}" of ${row.bundleName}`;
  /* The kind's own plain sentence, with the boards it names where they are known. */
  const names = moveBoardNames(row.kind, row.params, boards);
  const parts = moveKind(row.kind)?.parts(row.params, names.source ?? null, 'plan', names);
  const said = parts?.map((p) => (typeof p === 'string' ? p : p.name)).join('');
  return said ? said : 'this move';
}

/** Each label of a group once: where two parts read the same, each says its place in the group. */
function uniqueLabels<T>(rows: readonly T[], label: (row: T) => string): ReadonlyMap<T, string> {
  const base = rows.map(label);
  return new Map(rows.map((row, i) => [row, base.filter((b) => b === base[i]).length > 1 ? `${base[i]} (${base.slice(0, i + 1).filter((b) => b === base[i]).length} of ${base.filter((b) => b === base[i]).length})` : base[i]!]));
}

/** Rows in their order, the parts of one bundle gathered where the first of them stands. */
type Item<T> = { readonly bundle: string; readonly name: string; readonly rows: readonly T[] } | { readonly bundle: null; readonly row: T };
function inBundles<T extends { readonly bundle: string | null; readonly bundleName: string | null }>(rows: readonly T[]): readonly Item<T>[] {
  const out: Item<T>[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.bundle === null) { out.push({ bundle: null, row }); continue; }
    if (seen.has(row.bundle)) continue;
    seen.add(row.bundle);
    out.push({ bundle: row.bundle, name: row.bundleName ?? 'A bundle', rows: rows.filter((r) => r.bundle === row.bundle) });
  }
  return out;
}

/** The parts of one bundle, as one group under its name. */
function BundleGroup({ id, name, children }: { readonly id: string; readonly name: string; readonly children: ReactNode }) {
  return (
    <div role="group" aria-labelledby={`queue-bundle-${id}`} className="kb-queue-bundle" data-kb-bundle={id}>
      <h3 id={`queue-bundle-${id}`} className="kb-queue-bundle-head">{name}</h3>
      {children}
    </div>
  );
}

/** The queue at /admin/queue, drawn from the route's document. A caller who is not an admin (or not signed in) has no page: the line says so. */
export function QueueScreen({ doc, now }: { readonly doc: ScreenDoc<QueuePageDoc> | NotAdminDoc; readonly now?: number }) {
  if (isSignedOutDoc(doc) || isNotAdminDoc(doc)) {
    return (
      <div className="kb-queue">
        <PageHead title="The System's moves" />
        <CalmRegion as="p" className="kb-queue-lead">The admin queue is for admins.</CalmRegion>
      </div>
    );
  }
  return <Queue page={doc} now={now} />;
}

function Queue({ page, now }: { readonly page: QueuePageDoc; readonly now?: number }) {
  const { api } = useKayfa();
  /* The page is the document's; after an action it is read again, once (`queuePage`), and the read replaces it. */
  const [read, setRead] = useState<{ readonly of: QueuePage; readonly page: QueuePage | null } | null>(null);
  const held = read !== null && read.of === page ? read.page : null;
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [ending, setEnding] = useState<StaffCardPlay | null>(null);
  /* The dialog open now, for an answer that comes after it was closed: it closes no other card's, and takes no focus from it. */
  const endingNow = useRef(ending);
  endingNow.current = ending;
  const clock = now ?? api.now();
  /* The boards (with the descriptions they have now) are the document's, read beside the queue; a save reads them again. */
  const [summaries, setSummaries] = useState<readonly BoardSummary[]>(page.boards);
  /* An admin who has stopped being one has no page to read again: the page as it stood is kept. */
  const shown = held ?? page;
  const { queue, boardNames: boards, bosses, contact } = shown;

  const load = useCallback(async () => {
    try {
      const next = await api.queuePage();
      setRead({ of: page, page: next });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, page]);

  /* A board's description changed: the boards are read again beside the queue . */
  const described = useCallback(async () => {
    await Promise.all([load(), api.boards().then(setSummaries, () => { /* the list stays as it was */ })]);
  }, [api, load]);

  const heading = (id: string) => () => document.getElementById(id);

  return (
    <div className="kb-queue">
      <PageHead title="The System's moves" />
      <CalmRegion as="p" className="kb-queue-lead">
        Moves that reshape a board wait here before they land, and land unless you hold them. Anything in force can be reversed. Players never see a held move.
      </CalmRegion>
      <AdminPages current="moves" />
      {/* refusal-line: the screen's own sentence, never server text */}
      {failed && <CalmRegion as="p" className="kb-queue-note" role="alert">The queue could not be read. Reload the page to try again.</CalmRegion>}
      <Todos rows={queue.todos} onDismissed={load} />
      <Waiting rows={queue.waiting} more={queue.more.waiting} boards={boards} bosses={bosses} roster={queue.roster} now={clock} onHold={(row) => setAsked({ kind: 'hold', row })} onReplaced={load} />
      <InForce rows={queue.inForce} more={queue.more.inForce} boards={boards} bosses={bosses} onReverse={(row) => setAsked({ kind: 'reverse', row })} />
      <StaffCards rows={queue.staffCards} more={queue.more.staffCards} onEnd={setEnding} />
      <Ended rows={queue.ended} more={queue.more.ended} boards={boards} bosses={bosses} />
      <Boards rows={summaries} onDescribed={described} />
      <AdminContact initial={contact} />
      <Layers>
      {ending && (
        <EndCardDialog
          key={`end-${ending.play}`} play={ending.play} card={ending.cardName} caster={ending.persona} onClose={() => setEnding(null)}
          onEnded={async () => {
            await load();
            if (endingNow.current?.play !== ending.play) return;
            setEnding(null);
            document.getElementById('queue-staff-cards')?.focus();
          }}
          returnFocusTo={heading('queue-staff-cards')}
        />
      )}
      {asked && (
        <Confirm
          /* One dialog for each move asked about: a close still playing (Layers keeps it) is never the next one, whose button has not been pressed. */
          key={`confirm-${asked.kind}-${asked.kind === 'hold' ? asked.row.id : asked.row.act}`} asked={asked} boards={boards} bosses={bosses}
          returnFocusTo={heading(asked.kind === 'hold' ? 'queue-waiting' : 'queue-in-force')}
          onClose={() => setAsked(null)}
          onDone={async () => { await load(); setAsked(null); document.getElementById(asked.kind === 'hold' ? 'queue-waiting' : 'queue-in-force')?.focus(); }}
          onRefused={load}
        />
      )}
      </Layers>
    </div>
  );
}

function GroupHead({ id, title, count, more }: { readonly id: string; readonly title: string; readonly count: number; readonly more: boolean }) {
  return (
    <h2 id={id} tabIndex={-1} className="kb-queue-group-head kb-glass-display">
      {title} <span className="kb-queue-count" aria-label={more ? `${count} or more` : `${count}`}>{count}{more ? '+' : ''}</span>
    </h2>
  );
}

/**
 * A waiting nomination's other choice: an admin may put another Boss of the roster in its place (any but the Boss that wrote it and the
 * one it names). The server holds the same line and answers in its own words if the nomination landed or was held meanwhile.
 */
function Replace({ row, roster, bosses, onReplaced }: { readonly row: QueuedMove; readonly roster: readonly Roster[]; readonly bosses: readonly Roster[]; readonly onReplaced: () => Promise<void> }) {
  const { api } = useKayfa();
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const choices = roster.filter((b) => b.staff !== row.staff && b.staff !== row.params['boss']);
  const named = bosses.find((b) => b.staff === row.params['boss']);
  if (choices.length === 0) return null;
  const submit = async () => {
    if (!pick || busy) return;
    setBusy(true);
    setRefusal(null);
    setDone(null);
    try {
      const answer = await api.replaceSuccessor(row.id, pick);
      if (!answer.ok) { setRefusal(answer.error); await onReplaced(); return; }
      /* What was chosen is done: the pick empties, so the button waits for another choice rather than offering the same replacement again. */
      setDone(`Replaced. ${choices.find((b) => b.staff === pick)?.name ?? 'The new Boss'} will follow.`);
      setPick('');
      await onReplaced();
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the queue before you try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="kb-queue-replace">
      <label htmlFor={`queue-replace-${row.id}`}>Put another Boss in {words(named?.pronouns ?? ENGINE_DEFAULT_PRONOUNS).their} place</label>
      <select id={`queue-replace-${row.id}`} className="kb-queue-select" value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">Choose a Boss</option>
        {choices.map((b) => <option key={b.staff} value={b.staff}>{b.name}</option>)}
      </select>
      <ButtonRow><GlassButton size="s" busy={busy} disabled={!pick} aria-label={`Replace the nominated Boss, ${bosses.find((b) => b.staff === row.params['boss'])?.name ?? 'the Boss it names'}`} onClick={() => void submit()}>REPLACE</GlassButton></ButtonRow>
      {refusal && <RefusalLine className="kb-queue-failure">{refusal}</RefusalLine>}
      {done && <p role="status" className="kb-small kb-muted">{done}</p>}
    </div>
  );
}

/**
 * An admin's words in the place of a description: for a waiting rename (they land beside it) or for a board now. The Boss's words are
 * never edited; the server holds the same bounds (1 to 2000 characters) and answers in its own words.
 */
function ReplaceDescription({ id, about, saved, save, onSaved, lead }: { readonly lead?: ReactNode; readonly id: string; readonly about: string; readonly saved: string; readonly save: (words: string) => Promise<Answer<unknown>>; readonly onSaved: () => Promise<void> }) {
  /* Shut until an admin opens it, so a row keeps the shape the approved boards draw (37 and 39 show no field); opening it is the one press more. */
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const names = useRefusalNames();
  const [done, setDone] = useState<string | null>(null);
  const submit = async () => {
    if (words.trim() === '' || busy) return;
    setBusy(true);
    setRefusal(null);
    setDone(null);
    try {
      const answer = await save(words);
      if (!answer.ok) { setRefusal(answer.error); await onSaved(); return; }
      setDone(saved);
      setWords('');
      await onSaved();
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the queue before you try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {lead && <ButtonRow>{lead}</ButtonRow>}
      <div className={lead ? 'kb-queue-under' : undefined}>
        <ButtonRow>
          <GlassButton size="s" aria-expanded={open} aria-controls={`${id}-form`} aria-label={`${open ? 'Close' : 'Replace description'} of ${about}`} onClick={() => setOpen((o) => !o)}>{open ? 'CLOSE' : 'REPLACE DESCRIPTION'}</GlassButton>
        </ButtonRow>
      </div>
      <div id={`${id}-form`} className="kb-queue-replace" data-open={open ? 1 : undefined}>
        {open && (
          <>
            <label htmlFor={`${id}-words`}>Replace description<span className="kb-visually-hidden"> of {about}</span></label>
            <textarea id={`${id}-words`} className="kb-queue-select kb-queue-text" rows={3} maxLength={2000} value={words} onChange={(e) => setWords(e.target.value)} />
            <ButtonRow><GlassButton size="s" busy={busy} disabled={words.trim() === ''} aria-label={`Save the description of ${about}`} onClick={() => void submit()}>SAVE</GlassButton></ButtonRow>
          </>
        )}
        {/* Always in the page, filled on change, so a reader of the page is told of it. */}
        {/* refusal-line: shows sentence() itself */}
        <p role="alert" className="kb-queue-failure" data-kb-enter="none">{sentence(refusal ?? '', names)}</p>
        <p role="status" className="kb-small kb-muted" data-kb-enter="none">{done}</p>
      </div>
    </>
  );
}

/** Every board with the description it shows now, and the means to replace it at any time. A rename in force keeps its own words, and the new ones end with it. */
function Boards({ rows, onDescribed }: { readonly rows: readonly BoardSummary[]; readonly onDescribed: () => Promise<void> }) {
  const { api } = useKayfa();
  return (
    <CalmRegion as="section" className="kb-queue-group" aria-labelledby="queue-boards" data-kb-group="boards">
      <GroupHead id="queue-boards" title="Boards" count={rows.length} more={false} />
      <p className="kb-queue-note">New words replace the description at once. If a rename of the board is in force, they stay only as long as it does.</p>
      {rows.map((b) => (
        <Pane as="article" solid cut="none" key={b.id} className="kb-queue-move" data-kb-board={b.slug} aria-label={b.name}>
          <div className="kb-queue-body">
            <h3 className="kb-queue-sentence">{b.name}</h3>
            <p className="kb-queue-quote">Description: “{b.description}”</p>
          </div>
          <div className="kb-queue-act">
            <ReplaceDescription id={`queue-board-${b.id}`} about={b.name} saved="Saved. This is the description now." save={(words) => api.describeBoard(b.id, words)} onSaved={onDescribed} />
          </div>
        </Pane>
      ))}
    </CalmRegion>
  );
}

/**
 * The outgoing Boss's handoff in a handover's to-do (0337): its note, in the Boss's own words and quoted as such, or that it left none, and under it the facts the code counted for the season it
 * ended. Out of character and the admins' alone: no player reads either.
 */
function Handoff({ todo }: { readonly todo: HandoverTodo }) {
  const h = todoHandoff(todo);
  return (
    <>
      <p>{h.lead}</p>
      {h.note === null ? <p>{h.none}</p> : <p className="kb-queue-quote">“{h.note}”</p>}
      <details>
        <summary>The season in facts, counted by the code</summary>
        <ul>{h.facts.map((line, i) => <li key={i}>{line}</li>)}</ul>
      </details>
    </>
  );
}

/** The handovers waiting for an announcement. Dismiss is not asked twice: it only puts a reminder away, and the form stays open to any admin. */
function Todos({ rows, onDismissed }: { readonly rows: readonly HandoverTodo[]; readonly onDismissed: () => Promise<void> }) {
  const { api, ui } = useKayfa();
  const [busy, setBusy] = useState<number | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const dismiss = async (handover: number) => {
    if (busy !== null) return;
    setBusy(handover);
    setRefusal(null);
    try {
      const answer = await api.dismissHandoverTodo(handover);
      if (!answer.ok) setRefusal(answer.error);
      await onDismissed();
      document.getElementById('queue-todo')?.focus();
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the queue before you try again.');
    } finally {
      setBusy(null);
    }
  };
  /** What a to-do is called to a screen reader. A season holds one roll-over but may hold several departures, even two that seat the same Boss, so a departure is called by its title, which names both Bosses. */
  const dismissName = (t: HandoverTodo) => (t.cause === 'departure' ? `Dismiss the to-do: ${todoTitle(t)}` : `Dismiss the season ${t.season} to-do`);
  const writeName = (t: HandoverTodo) => (t.cause === 'departure' ? `Write the announcement: ${todoTitle(t)}` : `Write the announcement for season ${t.season}`);
  return (
    <CalmRegion as="section" className="kb-queue-group" aria-labelledby="queue-todo" data-kb-group="todo">
      <GroupHead id="queue-todo" title="To do" count={rows.length} more={false} />
      {rows.length === 0 && <p className="kb-queue-empty">Nothing to do.</p>}
      {refusal && <RefusalLine className="kb-queue-failure">{refusal}</RefusalLine>}
      {rows.map((t) => (
        <Pane as="article" solid cut="none" key={t.handover} className="kb-queue-move" data-kb-state="todo">
          <div className="kb-queue-when">
            <p className="kb-queue-countdown">SINCE {shortDate(t.landedAt).toUpperCase()}</p>
          </div>
          <div className="kb-queue-body">
            <h3 className="kb-queue-sentence">{todoSentence(t)}</h3>
            {todoFacts(t, ui.copy.roleWord).map((line) => <p key={line}>{line}</p>)}
            <Handoff todo={t} />
            <p>The announcement is yours to write; no model writes it. This goes away when an update is posted after the handover, or when you dismiss it.</p>
          </div>
          <div className="kb-queue-act">
            <ButtonRow>
              <GlassButton to={`/updates?write=handover&handover=${t.handover}`} aria-label={writeName(t)}>Write the announcement</GlassButton>
              <GlassButton {...waitOf(busy === null ? null : `${busy}`, `${t.handover}`, 'others')} aria-label={dismissName(t)} onClick={() => void dismiss(t.handover)}>DISMISS</GlassButton>
            </ButtonRow>
          </div>
        </Pane>
      ))}
    </CalmRegion>
  );
}

function WaitingRow({ q, label, nested, characterOf, boards, bosses, roster, now, onHold, onReplaced }: { readonly q: QueuedMove; readonly label: string; readonly nested: boolean; readonly characterOf: (params: Readonly<Record<string, unknown>>) => string | undefined; readonly boards: readonly BoardName[]; readonly bosses: readonly Roster[]; readonly roster: readonly Roster[]; readonly now: number; readonly onHold: (row: QueuedMove) => void; readonly onReplaced: () => Promise<void> }) {
  const { api } = useKayfa();
  const Head = nested ? 'h4' : 'h3';
  const description = typeof q.params['description'] === 'string' ? q.params['description'] : '';
  const premise = typeof q.params['premise'] === 'string' ? q.params['premise'] : '';
  return (
    <Pane as="article" solid cut="none" className="kb-queue-move" data-kb-state="waiting">
      <div className="kb-queue-when">
        <p className="kb-queue-countdown"><WaitingCountdown at={q.goLiveAt} now={now} /></p>
        <p className="kb-queue-time">{dayAndTime(q.goLiveAt)}</p>
      </div>
      <div className="kb-queue-body">
        <Head className="kb-queue-sentence"><MoveSentence kind={q.kind} params={q.params} character={characterOf(q.params)} boards={boards} bosses={bosses} tense="plan" was={q.boardName} /></Head>
        {premise && <p>New subject: {premise}</p>}
        <p>{demandNeeds(q.demand, q.kind)}{q.expiresAt && <> If that never happens, it ends on its own on {shortDate(q.expiresAt)}.</>}</p>
        {q.kind === 'nameSuccessor' && <p>If it lands and is not held or reversed, the Boss it names takes the seat when the season rolls over. Otherwise the roster&apos;s rotation chooses.</p>}
        {q.replacedAt && <p>An admin put this Boss in the nomination&apos;s place on {dayAndTime(q.replacedAt)}.</p>}
        {description && <p className="kb-queue-quote">Description: “{description}”</p>}
        {q.adminDescription && <p className="kb-queue-quote">An admin&apos;s replacement, which lands beside it: “{q.adminDescription}”</p>}
        {q.why && <p className="kb-queue-quote">Why, in {q.boss ?? 'the Boss'}&apos;s words: “{q.why}”</p>}
        {q.waitsFor.map((d) => <p key={d.id}>{d.role ? `Waits for the part “${d.role}”` : 'Waits for the move it builds on'}{d.role && d.name ? ` (${d.name})` : ''} to land first.</p>)}
        {q.failedAt && (
          <p className="kb-queue-failure" role="note">
            It could not land at {dayAndTime(q.failedAt)}: {q.failure}. It stays in line and is tried again; hold it if it should not land.
          </p>
        )}
      </div>
      <div className="kb-queue-act">
        {(() => {
          const hold = <GlassButton aria-label={`Hold: ${label}`} onClick={() => onHold(q)}>HOLD</GlassButton>;
          /* A rename's replacement field sits shut under HOLD, so the row keeps the board's width and its words wrap as the board's do. */
          return q.kind === 'renameBoard'
            ? <ReplaceDescription lead={hold} id={`queue-rename-${q.id}`} about={String(q.params['name'] ?? 'this rename')} saved="Saved. It lands with the rename." save={(words) => api.replaceQueuedDescription(q.id, words)} onSaved={onReplaced} />
            : <ButtonRow>{hold}</ButtonRow>;
        })()}
        {q.kind === 'nameSuccessor' && <Replace row={q} roster={roster} bosses={bosses} onReplaced={onReplaced} />}
      </div>
    </Pane>
  );
}

function Waiting({ rows, more, boards, bosses, roster, now, onHold, onReplaced }: { readonly rows: readonly QueuedMove[]; readonly more: boolean; readonly boards: readonly BoardName[]; readonly bosses: readonly Roster[]; readonly roster: readonly Roster[]; readonly now: number; readonly onHold: (row: QueuedMove) => void; readonly onReplaced: () => Promise<void> }) {
  const characterOf = useMoveCharacters(rows);
  return (
    <CalmRegion as="section" className="kb-queue-group" aria-labelledby="queue-waiting" data-kb-group="waiting">
      <GroupHead id="queue-waiting" title="Waiting to land" count={rows.length} more={more} />
      {rows.length === 0 && <p className="kb-queue-empty">Nothing is waiting.</p>}
      {inBundles(rows).map((item) => item.bundle === null
        ? <WaitingRow key={item.row.id} q={item.row} label={partLabel(item.row, boards)} nested={false} characterOf={characterOf} boards={boards} bosses={bosses} roster={roster} now={now} onHold={onHold} onReplaced={onReplaced} />
        : (
          <BundleGroup key={item.bundle} id={item.bundle} name={item.name}>
            {(() => { const labels = uniqueLabels(item.rows, (r) => partLabel(r, boards)); return item.rows.map((q) => <WaitingRow key={q.id} q={q} label={labels.get(q)!} nested characterOf={characterOf} boards={boards} bosses={bosses} roster={roster} now={now} onHold={onHold} onReplaced={onReplaced} />); })()}
          </BundleGroup>
        ))}
    </CalmRegion>
  );
}

function InForceRow({ m, label, nested, characterOf, boards, bosses, onReverse }: { readonly m: MoveInForce; readonly label: string; readonly nested: boolean; readonly characterOf: (params: Readonly<Record<string, unknown>>) => string | undefined; readonly boards: readonly BoardName[]; readonly bosses: readonly Roster[]; readonly onReverse: (row: MoveInForce) => void }) {
  const Head = nested ? 'h4' : 'h3';
  const ok = m.progress.of > 0 && !m.progress.error;
  const known = m.demand !== null && demandKind(m.demand.kind) !== undefined;
  return (
    <Pane as="article" solid cut="none" className="kb-queue-move" data-kb-state="in-force">
      <div className="kb-queue-when">
        <p className="kb-queue-countdown">SINCE {shortDate(m.landedAt).toUpperCase()}</p>
        {m.expiresAt && <p className="kb-queue-time">ends {shortDate(m.expiresAt)}</p>}
      </div>
      <div className="kb-queue-body">
        <Head className="kb-queue-sentence"><MoveSentence kind={m.kind} params={m.params} character={characterOf(m.params)} boards={boards} bosses={bosses} tense="done" act={m.act} /></Head>
        {m.demand === null && <p>{demandNeeds(null, m.kind)}</p>}
        {m.demand !== null && (known ? <p>{(ok ? demandWords(m.demand, m.progress) : demandAsk(m.demand))}</p> : <p>It asks for something this page has no words for.</p>)}
        {ok && (
          <div className="kb-queue-bar" role="progressbar" aria-label="Progress toward the way out" aria-valuemin={0} aria-valuemax={m.progress.of} aria-valuenow={m.progress.done} aria-valuetext={`${m.progress.done} of ${m.progress.of}`}>
            <i style={{ width: `${Math.round((100 * m.progress.done) / m.progress.of)}%` }} />
          </div>
        )}
        {ok && m.progress.checkedAt !== null && <p className="kb-queue-time">{m.progress.done} of {m.progress.of}, counted {dayAndTime(m.progress.checkedAt)}</p>}
        {m.demand !== null && m.progress.checkedAt === null && <p className="kb-queue-time">Not counted yet.</p>}
        {m.why && <p className="kb-queue-quote">Why, in {m.boss ?? 'the Boss'}&apos;s words: “{m.why}”</p>}
      </div>
      <div className="kb-queue-act">
        <ButtonRow><GlassButton aria-label={`Reverse: ${label}`} onClick={() => onReverse(m)}>REVERSE</GlassButton></ButtonRow>
      </div>
    </Pane>
  );
}

function InForce({ rows, more, boards, bosses, onReverse }: { readonly rows: readonly MoveInForce[]; readonly more: boolean; readonly boards: readonly BoardName[]; readonly bosses: readonly Roster[]; readonly onReverse: (row: MoveInForce) => void }) {
  const characterOf = useMoveCharacters(rows);
  return (
    <CalmRegion as="section" className="kb-queue-group" aria-labelledby="queue-in-force" data-kb-group="in-force">
      <GroupHead id="queue-in-force" title="In force" count={rows.length} more={more} />
      {rows.length === 0 && <p className="kb-queue-empty">Nothing is in force.</p>}
      {inBundles(rows).map((item) => item.bundle === null
        ? <InForceRow key={item.row.act} m={item.row} label={partLabel(item.row, boards)} nested={false} characterOf={characterOf} boards={boards} bosses={bosses} onReverse={onReverse} />
        : (
          <BundleGroup key={item.bundle} id={item.bundle} name={item.name}>
            {(() => { const labels = uniqueLabels(item.rows, (r) => partLabel(r, boards)); return item.rows.map((m) => <InForceRow key={m.act} m={m} label={labels.get(m)!} nested characterOf={characterOf} boards={boards} bosses={bosses} onReverse={onReverse} />); })()}
          </BundleGroup>
        ))}
    </CalmRegion>
  );
}

/** The Mod Bots' cards still in force: an admin may end one (the same confirm as the Lens's), and the card's layer comes off for everyone. */
function StaffCards({ rows, more, onEnd }: { readonly rows: readonly StaffCardPlay[]; readonly more: boolean; readonly onEnd: (row: StaffCardPlay) => void }) {
  return (
    <CalmRegion as="section" className="kb-queue-group" aria-labelledby="queue-staff-cards" data-kb-group="staff-cards">
      <GroupHead id="queue-staff-cards" title="Mod Bots' cards" count={rows.length} more={more} />
      {rows.length === 0 && <p className="kb-queue-empty">No Mod Bot has a card in force.</p>}
      {rows.map((c) => (
        <Pane as="article" solid cut="none" key={c.play} className="kb-queue-move" data-kb-state="staff-card">
          <div className="kb-queue-when">
            <p className="kb-queue-countdown">SINCE {shortDate(c.at).toUpperCase()}</p>
          </div>
          <div className="kb-queue-body">
            <h3 className="kb-queue-sentence">{c.cardName} by {c.persona}</h3>
            <p>{c.targetName ? `Played on ${c.targetName}` : 'Played'}{c.threadTitle ? ` in ${c.threadTitle}` : ''}.</p>
          </div>
          <div className="kb-queue-act">
            <ButtonRow><GlassButton aria-label={`End: ${c.cardName} by ${c.persona}`} onClick={() => onEnd(c)}>END</GlassButton></ButtonRow>
          </div>
        </Pane>
      ))}
    </CalmRegion>
  );
}

function endedLine(e: MoveEnded): string {
  if (e.card != null) return `Ended by an admin on ${shortDate(e.at)}. Its layer came off for everyone.`;
  switch (e.how) {
    case 'refused': return `Refused when it came to land: ${(e.reason ?? 'it would leave no post that follows the rules').replace(/^that rule would leave no post that follows the rules: /u, '')}. It will not land.`;
    case 'held': return `Held by an admin on ${shortDate(e.at)}. It never landed.`;
    case 'met': return `${e.landedAt ? `${shortDate(e.landedAt)} to ${shortDate(e.at)}. ` : ''}Undone when its demand was met.`;
    case 'expired': return `${e.landedAt ? `${shortDate(e.landedAt)} to ${shortDate(e.at)}. ` : ''}Ran out on its own.`;
    case 'superseded': return `${e.landedAt ? `${shortDate(e.landedAt)} to ${shortDate(e.at)}. ` : ''}${e.by === 'boss' ? 'Ended by the new Boss at the handover.' : 'Ended at the handover: the new Boss did not review it in time.'}`;
    case 'spent': return `${e.landedAt ? `${shortDate(e.landedAt)} to ${shortDate(e.at)}. ` : ''}Used up at the handover.`;
    default: return `${e.landedAt ? `${shortDate(e.landedAt)} to ${shortDate(e.at)}. ` : ''}${e.by === 'admin' ? 'Reversed by an admin.' : 'Reversed.'}`;
  }
}

function Ended({ rows, more, boards, bosses }: { readonly rows: readonly MoveEnded[]; readonly more: boolean; readonly boards: readonly BoardName[]; readonly bosses: readonly Roster[] }) {
  const characterOf = useMoveCharacters(rows);
  /* With nothing to unfold there is no fold: the line is shown under the head, not hidden in a closed details. */
  if (rows.length === 0) {
    return (
      <CalmRegion as="section" className="kb-queue-group" aria-labelledby="queue-ended" data-kb-group="ended">
        <GroupHead id="queue-ended" title="Ended" count={0} more={more} />
        <p className="kb-queue-empty">Nothing has ended in the last 30 days.</p>
      </CalmRegion>
    );
  }
  return (
    <CalmRegion as="section" className="kb-queue-group" aria-labelledby="queue-ended" data-kb-group="ended">
      <details className="kb-queue-ended">
        <summary className="kb-queue-group-head kb-glass-display" id="queue-ended" tabIndex={-1}>
          Ended <span className="kb-queue-count">{rows.length}{more ? '+' : ''}</span> <span className="kb-queue-fold">· the last 30 days, with how each ended ›</span>
        </summary>
        {rows.map((e) => (
          <Pane as="article" solid cut="none" key={`${e.act ?? 'q'}${e.id ?? ''}${e.at}`} className="kb-queue-move" data-kb-state="ended" data-kb-how={e.how}>
            <div className="kb-queue-body">
              <h3 className="kb-queue-sentence">
                {e.card != null ? `${e.card}${e.boss ? ` by ${e.boss}` : ''}` : <MoveSentence kind={e.kind} params={e.params} character={characterOf(e.params)} boards={boards} bosses={bosses} tense={e.how === 'held' || e.how === 'refused' ? 'plan' : 'done'} act={e.act} />}
              </h3>
              <p>{endedLine(e)}</p>
              {e.bundleName !== null && <p>Part of the bundle “{e.bundleName}”.</p>}
            </div>
          </Pane>
        ))}
      </details>
    </CalmRegion>
  );
}

function Confirm({ asked, boards, bosses, onClose, onDone, onRefused, returnFocusTo }: {
  readonly asked: Asked; readonly boards: readonly BoardName[]; readonly bosses: readonly Roster[];
  readonly onClose: () => void; readonly onDone: () => Promise<void>; readonly onRefused: () => Promise<void>;
  readonly returnFocusTo: () => HTMLElement | null;
}) {
  const { api, ui } = useKayfa();
  const characterOf = useMoveCharacters([asked.row]);
  const role = ui.copy.roleWord;
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const hold = asked.kind === 'hold';
  const row = asked.row;
  const bw = words(row.bossPronouns);
  const once = useRef(false);
  const submit = async () => {
    if (busy || once.current) return;
    once.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = asked.kind === 'hold' ? await api.holdMove(asked.row.id) : await api.reverseMove(asked.row.act);
      if (!answer.ok) { setRefusal(answer.error); once.current = false; await onRefused(); return; }
      await onDone();
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the queue before you try again.');
      once.current = false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <Overlay title={hold ? 'Hold this move?' : 'Reverse this move?'} kicker="The System's moves" surface="settings" className="kb-queue-dialog" onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="kb-queue-confirm">
        <p className="kb-queue-sentence"><MoveSentence kind={row.kind} params={row.params} character={characterOf(row.params)} boards={boards} bosses={bosses} tense={hold ? 'plan' : 'done'} was={hold ? (row as QueuedMove).boardName : undefined} act={hold ? null : (row as MoveInForce).act} /></p>
        <p>
          {hold
            ? `It will never land, and no player will see it. A hold cannot be taken back. ${role} chooses ${bw.their} next move at ${bw.their} next meeting, and learns of the hold only then.`
            : row.kind === 'nameSuccessor'
              ? `It ends now, as reversed by an admin, and the roster's rotation chooses the successor at the handover. ${role} says so in the move's thread, and learns of it at ${bw.their} next meeting.`
              : `It ends now, as reversed by an admin, and the old name returns at once. ${role} says so in the move's thread, and learns of it at ${bw.their} next meeting.`}
        </p>
        {hold && row.bundleName !== null && <p>Any part of “{row.bundleName}” that builds on it is held with it. The parts it builds on are left.</p>}
        {!hold && row.bundleName !== null && <p>What builds on it is reversed with it: the parts of “{row.bundleName}” that name it, and later moves into a board it made.</p>}
        {!hold && row.bundleName === null && row.kind === 'createBoard' && <p>What builds on it is reversed with it: later moves into the board it made.</p>}
        {refusal && <RefusalLine className="kb-queue-failure">{refusal}</RefusalLine>}
        <ButtonRow align="end">
          <GlassButton onClick={onClose}>Cancel</GlassButton>
          <GlassButton kind="primary" busy={busy} onClick={() => void submit()}>{hold ? 'Hold it' : 'Reverse it'}</GlassButton>
        </ButtonRow>
      </div>
    </Overlay>
  );
}
