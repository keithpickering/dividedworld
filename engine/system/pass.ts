/**
 * The snub (the summoned staff design, section 3; its plan, Task 7): whether a turn may pass a summons over, and whether an answer did. Pure: the caller says who is owed
 * an answer (`owed_answer`, characters only) and whether a ruling forbids it. The choice is one of two words the code reads; nothing else of the model's text is a choice.
 */

/** True only for a persona with a line on whom it ignores, on the chat voice, where nobody is owed an answer and no ruling is due (`ruling`: a post it answers has a request on record that it may rule on). */
export function mayPass(p: { ignores?: string; voice: 'chat' | 'oldVoice'; owed: readonly string[]; ruling: boolean }): boolean {
  return Boolean(p.ignores?.trim()) && p.voice === 'chat' && p.owed.length === 0 && !p.ruling;
}

/** `pass` only where one was offered and `raw.choice` is exactly that; everything else is a reply, whatever the words hold. */
export function summonsChoice(raw: unknown, offered: boolean): 'reply' | 'pass' {
  return offered && typeof raw === 'object' && raw !== null && (raw as Record<string, unknown>)['choice'] === 'pass' ? 'pass' : 'reply';
}

/** What the run makes of an answer: `summonsChoice`, but one that says pass and also fills in `request` is a reply, since a request is never passed over. */
export function turnChoice(raw: unknown, offered: boolean): 'reply' | 'pass' {
  const choice = summonsChoice(raw, offered);
  const request = choice === 'pass' ? (raw as Record<string, unknown>)['request'] : undefined;
  return typeof request === 'object' && request !== null ? 'reply' : choice;
}
