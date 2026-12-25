/**
 * The new-thread form above a board's list, behind a "Start a thread" button that opens it in place
 * (a disclosure: closed it takes one line, and the draft survives closing): the title and the first
 * post, sent as the HUD's character. The character is never in the address; on success the player goes to the new thread,
 * which plays the instance's still stamp as it first shows (thread/use-stamp.ts).
 * A refusal is shown in the server's own words and the draft is kept. Like the reply box, words started as one character and pressed with
 * another in the HUD need the button pressed again.
 *
 * A thread is not started twice unwarned (data/once.ts). From the first press the words are kept on the device until they land, and a
 * press with no answer is kept: the form says that starting again is safe, and the next press asks the server before sending. A thread
 * that landed with the words unchanged takes the player to it, or, with the form closed, only clears them; one that landed with other
 * words than are now written leaves the form as it is, saying a press makes a second one. A banned mask with a press behind it keeps the
 * form, whose button only asks after that press.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { draftKey, marked, markOf, useWhoPosts, type Draft } from '../composer/draft.ts';
import { NowPosting, pressWords } from '../composer/NowPosting.tsx';
import { onceLine } from '../composer/once-words.ts';
import { framingArgs } from '../composer/text.ts';
import '../composer/composer.css';
import { useKayfa } from '../context.tsx';
import { useWarmSoundsWhenInterfaceOn } from '../audio/sound.ts';
import { postLandings } from '../thread/post-landing.ts';
import { usePlayer } from '../player.tsx';
import { CharactersFailed } from '../characters/CharactersFailed.tsx';
import { NoneCanPost } from '../characters/NoneCanPost.tsx';
import { BannedNote } from '../composer/BannedNote.tsx';
import { BarredNote, useBar } from '../composer/BarredNote.tsx';
import { useBannedUntil } from '../composer/ban.ts';
import { Editor } from '../composer/Editor.tsx';
import { PollEditor, problemOf } from '../polls/PollDraft.tsx';
import type { Act, Id, PollDraft, ThreadSummary } from '../data/api.ts';
import { useOnce, type Landing } from '../data/once.ts';
import { useAccountKey, useKeptDraft, useOpenedDraft } from '../data/once-draft.ts';
import { useNavigate } from '../router.tsx';
import { pageName } from '../title.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { BoardButton } from '../button/BoardButton.tsx';

interface NewThreadProps { readonly board: string; /** The board's id, which a bar names. */ readonly boardId: string }

/** The form, started afresh when the account it was writing for leaves. */
export function NewThread(props: NewThreadProps) {
  const { key, account } = useAccountKey();
  return <NewThreadBody key={key} account={account} {...props} />;
}

function NewThreadBody({ board, boardId, account }: NewThreadProps & { readonly account: Id | null }) {
  const { api, settings, ui } = useKayfa();
  const { hudCharacter, loaded, refresh, charactersFailed } = usePlayer();
  const navigate = useNavigate();
  const id = useId();
  const draftAt = account === null ? null : draftKey(account, `start:${boardId}`);
  const opened = useOpenedDraft(draftAt);
  const [title, setTitle] = useState(opened?.title ?? '');
  const [body, setBody] = useState(opened?.text ?? '');
  const [poll, setPoll] = useState<PollDraft | null>(opened?.poll ?? null);
  const [pollProblem, setPollProblem] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const openNow = useRef(open);
  openNow.current = open;
  /* Whether the press that is out was a button's. */
  const pressedNow = useRef(false);
  const titleBox = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  /* The same two notes the reply box says, so the two composers agree: a ban first, then a bar; either stands where the fields would be. */
  const bannedUntil = useBannedUntil(hudCharacter);
  const bar = useBar(hudCharacter, boardId);
  /* The stamp the new thread opens with, fetched while its form is open. */
  const still = ui.boardSounds?.land?.still;
  useWarmSoundsWhenInterfaceOn(open && still ? [still] : undefined);

  /* Opening puts the cursor in the title (or, with no character to post as, on the way to making one). */
  useEffect(() => {
    if (open) (titleBox.current ?? form.current?.querySelector<HTMLElement>('a'))?.focus();
  }, [open]);

  const empty = title === '' && body === '' && !poll;
  const banned = bannedUntil !== null;
  const hud = hudCharacter?.id ?? null;
  const who = useWhoPosts(hud, !empty, opened?.as ?? null);
  /* A banned mask posts nothing here, so there is nothing to confirm: its press only asks after an older one. */
  const swapped = who.changed && !banned;
  const landed = ({ thread }: { readonly thread: ThreadSummary }, how: Landing) => {
    if (how.left) return;
    setRefusal(null);
    void refresh();
    if (!how.clear) return;
    kept.drop();
    setTitle('');
    setBody('');
    setPoll(null);
    /* A form that was closed only lets its words go. */
    if (!openNow.current) return;
    postLandings.expect(thread.id, performance.now());
    navigate(`/t/${thread.id}`, { clicked: !how.quiet && pressedNow.current });
  };
  const once = useOnce<{ readonly thread: ThreadSummary; readonly act: Act }>({
    api, account, about: `start:${boardId}`, whole: true, empty, barred: banned, kept: opened !== null, mark: markOf(opened),
    said: JSON.stringify([hud, title, body, poll]),
    /* A bar's box stands where the fields would be, and so does a ban's note where nothing is behind the form. */
    onScreen: open && hud !== null && (bar === null || banned),
    refused: setRefusal, landed, holds: () => kept.mine(),
  });
  const draftNow: Draft = { title, text: body, as: who.as, ...(poll ? { poll } : {}), ...marked(once.mark) };
  const kept = useKeptDraft(draftAt, opened, draftNow, !empty, (next) => {
    setTitle(next?.title ?? '');
    setBody(next?.text ?? '');
    setPoll(next?.poll ?? null);
    if (next) who.adopt(next.as);
    once.adopt(markOf(next));
  });

  if (!loaded) return null;

  const over = [...body].length > settings.postMaxLength;
  const blocked = once.busy || over || (banned && !once.older);
  const line = onceLine('start', once.say, !empty);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    /* A submit event is a press of Start thread (Enter in the title presses it too); Ctrl or Command with Enter calls with none. */
    const pressed = e !== undefined;
    if (!hudCharacter || blocked) return;
    if (swapped) { who.confirm(); return; }
    const problem = poll ? problemOf(poll, settings) : null;
    if (problem !== null) { setPollProblem(problem); return; }
    const character = hudCharacter.id;
    pressedNow.current = pressed;
    setRefusal(null);
    kept.keep(draftNow);
    const note = { draft: kept.at(), title, text: body, poll, words: 'start' as const, way: { text: `Go to ${pageName() ?? board}`, to: `/b/${board}` } };
    const why = await once.press(note, () => (poll
      ? api.startThread(board, character, title, body, framingArgs(body)[0] ?? [], poll)
      : api.startThread(board, character, title, body, ...framingArgs(body))));
    if (why !== null) setRefusal(why.error);
  };

  const toggle = (
    <BoardButton glyph="start" type="button" accent="create" className="kb-new-thread-toggle" aria-expanded={open} aria-controls={`${id}-form`} onClick={() => setOpen(!open)}>
      Start a thread
    </BoardButton>
  );
  /*
   * A ban or a bar stands where the fields would be, though a banned mask with words behind a press keeps them under its note, and may press to ask after it. It is not a form:
   * the barred box holds a form of its own, the apology, and a form may not hold one.
   */
  if (hudCharacter && (bannedUntil !== null ? !once.older && !kept.held() : bar !== null)) {
    return (
      <div className="kb-new-thread-wrap">
        {toggle}
        <section id={`${id}-form`} hidden={!open} className="kb-box kb-form kb-new-thread" aria-labelledby={`${id}-head`}>
          <h2 className="kb-box-head" id={`${id}-head`}>Start a thread</h2>
          {bannedUntil !== null ? <BannedNote character={hudCharacter} until={bannedUntil} /> : <BarredNote key={bar!.move} character={hudCharacter} bar={bar!} hidden={!open} />}
        </section>
      </div>
    );
  }
  return (
    <div className="kb-new-thread-wrap">
      {toggle}
      <form id={`${id}-form`} ref={form} hidden={!open} className="kb-box kb-form kb-new-thread" aria-labelledby={`${id}-head`} onSubmit={(e) => void submit(e)} noValidate>
        <h2 className="kb-box-head" id={`${id}-head`}>Start a thread</h2>
        {!hudCharacter && charactersFailed ? (
          <CharactersFailed className="kb-new-thread-none" />
        ) : !hudCharacter ? (
          <p className="kb-new-thread-none">
            <NoneCanPost />
          </p>
        ) : (
          <>
            <p className="kb-new-thread-as kb-small">Posting as <strong>{hudCharacter.name}</strong></p>
            {bannedUntil !== null && <BannedNote character={hudCharacter} until={bannedUntil} />}
            <div className="kb-composer-now-region" role="status"><NowPosting name={hudCharacter.name} who={{ as: who.as, changed: swapped }} then="start" /></div>
            <div className="kb-field">
              <label htmlFor={`${id}-title`}>Title</label>
              <input ref={titleBox} id={`${id}-title`} className="kb-input kb-new-thread-title" value={title} maxLength={settings.titleMaxLength} autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="kb-field">
              <label htmlFor={`${id}-body`}>First post</label>
              <Editor id={`${id}-body`} label="First post" value={body} onChange={setBody} max={settings.postMaxLength} onSubmit={() => void submit()} submitVerb="starts it">
                <BoardButton glyph="send" type="submit" primary disabled={blocked}>{pressWords(swapped, hudCharacter.name, 'Start thread')}</BoardButton>
              </Editor>
            </div>
            <PollEditor value={poll} onChange={(next) => { setPoll(next); setPollProblem(null); }} settings={settings} problem={pollProblem} />
            <div className="kb-composer-once" role="status">{line !== null && <p className="kb-notice">{line}</p>}</div>
            {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
          </>
        )}
      </form>
    </div>
  );
}
