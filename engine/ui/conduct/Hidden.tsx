/**
 * The hidden note (the conduct plan, Task 6; the boards in docs/research/2026-11-02-conduct/): one calm strip in place of a hidden version's words, the account notice's plain
 * look and never a mark. The same node stands in a post, in a History row and inside a quote's frame, so a reader meets one sentence wherever the words would have been. It is
 * the glass speaking plainly and out of character ("The fiction may lie; the log never does"): what happened, and where the code is.
 *
 * The author of a version that is hidden until they edit it also sees their own words under it, in a muted panel only they see ("No other player sees this"), with Edit; a version an
 * admin hid outright shows its author the note alone, and an edit that waits for an admin after a second hide says so. The words come from `my_hidden_version`, which answers
 * only the post's own player (supabase/migrations/0238_conduct_admin.sql); a reader who does not play the post's mask never asks, so no one else's read depends on it.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import type { Id, MyHiddenVersion } from '../data/api.ts';
import { GlassButton } from '../glass/Button.tsx';
import { Link } from '../router.tsx';
import { LateNote } from '../jobs/LateNote.tsx';
import { engineFlags } from '../../flags.ts';
import { WHERE } from '../where.ts';
import './report.css';

/** The code of conduct's page, where the note's link goes. */
const CODE = '/conduct';

/** The strip. It is a note (a landmark a reader of a screen can find), and it carries no words of the hidden version. */
export function HiddenNote() {
  return (
    <p className="kb-glass kb-hidden-note" role="note">
      <span>Hidden by an admin: it broke the code of conduct.</span>{' '}
      <Link to={CODE}>Read the code</Link>
    </p>
  );
}

/**
 * The note for a post whose words are withheld for a moment: it quotes a post an admin hid, and the job that empties that quote (the conceal job, a minute or so) has not written the
 * post's layer yet. The glass speaking plainly: nothing is wrong with the post, and the note ends by itself when the layer exists. It never carries the hidden words, and it is not the
 * hidden note, since no admin hid this post.
 */
export function ConcealingNote() {
  return <p className="kb-glass kb-hidden-note" role="note">Part of this post quotes a post an admin hid. It will show again within a few minutes.</p>;
}

/** The late sentence under a post's own concealing note, once the conceal job has stopped. Drawn once per post, where the post shows its state; a History row carries the promise alone. */
export function ConcealingLate() {
  return <LateNote job="kayfabb-conceal" lead={({ ran }) => `This is taking longer than it should: the job that hides it ${ran}.`} />;
}

/**
 * What the post's own player may read of it while it is hidden (`my_hidden_version`): undefined while it is being read and after a read that failed, null for nothing more than
 * the note. It asks only when
 * `own` (the reader plays the post's mask, which the reader's own screen knows) and the post is hidden.
 */
export function useMyHidden(post: Id, own: boolean, hidden: boolean): MyHiddenVersion | null | undefined {
  const { api } = useKayfa();
  const [read, setRead] = useState<MyHiddenVersion | null | undefined>(undefined);
  const asks = own && hidden;
  useEffect(() => {
    if (!asks) { setRead(undefined); return undefined; }
    let live = true;
    Promise.resolve(api.myHiddenVersion(post)).then((r) => { if (live) setRead(r); }, () => { if (live) setRead(undefined); });
    return () => { live = false; };
  }, [api, post, asks]);
  return asks ? read : undefined;
}

/**
 * For the post's own player when the read answered that there is nothing more (`useMyHidden`'s null): an admin hid it and they have nothing to edit, so the note's way out is
 * said. It says nothing of who wrote the hidden words.
 */
export function HiddenNoEdit() {
  if (!engineFlags.lit('the-pound', WHERE)) return null;
  return <div className="kb-glass kb-hidden-own"><p>You can't edit this post. Only an admin can bring it back.</p></div>;
}

/**
 * The author's panel under the note: their own words and Edit while the version is hidden until they edit it; the one line about the waiting edit after a second hide. The words are
 * drawn by the caller (`children`, as the board draws a post's words), since the renderer of BBCode draws this note inside a quote and so cannot be imported here.
 */
export function HiddenOwn({ own, onEdit, children }: { readonly own: MyHiddenVersion; readonly onEdit: () => void; readonly children: ReactNode }) {
  if (own.status === 'waiting') {
    return <div className="kb-glass kb-hidden-own"><p>You edited this post. An admin will look at your edit before it shows again.</p></div>;
  }
  return (
    <div className="kb-glass kb-hidden-own">
      <p className="kb-hidden-own-head">No other player sees this</p>
      <div className="kb-hidden-own-words">{children}</div>
      <GlassButton kind="secondary" size="s" onClick={onEdit}>Edit</GlassButton>
    </div>
  );
}
