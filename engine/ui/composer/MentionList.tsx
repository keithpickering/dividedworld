/**
 * The `@` list drawn at the caret (docs/plans/2026-12-05-mentions-design.md, section 3): a listbox in the board's style, each row a small avatar and the name.
 * The behavior is useMention's; this places it. It is placed by a mirror of the textarea (a hidden element copying the font, padding, border, width and wrapping of
 * the box, holding the text up to the caret) whose marker at the end says where the caret is. The list sits under that line, flips above it where the viewport
 * has less room below than the list is tall, and stays inside the viewport's width. It sits in `.kb-editor-field`, which is where the box is.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { SUGGESTIONS_FAILED, type ComboOption, type ComboRow } from '../search/useSearchCombobox.ts';
import { useCharacter } from '../thread/locate.tsx';
import type { MentionListState } from './useMention.ts';

/** The textarea's own look, copied onto the mirror so the text wraps where it wraps in the box. */
const COPIED = [
  'boxSizing', 'width', 'fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'fontVariant', 'fontStretch', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textTransform', 'textIndent',
  'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle', 'direction',
] as const;
const EDGE = 4;

interface Where { readonly left: number; readonly top: number; readonly above: boolean }

/** Where the caret is in the box, in viewport pixels: the left of the caret and the top and height of its line. */
function caretIn(box: HTMLTextAreaElement, caret: number): { readonly x: number; readonly y: number; readonly h: number } {
  const doc = box.ownerDocument;
  const style = doc.defaultView!.getComputedStyle(box);
  const mirror = doc.createElement('div');
  for (const key of COPIED) mirror.style[key] = style[key];
  Object.assign(mirror.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', overflow: 'hidden', height: 'auto' });
  mirror.textContent = box.value.slice(0, caret);
  const marker = doc.createElement('span');
  /* A zero-width space keeps the marker on its line even where the text ends in a line break. */
  marker.textContent = '​';
  mirror.appendChild(marker);
  doc.body.appendChild(mirror);
  const lineHeight = parseFloat(style.lineHeight);
  const h = Number.isFinite(lineHeight) ? lineHeight : marker.offsetHeight || parseFloat(style.fontSize) * 1.2 || 0;
  const rect = box.getBoundingClientRect();
  const out = { x: rect.left + box.clientLeft + marker.offsetLeft - box.scrollLeft, y: rect.top + box.clientTop + marker.offsetTop - box.scrollTop, h };
  mirror.remove();
  return out;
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

  useLayoutEffect(() => {
    const el = box.current;
    const me = ref.current;
    const field = me?.parentElement;
    if (!el || !me || !field) return;
    const at = caretIn(el, Math.min(caret, el.value.length));
    const fieldRect = field.getBoundingClientRect();
    const view = el.ownerDocument.defaultView!;
    const wide = view.document.documentElement.clientWidth || view.innerWidth;
    const tall = view.innerHeight;
    const w = me.offsetWidth;
    const h = me.offsetHeight;
    const above = tall - (at.y + at.h) < h;
    const x = Math.max(EDGE, Math.min(at.x, wide - w - EDGE));
    const next: Where = { left: x - fieldRect.left, top: above ? at.y - fieldRect.top - h : at.y + at.h - fieldRect.top, above };
    setWhere((was) => (was && was.left === next.left && was.top === next.top && was.above === next.above ? was : next));
  }, [box, value, caret, core.groups, core.failed]);

  const rows = core.groups.flatMap((g) => g.rows);
  const empty = core.groups.map((g) => g.empty).find((e): e is string => e !== null);
  const style: CSSProperties = where ? { left: where.left, top: where.top } : { left: 0, top: 0, visibility: 'hidden' };
  return (
    <div
      ref={ref}
      className={`kb-mention-list${where?.above ? ' kb-mention-above' : ''}`}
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
