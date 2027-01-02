/**
 * One Act in a thread, as an `<article id="post-<seq>">` with a permalink. A post has its
 * character's postbit; an unmask, a tally and a reveal are plainer, until the screens that draw them
 * are built (the profile and reveal tasks). The words of an Act are shown as text or as BBCode, never
 * as markup. A card play is no Act of the thread's: it takes no number and shows as a mark on its post's date row
 * (engine/ui/cards/Marks.tsx), whose effect wraps the post's words.
 *
 * A post is memoized on its Act, its person and its layout, and its reactions read their own tally
 * from the tallies store, so a reaction re-renders the post it is on and nothing else.
 */
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { BbCode } from '../bbcode/render.tsx';
import { MoveTag } from '../board/MoveNotice.tsx';
import { MoveSentence } from '../board/MoveSentence.tsx';
import { PostEffects, WriteLateNote } from '../cards/Effects.tsx';
import { PostMarks, type FormAsk } from '../cards/Marks.tsx';
import { AppealCtx, ViolationNotice } from '../cards/Visit.tsx';
import { useReachShown } from '../cards/PlayActions.tsx';
import { effectsOf } from '../cards/land.ts';
import { usePlays, useRewound } from '../cards/plays.ts';
import type { CardPlay } from '../cards/types.ts';
import { quoteStop } from '../../rules/cards.ts';
import { isPost, type Instance } from '../../rules/types.ts';
import { EditPost } from '../composer/EditPost.tsx';
import type { Act, Id, MoveNow, MyHiddenVersion, Visit } from '../data/api.ts';
import { useNarrow } from '../media.ts';
import { landPost } from '../shine/landing.ts';
import { usePlayer } from '../player.tsx';
import { Postbit, Signature, type PostbitLayout, type PostbitPerson } from '../postbit/Postbit.tsx';
import { shortDate } from '../postbit/dates.ts';
import { Avatar } from '../glass/Avatar.tsx';
import { EventBand } from './EventBand.tsx';
import { MoveBand } from './MoveBand.tsx';
import { MoveStrip } from './MoveStrip.tsx';
import { moveStrip } from './move-card.ts';
import { ActIndex, useLocated } from './locate.tsx';
import { debutCard, eventCard, isEvent } from './event.ts';
import { Link } from '../router.tsx';
import { Origin } from '../spin/Origin.tsx';
import { SpinForm, useSpinDrafts } from '../spin/SpinForm.tsx';
import { SpunInto } from '../spin/SpunInto.tsx';
import { ReactionRowScope, Reactions } from '../reactions/Reactions.tsx';
import { useLooseReactions } from './loose.ts';
import { useBylineNow } from './byline.ts';
import { SeenEye } from './seen.tsx';
import { lowerFirst } from '../copy-words.ts';
import { cardNameOf } from '../../rules/card-names.ts';
import { useKayfa } from '../context.tsx';
import { watchInView } from '../shine/inView.ts';
import { hudInset, onHudInset } from '../frame/hud-inset.ts';
import { useTip, useTipsStore } from '../tips/Tips.tsx';
import { ThreadCtx, useOwnerOf, useThread, type ThreadContext, type Under } from './context.ts';
import { moveLabel, moveOffice, NOMINEE_UNREAD, officeRole, UNINTRODUCED } from '../board/move-words.ts';
import { GroupMoveLine, RulingTag, rulingOf } from './GroupMove.tsx';
import { ConcealingLate, ConcealingNote, HiddenNoEdit, HiddenNote, HiddenOwn, useMyHidden } from '../conduct/Hidden.tsx';
import { AnnounceLine, LastEdited, PoundPost, SystemPost, UnmaskLine, quoteHead, mentionOf, text, useHistory, when, type PostAbout } from './lines.tsx';
import { pageOf, threadHref } from './pages.ts';
import { forgedList } from '../../bbcode/quoted.ts';
import { Poll } from '../polls/Poll.tsx';
import { FoldedRow, RowMarks } from './fold.tsx';
import { togglesShut, useLensCue, useLensStore } from '../cards/Lens.tsx';
import { APPEAL_KIND, REPORT_KIND } from '../cards/Forms.tsx';
import { useShownMoment } from '../cards/Moment.tsx';
import { MomentSlotHost, useMomentSlot } from './moment-slot-host.tsx';
import { useMomentRow, usePostRow } from './row.tsx';
import { BoardButton } from '../button/BoardButton.tsx';
import { PageTitle } from '../title.ts';

export { ThreadCtx, type ThreadContext };

interface Props {
  readonly act: Act;
  readonly person: PostbitPerson | undefined;
  readonly layout: PostbitLayout;
  readonly slid: boolean;
}

/** What makes a post the reply a play in force draws under another: the post it is under (its id and number) and the play that put it there. */
interface Cut { readonly parent: Id; readonly seq: number; readonly play: Id }

/** No Turns announced: a character the thread has not read them for. */
const NO_TURNS: readonly never[] = [];

/** A post's name for a reader and a screen reader: the character's, the staff's (`UiCopy.staffWord`, for an Act with no character), or "A character" where it cannot be shown. */
const nameOf = (act: Act, person: PostbitPerson | undefined, staff: string) => (act.character === null ? staff : person?.character.name ?? 'A character');

function Body({ act, name, spoken, person, editing, own, onEdit, onDone, marks, visit }: {
  /** What the post's own player may read of it while hidden: undefined while it is read, null for nothing more than the note. */
  readonly own: MyHiddenVersion | null | undefined; readonly marks: ReactNode; readonly visit: Visit | undefined; readonly act: Act; readonly name: string; readonly spoken: string; readonly person: PostbitPerson | undefined; readonly editing: boolean; readonly onEdit: () => void; readonly onDone: (stay?: boolean) => void }) {
  const { thread, perPage, summary, tallies, mine, changed, plays, faceOf, moves, nameOf: casterName } = useThread();
  const { api, ui, instance } = useKayfa();
  const narrow = useNarrow();
  const owner = useOwnerOf();
  /* A reveal or an announced Turn is drawn as a band (event.ts says which): its card is read from the Act, the class names and the character's announced Turns, which say when a Turn announced ahead took effect. */
  const className = useCallback((key: string) => instance.classes.find((c) => c.key === key)?.name ?? key, [instance.classes]);
  const card = useMemo(() => eventCard(act, name, className, person?.turns ?? NO_TURNS), [act, name, className, person?.turns]);
  /* Under a live rewind the post's "Last edited" is that of the version it shows (the words themselves are swapped in by `PostEffects`, where the plays it draws are chosen). */
  const rewound = useRewound(plays, act.id);
  /* A hidden post's words are never drawn from the Act: the note stands in their place. Its own player, and only that, reads their words back (Hidden.tsx, read by the article). */
  const hidden = act.hidden === true;
  switch (act.kind) {
    case 'unmask':
    case 'announce':
      /* A reveal or an announced Turn is a band, which holds its own date and permalink, with the reactions under it, scored for the character. */
      if (card !== null) {
        const seq = act.seq!;
        return (
          <>
            <EventBand
              id={act.id} card={card} name={name} className={className} pattern={(key) => ui.classLooks[key]?.pattern} date={shortDate}
              star={<Avatar src={faceOf(act.character)} name={name} />}
              meta={<>
                <time dateTime={act.createdAt} title={when(act.createdAt)}>{when(act.createdAt, narrow, api.now())}</time>{' '}
                <Link className="kb-act-number" to={threadHref(thread, pageOf(seq, perPage), seq)} aria-label={`Permalink to post #${seq}`}>#{seq}</Link>
              </>}
            />
            <Reactions act={act.id} author={act.character} authorName={spoken} tallies={tallies} mine={mine} />
          </>
        );
      }
      /* Anything else of these two keeps its line: an unmask that names no class and an old debut announcement. A character's own Act, with the postbit above and the reactions under, which are scored for the character. */
      return act.kind === 'unmask' ? <UnmaskLine act={act} name={name} /> : (
        <>
          <AnnounceLine act={act} name={name} />
          <Reactions act={act.id} author={act.character} authorName={spoken} tallies={tallies} mine={mine} />
        </>
      );
    /* A draw or a wash is a surface's layer, drawn by its card's effect on the post it is on: it is nothing to draw as a post. */
    case 'draw':
    case 'wash': return null;
    /* The end or the keep of a move is a strip of the glass, in its place in the thread (the move band design, section 3). */
    case 'move_end':
    case 'move_keep': return <MoveStripRow act={act} keeper={act.kind === 'move_keep' && person ? name : null} />;
    case 'move':
      /* The Boss's move: its stock line in its own voice. Under the glass's label of the move, which the engine's catalog words and the Boss cannot change, unless the page holds the move and its band says both. */
      return (
        <>
          {moves?.has(act.id) !== true && <MoveTag kind={text(act.payload.kind)} office={moveOffice(act.payload)} />}
          {moves?.has(act.id) !== true && <GroupMoveLine act={act} office={moveOffice(act.payload)} />}
          <BbCode text={text(act.currentPayload.body)} quoteHead={quoteHead} mention={mentionOf} forged={forgedList(act.currentPayload)} />
          <Reactions act={act.id} author={act.character} authorName={spoken} tallies={tallies} mine={mine} />
          {person && <Signature text={person.character.signature} />}
        </>
      );
    /* The Pound's three are plain lines and never bands (the Pound's plan, Task 15): a band breaks up a thread it falls inside, and the Pound's thread holds nothing else. A give-up's and a take-back's
       reactions are scored for their character; a placement is nobody's to score, as a tally is. */
    case 'give_up':
    case 'reclaim':
    case 'placement':
      return (
        <>
          <PoundPost act={act} name={name} />
          <Reactions act={act.id} author={act.character} authorName={spoken} tallies={tallies} mine={mine} />
        </>
      );
    case 'tally':
    case 'reveal':
      /* The System's own posts are reacted to like any Act (no player is their author, so no one is shut out). */
      return (
        <>
          <SystemPost act={act} />
          <Reactions act={act.id} author={null} authorName={spoken} tallies={tallies} mine={mine} />
        </>
      );
    default: {
      /* A post, and a spin's first Act, which is a post that opens on its origin. */
      const origin = act.kind === 'spin' && summary.originActId !== null && summary.originThread !== null;
      const ruling = rulingOf(act);
      /* A veiled post is drawn under the stand-in, and it is still its author's player's: the edit form saves as the character that wrote it, and the row is theirs. */
      const by = owner(act);
      const editable = by === act.character ? act : { ...act, character: by };
      return (
        <>
          {ruling && <RulingTag ruling={ruling} />}
          {origin && <Origin summary={summary} />}
          {!editing && <ViolationNotice visit={visit} />}
          {editing
            ? <EditPost key={own?.words ?? ''} act={editable} seq={act.seq!} onDone={onDone} onSaved={changed} {...(own ? { start: own.words } : {})} />
            : act.concealing === true && !hidden
              ? <><ConcealingNote /><ConcealingLate /></>
              : hidden
              ? (
                <>
                  <HiddenNote />
                  {own === null && <HiddenNoEdit />}
                  {own && <HiddenOwn own={own} onEdit={onEdit}><BbCode text={own.words} quoteHead={quoteHead} mention={mentionOf} forged={own.forged} /></HiddenOwn>}
                </>
              )
              : <PostEffects plays={plays} post={act} place="thread" tallies={tallies} marks={marks} nameOf={casterName} bodyOf={(version) => <BbCode text={text(version.currentPayload.body)} quoteHead={quoteHead} mention={mentionOf} forged={forgedList(version.currentPayload)} />}><BbCode text={text(act.currentPayload.body)} quoteHead={quoteHead} mention={mentionOf} forged={forgedList(act.currentPayload)} /></PostEffects>}
          {!editing && !hidden && act.concealing !== true && <Poll post={act.id} />}
          <LastEdited act={rewound?.rewind.version ?? act} />
          <Reactions act={act.id} author={by} authorName={spoken} tallies={tallies} mine={mine} plays={plays} />
          {person && <Signature text={person.character.signature} />}
        </>
      );
    }
  }
}

/**
 * What a reader can do with an Act: quote it, spin a thread from it, edit it (the player's own posts), and read its History.
 * The links stand on the post's footer bar, drawn like its header bar (the owner: the row on a bar of its own, so no 2003 text
 * lies on an ink a player picks); the spin form and the history, which open from them, stand under the bar.
 */
/**
 * What the post's spin form is open for: the post itself, or a play on it (from its Lens), with what gives focus back when it closes.
 * `at` is the post a spin is pressed on, set only from a card on a character's mark on that post's postbit: the spin records it
 * (docs/plans/2026-11-12-spin-at-post-design.md). No other caller sets it.
 */
export interface SpinOrigin { readonly id: Id; readonly label: string | null; readonly opener: HTMLElement | null; readonly at?: Id }

/**
 * Whether a post's plays stop a quote of it as of the moment this is called (`quoteStop`). `quotableAt` calls it when a selection is made, so it reads the
 * time then. The post's own Quote link and the toolbar's (`Thread.tsx`, `latest`, a `useMemo`) call it while drawing, so a play that has ended frees them
 * when that post or the toolbar next renders after the end (a change to that post's plays, or a new page read), not at the moment itself. Meanwhile nothing
 * on the client refuses a quote typed by hand; the server's guard is the authority.
 */
export function quoteStopped(plays: readonly CardPlay[], instance: Pick<Instance, 'cards' | 'settings'>): boolean {
  return quoteStop(effectsOf(plays, instance.cards)) !== undefined;
}

function Actions({ act, about, canEdit, editing, onEdit, editButton, spinOrigin, setSpinOrigin, onReport, unavailable }: {
  /** What names the post when a version of it is reported from its History. */
  readonly about: PostAbout;
  /** Whether the post may be edited from here: not a hidden one whose author's words are not (yet) read, which would open a blank editor. */
  readonly canEdit: boolean;
  /** Opens the post's report form; absent where the post cannot be reported by this reader (a staff post, the current mask's own, no mask to report through). */
  readonly onReport: ((opener: HTMLElement) => void) | null;
  readonly act: Act; readonly editing: boolean; readonly onEdit: () => void; readonly editButton: React.RefObject<HTMLButtonElement | null>;
  readonly spinOrigin: SpinOrigin | null; readonly setSpinOrigin: (o: SpinOrigin | null) => void;
  /** A moment of one of the post's plays is shown over it: the foot says what it would do to the post as it stands now, not then, so it is inert and dimmed (the plate says nothing done here is saved). */
  readonly unavailable: boolean;
}) {
  const { quote, plays, summary } = useThread();
  const owner = useOwnerOf();
  const { instance } = useKayfa();
  const { actingCharacters } = usePlayer();
  const spinButton = useRef<HTMLButtonElement>(null);
  /* One draft per origin: the form is keyed by its origin, so a switch between the post and a play would otherwise lose what was typed (#100). */
  const drafts = useSpinDrafts();
  const history = useHistory(act.id, about);
  const stopped = quoteStopped(usePlays(plays, act.id).plays, instance);
  /* A post under a no-quote has no Quote link: left out, not disabled, since its mark and Lens say why. */
  const quotable = (act.kind === 'post' || act.kind === 'spin') && quote !== null && !stopped;
  const by = owner(act);
  const mine = act.kind === 'post' && by !== null && actingCharacters.some((c) => c.id === by);
  /* The post's own Spin thread is pressed while its form is open for the post; a play's form is opened from its row in the Lens. */
  const spinning = spinOrigin?.id === act.id;
  /* Focus inside the foot or its panels when a moment makes them inert would fall to the body: it goes to the plate's first control where the plate is there, else to the article (which takes focus by script). */
  const foot = useRef<HTMLElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!unavailable) return;
    const held = document.activeElement;
    if (!held || !(foot.current?.contains(held) || panels.current?.contains(held))) return;
    const article = foot.current?.closest<HTMLElement>('article');
    const control = article?.querySelector<HTMLElement>(':scope > .kb-moment-plate-slot button');
    (control ?? article)?.focus();
  }, [unavailable]);
  return (
    <>
      <footer ref={foot} className="kb-act-foot" data-kb-cell="actions" {...(unavailable ? { inert: true, 'data-kb-unavailable': '' } : {})}>
        <div className="kb-act-links kb-small">
          {quotable && <BoardButton glyph="quote" type="button" size="small" onClick={() => quote(act)}>Quote</BoardButton>}
          <BoardButton
            glyph="spin" ref={spinButton} type="button" size="small" aria-expanded={spinning} aria-controls={`spin-${act.id}`}
            onClick={() => setSpinOrigin(spinning ? null : { id: act.id, label: act.seq === null ? null : `post ${act.seq}`, opener: spinButton.current })}
          >Spin thread</BoardButton>
          {mine && canEdit && !editing && <BoardButton glyph="edit" ref={editButton} type="button" size="small" onClick={onEdit}>Edit</BoardButton>}
          {act.kind === 'post' && history.button}
          {onReport && <BoardButton glyph="report" type="button" size="small" aria-haspopup="dialog" onClick={(e) => onReport(e.currentTarget)}>Report</BoardButton>}
        </div>
        {/* Under the buttons, out of the content area: an effect on the post neither covers the list nor is sized around it. */}
        <SpunInto act={act.id} here={summary.board} />
        {/* The write job's late note, out of the content area too: an effect fills that box border to border. */}
        {act.kind === 'post' && <WriteLateNote plays={plays} post={act} />}
      </footer>
      <div ref={panels} className="kb-act-panels" {...(unavailable ? { inert: true, 'data-kb-unavailable': '' } : {})}>
        <div id={`spin-${act.id}`}>
          {spinOrigin && (
            <SpinForm
              key={spinOrigin.id} origin={spinOrigin.id} label={spinOrigin.label} {...(spinOrigin.at ? { at: spinOrigin.at } : {})}
              draft={drafts.get(spinOrigin.id)} onDraft={(d) => drafts.set(spinOrigin.id, d)}
              onClose={() => { const back = spinOrigin.opener; setSpinOrigin(null); (back?.isConnected ? back : spinButton.current)?.focus(); }}
            />
          )}
        </div>
        {act.kind === 'post' && history.panel}
      </div>
    </>
  );
}

/**
 * A post, and the reply a play in force draws under it (`nested`, a card that replies): a second article right after the post's, built by the same
 * component, so everything a post is and does (its postbit, marks, reactions, controls, the conduct layer, the plays on it) it is and does there. No
 * wrapper holds the two, so the post is the same element before and after a reply arrives live and keeps an open editor, form and focus.
 */
export const ActArticle = memo(function ActArticle({ act: read, person: readPerson, layout, slid, nested, nestedPerson }: Props & { readonly nested?: Under | undefined; readonly nestedPerson?: PostbitPerson | undefined }) {
  const { moves, plays } = useThread();
  /* The byline the post is drawn under: while an author veil's play is landing on it, the one it had (thread/byline.ts). The nested reply needs none: a post a card cut in takes no author veil. */
  const { act, person, own } = useBylineNow(plays, read, readPerson);
  const play = nested?.play;
  const cut = useMemo<Cut | undefined>(() => (play === undefined ? undefined : { parent: act.id, seq: act.seq!, play }), [play, act.id, act.seq]);
  /* A move the page holds is drawn as a band before its post; one it does not (a read that failed) is the post with its tag, as it was. */
  const move = act.kind === 'move' ? moves?.get(act.id) : undefined;
  return (
    <>
      {(act.kind === 'post' || act.kind === 'spin') && (person?.entrance === act.id || person?.returns?.includes(act.id)) && <DebutBand act={act} person={person} again={person.entrance !== act.id} />}
      {move && <MoveRow act={act} move={move} />}
      <PostArticle act={act} person={person} own={own} layout={layout} slid={slid} />
      {nested && <PostArticle act={nested.act} person={nestedPerson} own={nestedPerson} layout={layout} slid={false} cut={cut} />}
    </>
  );
});

/**
 * A character's first post makes an entrance, and so does an adopted character's first post for its new player (`again`, the re-debut; the Pound design, section 9): the debut band (the debut band design, section 4) is a row of its own in the thread's list, before the post's article. It is the Act's own place in the
 * thread and no Act of its own: no article, no number, no reactions (the post's are under the post), and its id is the post's, which no other band uses, so a band drawn again is the same band.
 * The row holds the band alone, drawn past the frame as a reveal's is (thread.css); its one sentence for a screen reader is the face's.
 */
function DebutBand({ act, person, again }: { readonly act: Act; readonly person: PostbitPerson | undefined; readonly again: boolean }) {
  const { thread, perPage, faceOf } = useThread();
  const { api, ui, instance } = useKayfa();
  const narrow = useNarrow();
  const name = nameOf(act, person, ui.copy.staffWord);
  const className = useCallback((key: string) => instance.classes.find((c) => c.key === key)?.name ?? key, [instance.classes]);
  const card = useMemo(() => debutCard(name, again), [name, again]);
  const seq = act.seq!;
  return (
    <div className="kb-act kb-act-debut" data-kb-event="" data-kb-debut="">
      <EventBand
        id={act.id} card={card} name={name} className={className} pattern={(key) => ui.classLooks[key]?.pattern} date={shortDate}
        star={<Avatar src={faceOf(act.character)} name={name} />}
        meta={<>
          <time dateTime={act.createdAt} title={when(act.createdAt)}>{when(act.createdAt, narrow, api.now())}</time>{' '}
          <Link className="kb-act-number" to={threadHref(thread, pageOf(seq, perPage), seq)} aria-label={`Permalink to post #${seq}`}>#{seq}</Link>
        </>}
      />
    </div>
  );
}

/** The move's sentence, as the thread names its boards, the character a group move names and the nominee of a nomination, with its full stop. */
function MoveLine({ move }: { readonly move: MoveNow }) {
  const { boardNames, staffNames, staffUnread, nameOf } = useThread();
  /* A nomination names no one until the staff's names are read: "not introduced" may be false of its nominee, and the key is never shown. It says nothing while they are first asked for. */
  if (move.kind === 'nameSuccessor' && staffNames === undefined) return staffUnread ? NOMINEE_UNREAD : null;
  const who = typeof move.params['character'] === 'string' ? nameOf(move.params['character']) : undefined;
  return <><MoveSentence kind={move.kind} params={move.params} boards={boardNames ?? []} {...(staffNames ? { bosses: staffNames } : {})} unnamed={UNINTRODUCED} tense="done" act={move.act} {...(who !== undefined ? { character: who } : {})} />.</>;
}

/**
 * A move the page holds is a band of the glass (the move band design, sections 2 and 3): a row of its own before the move's article, as the debut's is, drawn past the frame as a reveal's is (thread.css).
 * It holds its own date and permalink; the star is the face of the one who holds the move now, the keeper once it was kept. A link down names where it ended or was kept, where the page holds that Act.
 */
function MoveRow({ act, move }: { readonly act: Act; readonly move: MoveNow }) {
  const { thread, perPage, faceOf, nameOf } = useThread();
  const { api, ui } = useKayfa();
  const narrow = useNarrow();
  const where = useContext(ActIndex);
  const holder = move.keep?.character ?? move.character;
  const name = holder === null ? ui.copy.staffWord : nameOf(holder);
  const keeper = move.keep ? nameOf(move.keep.character) : null;
  const seq = act.seq!;
  const ended = move.end ? where(move.end.act) : undefined;
  const kept = move.keep ? where(move.keep.act) : undefined;
  const to = ended ?? kept;
  const down = to === undefined ? undefined : (
    <Link className="kb-move-down" to={threadHref(to.thread, pageOf(to.seq, perPage), to.seq)}>{ended ? 'How it ended' : 'The keep'}<span className="kb-visually-hidden">: {moveLabel(move.kind, officeRole(ui.copy, move.office ?? undefined))}</span></Link>
  );
  return (
    <div className="kb-act kb-act-move" data-kb-event="" data-kb-move="">
      <MoveBand
        move={move} keeper={keeper} {...(down ? { down } : {})}
        star={<Avatar src={faceOf(holder)} name={name} />}
        line={<MoveLine move={move} />}
        meta={<>
          <time dateTime={act.createdAt} title={when(act.createdAt)}>{when(act.createdAt, narrow, api.now())}</time>{' '}
          <Link className="kb-act-number" to={threadHref(thread, pageOf(seq, perPage), seq)} aria-label={`Permalink to post #${seq}`}>#{seq}</Link>
        </>}
      />
    </div>
  );
}

/**
 * The strip at a move's end or keep (the move band design, section 3), in the Act's own place: the move's sentence, a link up to the move and the Act's own date and permalink. Where the page does not hold
 * the move, the line is empty and the link goes to the move by its id.
 */
function MoveStripRow({ act, keeper }: { readonly act: Act; readonly keeper: string | null }) {
  const { thread, perPage, moves } = useThread();
  const { api, ui } = useKayfa();
  const narrow = useNarrow();
  const target = act.targetActId;
  const move = target === null ? undefined : moves?.get(target);
  const found = useLocated(move === undefined ? target : null);
  const at = move === undefined ? found ?? undefined : { thread: move.thread, seq: move.seq };
  const seq = act.seq!;
  return (
    <MoveStrip
      strip={moveStrip({ kind: act.kind as 'move_end' | 'move_keep', payload: act.payload }, keeper)}
      line={move ? <MoveLine move={move} /> : null}
      toMove={at ? <Link to={threadHref(at.thread, pageOf(at.seq, perPage), at.seq)}><span aria-hidden="true">↑ </span>The move{move && <span className="kb-visually-hidden">: {moveLabel(move.kind, officeRole(ui.copy, move.office ?? undefined))}</span>}</Link> : null}
      meta={<>
        <time dateTime={act.createdAt} title={when(act.createdAt)}>{when(act.createdAt, narrow, api.now())}</time>
        <Link className="kb-act-number" to={threadHref(thread, pageOf(seq, perPage), seq)} aria-label={`Permalink to post #${seq}`}>#{seq}</Link>
      </>}
    />
  );
}

const PostArticle = memo(function PostArticle({ act, person, own: author, layout, slid, cut }: Props & {
  /** The post's own author's postbit, where `person` is the one it is drawn under (a rewind's stand-in). */
  readonly own: PostbitPerson | undefined; readonly cut?: Cut | undefined;
}) {
  const { thread, perPage, observer, plays, tallies, mine, nameOf: casterName, faceOf, pronounsOf, personOf, summary, know, knowAgain, seen, visits, answered, authorOf } = useThread();
  const { api, ui, instance, settings: { systemEnabled } } = useKayfa();
  const ref = useRef<HTMLElement>(null);
  const narrow = useNarrow();
  const seq = act.seq!;
  /* A reply drawn under a post is linked by its own number on the page of the post it is under, since its own number's page leaves it empty. */
  const href = threadHref(thread, pageOf(cut?.seq ?? seq, perPage), seq);
  /* The rail down its edge is its card's flavor, from the instance's rules for the card the play is of, and the board's muted ink where that is not known. */
  const parentPlays = usePlays(plays, cut?.parent ?? '').plays;
  const flavor = cut ? instance.cards.find((c) => c.key === parentPlays.find((p) => p.id === cut.play)?.card)?.alignment : undefined;
  useEffect(() => {
    const el = ref.current;
    if (!observer || !el) return;
    observer.observe(el);
    return () => observer.unobserve(el);
  }, [observer]);
  /* Glitter lands on this post's cells (docs/plans/2026-11-11-shake-design.md section 4); the way out lets go of them. Strict-mode safe: each run's way out undoes that run. */
  useEffect(() => {
    const el = ref.current;
    return el ? landPost(el) : undefined;
  }, []);
  const name = nameOf(act, person, ui.copy.staffWord);
  /* The name as it reads inside a sentence: the staff's word is set for a name slot ("The staff"), so it is lowered here ("Post 3 by the staff"). */
  const spoken = act.character === null ? lowerFirst(name) : name;
  /* A report names who wrote the post, whoever it is signed by here. */
  const reported = act.character === null ? spoken : nameOf(act, author, ui.copy.staffWord);
  const [editing, setEditing] = useState(false);
  /* The row's fold, covers and fills (`CardUi.foldsRow`, `coversRow`, `fillsRow`), held together for every place that draws a post with a row (thread/row.tsx). */
  const lens = useLensStore();
  const shownMoment = useShownMoment(lens);
  const ownPlays = usePlays(plays, act.id).plays;
  const momentHere = shownMoment !== null && ownPlays.some((p) => p.id === shownMoment);
  const keptMoment = useSyncExternalStore(lens.subscribe, () => (momentHere ? lens.kept(shownMoment) : undefined), () => undefined);
  /* The moment's plate and its edge (docs/plans/2026-12-19-moment-plate-design.md, 2.1): the post gives the slot its plate is portaled into and the article the edge's mark goes on (thread/moment-slot-host.tsx). */
  const momentSlot = useMomentSlot();
  const articleRef = useCallback((el: HTMLElement | null) => { ref.current = el; momentSlot.frame(el); }, [momentSlot]);
  const momentRun = useSyncExternalStore(lens.subscribe, () => (momentHere ? lens.run(shownMoment) : 0), () => 0);
  /* While the Lens shows a moment of a play on this post, the row is the moment's (its fold, covers and fills are those of the plays it drew); Back to now returns it to the live one. */
  const inMoment = useMomentRow(keptMoment ?? null, momentRun, shownMoment ?? undefined);
  /* Whether the post's effects are drawn (`PostEffects`, which `Body` leaves out for a post being edited, a hidden one and one whose quotes are being concealed). */
  const drawsEffects = (act.kind === 'post' || act.kind === 'spin') && !editing && act.hidden !== true && act.concealing !== true;
  const { fold, cover, fill } = usePostRow({ plays, actId: act.id, act: drawsEffects ? act : null, eligible: act.kind === 'post' || act.kind === 'spin', now: api.now(), cards: ui.cards, order: ui.rowOrder, article: ref, ...inMoment });
  const { folding } = fold;
  /* The row's one logic, held for the post: its tiles draw from it, and so does a card that draws the reactions (`CardUi.drawsReactions`), whose live play leaves the row one line. */
  const ownerOf = useOwnerOf();
  const loose = useLooseReactions({ plays, actId: act.id, eligible: drawsEffects, cards: ui.cards });
  const { actingCharacters: acting } = usePlayer();
  const own = useMyHidden(act.id, act.character !== null && acting.some((c) => c.id === act.character), act.hidden === true);
  const canEdit = act.hidden !== true || own != null;
  const editButton = useRef<HTMLButtonElement>(null);
  /* Set as the editor closes by itself with the focus elsewhere, which then stays there. */
  const leaveFocus = useRef(false);
  /* After an edit is saved or cancelled, focus goes back to the Edit button. */
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing && !leaveFocus.current) editButton.current?.focus();
    leaveFocus.current = false;
    wasEditing.current = editing;
  }, [editing]);
  /* A band is drawn by `Body` and holds its own date and permalink: no postbit, no date row. */
  const band = isEvent(act);
  /* The strip at a move's end or keep is a bar of the glass in the Act's own place: the article is plain, with no postbit and no date row, as a band's is. */
  const strip = act.kind === 'move_end' || act.kind === 'move_keep';
  const plain = act.kind === 'unmask' || band || strip;
  /* The staff tip (docs/plans/2026-11-29-staff-tip-design.md, section 2): asked on the office bar of a Core's postbit (the Administrator or Moderator bar), or on the group span where the Core holds no office, once it is fully in view,
     while the staff are on and the tip is unseen. The span is the postbit's own (found by its class after render, so nothing is handed to
     Postbit and its memo holds); the stand-in a veil shows (office `anonymous`) draws no span, so it is left out here as well. The watch is
     registered only while all of it holds; the tip's being unseen is read from the store as it changes (preferences loaded after the post is
     drawn, a Got it or Skip all tips), so every post's watch is let go in the load the tip is seen or skipped. The HUD is fixed over the
     bottom of the window, so its strip is not in view: the watch's viewport stops above the height the HUD publishes (--kb-hud-measured),
     and the watch is made again when the HUD measures after the post's effect first runs or measures anew (a resize). */
  const tips = useTipsStore();
  const staffUnseen = useSyncExternalStore(tips.subscribe, () => tips.unseen('staff'), () => tips.unseen('staff'));
  const staffRef = useRef<HTMLElement | null>(null);
  const [badgeInView, setBadgeInView] = useState(false);
  const isStaff = Boolean(person?.character.staff) && person?.character.office !== 'anonymous';
  useEffect(() => {
    staffRef.current = null;
    if (!isStaff || plain || !systemEnabled || !staffUnseen) return;
    const badge = ref.current?.querySelector<HTMLElement>('[data-kb-office]') ?? ref.current?.querySelector<HTMLElement>('.kb-postbit-group') ?? null;
    staffRef.current = badge;
    if (!badge) return;
    const watch = (h: number) => watchInView(badge, setBadgeInView, { threshold: 1, ...(h > 0 ? { rootMargin: `0px 0px -${h}px 0px` } : {}) });
    let stop = watch(hudInset());
    /* The new watch reports the span's state on its first callback: a remeasure that leaves the badge in view keeps a tip showing, and
       one that leaves it under the HUD withdraws it, as leaving view does. */
    const unlisten = onHudInset((h) => { stop(); stop = watch(h); });
    return () => { unlisten(); stop(); setBadgeInView(false); staffRef.current = null; };
  }, [staffUnseen, isStaff, plain, systemEnabled, person]);
  useTip('staff', staffRef, { when: badgeInView });
  const [spinOrigin, setSpinOrigin] = useState<SpinOrigin | null>(null);
  /* A form the post's strip opens its Lens on: Report from the foot links, Appeal from a filed visit's tab (AppealCtx below). */
  const [ask, setAsk] = useState<FormAsk | null>(null);
  const asks = useRef(0);
  const { hudCharacter } = usePlayer();
  const visit = visits?.get(act.id);
  /* A Mod's outcome post carries the mark of the visit it answers, though the visited post may be on another page (design, section 4): the same mark and the same tab, named for the post it is on. The post's own visit comes first. */
  const answers = visit === undefined ? answered?.get(act.id) : undefined;
  const marked = visit ?? answers;
  /* The visited post's author, whose warn bar the visit's filing lands on: the thread read it with the page (`authorOf`), the visited post being possibly on another page. */
  const visitedAuthor = answers ? authorOf?.get(act.id) ?? null : null;
  /* A press that asks for a form sounds as the React button does (useLensCue), from the press itself: its open as it opens the Lens (Marks's `ask` effect toggles it after), its close as the same control, pressed again, closes the form it opened. */
  const lensStore = useLensStore();
  const lensCue = useLensCue();
  /* The strip the ask opens on reports its Lens owner here while it is on the date row or the fold bar; the press is sounded as the store will toggle it (owner and card, `togglesShut`), and with no such strip it sounds nothing, as nothing opens. */
  const askOwner = useRef<string | null>(null);
  const soundAsk = useCallback((kind: string): boolean => {
    if (askOwner.current === null) return false;
    lensCue(togglesShut(lensStore.get(), { owner: askOwner.current, card: kind }) ? 'close' : 'open');
    return true;
  }, [lensStore, lensCue]);
  const askAppeal = useCallback((infraction: Id, opener: HTMLElement) => { if (soundAsk(APPEAL_KIND)) setAsk({ n: ++asks.current, form: { kind: 'appeal', infraction, visit: marked }, opener }); }, [marked, soundAsk]);
  /* "Report" is on a player's post that is not the current mask's own; never on a staff post (the server refuses one) or where the post's author is not known to be a player. */
  const reportable = (act.kind === 'post' || act.kind === 'spin') && act.character !== null && author !== undefined && !author.character.staff && hudCharacter !== null && hudCharacter.id !== act.character;
  const askReport = useCallback((opener: HTMLElement) => { if (soundAsk(REPORT_KIND)) setAsk({ n: ++asks.current, form: { kind: 'report', post: act.id, seq }, opener }); }, [act.id, seq, soundAsk]);
  /* "Report to admins" at the foot of the post's Lens: for a post (a spin's first Act is no version the server takes) whose current version is not hidden, whoever wrote it. Its current version is the post itself until it is edited, and read when the dialog opens after. */
  const reportTo = act.kind === 'post' && act.hidden !== true ? { post: act.id, version: act.editedAt === null ? act.id : null, kicker: `Post #${seq} by ${reported}, current version` } : undefined;
  /* The strip is drawn on the date row, and again by a card that lifts the post out of its thread (Stick Around): the same node, each with its own Lens owner. */
  const marks = isPost(act.kind)
    ? <PostMarks
        post={act.id} ghost={act} plays={plays} to={null} nameOf={casterName} faceOf={faceOf} tallies={tallies} mine={mine} onSpin={(play, name, opener) => setSpinOrigin({ id: play.id, label: name, opener })}
        visit={marked} on={answers ? 'answer' : 'post'} modPronouns={marked ? pronounsOf(marked.mod) : undefined} author={answers ? visitedAuthor : act.character} thread={thread} onSpinAct={(id, label, opener) => setSpinOrigin({ id, label, opener })} ask={ask} askOwner={askOwner}
        {...(reportTo ? { reportTo } : {})}
      />
    : null;
  /* The character's own live plays, on its postbit, and the armed character card's ghost there (the card mechanic's design, section 7). */
  /* Drawn only where a play or an armed card concerns the character; memoized, so the memo on Postbit still skips a postbit whose character, post and page are unchanged. */
  /* The stand-in a veil shows takes no character card: no ghost of an armed one on its postbit. */
  const standIn = person?.character.office === 'anonymous';
  const shown = useReachShown(plays, isPost(act.kind) && !standIn ? act.character : null, 'character');
  const characterMarks = useMemo(() => (shown && isPost(act.kind) && act.character !== null
    ? <PostMarks
        post={act.character} postAt={act.createdAt} plays={plays} compare={false} to={null} nameOf={casterName} faceOf={faceOf} tallies={tallies} mine={mine}
        reachAt={{ reach: 'character', target: act.character, name, ...(person ? { pronouns: person.character.pronouns } : {}), fromPost: act, thread, board: summary.board, title: summary.title, to: href, plays, know: know ?? (async () => {}), ...(knowAgain ? { knowAgain } : {}), focusBack: () => document.getElementById(`post-${seq}`) }}
        /* A spin names the post it was pressed at only on the side the play landed on: the server refuses the caster's post of a duel (0444), so that spin is of the play alone. */
        onSpin={(play, label, opener) => setSpinOrigin({ id: play.id, label, opener, ...(play.on === act.character ? { at: act.id } : {}) })}
      />
    : null), [shown, act, plays, thread, seq, perPage, casterName, faceOf, tallies, mine, name, person?.character.pronouns, summary.board, summary.title, know, knowAgain]);
  return (
    <AppealCtx.Provider value={askAppeal}>
    <article
      ref={articleRef}
      id={`post-${seq}`}
      tabIndex={-1}
      className="kb-act"
      aria-labelledby={`post-${seq}-title`}
      {...(cut ? { 'data-kb-under': '', 'data-kb-cut-seq': seq } : { 'data-kb-seq': seq })}
      style={flavor ? ({ '--kb-rail': `var(--kb-${flavor})` } as CSSProperties) : undefined}
      data-kb-parity={seq % 2 === 0 ? 'even' : 'odd'}
      data-kb-kind={act.kind}
      data-kb-event={band ? '' : undefined}
      data-kb-move-strip={strip ? '' : undefined}
      data-kb-ruling={rulingOf(act) ?? undefined}
      data-kb-postbit={layout}
      data-kb-arrived={slid ? 'slide' : undefined}
      data-kb-fold={folding ? (fold.folded ? 'open' : 'folded') : undefined}
    >
    <MomentSlotHost host={momentSlot.host}>
    <ReactionRowScope on={act.kind === 'post' || act.kind === 'spin'} loose={loose} act={act.id} author={ownerOf(act)} authorName={spoken} tallies={tallies} mine={mine} plays={plays}>
    <FoldedRow
      fold={fold} cover={cover} fill={fill} id={`post-${seq}-row`} bar={{ person, name, spoken, seq, marks }}
      before={<>
        <h2 id={`post-${seq}-title`} className="kb-visually-hidden">Post {seq} by {spoken}{cut && `, cut in under post ${cut.seq}`}</h2>
        {cut && <p className="kb-act-cutline kb-small">Cut in line under post {cut.seq}</p>}
        <div ref={momentSlot.plate} className="kb-moment-plate-slot" />
        <div className="kb-moment-edge" aria-hidden="true" />
      </>}
    >
        {/* The author first, then the post's line: the order the board is read in, side by side or stacked. */}
        {!plain && (person
          ? <Postbit person={person} layout={layout} marks={characterMarks} />
          : <div className="kb-postbit-system"><span className="kb-postbit-name">{name}</span></div>)}
        {!band && !strip && (
          <header className="kb-act-meta" data-kb-cell="line">
            <time dateTime={act.createdAt} title={when(act.createdAt)}>{when(act.createdAt, narrow, api.now())}</time>
            {!folding && <RowMarks />}
            {/* The personas that passed over the post (thread/seen.tsx), just left of the number; only this row has it, so a post under a band holds one eye. */}
            {(act.kind === 'post' || act.kind === 'spin') && <SeenEye plays={plays} post={act.id} rows={seen?.get(act.id)} person={person?.character} nameOf={(by) => personOf?.(by)?.character.name} />}
            <Link className="kb-act-number" to={href} aria-label={`Permalink to post #${seq}`}>#{seq}</Link>
          </header>
        )}
        <div className="kb-act-main" data-kb-cell="words" data-kb-content-area>
          <Body act={act} name={name} spoken={spoken} person={person} editing={editing} own={own} onEdit={() => setEditing(true)} onDone={(stay) => { leaveFocus.current = stay === true; setEditing(false); }} marks={marks} visit={visit} />
        </div>
        <Actions act={act} about={{ seq, name: reported }} canEdit={canEdit} editing={editing} onEdit={() => setEditing(true)} editButton={editButton} spinOrigin={spinOrigin} setSpinOrigin={setSpinOrigin} onReport={reportable ? askReport : null} unavailable={momentHere} />
    </FoldedRow>
    </ReactionRowScope>
    </MomentSlotHost>
    </article>
    </AppealCtx.Provider>
  );
});

/**
 * A board card played in this thread (thread_page's `boardCards`, 0438): one line in the log's words, "Spritey played Fog on Help", under the newest post written before it, with its reactions and a Spin from it. It sits
 * on no post and takes no number, so it is no article of the feed: a line between two posts. A card's effect on the board is drawn where the board is, never here.
 */
export function BoardCardLine({ card }: { readonly card: Act }) {
  const { tallies, mine, nameOf } = useThread();
  const { instance } = useKayfa();
  const drafts = useSpinDrafts();
  const [spinning, setSpinning] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const caster = card.character === null ? 'The staff' : nameOf(card.character);
  const name = cardNameOf(instance, text(card.payload.card)) ?? 'a card';
  const board = text(card.payload.targetName);
  return (
    <div className="kb-act-boardcard" data-kb-boardcard={card.id}>
      <p className="kb-act-line">{caster} played {name}{board === '' ? ' on the board' : ` on ${board}`}.</p>
      <Reactions act={card.id} author={card.character} authorName={caster} tallies={tallies} mine={mine} />
      <div className="kb-act-links kb-small">
        <BoardButton glyph="spin" ref={button} type="button" size="small" aria-expanded={spinning} aria-controls={`spin-${card.id}`} aria-label={`Spin thread from ${name} on ${board === '' ? 'the board' : board}`} onClick={() => setSpinning((s) => !s)}>Spin thread</BoardButton>
      </div>
      <div id={`spin-${card.id}`}>
        {spinning && (
          <SpinForm
            key={card.id} origin={card.id} label={`${name} on ${board === '' ? 'the board' : board}`}
            draft={drafts.get(card.id)} onDraft={(d) => drafts.set(card.id, d)}
            onClose={() => { setSpinning(false); button.current?.focus(); }}
          />
        )}
      </div>
    </div>
  );
}

/**
 * The thread's head: its title, the top pager, and the thread's own live plays as marks beside the title, with the armed thread card's
 * ghost there (the card mechanic's design, section 7). A play's Lens offers Spin, whose form opens under the head.
 */
export function ThreadHead({ pager }: { readonly pager: ReactNode }) {
  const { thread, summary, plays, tallies, mine, nameOf, faceOf, know } = useThread();
  const [spinOrigin, setSpinOrigin] = useState<SpinOrigin | null>(null);
  const drafts = useSpinDrafts();
  const to = threadHref(thread, 1);
  /* Where focus goes back to after a play from the head: the ghost goes with the play, the title stays. */
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useReachShown(plays, thread, 'thread');
  return (
    <>
      <div className="kb-thread-head">
        <PageTitle page={summary.title} />
        <h1 ref={title} tabIndex={-1} className="kb-heading kb-thread-title">{summary.title}</h1>
        {shown && <span className="kb-thread-head-marks">
          <PostMarks
            post={thread} plays={plays} compare={false} to={null} nameOf={nameOf} faceOf={faceOf} tallies={tallies} mine={mine}
            reachAt={{ reach: 'thread', target: thread, name: `“${summary.title}”`, fromPost: null, thread: null, board: summary.board, starter: summary.firstCharacter, title: summary.title, to, plays, know: know ?? (async () => {}), focusBack: () => title.current }}
            onSpin={(play, label, opener) => setSpinOrigin({ id: play.id, label, opener })}
          />
        </span>}
        {pager}
      </div>
      {spinOrigin && (
        <SpinForm
          key={spinOrigin.id} origin={spinOrigin.id} label={spinOrigin.label}
          draft={drafts.get(spinOrigin.id)} onDraft={(d) => drafts.set(spinOrigin.id, d)}
          onClose={() => { const back = spinOrigin.opener; setSpinOrigin(null); back?.focus(); }}
        />
      )}
    </>
  );
}
