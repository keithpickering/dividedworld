/**
 * The picture of a post that Tune It Out's screen shows on the post's own station (Cover.tsx): the row under the set, as it is drawn now, in two copies with a black bar between them so that a roll wraps.
 *
 * A clone of the row alone is not the row: a cloned canvas is blank, and nothing the row gains or changes afterwards is in it. So each copy keeps its link to the row, node for node: what changed under the set is
 * changed in the copies (attributes, words, elements that came or went), and each of the row's canvases is drawn into its two twins. All of it happens in `paint`, which the set calls only while the station shows.
 *
 * The cost of a `paint` is bounded by `MOST_PX` of canvas and not by how many effects the post wears: past it, the canvases take turns, so a post under many effects has a picture that is a few frames behind
 * and never a slow page. What the set is itself drawn in (the row's cover) is never in the picture; a cover under the set (`kb-row-under`, engine/ui/thread/cover.tsx) is the row's and is.
 */
import { LOADING_MARK, SETTLING_MARK } from '../../../../engine/ui/cards/settling.ts';

/** The canvas pixels one `paint` reads at most, about what a wide post's content area holds at two device pixels to one; a canvas larger than this is drawn alone in its turn. */
export const MOST_PX = 1_500_000;

/** What a copy never carries: an id is the row's alone, and the engine's marks say what the live row is doing (one copied would never be taken off). `data-dw-tune-set` gives the row the set's room, and the picture is given its height by the set. */
const NEVER = new Set(['id', SETTLING_MARK, LOADING_MARK, 'data-dw-tune-set']);
/** A canvas's size is set where it is drawn: setting it clears the canvas, so it is never set without a drawing after it. */
const SIZE = new Set(['width', 'height']);

/** What the row holds beside the post and draws over it, or over the set, for itself: the set's own host, a cue's bubble (cards/Cue.tsx) and a play's landing (cards/Landing.tsx). None is the post, so none is in its picture. */
const OVER_THE_SET = '.kb-row-cover, [data-kb-cue-slot], .kb-landing-flood, .kb-landing-layer';

/** The next card's shut cover, which hides the row in the picture as it does under the set (engine/ui/thread/cover.tsx). */
const SHUT_UNDER = '.kb-row-under';

/** What a shell takes of the element the row stands in: its class and its data, but not the post's number, which finds a post in the page (engine/ui/glass/back.ts). */
const ofPlace = (name: string): boolean => name === 'class' || (name.startsWith('data-') && name !== 'data-kb-seq' && !NEVER.has(name));

export interface RowPicture {
  /** Brings the picture up to the row as it stands: every change since the last, and the canvases that this turn has room for, or `whole` for all of them. It reads no layout. */
  paint(whole?: boolean): void;
  /** Lets go of the row and takes the picture away. */
  stop(): void;
}

type Twins = readonly [Node, Node];
const isCanvas = (n: Node): n is HTMLCanvasElement => n instanceof HTMLCanvasElement;

export function pictureOf(row: HTMLElement, holder: HTMLElement): RowPicture {
  const twins = new WeakMap<Node, Twins>();
  const canvases = new Set<HTMLCanvasElement>();
  const kidsOf = (n: Node): Node[] => (n === row ? [...n.childNodes].filter((k) => !(k instanceof Element && k.matches(OVER_THE_SET))) : [...n.childNodes]);

  /** Links a node to its two copies, which are fresh clones of it, and so on down. */
  const link = (node: Node, a: Node, b: Node): void => {
    twins.set(node, [a, b]);
    if (isCanvas(node)) canvases.add(node);
    if (node instanceof Element) for (const name of NEVER) if (node.hasAttribute(name)) for (const c of [a, b]) (c as Element).removeAttribute(name);
    node.childNodes.forEach((k, i) => link(k, a.childNodes[i]!, b.childNodes[i]!));
  };
  const twinsOf = (node: Node): Twins => {
    const had = twins.get(node);
    if (had) return had;
    link(node, node.cloneNode(true), node.cloneNode(true));
    return twins.get(node)!;
  };
  /** Gives a node's copies the children the node has now, in their order, moving only what is out of place (an element put back in the page starts its animations again). */
  const settleKids = (node: Node): void => {
    const own = twins.get(node);
    if (!own) return;
    const kids = kidsOf(node).map(twinsOf);
    own.forEach((copy, i) => {
      let at = copy.firstChild;
      for (const k of kids) {
        const want = k[i as 0 | 1];
        if (want === at) at = at.nextSibling;
        else copy.insertBefore(want, at);
      }
      while (at) { const next = at.nextSibling; copy.removeChild(at); at = next; }
    });
  };

  /* The row itself is copied without its children, so that the set's host is never cloned: its picture would hold the picture. */
  const outer = [row.cloneNode(false) as HTMLElement, row.cloneNode(false) as HTMLElement] as const;
  twins.set(row, outer);
  for (const c of outer) for (const name of [...NEVER, 'inert']) c.removeAttribute(name);
  settleKids(row);
  /* A place lays its row out by what the row stands in (a thread's post is stacked by its article's layout, and on a phone), so each copy stands in a shell with that element's class and data: no box of its own, and nothing else of it. */
  const place = row.parentElement;
  const shellOf = (copy: HTMLElement): HTMLElement => {
    const shell = document.createElement('div');
    for (const { name, value } of place?.attributes ?? []) if (ofPlace(name)) shell.setAttribute(name, value);
    shell.setAttribute('data-dw-shell', '');
    shell.append(copy);
    return shell;
  };
  const shells = [shellOf(outer[0]), shellOf(outer[1])] as const;
  if (place) twins.set(place, shells);
  const bar = document.createElement('div');
  bar.className = 'dw-tune-blank';
  holder.replaceChildren(shells[0], bar, shells[1]);

  /* What changed and is not in the picture yet: kept as what to look at and not as a list of changes, so a set left on static for an hour holds no more than the row does. */
  const kids = new Set<Node>();
  const words = new Set<Node>();
  const marks = new Map<Element, Set<string>>();
  const note = (records: readonly MutationRecord[]): void => {
    let left = false;
    for (const r of records) {
      if (r.type === 'childList') {
        kids.add(r.target);
        /* A node that left is forgotten: if it comes back it is copied afresh, since what changed in it meanwhile was not seen. */
        r.removedNodes.forEach((n) => { if (!row.contains(n)) { twins.delete(n); left = true; } });
      } else if (r.type === 'characterData') words.add(r.target);
      else if (r.target === place && !ofPlace(r.attributeName!)) continue;
      else if (r.attributeName !== null && !NEVER.has(r.attributeName) && !(r.target === row && r.attributeName === 'inert') && !(isCanvas(r.target) && SIZE.has(r.attributeName))) {
        const el = r.target as Element;
        const names = marks.get(el) ?? new Set();
        marks.set(el, names.add(r.attributeName));
      }
    }
    if (left) for (const held of [kids, words, marks]) for (const n of [...held.keys()]) if (n !== place && !row.contains(n)) held.delete(n as Element);
  };
  const eye = new MutationObserver((records) => { note(records); watch(); });
  /* The row's cells are each watched, and not the row and all in it, since the set and its picture are in the row and change at every frame. */
  const watched = new WeakSet<Node>();
  const watch = (): void => {
    for (const k of kidsOf(row)) if (!watched.has(k)) { watched.add(k); eye.observe(k, { subtree: true, childList: true, attributes: true, characterData: true }); }
  };
  eye.observe(row, { childList: true, attributes: true });
  if (place) eye.observe(place, { attributes: true });
  watch();

  const catchUp = (): void => {
    note(eye.takeRecords());
    watch();
    for (const n of kids) if (row.contains(n)) settleKids(n);
    for (const n of words) for (const t of twins.get(n) ?? []) t.nodeValue = n.nodeValue;
    for (const [el, names] of marks) {
      for (const t of twins.get(el) ?? []) {
        for (const name of names) {
          const v = el.getAttribute(name);
          /* A style is written through the CSSOM: the site's policy (`style-src 'self'`, web/headers.ts) refuses one written as an attribute, and the copy would go on being drawn in the style it was cloned with (#2424). */
          if (name === 'style' && v !== null) (t as HTMLElement).style.cssText = (el as HTMLElement).style.cssText;
          else if (v === null) (t as Element).removeAttribute(name); else (t as Element).setAttribute(name, v);
        }
      }
    }
    kids.clear();
    words.clear();
    marks.clear();
  };

  const draw = (from: HTMLCanvasElement): void => {
    for (const to of (twins.get(from) ?? []) as readonly HTMLCanvasElement[]) {
      const g = to.getContext('2d');
      if (to.width !== from.width || to.height !== from.height) { to.width = from.width; to.height = from.height; }
      else g?.clearRect(0, 0, to.width, to.height);
      /* A canvas let go is 0 by 0, and one that cannot be read (its context lost) is drawn as nothing. */
      if (from.width > 0 && from.height > 0) try { g?.drawImage(from, 0, 0); } catch { /* the picture is without it until it can be read */ }
    }
  };

  return {
    paint(whole = false) {
      catchUp();
      let room = whole ? Infinity : MOST_PX;
      const shut = kidsOf(row).find((k) => k instanceof Element && k.matches(SHUT_UNDER));
      for (const c of [...canvases]) {
        if (!row.contains(c)) { canvases.delete(c); continue; }
        /* Behind a cover that is shut under the set nothing shows, so only the cover's own are drawn. */
        if (shut && !shut.contains(c)) continue;
        const px = c.width * c.height;
        if (px > room && room < MOST_PX) break;
        room -= px;
        draw(c);
        /* To the back of the line, so the next turn starts with the canvas this one had no room for. */
        canvases.delete(c);
        canvases.add(c);
      }
    },
    stop() {
      eye.disconnect();
      canvases.clear();
      holder.replaceChildren();
    },
  };
}
