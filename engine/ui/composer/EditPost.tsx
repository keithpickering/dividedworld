/**
 * Editing a post in place: the same box as the reply (toolbar, count, preview), saved as the post's
 * own character, whoever is in the HUD. Every edit is a public Act with a public history; an edit
 * within the grace period is kept as a version but does not set "Last edited", and this form says
 * so. A refusal is shown in the server's words and the edit stays.
 *
 * An edit is not saved twice unwarned (data/once.ts). From the first Save the words are kept on the device until they land or are
 * thrown away, and a press with no answer is kept: the form says that saving again is safe, and the next Save asks the server before
 * sending. An edit that landed with the words unchanged closes the form, without taking the focus where nobody pressed; one that landed
 * with other words than are now written leaves it open and says a Save makes a second one. Cancel (or Esc) leaves the post as it was:
 * with a press out or unanswered it keeps the words and the press, and otherwise throws them away.
 */
import { useContext, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useKayfa } from '../context.tsx';
import type { Act, Id, PollDraft } from '../data/api.ts';
import { useOnce, type Landing } from '../data/once.ts';
import { useAccountKey, useKeptDraft, useOpenedDraft } from '../data/once-draft.ts';
import { usePlayer } from '../player.tsx';
import { text as textOf } from '../thread/lines.tsx';
import { ThreadCtx } from '../thread/context.ts';
import { pageOf, threadHref } from '../thread/pages.ts';
import { draftOfPoll, PollEditor, problemOf, samePoll } from '../polls/PollDraft.tsx';
import { usePoll } from '../polls/store.ts';
import { draftKey, marked, markOf, type Draft } from './draft.ts';
import { Editor } from './Editor.tsx';
import { onceLine } from './once-words.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import './composer.css';
import { BoardButton } from '../button/BoardButton.tsx';

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

interface EditProps {
  readonly act: Act; readonly seq: number;
  /** The form closes. `stay`: nobody pressed for it just now and the focus is elsewhere, so it is left there. */
  readonly onDone: (stay?: boolean) => void;
  readonly onSaved: (act: Act) => void;
  /** The words the editor starts from where the post's current ones are not the reader's to read from the Act: its author's own words, of a version hidden from everyone else. */
  readonly start?: string;
}

/** The form, started afresh when the account it was writing for leaves. */
export function EditPost(props: EditProps) {
  const { key, account } = useAccountKey();
  return <EditBody key={key} account={account} {...props} />;
}

function EditBody({ act, seq, onDone, onSaved, start, account }: EditProps & { readonly account: Id | null }) {
  const { api, settings } = useKayfa();
  const { characters } = usePlayer();
  const was = start ?? textOf(act.currentPayload.body);
  const key = account === null ? null : draftKey(account, `edit:${act.id}`);
  /* The post's poll, if it has one: with no ballot it opens filled and an edit may change or remove it; with one (or closed) it cannot change, and one plain line says so. */
  const view = usePoll(useContext(ThreadCtx)?.polls, act.id);
  const locked = view !== undefined && (view.poll.balloted || view.poll.voters > 0 || view.poll.closed || view.mine.length > 0 || view.poll.close !== null);
  const [first] = useState<PollDraft | null>(() => (view === undefined || locked ? null : draftOfPoll(view.poll, settings)));
  const opened = useOpenedDraft(key);
  const [text, setText] = useState(opened?.text ?? was);
  const [poll, setPollNow] = useState<PollDraft | null>(() => (locked ? null : opened?.removed ? null : opened?.poll ?? first));
  const [pollProblem, setPollProblem] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const setPoll = (next: PollDraft | null) => { setPollNow(next); setPollProblem(null); setRefusal(null); };
  const pollChanged = !locked && !samePoll(poll, first);
  const form = useRef<HTMLFormElement>(null);
  const name = characters.find((c) => c.id === act.character)?.name ?? 'this character';
  const over = [...text].length > settings.postMaxLength;
  /* Nothing here differs from the post. */
  const same = text === was && !pollChanged;

  /* The post as it stands, for what to show: an edit found by asking may be older than what it says now. */
  const showSaved = async (saved: Act, found: boolean) => {
    if (!found) { onSaved(saved); return; }
    const now = await api.act(act.id).catch(() => null);
    if (now) onSaved(now);
  };
  const landed = (saved: Act, how: Landing) => {
    const stay = how.quiet && !form.current?.contains(document.activeElement);
    void showSaved(saved, how.found);
    if (how.left) return;
    setRefusal(null);
    if (!how.clear) return;
    kept.drop();
    onDone(stay);
  };
  const once = useOnce<Act>({
    api, account, about: `edit:${act.id}`, whole: true, empty: same, mark: markOf(opened),
    /* A draft that says what the post says is no edit that failed to go through. */
    kept: opened !== null && (opened.text !== was || opened.poll !== undefined || opened.removed === true),
    said: JSON.stringify([act.character, text, !pollChanged ? null : poll ?? 'removed']),
    refused: setRefusal, landed, holds: () => kept.mine(),
    unneeded: same ? () => { kept.drop(); onDone(); } : undefined,
  });
  /* A landing with other words marks the draft, so a reload still says it. */
  const draftNow: Draft = {
    text, as: act.character, ...(!pollChanged ? {} : poll ? { poll } : { removed: true as const }), ...marked(once.mark),
  };
  const kept = useKeptDraft(key, opened, draftNow, !same, (draft) => {
    setText(draft?.text ?? was);
    setPollNow(locked ? null : draft?.removed ? null : draft?.poll ?? first);
    once.adopt(markOf(draft));
  });

  const blocked = once.busy || over || text.trim() === '' || (same && !once.older);
  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (blocked || act.character === null) return;
    const problem = pollChanged && poll ? problemOf(poll, settings) : null;
    if (problem !== null) { setPollProblem(problem); return; }
    const character = act.character;
    setRefusal(null);
    if (!same) kept.keep(draftNow);
    const note = {
      draft: kept.at(), text, poll: pollChanged ? poll : null, ...(pollChanged && !poll ? { removed: true as const } : {}),
      words: 'edit' as const, way: { text: 'Go to the post', to: threadHref(act.thread, pageOf(seq, settings.postsPerPage), seq) },
    };
    const why = await once.press(note, () => api.edit(act.id, character, text, ...(pollChanged ? [poll ?? { removed: true as const }] : [])));
    if (why !== null) setRefusal(why.error);
  };
  const dismiss = () => { if (!once.out()) kept.drop(); onDone(); };
  const keyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); dismiss(); } };
  const grace = plural(settings.editGrace.count, settings.editGrace.unit);
  /* The post's own words are no edit kept, unless they were pressed here: an edit that landed unheard is on the post and still in the box. */
  const line = onceLine('edit', once.say, text.trim() !== '' && (!same || kept.held()));

  return (
    <form ref={form} className="kb-edit-post" aria-label={`Edit post ${seq}`} onSubmit={(e) => void save(e)} onKeyDown={keyDown} noValidate>
      <p className="kb-small">Editing as <strong>{name}</strong></p>
      <Editor label="Your edit" value={text} onChange={setText} max={settings.postMaxLength} submitVerb="saves" onSubmit={() => void save()} autoFocus>
        <BoardButton glyph="save" type="submit" primary disabled={blocked}>Save</BoardButton>
        <BoardButton glyph="cancel" type="button" onClick={dismiss}>Cancel</BoardButton>
      </Editor>
      {locked
        ? <p className="kb-small">{view.poll.closed || view.poll.close !== null ? "This poll is closed, so it can't change." : "This poll has ballots, so it can't change. You can still close it."}</p>
        : <PollEditor value={poll} onChange={setPoll} settings={settings} problem={pollProblem} />}
      <p className="kb-small kb-muted">Every version stays in History. An edit within {grace} of posting does not show “Last edited”.</p>
      <div className="kb-composer-once" role="status">{line !== null && <p className="kb-notice">{line}</p>}</div>
      {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
    </form>
  );
}
