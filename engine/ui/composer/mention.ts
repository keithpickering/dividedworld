/**
 * The pure half of the `@` list (docs/plans/2026-12-05-mentions-design.md, sections 1 and 3): where the caret sits in a run an `@` may
 * start a mention, what choosing a character writes, and what the box holds after. The hook (useMention.ts) and the list draw nothing from here.
 */
import { NAME_MAX_LENGTH } from '../../rules/name-limit.ts';

/**
 * Whether an ASCII letter or digit stands just before `at`: the rule the parser holds for the character before an `@`
 * (`endsInAsciiWordChar`, engine/bbcode/parse.ts) and its SQL twin. Stated here too because that function is the parser's own and not exported (another change is editing that file); mention.test.ts holds the two to the same answers.
 */
const afterWordChar = (text: string, at: number): boolean => at >= 1 && /[A-Za-z0-9]/u.test(text.charAt(at - 1));

/**
 * `{ start, query }` where the caret sits in an `@` run that may start a mention: `start` is the `@`'s offset, `query` the text from after it to the caret. Null
 * where the nearest `@` before the caret has an ASCII letter or digit before it, a line break lies between it and the caret, the query is longer than a name may be,
 * or the query reaches back into a finished mention (a `](`), which is already written.
 */
export function mentionQueryAt(text: string, caret: number): { readonly start: number; readonly query: string } | null {
  if (caret < 0 || caret > text.length) return null;
  /* A name is at most NAME_MAX_LENGTH code points; each is at most two code units, so the search never goes further back than that. */
  const from = Math.max(0, caret - 2 * NAME_MAX_LENGTH - 1);
  for (let i = caret - 1; i >= from; i--) {
    const c = text.charAt(i);
    if (c === '\n' || c === '\r') return null;
    if (c !== '@') continue;
    if (afterWordChar(text, i)) return null;
    const query = text.slice(i + 1, caret);
    if ([...query].length > NAME_MAX_LENGTH || query.includes('](')) return null;
    return { start: i, query };
  }
  return null;
}

/** What choosing a character writes: the name (with each `]` dropped, which the grammar cannot hold; the id carries the name's meaning), the id, and a space. */
export function mentionText(name: string, id: string): string {
  return `@[${name.replaceAll(']', '')}](${id}) `;
}

/** The box after choosing: `@query` (from `start` to `caret`) replaced by the mention, and where the caret goes (after its space). */
export function afterChoosing(text: string, start: number, caret: number, name: string, id: string): { readonly next: string; readonly at: number } {
  const written = mentionText(name, id);
  return { next: text.slice(0, start) + written + text.slice(caret), at: start + written.length };
}
