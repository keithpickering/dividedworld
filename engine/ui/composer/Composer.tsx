/**
 * The quick reply at the foot of a thread: a toolbar, the box, a preview in place, and a Send that
 * posts as the HUD's character. It names that character in bold. If the HUD's character changes
 * while something is written it says "now posting as ..." and the next Send press only confirms
 * (its way out: press again, or swap back in the HUD), because posting as the wrong mask is the one
 * mistake that unmasks a player. The draft is kept on the device per account and thread (and
 * followed between tabs), and is cleared when the reply is posted, unless more was typed while the
 * send was on its way. A refusal is shown in the server's words and the draft stays.
 *
 * An answer that never came back may mean the reply went through, and Acts are append-only, so a
 * blind second press would post it twice. The box first looks at the thread's tail for this
 * character's reply with these words: if it is there the draft is cleared and the post shown; if
 * not, the draft stays and the next press says "Send again anyway".
 *
 * On The System's board there is no reply box; a plain note says replies there are spins. A mask barred from the thread's board (a group move, `bars_now`) has the barred box in its place
 * (BarredNote.tsx), with the way out; the box is per acting character, so swapping masks swaps it away.
 */
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from 'react';
import { parse } from '../../bbcode/parse.ts';
import { useKayfa } from '../context.tsx';
import type { Act, Id } from '../data/api.ts';
import { usePlayer } from '../player.tsx';
import { CharactersFailed } from '../characters/CharactersFailed.tsx';
import { Link } from '../router.tsx';
import { landBox } from '../shine/landing.ts';
import { text as textOf } from '../thread/lines.tsx';
import { BannedNote } from './BannedNote.tsx';
import { BarredNote, useBar } from './BarredNote.tsx';
import { useBannedUntil } from './ban.ts';
import { LockedOutNote } from './LockedOutNote.tsx';
import { useLockedOutUntil } from './lockout.ts';
import { draftKey, readDraft, useWhoPosts, writeDraft } from './draft.ts';
import { PollEditor, problemOf, samePoll } from '../polls/PollDraft.tsx';
import type { PollDraft } from '../data/api.ts';
import { Editor, type EditorHandle } from './Editor.tsx';
import { framingArgs, quoteText } from './text.ts';
import { RefusalLine, sentence, useRefusalNames } from '../glass/RefusalLine.tsx';
import { BoardButton } from '../button/BoardButton.tsx';

export interface ComposerHandle {
  /** Append a quote of an Act to the draft and move focus to the box. `selected`: `body` is a stretch of the post's shown words, kept as typed. */
  quote(act: Id, body: string, selected?: boolean): void;
}

export interface ComposerProps {
  readonly thread: Id;
  /** The board the thread is on, so a mask barred from it is told so where the box would be. */
  readonly board: Id;
  /** The last post shown, for the toolbar's Quote. */
  readonly latest: { readonly id: Id; readonly body: string } | null;
  /** The thread's last known seq now: where to look for a reply whose answer was lost. */
  readonly since: () => number;
  /** `pressed`: a button sent it (not Ctrl or Command with Enter), so that press has sounded the click for any move the reply asks for. */
  readonly onPosted: (act: Act, pressed: boolean) => void;
  readonly ref?: Ref<ComposerHandle>;
}

/** How far past the last known seq a lost reply is looked for. */
const LOOK_AHEAD = 200;

/** The Act a draft quotes, if it quotes one: the first quote at the top of the draft. */
const firstQuote = (draft: string): Id | null => parse(draft).find((n) => n.type === 'quote')?.act ?? null;

/** The box, keyed to the account and the thread it writes under: a change of either starts a fresh one. */
export function Composer(props: ComposerProps) {
  const { session, loaded } = usePlayer();
  if (!loaded) return null;
  if (!session.account) {
    return <p className="kb-composer-note kb-notice">Your account is not open yet, so there is no one to reply as. Opening it takes an invite.</p>;
  }
  return <ComposerBody key={`${session.account}:${props.thread}`} {...props} account={session.account} />;
}

function ComposerBody({ thread, board, latest, since, onPosted, ref, account }: ComposerProps & { readonly account: Id }) {
  const { api, settings } = useKayfa();
  const names = useRefusalNames();
  const { hudCharacter, characters, refresh, charactersFailed } = usePlayer();
  const key = draftKey(account, thread);
  /* The kept draft, read before the first frame so the box is drawn with the page, with the character it was being written as. */
  const [kept] = useState(() => readDraft(key));
  const [text, setText] = useState(kept?.text ?? '');
  /* The poll being written with the reply, and the problem the last Send found in it. */
  const [poll, setPollNow] = useState<PollDraft | null>(kept?.poll ?? null);
  const [pollProblem, setPollProblem] = useState<string | null>(null);
  const setPoll = (next: PollDraft | null) => { setPollNow(next); setPollProblem(null); };
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  /* The last send got no answer and the thread does not hold it: the next press sends anyway. */
  const [again, setAgain] = useState(false);
  /* The last quote took the draft over the longest post. */
  const [quoted, setQuoted] = useState(false);
  const editor = useRef<EditorHandle>(null);
  /* The Reply box catches glitter that falls on it (engine/ui/shine/landing.ts `landBox`): it paints its own ground, so it is no part
     of the page's, and a flake over it would fall on through (docs/plans/2026-11-21-glitter-hands-plan.md). */
  const landing = useCallback((form: HTMLFormElement | null) => (form ? landBox(form) : undefined), []);
  const hud = hudCharacter?.id ?? null;
  const who = useWhoPosts(hud, text.trim() !== '', kept?.as ?? null);
  const bannedUntil = useBannedUntil(hudCharacter);
  /* A lockout holds this thread alone; a ban's note says its own first where both hold. */
  const lockedUntil = useLockedOutUntil(hudCharacter, thread);
  const lockedOut = lockedUntil !== null;
  const bar = useBar(hudCharacter, board);

  const { adopt } = who;
  const as = who.as;
  useEffect(() => { writeDraft(key, { text, as, ...(poll ? { poll } : {}) }); }, [key, text, as, poll]);

  /* The same draft in another tab: what it keeps or clears here is kept or cleared. */
  useEffect(() => {
    const heard = (e: StorageEvent) => {
      if (e.key !== key) return;
      const kept = readDraft(key);
      setText(kept?.text ?? '');
      setPollNow(kept?.poll ?? null);
      if (kept) adopt(kept.as);
      setAgain(false);
    };
    window.addEventListener('storage', heard);
    return () => window.removeEventListener('storage', heard);
  }, [key, adopt]);

  const max = settings.postMaxLength;
  const textRef = useRef(text);
  textRef.current = text;
  const quote = useCallback((act: Id, body: string, selected = false) => {
    const was = textRef.current;
    const next = quoteText(was, act, body, selected);
    if ([...was].length <= max && [...next].length > max) setQuoted(true);
    editor.current?.set(next);
  }, [max]);
  useImperativeHandle(ref, () => ({ quote }), [quote]);

  const over = [...text].length > max;
  useEffect(() => { if (!over) setQuoted(false); }, [over]);

  if (!hudCharacter && charactersFailed) return <CharactersFailed className="kb-composer-note kb-notice" />;
  if (!hudCharacter) {
    return (
      <p className="kb-composer-note kb-notice">
        None of your characters can post yet. <Link to="/characters/new">Make a character</Link>; a character waiting to debut can post after the debut.
      </p>
    );
  }
  /* A mask barred from this board holds this box in place of the reply box, unless it is banned too: the ban's note says so first, and no apology is offered while it holds. */
  if (bar !== null && bannedUntil === null) return <BarredNote key={bar.move} character={hudCharacter} bar={bar} />;
  const nameOf = (id: Id | null) => characters.find((c) => c.id === id)?.name ?? 'another character';
  const blank = text.trim() === '';

  const change = (next: string) => {
    setText(next);
    if (again) { setAgain(false); setRefusal(null); }
  };
  /* The reply is in the thread: what was sent leaves the box, and what was typed since stays. */
  const landed = (act: Act, sent: string, sentPoll: PollDraft | null, pressed: boolean) => {
    setText((now) => (now === sent ? '' : now));
    /* A poll changed while the send was on its way stays, as the words do. */
    setPollNow((now) => (samePoll(now, sentPoll) ? null : now));
    setAgain(false);
    setRefusal(null);
    void refresh();
    onPosted(act, pressed);
  };
  /* No answer came back: look for the reply before offering to send it again. */
  const look = async (words: string | null, from: number, sent: string, character: Id, sentPoll: PollDraft | null, pressed: boolean) => {
    let found: Act | undefined;
    let looked = true;
    try {
      const acts = await api.acts(thread, from + 1, from + LOOK_AHEAD);
      found = acts.find((a) => a.kind === 'post' && a.character === character && textOf(a.payload.body) === sent);
    } catch { looked = false; }
    if (found) { landed(found, sent, sentPoll, pressed); return; }
    setAgain(true);
    setRefusal(`${words === null ? 'No answer came back.' : sentence(words, names)} ${looked ? 'Your reply is not in the thread yet.' : 'The thread could not be checked for it.'} Press “Send again anyway” to post it again.`);
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    /* A submit event is a press of Send; Ctrl or Command with Enter calls with none. */
    const pressed = e !== undefined;
    if (busy || blank || over || bannedUntil !== null || lockedOut) return;
    if (who.changed) { who.confirm(); return; }
    const problem = poll ? problemOf(poll, settings) : null;
    if (problem !== null) { setPollProblem(problem); return; }
    const sent = text;
    const sentPoll = poll;
    const character = hudCharacter.id;
    const from = since();
    setBusy(true);
    setRefusal(null);
    try {
      let answer;
      try { answer = poll ? await api.post(thread, character, sent, firstQuote(sent), framingArgs(sent)[0] ?? [], poll) : await api.post(thread, character, sent, firstQuote(sent), ...framingArgs(sent)); } catch { await look(null, from, sent, character, sentPoll, pressed); return; }
      if (answer.ok) landed(answer.value, sent, sentPoll, pressed);
      else if (answer.uncertain) await look(answer.error, from, sent, character, sentPoll, pressed);
      else setRefusal(answer.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={landing} className="kb-composer kb-box kb-form" aria-labelledby={`composer-head-${thread}`} onSubmit={(e) => void submit(e)} noValidate>
      <h2 className="kb-box-head" id={`composer-head-${thread}`}>Reply</h2>
      <p className="kb-composer-as kb-small" id={`composer-as-${thread}`}>Posting as <strong>{hudCharacter.name}</strong></p>
      {bannedUntil !== null && <BannedNote character={hudCharacter} until={bannedUntil} />}
      {bannedUntil === null && lockedUntil !== null && <LockedOutNote character={hudCharacter} until={lockedUntil} />}
      <div className="kb-composer-now-region" role="status">
        {who.changed && (
          <p className="kb-notice kb-composer-now">
            <span>now posting as <strong>{hudCharacter.name}</strong></span>. This draft was started as {nameOf(who.as)}. Press the button to confirm, then Send, or switch back in the HUD.
          </p>
        )}
      </div>
      <Editor
        ref={editor}
        label="Your reply"
        describedBy={`composer-as-${thread}`}
        value={text}
        onChange={change}
        max={max}
        note={quoted && over ? 'The quote made this reply too long to send. Trim it to fit.' : null}
        onQuote={latest ? () => quote(latest.id, latest.body) : undefined}
        onSubmit={() => void submit()}
      >
        <BoardButton glyph="send" type="submit" primary disabled={busy || blank || over || bannedUntil !== null || lockedOut}>
          {who.changed ? `Confirm posting as ${hudCharacter.name}` : again ? 'Send again anyway' : 'Send'}
        </BoardButton>
      </Editor>
      <PollEditor value={poll} onChange={setPoll} settings={settings} problem={pollProblem} />
      {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
    </form>
  );
}

/** What stands where the reply box would be on The System's board. */
export function SystemBoardNote() {
  return <p className="kb-composer-note kb-notice">Replies here are spins. Use “Spin thread” on any post to start a thread of your own from it.</p>;
}
