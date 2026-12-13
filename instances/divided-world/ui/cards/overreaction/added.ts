/**
 * Overreaction's status in words, "Added 🦖 (Hype) and 🍕 (Calm)": each play's emoji and how it scores, in the order they were
 * played, as Steel Chair's status names what dented a post (../steel-chair/dented.ts). A play whose configuration cannot be read
 * (a play read from a place that kept none) is counted and never guessed at.
 */
import { listWords, quadrantOf } from '../words.ts';
import { overreaction } from '../../../cards/overreaction.ts';

/** "Added" and each emoji with its scoring, or "2 of 3 added" when no play's emoji can be read. */
export function addedWords(plays: readonly { readonly config?: Readonly<Record<string, unknown>> }[]): string {
  const named: string[] = [];
  let unread = 0;
  for (const play of plays) {
    const emoji = play.config?.emoji;
    const label = quadrantOf(play.config);
    if (typeof emoji === 'string' && label !== undefined) named.push(`${emoji} (${label})`);
    else unread++;
  }
  if (named.length === 0) return `${plays.length} of ${overreaction.stack} added`;
  return `Added ${listWords(unread > 0 ? [...named, `${unread} more`] : named)}`;
}
