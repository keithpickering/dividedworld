/**
 * A post's visible text: the words a reader sees as the post's own, in the order the renderer
 * (engine/ui/bbcode/render.tsx) draws them, with an offset for every text node in it. A card that
 * works on a post's words (an instance's phrase matcher) reads this string on the server and on the
 * screens, and the renderer's text layers (engine/ui/bbcode/layers.tsx) take runs over the same
 * offsets, so both sides agree on where a word is because both read this one walk.
 *
 * What counts. The text inside bold, italic, underline, strike, color, size, alignment, sub and superscript, a font, a marquee, glow, shadow, rainbow and highlight, list items and a
 * counterfeit quote (a forged real quote is one, `parse`'s `forged`), a spoiler and an inline spoiler (a name typed by hand or an id, not an Act) is the
 * post's own. A real quote holds another post's words, code holds text that is not prose, a link's words
 * are its target's name and an image or a video has none, and so is a mention's (`@[name](id)`: the name drawn there may not be the name typed, so a layer never writes over it, and it is one separator like a link), and a rule (`[hr]`) has none either. A cut (real quotes nested past the parser's cap, not shown) has none too: each leaves one `\n` in its place and none of its
 * words, so no word is joined across it. Each list item starts with a `\n`, and a list ends with one,
 * so its items are kept apart from each other and from the words around it.
 *
 * The walk keeps its own stack, never recursion; the parser's nesting cap (`MAX_DEPTH`) bounds it
 * anyway, and its work grows with the tree's nodes.
 */
import type { BbNode } from './parse.ts';

/** What stands in the visible text for anything that is not the post's own words. */
export const SEPARATOR = '\n';

type Step = { readonly node: BbNode } | { readonly sep: true };

/** A stretch of the visible text, from its first character to just past its last. */
export interface Stretch { readonly start: number; readonly end: number }

/**
 * The visible text, each kept text node's offset into it (by node identity, as the tree holds it), and the stretches of it that are a
 * bare address (an `autolink` node), in the text's own offsets and in its order. A card that must not touch a link reads those; the
 * words of a `[url]` are not in the text at all, so they are not among them.
 */
export function visibleWalk(nodes: readonly BbNode[]): Walked {
  return walk(nodes, false);
}

/** What a walk gives: the text, each kept text node's offset into it, and the bare addresses' stretches. */
export interface Walked { text: string; offsets: Map<BbNode, number>; links: Stretch[] }

/**
 * The plain words: `visibleWalk`'s text except that a mention gives `@` and its typed name where the card walk gives a separator (the search index reads these, and the fixtures,
 * engine/bbcode/plain.fixtures.ts). The same walk with one option, never a second copy of it, so the two cannot drift. Its offsets are not the card walk's: nothing that
 * lays a layer over words reads them.
 */
export function plainWalk(nodes: readonly BbNode[]): Walked {
  return walk(nodes, true);
}

/** The plain words alone. */
export const plainText = (nodes: readonly BbNode[]): string => plainWalk(nodes).text;

function walk(nodes: readonly BbNode[], plain: boolean): Walked {
  let text = '';
  const offsets = new Map<BbNode, number>();
  const links: Stretch[] = [];
  const stack: Step[] = [];
  const pushAll = (list: readonly Step[]) => { for (let i = list.length - 1; i >= 0; i--) stack.push(list[i]!); };
  pushAll(nodes.map((node) => ({ node })));
  while (stack.length) {
    const step = stack.pop()!;
    if ('sep' in step) { text += SEPARATOR; continue; }
    const n = step.node;
    switch (n.type) {
      case 'text': case 'noparse': case 'autolink':
        offsets.set(n, text.length);
        if (n.type === 'autolink' && n.text.length > 0) links.push({ start: text.length, end: text.length + n.text.length });
        text += n.text;
        break;
      case 'bold': case 'italic': case 'underline': case 'strike': case 'color': case 'size': case 'counterfeit': case 'spoiler': case 'ispoiler':
      case 'align': case 'sub': case 'sup': case 'font': case 'marquee': case 'glow': case 'shadow': case 'rainbow': case 'highlight':
        pushAll(n.children.map((node) => ({ node })));
        break;
      case 'list': {
        const steps: Step[] = [];
        for (const item of n.items) { steps.push({ sep: true }); for (const node of item) steps.push({ node }); }
        steps.push({ sep: true });
        pushAll(steps);
        break;
      }
      case 'hr':
        text += SEPARATOR;
        break;
      case 'mention':
        text += plain ? `@${n.name}` : SEPARATOR;
        break;
      case 'quote': case 'cut': case 'code': case 'url': case 'img': case 'video':
        text += SEPARATOR;
        break;
    }
  }
  return { text, offsets, links };
}

/** The post's visible text alone. */
export const visibleText = (nodes: readonly BbNode[]): string => visibleWalk(nodes).text;

/**
 * The excerpt of an Act in a post: the visible text of the children of every real quote of that Act that no other real quote encloses,
 * joined with `SEPARATOR` (an empty quote still takes its place). A quote of the Act inside a quote of another Act is that other Act's
 * words and does not count, a quote of the Act inside its own is cut back to a separator as `visibleText` cuts any quote, and nothing is
 * found where `visibleWalk` does not look: not in a link, code, or a quote. A `cut` (real quotes nested past the parser's cap, not shown) gives
 * nothing: what is not shown is not excerpted. The database's `bbcode_walk` (supabase/migrations/0144_quote_conditions.sql)
 * gives the same words, held to the same fixtures (plain.fixtures.ts). Written as `visibleWalk` is, with its own stack.
 */
export function excerptText(nodes: readonly BbNode[], act: string): string {
  const want = act.toLowerCase();
  const parts: string[] = [];
  const stack: BbNode[] = [];
  const pushAll = (list: readonly BbNode[]) => { for (let i = list.length - 1; i >= 0; i--) stack.push(list[i]!); };
  pushAll(nodes);
  while (stack.length) {
    const n = stack.pop()!;
    switch (n.type) {
      case 'quote':
        if (n.act === want) parts.push(visibleText(n.children));
        break;
      case 'bold': case 'italic': case 'underline': case 'strike': case 'color': case 'size': case 'counterfeit': case 'spoiler': case 'ispoiler':
      case 'align': case 'sub': case 'sup': case 'font': case 'marquee': case 'glow': case 'shadow': case 'rainbow': case 'highlight':
        pushAll(n.children);
        break;
      case 'list': {
        const flat: BbNode[] = [];
        for (const item of n.items) for (const node of item) flat.push(node);
        pushAll(flat);
        break;
      }
      default:
        break;
    }
  }
  return parts.join(SEPARATOR);
}

/**
 * The Act of every real quote in a post, at any depth, in the order they open, each once (lowercase, as `parse` gives them). Where
 * `excerptText` finds only the quotes of one Act that no other real quote encloses, this is every quote the parser built: inside a
 * quote, a link, a list item or formatting, and an unclosed one that closed at the end, and the Acts of a `cut` (real quotes past the parser's
 * nesting cap, which the parser reads and does not show), in the order their openers stand. Nothing is found where the parser read no quote:
 * in code, in noparse, or behind a bad opener. The database's `bbcode_walk` gives the same list, held to the same fixtures
 * (plain.fixtures.ts). Written as `visibleWalk` is, with its own stack.
 */
export function quotedActs(nodes: readonly BbNode[]): string[] {
  const acts: string[] = [];
  const seen = new Set<string>();
  const stack: BbNode[] = [];
  const pushAll = (list: readonly BbNode[]) => { for (let i = list.length - 1; i >= 0; i--) stack.push(list[i]!); };
  pushAll(nodes);
  while (stack.length) {
    const n = stack.pop()!;
    switch (n.type) {
      case 'quote':
        if (!seen.has(n.act)) { seen.add(n.act); acts.push(n.act); }
        pushAll(n.children);
        break;
      case 'cut':
        for (const a of n.acts) if (!seen.has(a)) { seen.add(a); acts.push(a); }
        break;
      case 'bold': case 'italic': case 'underline': case 'strike': case 'color': case 'size': case 'counterfeit': case 'spoiler': case 'ispoiler':
      case 'align': case 'sub': case 'sup': case 'font': case 'marquee': case 'glow': case 'shadow': case 'rainbow': case 'highlight': case 'url':
        pushAll(n.children);
        break;
      case 'list': {
        const flat: BbNode[] = [];
        for (const item of n.items) for (const node of item) flat.push(node);
        pushAll(flat);
        break;
      }
      default:
        break;
    }
  }
  return acts;
}

/**
 * The Act of each real quote that stands inside no other real quote, in the order the quotes open, each once: who a post quotes. It is quotedActs' walk (explicit stack, lowercase Acts, nothing in code or
 * noparse, a counterfeit's children read as any words are) that never goes into a real quote. Of a `cut` it takes the first Act alone, the outermost, since the others stand inside it.
 * The database's `bbcode_walk(...).outer_quotes` is held to it by engine/bbcode/plain.fixtures.ts and supabase/tests/e2e/0055-outer-quotes-same.ts.
 */
export function outerQuotes(nodes: readonly BbNode[]): string[] {
  const acts: string[] = [];
  const seen = new Set<string>();
  const add = (act: string) => { if (!seen.has(act)) { seen.add(act); acts.push(act); } };
  const stack: BbNode[] = [];
  const pushAll = (list: readonly BbNode[]) => { for (let i = list.length - 1; i >= 0; i--) stack.push(list[i]!); };
  pushAll(nodes);
  while (stack.length) {
    const n = stack.pop()!;
    switch (n.type) {
      case 'quote':
        add(n.act);
        break;
      case 'cut':
        add(n.acts[0]!);
        break;
      case 'bold': case 'italic': case 'underline': case 'strike': case 'color': case 'size': case 'counterfeit': case 'spoiler': case 'ispoiler':
      case 'align': case 'sub': case 'sup': case 'font': case 'marquee': case 'glow': case 'shadow': case 'rainbow': case 'highlight': case 'url':
        pushAll(n.children);
        break;
      case 'list': {
        const flat: BbNode[] = [];
        for (const item of n.items) for (const node of item) flat.push(node);
        pushAll(flat);
        break;
      }
      default:
        break;
    }
  }
  return acts;
}
