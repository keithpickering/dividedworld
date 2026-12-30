/**
 * The box a barred mask's composer holds where the reply box (or New thread's fields) would be (docs/plans/2026-11-06-member-groups-plan.md, Task 10; the mockup's last panel,
 * docs/research/2026-11-06-member-groups/01-bars.html). A conferGroup move that bars a character from a board is a public Act, so the bar is a public fact (`bars_now`, carried by
 * `my_characters.bars`) and nothing private; the one private read is what was done about it (`barState`: its apologies and whether it was appealed), which the player who holds the character now alone gets.
 *
 * It is board copy: plain and true about the game's state, never in the staff member's voice (the fiction may lie; the log never does). It names who made the move by the office
 * the move's staff character held when it landed (stamped on the move's Act; a Mod may make this move), the group by the instance's name for it, the date of the move and the end of the bar. The way out is the
 * apology: **Write an apology** opens the spin form on the move, sent through `apologize`; while one waits it says whom it is with, and after a rejection it says when the next may
 * be written. **See the move** links to the move's post. **Appeal to the Boss** (or a Mod, whoever made the move) stands after it, with its price, for a punishment move not yet appealed:
 * it opens the appeal form on the move (cards/Forms.tsx's `MoveAppeal`), and once an appeal is made the box says the move has been appealed, since each move is appealed once.
 *
 * An apology found posted after its words were changed (spin/SpinForm.tsx) has the box read its move again, so the form's button is off while the box would offer no
 * apology.
 *
 * What it says of an apology is read again while the box is up, since the ruling comes from elsewhere: on a `ruling` alert about this character (an apology handed back, an appeal
 * refunded), when the page is seen again, and once a minute while an apology waits and the page is in view, because the server sends no alert for one accepted or turned down.
 *
 * The box belongs to the acting character: the composer swaps it away with the mask. A mask that is also banned is told of its ban instead (the composer does not draw this), so
 * no apology is offered while a ban holds.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { MoveAppeal } from '../cards/Forms.tsx';
import { moveOffice, officeRole } from '../board/move-words.ts';
import { dayAndTime } from '../characters/format.ts';
import { useKayfa } from '../context.tsx';
import type { Act, Apology, Bar, Id, MyCharacter } from '../data/api.ts';
import { lowerFirst } from '../copy-words.ts';
import { shortDate } from '../postbit/dates.ts';
import { SpinForm } from '../spin/SpinForm.tsx';
import { pageOf, threadHref } from '../thread/pages.ts';
import './composer.css';
import { BoardButton } from '../button/BoardButton.tsx';

/** The longest a timer may be set for (setTimeout's cap): a bar longer than that is waited out in as many as it takes. */
const MOST_MS = 2 ** 31 - 1;

/** How often a box whose apology waits asks whether it has been ruled on, while the page is in view. */
const ASK_MS = 60_000;

/**
 * The bar the character is under on this board now, or null. A bar is a public fact about the character, carried by the player's own characters (`my_characters.bars`) as a ban is,
 * so the composer makes no read of its own; it drops the bar by itself at its end. The server refuses a barred post in its own words all the same (`not_barred`): this is the screen
 * saying so before a reply is written for nothing, and the way out beside it.
 */
export function useBar(character: Pick<MyCharacter, 'bars'> | null, board: Id | null): Bar | null {
  const { api } = useKayfa();
  const [ticks, tick] = useState(0);
  const bar = (character?.bars ?? []).filter((b) => b.board === board && (b.expiresAt === null || Date.parse(b.expiresAt) > api.now()))
    .sort((a, b) => Date.parse(b.expiresAt ?? '9999') - Date.parse(a.expiresAt ?? '9999'))[0] ?? null;
  const until = bar?.expiresAt ?? null;
  useEffect(() => {
    if (until === null) return;
    const left = Date.parse(until) - api.now();
    if (left <= 0) return;
    const timer = setTimeout(() => tick((n) => n + 1), Math.min(left, MOST_MS));
    return () => clearTimeout(timer);
  }, [api, until, ticks]);
  return bar;
}

interface Detail {
  readonly move: Act | null;
  readonly board: string | null;
  readonly apologies: readonly Apology[];
  /** An appeal of this move is open or used (one appeal per move). */
  readonly appealed: boolean;
}

export function BarredNote({ character, bar, hidden }: {
  readonly character: { readonly id: Id; readonly name: string }; readonly bar: Bar;
  /** The box is mounted where the player cannot see it. */
  readonly hidden?: boolean;
}) {
  const head = useId();
  const { api, ui, settings, instance } = useKayfa();
  const [detail, setDetail] = useState<Detail | 'failed' | null>(null);
  const [writing, setWriting] = useState(false);
  /* An appeal made from this box: it says so where its button was, and takes focus there since the button is gone. */
  const [made, setMade] = useState(false);
  const appealedNote = useRef<HTMLParagraphElement>(null);
  const [, tick] = useState(0);
  const write = useRef<HTMLButtonElement>(null);

  /* The appeal's form is open over the page: it stays, whatever a read answers meanwhile, until the player closes it. */
  const [appealing, setAppealing] = useState(false);
  /* The move and its board's name, which do not change: read once, and kept for the reads after. */
  const facts = useRef<Pick<Detail, 'move' | 'board'> | null>(null);
  /* Counted up to read the bar's state again, with what is shown staying meanwhile. */
  const [reads, setReads] = useState(0);
  const readAgain = useCallback(() => setReads((n) => n + 1), []);
  useEffect(() => { facts.current = null; setDetail(null); }, [api, bar.move, bar.board, character.id]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const readFacts = async () => {
        const [move, boards] = await Promise.all([api.act(bar.move), api.boardNames()]);
        return { move, board: boards.find((b) => b.id === bar.board)?.name ?? null };
      };
      const [known, state] = await Promise.all([facts.current ?? readFacts(), api.barState(character.id, bar.move)]);
      if (!live) return;
      facts.current = known;
      setDetail({ ...known, apologies: state.apologies, appealed: state.appealed });
      /* The server's word stands from here: an appeal made here and since refunded may be made again. */
      setMade(false);
    })().catch(() => { if (live) setDetail((was) => was ?? 'failed'); });
    return () => { live = false; };
  }, [api, bar.move, bar.board, character.id, reads]);
  useEffect(() => { if (made) appealedNote.current?.focus(); }, [made]);

  /* An alert that rules on this character, and the page seen again (what was sent while it was hidden may not have come). */
  useEffect(() => {
    const seen = () => { if (document.visibilityState === 'visible') readAgain(); };
    /* A page restored from the back-forward cache may come back visible with no visibilitychange. */
    const restored = (e: PageTransitionEvent) => { if (e.persisted) readAgain(); };
    const off = api.subscribeAccount({ onAlert: (a) => { if (a.kind === 'ruling' && a.character === character.id) readAgain(); } });
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('pageshow', restored);
    return () => {
      off();
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('pageshow', restored);
    };
  }, [api, character.id, readAgain]);
  const waiting = detail !== null && detail !== 'failed' && detail.apologies.some((a) => a.state === 'pending');
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') readAgain(); }, ASK_MS);
    return () => clearInterval(timer);
  }, [waiting, readAgain]);

  /* A rejection's wait ends by itself: the box draws the button again at that time. */
  const waitEnds = detail !== null && detail !== 'failed' ? nextWrittenAt(detail.apologies) : null;
  useEffect(() => {
    if (waitEnds === null) return;
    const left = waitEnds - api.now();
    if (left <= 0) return;
    const timer = setTimeout(() => tick((n) => n + 1), Math.min(left, MOST_MS));
    return () => clearTimeout(timer);
  }, [api, waitEnds]);

  if (detail === null) return <div className="kb-composer kb-barred kb-box" aria-busy="true" />;
  const group = settings.groups.find((g) => g.key === bar.group)?.name ?? bar.group;
  const who = officeRole(ui.copy, detail === 'failed' || !detail.move ? undefined : moveOffice(detail.move.payload));
  const board = detail === 'failed' ? null : detail.board;
  const boardWords = board ?? 'this board';
  const heading = `${character.name} can't post on ${boardWords} right now.`;
  if (detail === 'failed') {
    return (
      <section className="kb-composer kb-barred kb-box" aria-labelledby={head}>
        <h2 className="kb-barred-head" id={head}>{heading}</h2>
        <p className="kb-notice" data-kb-tone="refusal">{character.name} is in {group}, which can't post here. The rest could not be loaded. Reload the page to try again. You can still read everything here.</p>
      </section>
    );
  }
  const { move, apologies } = detail;
  const accepted = apologies.some((a) => a.state === 'accepted');
  /* The newest apology came back unjudged: it says so, and the next may be written at once. */
  const returned = !waiting && !accepted && apologies[0]?.state === 'returned';
  const next = waitEnds !== null && waitEnds > api.now() ? waitEnds : null;
  const says = [
    ...(waiting ? [`An apology is with ${lowerFirst(who)}.`] : []),
    ...(!waiting && accepted ? ['The apology was accepted. The bar lifts within a few minutes.'] : []),
    ...(!waiting && !accepted && next !== null ? [`The last apology was turned down. The next can be written ${dayAndTime(new Date(next).toISOString())}.`] : []),
    ...(returned ? ["Your last apology couldn't be judged. You can write another."] : []),
  ];
  const punishment = instance.groups.conferred.find((g) => g.key === bar.group)?.tone === 'punishment';
  const appealed = detail.appealed;
  const seq = move?.seq ?? null;
  const href = move ? (seq !== null ? threadHref(move.thread, pageOf(seq, settings.postsPerPage), seq) : `/t/${move.thread}`) : null;
  return (
    <section className="kb-composer kb-barred kb-box" aria-labelledby={head}>
      <h2 className="kb-barred-head" id={head}>{heading}</h2>
      <p>
        {who} put <strong>{character.name}</strong> in <strong>{group}</strong>{move ? ` on ${shortDate(move.createdAt)}` : ''}, and {group} can't post here.{' '}
        {bar.expiresAt ? <>It ends on <strong>{shortDate(bar.expiresAt)}</strong>, or sooner if {lowerFirst(who)} accepts a public apology.</> : <>It ends if {lowerFirst(who)} accepts a public apology.</>}
        {' '}You can still read everything here.
      </p>
      {/* "An" and "The", not "Your": the apology may be the character's last player's, and the words are the same whoever made it. A `returned` one is always the reader's own. */}
      {/* One region that is always here and whose words change, so a ruling that comes while the player is on the page is heard. */}
      <p role="status">{says.join(' ')}</p>
      {writing && (
        <SpinForm
          origin={bar.move} label={null} {...(hidden === undefined ? {} : { hidden })}
          apology={{ to: lowerFirst(who), closed: waiting || accepted || next !== null, onPosted: readAgain }}
          onClose={() => { setWriting(false); write.current?.focus(); }}
        />
      )}
      <div className="kb-barred-actions">
        {!waiting && !accepted && next === null && !writing && (
          <BoardButton glyph="edit" ref={write} type="button" size="small" onClick={() => setWriting(true)}>Write an apology</BoardButton>
        )}
        {href !== null && <BoardButton glyph="go" to={href} size="small">See the move</BoardButton>}
        {/* Appeal: for a punishment move only (a favor's bar is no punishment), once per move, with its price; the form opens on the move. */}
        {punishment && (appealing || (!appealed && !made)) && (
          <MoveAppeal
            onOpen={setAppealing}
            onUsed={() => { setMade(true); readAgain(); }}
            move={{ move: bar.move, character: character.id, name: character.name, group, board, began: move ? move.createdAt : null, until: bar.expiresAt, hearer: who }}
          />
        )}
      </div>
      {/* Focused, not a live region: the button that had focus is gone, and focus on the note reads it once (a status region as well would read it twice). */}
      {punishment && !appealing && (appealed || made) && <p ref={appealedNote} tabIndex={-1}>This move has been appealed. Each move gets one judged appeal.</p>}
    </section>
  );
}

/** When the next apology may be written: the latest opening among those that count (a returned one has none), or null when none holds. */
function nextWrittenAt(apologies: readonly Apology[]): number | null {
  const times = apologies.filter((a) => a.state !== 'returned' && a.nextAt !== null).map((a) => Date.parse(a.nextAt!));
  return times.length === 0 ? null : Math.max(...times);
}
