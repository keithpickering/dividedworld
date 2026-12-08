/**
 * The pure half of the `@` list (docs/plans/2026-12-05-mentions-design.md, sections 1 and 3): where the caret sits in a run an `@` may
 * start a mention, what choosing a character writes, and what the box holds after. The hook (useMention.ts) and the list draw nothing from here.
 */
import { endsInAsciiWordChar } from '../../bbcode/parse.ts';
import { NAME_MAX_LENGTH } from '../../rules/name-limit.ts';

/**
 * `{ start, query }` where the caret sits in an `@` run that may start a mention: `start` is the `@`'s offset, `query` the text from after it to the caret. Null
 * where the nearest `@` before the caret has an ASCII letter or digit before it, a line break lies between it and the caret, the query is longer than a name may be,
 * or the query reaches into a finished mention (it starts with `[` or holds a `]`), which is already written.
 */
export function mentionQueryAt(text: string, caret: number): { readonly start: number; readonly query: string } | null {
  if (caret < 0 || caret > text.length) return null;
  /* A name is at most NAME_MAX_LENGTH code points; each is at most two code units, so the search never goes further back than that. */
  const from = Math.max(0, caret - 2 * NAME_MAX_LENGTH - 1);
  for (let i = caret - 1; i >= from; i--) {
    const c = text.charAt(i);
    if (c === '\n' || c === '\r') return null;
    if (c !== '@') continue;
    if (endsInAsciiWordChar(text, i)) return null;
    const query = text.slice(i + 1, caret);
    /* A query that opens with `[` or holds a `]` is the inside of a mention already written (`@[Name](id)`), never a name being typed: no name holds a `]`. */
    if ([...query].length > NAME_MAX_LENGTH || query.includes('](') || query.startsWith('[') || query.includes(']')) return null;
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

const EDGE = 4;

/**
 * Where the list goes, in the coordinates of the box's field (the list is absolute inside it): under the caret's line (`caret`: its left and its line's top and height,
 * in viewport pixels), flipped above it where the viewport has less room below than the list is tall and more above, and kept inside the viewport (its top and its
 * width) where neither side has room.
 */
export function placeList(at: {
  readonly caret: { readonly x: number; readonly y: number; readonly h: number };
  readonly field: { readonly left: number; readonly top: number };
  readonly list: { readonly w: number; readonly h: number };
  readonly view: { readonly w: number; readonly h: number };
}): { readonly left: number; readonly top: number; readonly above: boolean } {
  const { caret, field, list, view } = at;
  const below = view.h - (caret.y + caret.h);
  const above = below < list.h && caret.y > below;
  const top = Math.max(0, Math.min(above ? caret.y - list.h : caret.y + caret.h, view.h - list.h));
  const left = Math.max(EDGE, Math.min(caret.x, view.w - list.w - EDGE));
  return { left: left - field.left, top: top - field.top, above };
}

/** The polite line for the `@` list: how many characters match, in the words the list's empty message uses. */
export function characterCount(n: number): string {
  return n === 0 ? 'No character matches.' : n === 1 ? '1 character' : `${n} characters`;
}
