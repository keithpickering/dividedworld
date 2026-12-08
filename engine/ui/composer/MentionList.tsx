/**
 * The `@` list drawn at the caret (docs/plans/2026-12-05-mentions-design.md, section 3): a listbox in the board's style, each row a small avatar and the name.
 * The behavior is useMention's; this places it. It is placed by a mirror of the textarea (a hidden element copying the font and padding of the box, as wide as its inner width less its scrollbar, holding the text up to the caret) whose marker at the end says where the caret is; one mirror lives as long as the list. The list sits under that line, flips above it where the viewport
 * has less room below than the list is tall, and stays inside the viewport (mention.ts, placeList). It is placed again when the box or the page scrolls or the window resizes. It sits in `.kb-editor-field`, which is where the box is.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { SUGGESTIONS_FAILED, type ComboOption, type ComboRow } from '../search/useSearchCombobox.ts';
import { useCharacter } from '../thread/locate.tsx';
import { placeList } from './mention.ts';
import type { MentionListState } from './useMention.ts';

/** The textarea's own look, copied onto the mirror so the text wraps where it wraps in the box. Its width is the box's inner width (set apart), and it has no border of its own. */
const COPIED = [
  'boxSizing', 'fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'fontVariant', 'fontStretch', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textTransform', 'textIndent',
  'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'direction',
] as const;

interface Where { readonly left: number; readonly top: number; readonly above: boolean }

/** The one mirror of a list's life: made on first use, kept, removed when the list goes. */
function mirrorOf(doc: Document, had: HTMLDivElement | null): HTMLDivElement {
  if (had?.isConnected) return had;
  const mirror = doc.createElement('div');
  Object.assign(mirror.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', overflow: 'hidden', height: 'auto', border: '0' });
  mirror.setAttribute('aria-hidden', 'true');
  doc.body.appendChild(mirror);
  return mirror;
}

/** Where the caret is in the box, in viewport pixels: the left of the caret and the top and height of its line. */
function caretIn(box: HTMLTextAreaElement, caret: number, mirror: HTMLDivElement): { readonly x: number; readonly y: number; readonly h: number } {
  const style = box.ownerDocument.defaultView!.getComputedStyle(box);
  for (const key of COPIED) mirror.style[key] = style[key];
  /* The text wraps within the box's padding box less its scrollbar, which is what clientWidth is (borders and the scrollbar are outside it). */
  mirror.style.width = `${box.clientWidth}px`;
  mirror.textContent = box.value.slice(0, caret);
  const marker = box.ownerDocument.createElement('span');
  /* A zero-width space keeps the marker on its line even where the text ends in a line break. */
  marker.textContent = '\u200b';
  mirror.appendChild(marker);
  const lineHeight = parseFloat(style.lineHeight);
  const h = Number.isFinite(lineHeight) ? lineHeight : marker.offsetHeight || parseFloat(style.fontSize) * 1.2 || 0;
  const rect = box.getBoundingClientRect();
  return { x: rect.left + box.clientLeft + marker.offsetLeft - box.scrollLeft, y: rect.top + box.clientTop + marker.offsetTop - box.scrollTop, h };
}

function Face({ row }: { readonly row: ComboRow<ComboOption> }) {
  const character = useCharacter(row.option.id);
  return (
    <div {...row.props} className="kb-mention-row">
      <span className="kb-mention-avatar" aria-hidden="true">{character?.avatarSquare ? <img src={character.avatarSquare} alt="" /> : [...row.option.label][0]}</span>
      <span>{row.option.label}</span>
    </div>
  );
}

export interface MentionListProps {
  readonly box: RefObject<HTMLTextAreaElement | null>;
  readonly value: string;
  readonly list: MentionListState;
}

export function MentionList({ box, value, list }: MentionListProps) {
  const { core, caret } = list;
  const ref = useRef<HTMLDivElement>(null);
  const [where, setWhere] = useState<Where | null>(null);

  const mirror = useRef<HTMLDivElement | null>(null);

  const place = useCallback(() => {
    const el = box.current;
    const me = ref.current;
    const field = me?.parentElement;
    if (!el || !me || !field) return;
    const view = el.ownerDocument.defaultView!;
    mirror.current = mirrorOf(el.ownerDocument, mirror.current);
    const at = caretIn(el, Math.min(caret, el.value.length), mirror.current);
    const fieldRect = field.getBoundingClientRect();
    const next = placeList({
      caret: at,
      field: { left: fieldRect.left, top: fieldRect.top },
      list: { w: me.offsetWidth, h: me.offsetHeight },
      view: { w: view.document.documentElement.clientWidth || view.innerWidth, h: view.innerHeight },
    });
    setWhere((was) => (was && was.left === next.left && was.top === next.top && was.above === next.above ? was : next));
  }, [box, caret]);

  useLayoutEffect(() => { place(); }, [place, value, core.groups, core.failed]);

  /* The box scrolling, the window resizing and the page scrolling (in any scroller, hence capture) each move the caret under the list. */
  useEffect(() => {
    const el = box.current;
    const view = el?.ownerDocument.defaultView;
    if (!el || !view) return;
    el.addEventListener('scroll', place);
    view.addEventListener('resize', place);
    view.addEventListener('scroll', place, true);
    return () => {
      el.removeEventListener('scroll', place);
      view.removeEventListener('resize', place);
      view.removeEventListener('scroll', place, true);
    };
  }, [box, place]);
  useEffect(() => () => { mirror.current?.remove(); mirror.current = null; }, []);

  const rows = core.groups.flatMap((g) => g.rows);
  const empty = core.groups.map((g) => g.empty).find((e): e is string => e !== null);
  const style: CSSProperties = where ? { left: where.left, top: where.top } : { left: 0, top: 0, visibility: 'hidden' };
  return (
    <div
      ref={ref}
      className="kb-mention-list"
      id={core.listId}
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      {...(rows.length > 0 ? { role: 'listbox', 'aria-label': 'Characters' } : {})}
    >
      {rows.map((r) => <Face key={r.id} row={r} />)}
      {rows.length === 0 && empty && <div className="kb-mention-empty">{empty}</div>}
      {core.failed && <div className="kb-mention-empty">{SUGGESTIONS_FAILED}</div>}
    </div>
  );
}
