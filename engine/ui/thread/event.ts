/**
 * What a band says (the event band design, section 4): a reveal or an announced Turn read into the card its band shows, and a
 * character's debut (the debut band design).
 * Pure. The Turn phrasings are the four of `announceWords` in lines.tsx, held together by a test in lines.test.tsx.
 */
export type EventStory = 'unseal' | 'cut-slam' | 'cut-mount' | 'slam' | 'scan' | 'debut';
export type EventEffect = { readonly state: 'ahead' } | { readonly state: 'landed'; readonly at: string };
export interface EventCard {
  readonly kind: 'reveal' | 'turn' | 'debut';
  readonly story: EventStory;
  /** The class key a Turn says it leaves, or null. */
  readonly from: string | null;
  /** The class key a reveal names or a Turn says it Turns to, or null. */
  readonly to: string | null;
  /** A reveal's message, or ''. */
  readonly line: string;
  readonly effect: EventEffect | null;
  /** The whole of it in one sentence, for a screen reader. */
  readonly sentence: string;
  /** A debut's band drawn again: an adopted character's first post for its new player (the re-debut; the Pound design, section 9). Absent on every other card. */
  readonly again?: true;
}
/**
 * The card a character's entrance draws in front of its first post (the debut band design, sections 1 and 4): the debut story,
 * no class (a debut lands on the character, with no plate), no line and no effect; for a screen reader, the old debut line.
 * With `again` it is the re-debut's (the Pound design, section 9): the same card, which says the character re-debuts.
 * Drawn from the thread's own facts (the author's `entrance` and `returns`), never read from an Act, so `eventCard` never returns one.
 */
export function debutCard(name: string, again = false): EventCard {
  const card: EventCard = { kind: 'debut', story: 'debut', from: null, to: null, line: '', effect: null, sentence: `${name} debuts.` };
  return again ? { ...card, again: true, sentence: `${name} re-debuts.` } : card;
}

export interface EventAct { readonly id: string; readonly kind: string; readonly payload: Readonly<Record<string, unknown>> }

/** A payload field that is a string and not empty, or null. */
function named(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

export function eventCard(
  act: EventAct,
  name: string,
  className: (key: string) => string,
  turns: readonly { readonly act: string; readonly at: string }[],
): EventCard | null {
  if (act.kind === 'unmask') {
    const to = named(act.payload.class);
    if (to === null) return null;
    const line = named(act.payload.message) ?? '';
    const sentence = `${name} revealed: ${className(to)}${line === '' ? '' : ` — “${line}”`}`;
    return { kind: 'reveal', story: 'unseal', from: null, to, line, effect: null, sentence };
  }
  if (act.kind !== 'announce' || act.payload.what !== 'turn') return null;
  const from = named(act.payload.was);
  const to = named(act.payload.class);
  const [story, words]: readonly [EventStory, string] = from !== null && to !== null ? ['cut-slam', `has Turned from ${className(from)} to ${className(to)}.`]
    : from !== null ? ['cut-mount', `has Turned, leaving ${className(from)}.`]
    : to !== null ? ['slam', `has Turned to ${className(to)}.`]
    : ['scan', 'has Turned.'];
  const entry = act.payload.ahead === true ? turns.find((t) => t.act === act.id) : undefined;
  const effect: EventEffect | null = act.payload.ahead !== true ? null : entry === undefined ? { state: 'ahead' } : { state: 'landed', at: entry.at };
  const tail = effect === null ? '' : effect.state === 'ahead' ? ' It takes effect at the next settlement.' : ' It has taken effect.';
  return { kind: 'turn', story, from, to, line: '', effect, sentence: `${name} ${words}${tail}` };
}

/** Whether an Act is drawn as a band: the one answer the thread's article and its body both read, so they cannot disagree. */
export function isEvent(act: EventAct): boolean {
  return eventCard(act, '', String, []) !== null;
}
