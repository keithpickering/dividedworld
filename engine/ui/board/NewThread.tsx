/**
 * The new-thread form above a board's list, behind a "Start a thread" button that opens it in place
 * (a disclosure: closed it takes one line, and the draft survives closing): the title and the first
 * post, sent as the HUD's character. The character is never in the address; on success the player goes to the new thread,
 * which plays the instance's still stamp as it first shows (thread/use-stamp.ts).
 * A refusal is shown in the server's own words and the draft is kept.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { framingArgs } from '../composer/text.ts';
import { useKayfa } from '../context.tsx';
import { useWarmSoundsWhenInterfaceOn } from '../audio/sound.ts';
import { postLandings } from '../thread/post-landing.ts';
import { usePlayer } from '../player.tsx';
import { CharactersFailed } from '../characters/CharactersFailed.tsx';
import { BannedNote } from '../composer/BannedNote.tsx';
import { BarredNote, useBar } from '../composer/BarredNote.tsx';
import { useBannedUntil } from '../composer/ban.ts';
import { Editor } from '../composer/Editor.tsx';
import { PollEditor, problemOf } from '../polls/PollDraft.tsx';
import type { PollDraft } from '../data/api.ts';
import { Link, useNavigate } from '../router.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { BoardButton } from '../button/BoardButton.tsx';

export function NewThread({ board, boardId }: { readonly board: string; /** The board's id, which a bar names. */ readonly boardId: string }) {
  const { api, settings, ui } = useKayfa();
  const { hudCharacter, loaded, refresh, charactersFailed } = usePlayer();
  const navigate = useNavigate();
  const id = useId();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [poll, setPoll] = useState<PollDraft | null>(null);
  const [pollProblem, setPollProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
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

  if (!loaded) return null;

  const over = [...body].length > settings.postMaxLength;
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    /* A submit event is a press of Start thread (Enter in the title presses it too); Ctrl or Command with Enter calls with none. */
    const pressed = e !== undefined;
    if (!hudCharacter || busy || over) return;
    const problem = poll ? problemOf(poll, settings) : null;
    if (problem !== null) { setPollProblem(problem); return; }
    setBusy(true);
    setRefusal(null);
    try {
      const answer = poll ? await api.startThread(board, hudCharacter.id, title, body, framingArgs(body)[0] ?? [], poll) : await api.startThread(board, hudCharacter.id, title, body, ...framingArgs(body));
      if (!answer.ok) { setRefusal(answer.error); return; }
      void refresh();
      postLandings.expect(answer.value.thread.id, performance.now());
      navigate(`/t/${answer.value.thread.id}`, { clicked: pressed });
    } catch {
      setRefusal('The thread could not be started. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (
    <BoardButton glyph="start" type="button" accent="create" className="kb-new-thread-toggle" aria-expanded={open} aria-controls={`${id}-form`} onClick={() => setOpen(!open)}>
      Start a thread
    </BoardButton>
  );
  /* A ban or a bar stands where the fields would be. It is not a form: the barred box holds a form of its own, the apology, and a form may not hold one. */
  if (hudCharacter && (bannedUntil !== null || bar !== null)) {
    return (
      <div className="kb-new-thread-wrap">
        {toggle}
        <section id={`${id}-form`} hidden={!open} className="kb-box kb-form kb-new-thread" aria-labelledby={`${id}-head`}>
          <h2 className="kb-box-head" id={`${id}-head`}>Start a thread</h2>
          {bannedUntil !== null ? <BannedNote character={hudCharacter} until={bannedUntil} /> : <BarredNote key={bar!.move} character={hudCharacter} bar={bar!} />}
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
            None of your characters can post yet. <Link to="/characters/new">Make a character</Link>; a character waiting to debut can post after the debut.
          </p>
        ) : (
          <>
            <p className="kb-new-thread-as kb-small">Posting as <strong>{hudCharacter.name}</strong></p>
            <div className="kb-field">
              <label htmlFor={`${id}-title`}>Title</label>
              <input ref={titleBox} id={`${id}-title`} className="kb-input kb-new-thread-title" value={title} maxLength={settings.titleMaxLength} autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="kb-field">
              <label htmlFor={`${id}-body`}>First post</label>
              <Editor id={`${id}-body`} label="First post" value={body} onChange={setBody} max={settings.postMaxLength} onSubmit={() => void submit()} submitVerb="starts it">
                <BoardButton glyph="send" type="submit" primary disabled={busy || over}>Start thread</BoardButton>
              </Editor>
            </div>
            <PollEditor value={poll} onChange={(next) => { setPoll(next); setPollProblem(null); }} settings={settings} problem={pollProblem} />
            {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
          </>
        )}
      </form>
    </div>
  );
}
