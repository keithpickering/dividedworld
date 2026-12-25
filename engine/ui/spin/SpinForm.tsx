/**
 * The small form under an Act that starts a thread from it: a title and an optional opening post,
 * sent as the HUD's character. Like the reply box it names that character, and a swap of the HUD's
 * character while something is written needs the button pressed again. On success the player goes
 * to the new thread, which opens on its ORIGIN box, with focus on it, and plays the instance's still stamp (thread/use-stamp.ts). A refusal is shown in the
 * server's words and the form keeps what was written. Cancel and Esc close it.
 *
 * A thread is not spun twice unwarned (data/once.ts). From the first press the words are kept on the device until they land or are
 * thrown away, and a press with no answer is kept: the form says that spinning again is safe, and the next press asks the server before
 * sending. A thread that landed with the words unchanged takes the player to it; one that landed with other words than are now written
 * leaves the form open, saying a press makes a second one, with nobody moved. Cancel (or Esc) with a press out or unanswered keeps the
 * words and the press, and otherwise throws them away. An apology is the same form, and where one was posted and the move takes no
 * other just now, its button is off.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { draftKey, useWhoPosts, type Draft } from '../composer/draft.ts';
import { onceLine } from '../composer/once-words.ts';
import '../composer/composer.css';
import { framingArgs } from '../composer/text.ts';
import { useKayfa } from '../context.tsx';
import { useWarmSoundsWhenInterfaceOn } from '../audio/sound.ts';
import { postLandings } from '../thread/post-landing.ts';
import type { Act, Id, Refusal, SpinPlaces, ThreadSummary } from '../data/api.ts';
import { useOnce, type Landing } from '../data/once.ts';
import { useAccountKey, useKeptDraft, useOpenedDraft } from '../data/once-draft.ts';
import { usePlayer } from '../player.tsx';
import { CharactersFailed } from '../characters/CharactersFailed.tsx';
import { NoneCanPost } from '../characters/NoneCanPost.tsx';
import { addressOf, useLocation, useNavigate } from '../router.tsx';
import { pageName } from '../title.ts';
import { expectOrigin, spunLoader } from './spun.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import './spin.css';
import { BoardButton } from '../button/BoardButton.tsx';

/**
 * The server's refusal of a spin whose pressed post is not under the card (spin_written, 0351_spin_at_post.sql; the fake words it the same). The same words
 * whichever check failed, so a refusal in them with `at` sent means the card is no longer on that post.
 */
export const CARD_NOT_ON_POST = 'that card is not on that post';
/** What a spin form says in its place: out of character, and what to press. */
const NO_LONGER_ON_POST = 'That card is no longer on that post. Spin thread again to spin from the card without the post.';

/** What was typed in a spin form: the title and the opening post, and the slug of the board the player picked (none until one is picked). */
export interface SpinDraft { readonly title: string; readonly body: string; readonly board?: string }

/**
 * A post's spin drafts, one per origin (the post itself, or a play on it): the form is keyed by its origin and remounts
 * when it moves from the post to a play, so what was typed is kept here and not in the form (#100). A post that is gone
 * takes them with it; closing the form with Cancel or Esc throws that origin's away. Words that were pressed are on the device instead.
 * All of them leave with their account.
 */
export function useSpinDrafts(): { readonly get: (origin: Id) => SpinDraft | undefined; readonly set: (origin: Id, draft: SpinDraft | null) => void } {
  const { key } = useAccountKey();
  const drafts = useRef(new Map<Id, SpinDraft>());
  const whose = useRef(key);
  if (whose.current !== key) { whose.current = key; drafts.current.clear(); }
  const get = useCallback((origin: Id) => drafts.current.get(origin), []);
  const set = useCallback((origin: Id, draft: SpinDraft | null) => { if (draft === null || (draft.title === '' && draft.body === '' && draft.board === undefined)) drafts.current.delete(origin); else drafts.current.set(origin, draft); }, []);
  return { get, set };
}

interface SpinProps {
  readonly origin: Id; readonly label: string | null; readonly onClose: () => void;
  /** The post this was pressed on (a card on a character's mark on its postbit): sent with the spin, which records it. Absent, the spin names no post. */
  readonly at?: Id;
  /**
   * Set, the form writes an apology: the origin is the move that bars the character, and sending goes through `apologize` (the spin of that move, with the bar the one
   * thing skipped) instead of `spin`. `to` names whom it is written to as the form says it ("the Boss", "a Mod"). `closed`: the move takes no apology just now
   * (one waits, one was accepted, or the next is not open yet). `onPosted`: one of these was found posted, so the box reads its move again.
   */
  readonly apology?: { readonly to: string; readonly closed?: boolean; readonly onPosted?: () => void };
  /** What was typed here before, and where to put each change (`useSpinDrafts`); a form with neither starts empty and keeps nothing. */
  readonly draft?: SpinDraft; readonly onDraft?: (draft: SpinDraft | null) => void;
  /** The form is mounted where the player cannot see it (a shut disclosure). */
  readonly hidden?: boolean;
}

/**
 * `label` names the origin as the form says it: "post 41" for a post, "Mrs. Hooligan's Whoops!" for a card play
 * (the plays-on-a-post design, section 3); null for an Act with no such name ("this Act"). The form starts afresh when the account it was writing for leaves.
 */
export function SpinForm(props: SpinProps) {
  const { key, account } = useAccountKey();
  return <SpinBody key={key} account={account} {...props} />;
}

function SpinBody({ origin, label: named, at, onClose, draft, onDraft, apology, hidden = false, account }: SpinProps & { readonly account: Id | null }) {
  const { api, settings, ui } = useKayfa();
  /* The stamp the new thread opens with, fetched with the form. */
  const still = ui.boardSounds?.land?.still;
  useWarmSoundsWhenInterfaceOn(still ? [still] : undefined);
  const { hudCharacter, characters, refresh, charactersFailed } = usePlayer();
  const navigate = useNavigate();
  const location = useLocation();
  const draftAt = account === null ? null : draftKey(account, `${apology ? 'apology' : 'spin'}:${origin}`);
  const opened = useOpenedDraft(draftAt);
  const [title, setTitleNow] = useState(opened ? opened.title ?? '' : draft?.title ?? '');
  const [body, setBodyNow] = useState(opened ? opened.text : draft?.body ?? '');
  const [picked, setPickedNow] = useState<string | undefined>(opened ? opened.board : draft?.board);
  /* Words that were pressed are on the device, so the page's own memory holds only those that are not. */
  const keep = (next: { title: string; body: string; board: string | undefined }) => { if (!kept.held()) onDraft?.(next.board === undefined ? { title: next.title, body: next.body } : { title: next.title, body: next.body, board: next.board }); };
  const setTitle = (t: string) => { setTitleNow(t); keep({ title: t, body, board: picked }); };
  const setBody = (b: string) => { setBodyNow(b); keep({ title, body: b, board: picked }); };
  const setPicked = (slug: string) => { setPickedNow(slug); keep({ title, body, board: slug }); };
  /* The boards the form offers for this character: read on mount and when the HUD's character changes (the bars are the character's). A read that lands after either changed is dropped. */
  const [places, setPlaces] = useState<{ readonly for: string; readonly state: 'loading' | 'failed' | 'ready'; readonly value?: SpinPlaces }>({ for: '', state: 'loading' });
  const [refusal, setRefusal] = useState<string | null>(null);
  /* The server refused the pressed post: the next spin is sent without it (the design's section 6), with what was typed kept. */
  const [noPost, setNoPost] = useState(false);
  useEffect(() => { setNoPost(false); }, [at]);
  const sentAt = noPost ? undefined : at;
  const first = useRef<HTMLInputElement>(null);
  const hud = hudCharacter?.id ?? null;
  const empty = title.trim() === '' && body.trim() === '';
  const who = useWhoPosts(hud, !empty, opened?.as ?? null);

  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    if (hud === null) return undefined;
    setPlaces({ for: hud, state: 'loading' });
    /* A read lands only if the form is still on the character it was made for; the render treats any other character's answer as not read. */
    const land = (next: { readonly state: 'failed' } | { readonly state: 'ready'; readonly value: SpinPlaces }) => setPlaces((prev) => (prev.for === hud ? { for: hud, ...next } : prev));
    api.spinPlaces(origin, hud).then((value) => land({ state: 'ready', value }), () => land({ state: 'failed' }));
    return undefined;
  }, [api, origin, hud]);

  const reading = !hudCharacter || places.for !== hudCharacter.id || places.state === 'loading';
  const unread = !reading && places.state === 'failed';
  const list = !reading && places.state === 'ready' ? places.value ?? null : null;
  const choosable = (b: SpinPlaces['boards'][number]) => apology !== undefined || !b.barred;
  const entry = (slug: string | null | undefined) => (list === null || !slug ? undefined : list.boards.find((b) => b.slug === slug));
  const chosen = entry(picked);
  const standing = entry(list?.default);
  /* The board the form would send: the player's pick if it can still be used, else today's board if it can, else none (the first, empty option). */
  const board = chosen && choosable(chosen) ? chosen.slug : standing && choosable(standing) ? standing.slug : '';
  const anyOpen = list !== null && list.boards.some(choosable);
  const untilWords = (until: string | null) => (until === null ? 'a time not yet set' : `${new Date(Math.ceil(Date.parse(until) / 60_000) * 60_000).toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  const note = list === null || board !== '' || !hudCharacter ? null
    : !anyOpen ? `${hudCharacter.name} is barred from posting on every board right now.`
      : standing && standing.barred ? `${hudCharacter.name} is barred from posting on ${standing.name} until ${untilWords(standing.until)}. Pick another board.` : null;
  const noteId = `spin-board-note-${origin}`;
  const label = apology ? 'Write an apology' : named === null ? 'Spin a thread' : `Spin a thread from ${named}`;
  const verb = apology ? 'Send apology' : 'Spin thread';
  const which = apology ? 'apology' as const : 'spin' as const;
  /* A refusal that names a field is worded with that field's label, as the form shows it; any other reads as the server said it. */
  const fieldWords = (field: string | undefined) => (field === 'title' ? 'The thread title ' : field === 'body' ? (apology ? 'Your apology ' : 'Your opening post ') : '');
  const cardGone = (why: Refusal) => !apology && sentAt !== undefined && why.error === CARD_NOT_ON_POST;
  const refusalWords = (why: Refusal) => (cardGone(why) ? NO_LONGER_ON_POST : `${fieldWords(why.field)}${why.error}`);
  const landed = ({ thread }: { readonly thread: ThreadSummary }, how: Landing) => {
    spunLoader(api).forget(origin);
    apology?.onPosted?.();
    if (how.left) { if (how.clear && !kept.held()) onDraft?.(null); return; }
    setRefusal(null);
    void refresh();
    if (!how.clear) return;
    kept.drop();
    onDraft?.(null);
    /* The thread is made: the player goes to it, and focus is on its ORIGIN when it opens. */
    expectOrigin(thread.id);
    postLandings.expect(thread.id, performance.now());
    /* The form is sent by its button alone, whose press has sounded the click. */
    navigate(`/t/${thread.id}`, { clicked: !how.quiet });
  };
  const once = useOnce<{ readonly thread: ThreadSummary; readonly act: Act }>({
    api, account, about: `${which}:${origin}`, whole: true, empty, onScreen: !hidden && !!hudCharacter,
    kept: opened !== null, second: opened?.second === true,
    said: JSON.stringify([hud, title, body, list !== null ? board : picked ?? '', sentAt ?? null]),
    /* Every board barred: a press sends nothing, and still asks after what was sent. */
    barred: list !== null && board === '',
    refused: (why) => { if (why === NO_LONGER_ON_POST) setNoPost(true); setRefusal(why); },
    word: refusalWords, landed,
  });
  const draftNow: Draft = { title, text: body, as: who.as, ...(picked === undefined ? {} : { board: picked }), ...(once.say === 'second' ? { second: true as const } : {}) };
  const kept = useKeptDraft(draftAt, opened, draftNow, !empty, (next) => {
    setTitleNow(next?.title ?? '');
    setBodyNow(next?.text ?? '');
    setPickedNow(next?.board);
    if (next) who.adopt(next.as);
    once.adopt(next?.second === true);
  });
  const blocked = once.busy || reading || (list !== null && board === '' && !once.older) || title.trim() === '' || (apology !== undefined && body.trim() === '')
    || [...body].length > settings.postMaxLength || (apology?.closed === true && once.say === 'second');
  const line = onceLine(which, once.say, !empty);

  if (!hudCharacter && charactersFailed) return <div className="kb-spin-form kb-box" role="group" aria-label={label}><CharactersFailed /></div>;
  if (!hudCharacter) {
    return (
      <div className="kb-spin-form kb-box" role="group" aria-label={label}>
        <p><NoneCanPost /></p>
      </div>
    );
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (blocked) return;
    if (who.changed) { who.confirm(); return; }
    const character = hudCharacter.id;
    setRefusal(null);
    /* The board sent is kept with the words, so the form opened again presses the same. */
    const sent = list !== null && board !== '' ? board : picked;
    if (sent !== picked) setPickedNow(sent);
    kept.keep({ ...draftNow, ...(sent === undefined ? {} : { board: sent }) });
    if (kept.held()) onDraft?.(null);
    const path = location.path;
    const way = { text: path.startsWith('/t/') ? 'Go to the thread' : path === '/log' ? 'Open My log' : `Go to ${pageName() ?? 'the page'}`, to: addressOf(location) };
    /* A failed read sends no board: the server opens the thread where spins open by default. */
    const sendBoard = list !== null ? board : undefined;
    const why = await once.press({ draft: draftAt, title, text: body, poll: null, ...(sent === undefined ? {} : { board: sent }), words: which, way }, () => (
      apology ? (sendBoard === undefined ? api.apologize(origin, character, title, body, ...framingArgs(body)) : api.apologize(origin, character, title, body, framingArgs(body)[0], sendBoard))
        : sendBoard !== undefined ? api.spin(origin, character, title, body, framingArgs(body)[0], sentAt, sendBoard)
          : sentAt === undefined ? api.spin(origin, character, title, body, ...framingArgs(body)) : api.spin(origin, character, title, body, framingArgs(body)[0], sentAt)));
    if (why === null) return;
    if (cardGone(why)) setNoPost(true);
    setRefusal(refusalWords(why));
  };
  /* Closing the form is throwing it away, unless a press is out or unanswered; moving to another origin's form is not a close (Post.tsx). */
  const dismiss = () => { if (!once.out()) { kept.drop(); onDraft?.(null); } onClose(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); dismiss(); } };
  const was = characters.find((c) => c.id === who.as)?.name ?? 'another character';

  return (
    <form className="kb-spin-form kb-box" aria-label={label} onSubmit={(e) => void submit(e)} onKeyDown={key} noValidate>
      {apology
        ? <p className="kb-small">Writing an apology to {apology.to} as <strong>{hudCharacter.name}</strong>. It is a public thread, and {apology.to} reads it.</p>
        : <p className="kb-small">Spinning a thread from {named === null ? 'this Act' : <b>{named}</b>} as <strong>{hudCharacter.name}</strong></p>}
      <div className="kb-spin-now-region" role="status">
        {who.changed && (
          <p className="kb-notice">
            <span>now posting as <strong>{hudCharacter.name}</strong></span>. This was started as {was}. Press the button to confirm, then {apology ? 'send' : 'spin'}, or switch back in the HUD.
          </p>
        )}
      </div>
      {unread
        ? <p className="kb-small">The boards could not be read. The thread will open where spins open by default.</p>
        : (
          <div className="kb-field">
            <label htmlFor={`spin-board-${origin}`}>Board</label>
            <select id={`spin-board-${origin}`} className="kb-input" value={list === null ? '' : board} disabled={list === null} aria-describedby={note ? noteId : undefined} onChange={(e) => setPicked(e.target.value)}>
              {list === null ? <option value="">Loading boards…</option> : (
                <>
                  {board === '' && <option value="">Pick a board</option>}
                  {list.boards.map((b) => (
                    <option key={b.slug} value={b.slug} disabled={!choosable(b)}>
                      {b.barred && apology === undefined ? `${b.name} (barred until ${untilWords(b.until)})` : b.name}
                    </option>
                  ))}
                </>
              )}
            </select>
            {note && <p id={noteId} className="kb-small kb-muted">{note}</p>}
          </div>
        )}
      <div className="kb-field">
        <label htmlFor={`spin-title-${origin}`}>Thread title</label>
        <input ref={first} id={`spin-title-${origin}`} className="kb-input kb-spin-title" value={title} maxLength={settings.titleMaxLength} autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="kb-field">
        <label htmlFor={`spin-body-${origin}`}>{apology ? 'Your apology' : 'Your opening post (optional)'}</label>
        <textarea id={`spin-body-${origin}`} className="kb-textarea" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        <span className="kb-small kb-muted kb-num">{[...body].length} of {settings.postMaxLength}</span>
      </div>
      <div className="kb-composer-once" role="status">{line !== null && <p className="kb-notice">{line}</p>}</div>
      {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
      <div className="kb-spin-actions">
        <BoardButton glyph="spin" type="submit" primary disabled={blocked}>
          {who.changed ? `Confirm posting as ${hudCharacter.name}` : verb}
        </BoardButton>
        <BoardButton glyph="cancel" type="button" onClick={dismiss}>Cancel</BoardButton>
      </div>
    </form>
  );
}
