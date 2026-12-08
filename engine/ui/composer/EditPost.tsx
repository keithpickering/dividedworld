/**
 * Editing a post in place: the same box as the reply (toolbar, count, preview), saved as the post's
 * own character, whoever is in the HUD. Every edit is a public Act with a public history; an edit
 * within the grace period is kept as a version but does not set "Last edited", and this form says
 * so. Cancel (or Esc) leaves the post as it was; a refusal is shown in the server's words and the
 * edit stays. An answer that never came back is looked for in the post's History before the edit is
 * offered again ("Save again anyway"), because an edit is an Act and a blind resend is a second one.
 */
import { useContext, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useKayfa } from '../context.tsx';
import type { Act, Id } from '../data/api.ts';
import { usePlayer } from '../player.tsx';
import { text as textOf } from '../thread/lines.tsx';
import { ThreadCtx } from '../thread/context.ts';
import { draftOfPoll, PollEditor, problemOf, samePoll } from '../polls/PollDraft.tsx';
import { usePoll } from '../polls/store.ts';
import type { PollDraft } from '../data/api.ts';
import { Editor } from './Editor.tsx';
import { RefusalLine, sentence, useRefusalNames } from '../glass/RefusalLine.tsx';
import { BoardButton } from '../button/BoardButton.tsx';

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

export function EditPost({ act, seq, onDone, onSaved, start }: {
  readonly act: Act; readonly seq: number; readonly onDone: () => void; readonly onSaved: (act: Act) => void;
  /** The words the editor starts from where the post's current ones are not the reader's to read from the Act: its author's own words, of a version hidden from everyone else. */
  readonly start?: string;
}) {
  const { api, settings } = useKayfa();
  const names = useRefusalNames();
  const { characters } = usePlayer();
  const was = start ?? textOf(act.currentPayload.body);
  const [text, setText] = useState(was);
  /* The post's poll, if it has one: with no ballot it opens filled and an edit may change or remove it; with one (or closed) it cannot change, and one plain line says so. */
  const view = usePoll(useContext(ThreadCtx)?.polls, act.id);
  const locked = view !== undefined && (view.poll.balloted || view.poll.voters > 0 || view.poll.closed || view.mine.length > 0 || view.poll.close !== null);
  const [first] = useState<PollDraft | null>(() => (view === undefined || locked ? null : draftOfPoll(view.poll, settings)));
  const [poll, setPollNow] = useState<PollDraft | null>(first);
  const [pollProblem, setPollProblem] = useState<string | null>(null);
  const setPoll = (next: PollDraft | null) => { setPollNow(next); setPollProblem(null); setRefusal(null); };
  const pollChanged = !locked && !samePoll(poll, first);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const name = characters.find((c) => c.id === act.character)?.name ?? 'this character';
  const over = [...text].length > settings.postMaxLength;

  /* The edit is in: the post as it stands now is shown. */
  const landed = async () => {
    const now = await api.act(act.id).catch(() => null);
    if (now) onSaved(now);
    onDone();
  };
  /* No answer came back: the latest version in the History says whether the edit went through. */
  const look = async (words: string | null, character: Id) => {
    let found = false;
    let looked = true;
    try {
      const versions = await api.history(act.id);
      const last = versions.at(-1);
      if (last !== undefined && last.kind === 'edit' && last.character === character) {
        /* A version hidden from everyone has no words in the History, so the author's own read of them says whether it is theirs (my_hidden_version, theirs alone). */
        found = typeof last.payload.body === 'string' ? last.payload.body === text : (await Promise.resolve(api.myHiddenVersion(act.id)).catch(() => null))?.words === text;
      }
    } catch { looked = false; }
    if (found) { await landed(); return; }
    setAgain(true);
    setRefusal(`${words === null ? 'No answer came back.' : sentence(words, names)} ${looked ? 'Your edit is not in the History yet.' : 'The History could not be checked for it.'} Press “Save again anyway” to save it again.`);
  };

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || over || text.trim() === '' || (text === was && !pollChanged) || act.character === null) return;
    const problem = pollChanged && poll ? problemOf(poll, settings) : null;
    if (problem !== null) { setPollProblem(problem); return; }
    const character = act.character;
    setBusy(true);
    setRefusal(null);
    try {
      let answer;
      try { answer = await api.edit(act.id, character, text, ...(pollChanged ? [poll ?? { removed: true as const }] : [])); } catch { await look(null, character); return; }
      if (answer.ok) { onSaved(answer.value); onDone(); }
      else if (answer.uncertain) await look(answer.error, character);
      else setRefusal(answer.error);
    } finally {
      setBusy(false);
    }
  };
  const change = (next: string) => {
    setText(next);
    if (again) { setAgain(false); setRefusal(null); }
  };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); } };
  const grace = plural(settings.editGrace.count, settings.editGrace.unit);

  return (
    <form className="kb-edit-post" aria-label={`Edit post ${seq}`} onSubmit={(e) => void save(e)} onKeyDown={key} noValidate>
      <p className="kb-small">Editing as <strong>{name}</strong></p>
      <Editor label="Your edit" value={text} onChange={change} max={settings.postMaxLength} submitVerb="saves" onSubmit={() => void save()} autoFocus>
        <BoardButton glyph="save" type="submit" primary disabled={busy || over || text.trim() === '' || (text === was && !pollChanged)}>{again ? 'Save again anyway' : 'Save'}</BoardButton>
        <BoardButton glyph="cancel" type="button" onClick={onDone}>Cancel</BoardButton>
      </Editor>
      {locked
        ? <p className="kb-small">{view.poll.closed || view.poll.close !== null ? "This poll is closed, so it can't change." : "This poll has ballots, so it can't change. You can still close it."}</p>
        : <PollEditor value={poll} onChange={setPoll} settings={settings} problem={pollProblem} />}
      <p className="kb-small kb-muted">Every version stays in History. An edit within {grace} of posting does not show “Last edited”.</p>
      {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
    </form>
  );
}
