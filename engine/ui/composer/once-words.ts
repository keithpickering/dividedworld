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
} satisfies Record<string, OnceWords>;
export type WordsKey = keyof typeof ONCE_WORDS;
