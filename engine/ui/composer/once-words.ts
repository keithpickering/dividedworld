/**
 * What a plain form says of a press with no answer (docs/plans/2026-12-24-one-press-design.md, D3), one set for each kind of thing: the
 * sentences are the design's, and the page's notice uses the same ones.
 */
export interface OnceWords {
  /** The press got no answer. */
  readonly unanswered: string;
  /** Nothing came of it: the line, to which `KEPT_IT` is added where the words are still there. */
  readonly didNot: string;
  /** An older press landed with other words, so a send now makes another. */
  readonly second: string;
}

export const KEPT_IT = 'It is kept.';
/** With nothing written there is nothing to say is kept or safe to send. */
export const NO_ANSWER = 'No answer came back.';

export const ONCE_WORDS = {
  reply: {
    unanswered: "No answer came back. Your reply is kept. Sending it again is safe: it won't post twice.",
    didNot: "Your reply didn't go through.",
    second: 'That reply was posted, so sending this makes a second one.',
  },
  edit: {
    unanswered: "No answer came back. Your edit is kept. Saving it again is safe: it won't save twice.",
    didNot: "Your edit didn't go through.",
    second: 'That edit was saved, so saving this makes a second one.',
  },
  spin: {
    unanswered: "No answer came back. Your thread is kept. Spinning it again is safe: it won't make two threads.",
    didNot: "Your thread didn't go through.",
    second: 'That thread was posted, so spinning this makes a second one.',
  },
  start: {
    unanswered: "No answer came back. Your thread is kept. Starting it again is safe: it won't make two threads.",
    didNot: "Your thread didn't go through.",
    second: 'That thread was posted, so starting this makes a second one.',
  },
  apology: {
    unanswered: "No answer came back. Your apology is kept. Sending it again is safe: it won't post twice.",
    didNot: "Your apology didn't go through.",
    second: 'That apology was posted. What you filled in is kept.',
  },
} satisfies Record<string, OnceWords>;
export type WordsKey = keyof typeof ONCE_WORDS;

/** The line under a form for what its press came to (data/once.ts `Say`), or none; `written` where the form holds words. */
export function onceLine(key: WordsKey, say: 'none' | 'unanswered' | 'second' | 'nothing', written: boolean): string | null {
  const words = ONCE_WORDS[key];
  if (say === 'unanswered') return written ? words.unanswered : NO_ANSWER;
  if (!written) return null;
  return say === 'second' ? words.second : say === 'nothing' ? `${words.didNot} ${KEPT_IT}` : null;
}
