/**
 * The pictures of a draft and the words a player gives them (docs/plans/2027-01-01-picture-descriptions-plan.md, Task 4): the composer reads them with `picturesIn` and writes them into the draft with
 * `withPictureWords`, as `[img=words]address[/img]`. Where each picture's tag stands is the parser's own answer, so what is listed is what the board will draw. Pure.
 */
import { cutPictureWords, isSizeOnly, MAX_PICTURE_WORDS, parse, saysNothing, type BbNode, type TextSpan } from './parse.ts';

interface Picture { readonly src: string; readonly words: string; readonly span: TextSpan }

/** The draft's own pictures in order. A picture inside a quote of a post is another player's, and is not among them. One walk of the tree, with its own stack. */
function own(draft: string): Picture[] {
  if (!/\[img/i.test(draft)) return [];
  const spans = new Map<BbNode, TextSpan>();
  const stack: (readonly BbNode[])[] = [parse(draft, undefined, undefined, undefined, undefined, spans)];
  const out: Picture[] = [];
  while (stack.length > 0) {
    for (const n of stack.pop()!) {
      if (n.type === 'img') out.push({ src: n.src, words: n.words ?? '', span: spans.get(n)! });
      else if (n.type === 'quote' || (n.type === 'counterfeit' && n.act !== null)) continue;
      else if ('children' in n) stack.push(n.children);
      else if (n.type === 'list') for (const item of n.items) stack.push(item);
    }
  }
  return out.sort((a, b) => a.span.from - b.span.from);
}

export function picturesIn(draft: string): { readonly at: number; readonly address: string; readonly words: string }[] {
  return own(draft).map((p, at) => ({ at, address: p.src, words: p.words }));
}

/** The words as a tag can hold them, and as the parser gives them back: no bracket, one line, trimmed and cut, and never only a size. */
function held(words: string): string {
  const line = words.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\r\n|[\p{Cc}\u2028\u2029]/gu, ' ').trim();
  if (saysNothing(line)) return '';
  const cut = cutPictureWords(line);
  /* A full stop makes a size into words. */
  return isSizeOnly(cut) ? `${cutPictureWords(cut, MAX_PICTURE_WORDS - 1)}.` : cut;
}

export function withPictureWords(draft: string, at: number, words: string): string {
  const picture = own(draft)[at];
  if (picture === undefined) return draft;
  const { from } = picture.span;
  /* The opener holds no bracket but its own two. The tag's name stays as typed. */
  const end = draft.indexOf(']', from) + 1;
  const name = draft.slice(from + 1, from + 1 + 'img'.length);
  const value = held(words);
  /* The parser takes one pair of quote marks off a value: a pair that is the player's own is wrapped in another. */
  const quoted = value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? `"${value}"` : value;
  return `${draft.slice(0, from)}[${name}${value === '' ? '' : `=${quoted}`}]${draft.slice(end)}`;
}
