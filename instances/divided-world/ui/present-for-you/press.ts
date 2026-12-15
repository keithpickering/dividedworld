/**
 * What a press on a present does (Effect.tsx), and the words the box speaks out of character. The box is one button drawn the same for every reader, so that anyone is tempted to press it; only the
 * post's author can open it. What a press brings is settled here from three facts the reader's own screen already holds, so a press by someone the box is not for sends nothing and shows nothing to
 * anyone else (CLAUDE.md, "A response never proves a private fact": who a post's author is, is public, and whether the reader acts as them is the reader's own fact).
 *
 * The words are the glass's: plain and true (CLAUDE.md, "The fiction may lie; the log never does"). The question does not say what is inside, which this screen does not hold until the answer names it.
 */

/** The box's name, for every reader and in every place it is drawn: a button where it can be pressed, a picture in a moment and in History. */
export const BOX_NAME = 'A present';

/** The question the author is asked before the open is sent, because an open cannot be taken back. */
export const ASK: {
  readonly title: 'OPEN IT?';
  readonly words: 'Whatever is inside lands on this post or goes to you, and everyone can see what it was.';
  readonly yes: 'Open it';
  readonly no: 'Not yet';
} = {
  title: 'OPEN IT?',
  words: 'Whatever is inside lands on this post or goes to you, and everyone can see what it was.',
  yes: 'Open it',
  no: 'Not yet',
};

/** How long a denied press shakes and rattles the box: long enough to read as locked, too short to read as opening. */
export const DENY_MS = 450;

/** What the tooltip says to a reader the box is not for. The name is used as the post gives it. */
export function onlyWords(author: string): string {
  return `Only ${author} can open this.`;
}

/** What a press brings: the question, a denial, or nothing. */
export type Press = 'ask' | 'deny' | 'none';

/**
 * `live` is false in a moment and in History, where the box is a picture. `acts` is whether the reader is acting as the post's author. `busy` is whether this box's open is out or playing: the
 * author's second press then does nothing, and anyone else is still denied, since their press never depended on the open.
 */
export function pressOf(state: { readonly live: boolean; readonly acts: boolean; readonly busy: boolean }): Press {
  if (!state.live) return 'none';
  if (!state.acts) return 'deny';
  return state.busy ? 'none' : 'ask';
}
