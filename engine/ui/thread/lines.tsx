/**
 * The pieces of an Act that the thread and the ORIGIN box both draw: the link a quote carries, the
 * lines for an unmask and The System's posts, "Last edited", and the History of a post.
 */
import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BbCode, type QuoteOf } from '../bbcode/render.tsx';
import { forgedList } from '../../bbcode/quoted.ts';
import { useKayfa } from '../context.tsx';
import { withArticle } from '../copy-words.ts';
import type { Act, Id, Tail } from '../data/api.ts';
import { VersionEffects } from '../cards/Effects.tsx';
import { createPlays, livePlays, type Plays } from '../cards/plays.ts';
import type { CardPlay } from '../cards/types.ts';
import { resolveWritten } from '../cards/written.ts';
import { Debuts, RevealPost, TallyPost } from '../reveal/Reveal.tsx';
import { ConcealingNote, HiddenNote } from '../conduct/Hidden.tsx';
import { ReportLink } from '../conduct/Report.tsx';

import { sameYear } from '../postbit/dates.ts';
import { Link } from '../router.tsx';
import { ThreadCtx, useThread } from './context.ts';
import { useCharacter, useKnownAct, useLocated } from './locate.tsx';
import { mentionOf } from './mention.tsx';
import { Byline, CharacterLink, Mini } from '../mini.tsx';
import { pageOf, threadHref } from './pages.ts';
import { BoardButton } from '../button/BoardButton.tsx';

/** "Oct 29, 2026, 9:14 PM"; on a phone (`dropYear`) a date in the current year, by `nowMs`, is "Oct 29, 9:14 PM". */
export function when(iso: string): string;
export function when(iso: string, dropYear: boolean, nowMs: number): string;
export function when(iso: string, dropYear = false, nowMs = 0): string {
  const d = new Date(iso);
  return d.toLocaleString('en-US', { ...(dropYear && sameYear(d, nowMs) ? {} : { year: 'numeric' as const }), month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** "Oct 29, 2026": the day alone, in the reader's zone, for a line that has no room for the time. */
export const day = (iso: string): string => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

export const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A typed name's face: its letter and the name as plain text. The same look as a character's unlinked byline, with no id behind it. */
function TypedName({ name }: { readonly name: string }) {
  return <><Mini character={undefined} name={name} /><span className="kb-byline-name">{name}</span></>;
}

/** The head of a real quote: the Act's author, then its post. Whatever is not found yet is left out, and a quote of an Act that is not there says so. */
function RealHead({ act }: { readonly act: Id }) {
  const { perPage } = useThread();
  const found = useLocated(act);
  const read = useKnownAct(act);
  const author = useCharacter(read?.character ?? null);
  const post = found ? <Link to={threadHref(found.thread, pageOf(found.seq, perPage), found.seq)}>Post #{found.seq}</Link> : <>Quoted post</>;
  if (!read) return post;
  return <><Byline character={author ?? undefined} link id={read.character} />{' '}{post}</>;
}

/**
 * The head of a forged quote (a real quote whose words are not in the post it names): the author of that post as the post shows its author (so the stand-in under a live veil), as a name with no link, and no post
 * number; "Someone" where there is no such post or its author cannot be found. Nothing is drawn while the post is being found, and a head keyed to another post starts again from nothing (`QuoteHead` keys it by the post), so it never shows "Someone" for a real author mid-load.
 */
function ForgedHead({ act }: { readonly act: Id }) {
  const read = useKnownAct(act);
  const author = useCharacter(read?.seq != null ? read.character : null);
  if (read === undefined || author === undefined) return null;
  return author ? <Byline character={author} link={false} id={author.id} /> : <>Someone</>;
}

/** The head of a counterfeit: the `user`'s character when it can be found, else the typed name; never a link. */
function CounterfeitHead({ user, name }: { readonly user: Id | null; readonly name: string | null }) {
  const character = useCharacter(user);
  if (character) return <Byline character={character} link={false} id={character.id} />;
  if (name !== null) return <TypedName name={name} />;
  return <>{user === null ? 'Quote' : 'Someone'}</>;
}

/** The head a quote carries, by the quote's kind. */
export function QuoteHead({ of }: { readonly of: QuoteOf }) {
  if (of.kind === 'real') return <RealHead act={of.act} />;
  return of.act === null ? <CounterfeitHead user={of.user} name={of.name} /> : <ForgedHead key={of.act} act={of.act} />;
}
export const quoteHead = (q: QuoteOf): ReactNode => <QuoteHead of={q} />;

/** A mention's drawing lives in mention.tsx, a module of its own so a signature (postbit) can draw one without importing the thread's lines. */
export { mentionOf };

/** What names a post to a reader who reports one of its versions: its number and its author's name, as the post's own head says them. */
export interface PostAbout { readonly seq: number | null; readonly name: string }

/** Whether a History row's version is hidden by an admin: `payloadHidden`, the row's own version (a post's original, an edit's own words), never read from its words, which are null for a version that is only waiting for its layer too. */
const versionHidden = (v: Act): boolean => v.payloadHidden === true;
/** Whether a History row's words are withheld for a moment, not hidden: the version quotes a post an admin hid and the conceal job has not written its layer (`payloadConcealing`, of the row's own version). */
const versionConcealing = (v: Act): boolean => v.payloadConcealing === true && v.payloadHidden !== true;

/**
 * What History needs of a post's writing plays: the live plays of cards that write on it and every row of their tails, read once when History
 * is open. In a thread the plays are the ones the page already holds (`known`), so a post with no writing play costs no request at all; where
 * the page is not known the plays are read, and the tails only if one of them writes. Null while they load, where there is none and where they
 * could not be read, and then the versions show their words alone.
 */
function useTailsOf(post: Id, wanted: boolean, known: Plays | null): { readonly plays: readonly CardPlay[]; readonly rows: readonly Tail[] } | null {
  const { api, instance } = useKayfa();
  const [read, setRead] = useState<{ readonly plays: readonly CardPlay[]; readonly rows: readonly Tail[] } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const writing = new Set(instance.cards.filter((c) => c.writes !== undefined).map((c) => c.key));
    const writers = (all: readonly CardPlay[]) => livePlays(all, api.now()).filter((p) => writing.has(p.card) && !p.caught && !p.reach && !p.faceDown);
    const fail = () => { /* the versions are shown without their tails */ };
    const tailed = (plays: readonly CardPlay[]) => {
      if (plays.length === 0) return;
      api.tails([post]).then((rows) => { if (live) setRead({ plays, rows }); }, fail);
    };
    if (known) { tailed(writers(known.get(post).plays)); return () => { live = false; }; }
    api.postPlays([post]).then(({ plays: acts, counts }) => {
      if (!live) return;
      const store = createPlays();
      store.add(acts);
      store.setCounts(counts);
      tailed(writers(store.get(post).plays));
    }, fail);
    return () => { live = false; };
  }, [api, instance.cards, post, wanted, known]);
  return read;
}

/** Every version of a post, the original first, for anyone who asks. A hidden version is the one-line note and offers no report; any other offers Report to admins. Each shows with the tails its writing plays made for it, drawn still (design section 7: a tail shows in full, whatever was cleared). */
function Versions({ post, about }: { readonly post: Id; readonly about: PostAbout | undefined }) {
  const { api, instance, ui } = useKayfa();
  const nameOf = useContext(ThreadCtx)?.nameOf;
  const [versions, setVersions] = useState<readonly Act[] | null | 'failed'>(null);
  useEffect(() => {
    let live = true;
    api.history(post).then((v) => { if (live) setVersions(v); }, () => { if (live) setVersions('failed'); });
    return () => { live = false; };
  }, [api, post]);
  const draws = useMemo(() => instance.cards.some((c) => c.writes !== undefined && ui.cards.some((u) => u.key === c.key && u.Effect)), [instance.cards, ui.cards]);
  const tails = useTailsOf(post, draws, useContext(ThreadCtx)?.plays ?? null);
  const ids = useMemo(() => (Array.isArray(versions) ? versions.map((v) => v.id) : []), [versions]);
  if (versions === 'failed') return <p className="kb-notice" data-kb-tone="refusal">The history could not be loaded. Close it and try again.</p>;
  if (versions === null) return <p className="kb-muted kb-small" aria-busy="true">Loading the history…</p>;
  if (versions.length < 2) return <p className="kb-muted kb-small">This post has not been edited.</p>;
  const named = about === undefined ? 'This post' : `Post${about.seq === null ? '' : ` #${about.seq}`} by ${about.name}`;
  return (
    <ol className="kb-post-history" data-kb-quotable="hidden" aria-label="Versions of this post, oldest first">
      {versions.map((v, i) => {
        const last = i === versions.length - 1;
        const which = i === 0 ? 'Original' : `Edit ${i}`;
        const hidden = versionHidden(v);
        const words = <BbCode text={text(v.payload.body)} quoteHead={quoteHead} mention={mentionOf} forged={forgedList(v.payload)} />;
        /* Only the version's own rows are drawn: a version with none for a play draws none for it. */
        const written = tails ? resolveWritten(tails.rows, ids, v.id, 'version') : null;
        return (
          <li key={v.id}>
            <span className="kb-small kb-muted">{which}, {when(v.createdAt)}{last ? ' · Current' : ''}</span>
            {versionConcealing(v)
              ? <ConcealingNote />
              : hidden
              ? <HiddenNote />
              : (
                <>
                  <ReportLink post={post} version={v.id} kicker={`${named}, ${last ? 'current version' : which.toLowerCase()}`} className="kb-report-row-link kb-small" ariaLabel={`Report to admins: ${about?.seq == null ? '' : `post #${about.seq}, `}${which.toLowerCase()}`} />
                  {tails && written && written.size > 0
                    ? <VersionEffects post={versions[0]!} version={v.id} {...(typeof v.currentPayload.body === 'string' ? { body: v.currentPayload.body } : {})} plays={tails.plays} written={written} {...(nameOf ? { nameOf } : {})}>{words}</VersionEffects>
                    : words}
                </>
              )}
          </li>
        );
      })}
    </ol>
  );
}

/** The History button of a post and the panel it opens; the panel goes where `panel` puts it. `about` names the post for a report made from one of its versions. */
export function useHistory(post: Id, about?: PostAbout): { readonly button: ReactNode; readonly panel: ReactNode } {
  const [open, setOpen] = useState(false);
  const id = `history-${post}`;
  return {
    button: <BoardButton glyph="history" type="button" size="small" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>History</BoardButton>,
    panel: <div id={id}>{open && <Versions post={post} about={about} />}</div>,
  };
}

/** "Last edited", set only by an edit made after the grace period. */
export function LastEdited({ act }: { readonly act: Act }) {
  if (!act.shownEditedAt) return null;
  return <div className="kb-post-edited kb-small kb-muted">Last edited <time dateTime={act.shownEditedAt}>{when(act.shownEditedAt)}</time></div>;
}

export function UnmaskLine({ act, name }: { readonly act: Act; readonly name: string }) {
  const { instance } = useKayfa();
  const cls = instance.classes.find((c) => c.key === act.payload.class)?.name ?? text(act.payload.class);
  const message = text(act.payload.message);
  return <p className="kb-act-line">{name} revealed: {cls}{message && <> — “{message}”</>}</p>;
}

/**
 * An announcement (the season-end design, section 4): the character's own Act, saying what its player chose to make public of a Turn (or, in older Acts, a debut)
 * and nothing more. The class names are the instance's own. A class the Act does not name stays unnamed here, as it is everywhere.
 */
export function announceWords(what: string, was: string, to: string, className: (key: string) => string, ahead = false): string {
  if (what === 'debut') {
    const named = to === '' ? '' : className(to);
    return named === '' ? 'debuts.' : `debuts as ${withArticle(named)}.`;
  }
  const turned = was !== '' && to !== '' ? `has Turned from ${className(was)} to ${className(to)}.`
    : was !== '' ? `has Turned, leaving ${className(was)}.`
    : to !== '' ? `has Turned to ${className(to)}.`
    : 'has Turned.';
  /* A Turn announced ahead of its settlement (0435) says so; one written at a settlement, an older Act, says only what happened. */
  return ahead ? `${turned} It takes effect at the next settlement.` : turned;
}

export function AnnounceLine({ act, name }: { readonly act: Act; readonly name: string }) {
  const { instance } = useKayfa();
  const className = (key: string) => instance.classes.find((c) => c.key === key)?.name ?? key;
  return <p className="kb-act-line">{name} {announceWords(text(act.payload.what), text(act.payload.was), text(act.payload.class), className, act.payload.ahead === true)}</p>;
}

export { Debuts };

/** The words of The System's own post: the tally of a settlement, or the season's reveal (engine/ui/reveal/). */
export function SystemPost({ act }: { readonly act: Act }) {
  return act.kind === 'reveal' ? <RevealPost act={act} quoteHead={quoteHead} mention={mentionOf} /> : <TallyPost act={act} quoteHead={quoteHead} mention={mentionOf} />;
}

/**
 * The line a Pound Act draws in its thread; `name` is the given-up character's. A placement's sentence is followed by what the agency wrote, as plain text in a paragraph of its own: it is a model's
 * words, so no tag in it is ever read. It never says who gave the character up, who has it now or how many wrote.
 */
export function PoundLine({ act, name }: { readonly act: Act; readonly name: string }): ReactNode {
  if (act.kind !== 'placement') return <p className="kb-act-line">{name} {act.kind === 'reclaim' ? 'was taken back.' : 'was given up to the Pound.'}</p>;
  const line = text(act.payload.line);
  return (
    <>
      <p className="kb-act-line">{act.payload.verdict === 'nobody' ? `Nobody was chosen for ${name}.` : `${name} was adopted.`}</p>
      {line !== '' && <p className="kb-act-words">{line}</p>}
    </>
  );
}

/**
 * A Pound Act in a thread or an ORIGIN box. `name` is the Act's own character's, which is the given-up one for a give-up and a take-back. A placement is by nobody or by the agency, so its character is
 * the author of the give-up it rules on: found in the thread's own Acts, or else read by id. Until it is found the line keeps its room and shows nothing, never a wrong name.
 */
export function PoundPost({ act, name }: { readonly act: Act; readonly name: string }): ReactNode {
  const heldAct = useContext(ThreadCtx)?.heldAct;
  if (act.kind !== 'placement') return <PoundLine act={act} name={name} />;
  if (act.targetActId === null) return <PoundLine act={act} name="A character" />;
  const held = heldAct?.(act.targetActId);
  return held ? <Adopted act={act} character={held.character} /> : <AdoptedRead act={act} giveUp={act.targetActId} />;
}

const PoundWait = ({ act }: { readonly act: Act }) => <div className="kb-pound-wait" aria-busy="true" aria-hidden="true"><PoundLine act={act} name="A character" /></div>;

function AdoptedRead({ act, giveUp }: { readonly act: Act; readonly giveUp: Id }) {
  const read = useKnownAct(giveUp);
  return read === undefined ? <PoundWait act={act} /> : <Adopted act={act} character={read?.character ?? null} />;
}

function Adopted({ act, character }: { readonly act: Act; readonly character: Id | null }) {
  const person = useContext(ThreadCtx)?.personOf?.(character);
  const read = useCharacter(person ? null : character);
  const found = person?.character ?? read;
  return found === undefined ? <PoundWait act={act} /> : <PoundLine act={act} name={found?.name ?? 'A character'} />;
}
