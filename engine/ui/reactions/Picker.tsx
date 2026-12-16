/**
 * The reaction picker: a 2x2 grid shaped like the circumplex (excited at the top, negative on the
 * left), each quadrant a group of its emoji, as the React board draws it
 * (docs/research/2026-10-29-two-worlds/03-react.html): a glass overlay (engine/ui/glass/Overlay.tsx)
 * on the `react` smoke, named for the post it reacts to, with the count in its bar and the hint at
 * its foot. Each quadrant wears the class the instance gives it (`InstanceUi.quadrantClasses`): its
 * tint, and its label in the class's large text.
 *
 * The grid is 4x4 on every screen: each quadrant's four kinds sit two across and two down, and the popover pushes them to the quadrant's outer side (the left quadrants' to their left, the right quadrants' to their right), so the kinds gather at the grid's outer corners and the labels keep the inner ones. A retired kind is not offered (`offeredReactions`).
 *
 * One tab stop; the arrow keys move through the buttons in the grid as it looks: Left and Right
 * along a row of the whole grid, Up and Down along a column of it (across into the quadrant above
 * or below), Home and End to the first and last. Where the window has the popover's room (its
 * 540px with the phone's 16px gutters) the picker opens by its post; in a narrower window (a phone)
 * it is a sheet above the HUD. The overlay holds focus and Tab, closes on Esc, Close or a
 * press on the dimmed page, and returns focus to React; a choice made closes it at once (it starts the row's grace, which sends nothing yet).
 * A kind the player has already sent is aria-disabled and not disabled: the arrow keys reach it, and a press shows the glass tooltip
 * "Reactions can't be taken back." and leaves the picker open. A pending kind is drawn as theirs, and a press on it undoes it. The first time it opens, the grid tip is drawn over it (engine/ui/tips).
 */
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { useKayfa } from '../context.tsx';
import type { MyCharacter, MyReaction } from '../data/api.ts';
import type { Pending } from './mine.ts';
import type { Quadrant } from '../../rules/types.ts';
import { offeredReactions } from '../../rules/instance.ts';
import { Overlay, type Placed } from '../glass/Overlay.tsx';
import { useTip } from '../tips/Tips.tsx';
import { CANT_TAKE_BACK, localName, readable } from './Reactions.tsx';
import { EmojiText, useSecrets } from '../emoji/SecretEmoji.tsx';
import { Tooltip } from '../glass/index.ts';
import type { LocalKind } from '../cards/plays.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';

/** Top-left, top-right, bottom-left, bottom-right. */
const GRID: readonly Quadrant[] = ['excitedNegative', 'excitedPositive', 'boredNegative', 'calmPositive'];
/** How many kinds a quadrant holds side by side: two on every screen, so a quadrant is a 2x2 block and the grid is 4x4 (reactions.css lays them so). */
export const KIND_COLUMNS = { popover: 2, sheet: 2 } as const;
/** The popover's width, the board's: reactions.css draws it at this (Reactions.test.tsx holds the two together). */
export const POPOVER_WIDTH = 540;
/** The room the popover needs: its width with the phone's 16px gutters either side. */
export const POPOVER_ROOM = POPOVER_WIDTH + 2 * 16;

/**
 * Where each kind sits in the whole grid: a row and a column, the quadrants' own rows and columns
 * laid end to end. A quadrant's kinds fill its columns left to right and then down; the top quadrants
 * are as tall as the fuller of the two, so a column runs straight down into the quadrant below.
 */
export function cells(counts: readonly number[], columns: number): readonly (readonly { readonly row: number; readonly col: number }[])[] {
  const topRows = Math.ceil(Math.max(counts[0] ?? 0, counts[1] ?? 0) / columns);
  return counts.map((n, q) =>
    Array.from({ length: n }, (_, i) => ({ row: (q < 2 ? 0 : topRows) + Math.floor(i / columns), col: (q % 2) * columns + (i % columns) })));
}

/** The enabled button a key moves to from one, or null when the key moves nowhere. */
function target(key: string, all: readonly HTMLButtonElement[], at: number): number | null {
  const pos = (b: HTMLButtonElement) => ({ row: Number(b.dataset.kbRow), col: Number(b.dataset.kbCol) });
  const here = pos(all[at]!);
  let best: number | null = null;
  let score = Infinity;
  all.forEach((b, i) => {
    const p = pos(b);
    let gap: number;
    if (key === 'ArrowRight') gap = p.row === here.row ? p.col - here.col : 0;
    else if (key === 'ArrowLeft') gap = p.row === here.row ? here.col - p.col : 0;
    else if (key === 'ArrowDown') gap = p.col === here.col ? p.row - here.row : 0;
    else gap = p.col === here.col ? here.row - p.row : 0;
    if (gap > 0 && gap < score) { score = gap; best = i; }
  });
  return best;
}

interface Props {
  /** What is reacted to, as the thread names it, for the dialog's name ("Alex's post", "Mrs. Hooligan's Whoops!"). */
  readonly subject: string;
  readonly as: MyCharacter | null;
  /** The kinds the player has sent on this post (an own kind: aria-disabled, with the tooltip on a press). */
  readonly own: readonly MyReaction[];
  /** The kinds waiting out their grace on this screen: drawn as the player's own, and pressed they are undone. */
  readonly pending: readonly Pending[];
  /** The row's press (reactions.css, Reactions.tsx `start`): starts the kind's grace. The picker closes when it is held. */
  readonly press: (kind: string) => 'held' | 'busy';
  /** The row's undo of a pending kind. */
  readonly undo: (kind: string) => void;
  /** The reactions cards added to this post: the live ones are listed in their quadrant's group, after the instance's (an ended one is not offered). */
  readonly local?: readonly LocalKind[];
  /** Offer only the kinds not yet on the post (a card that draws the reactions opens it so, `CardUi.drawsReactions`): the kinds in `onPost` and every kind a card added to the post are left out. */
  readonly onlyNew?: true;
  /** The kinds on the post now, as its chips show them: what `onlyNew` leaves out. */
  readonly onPost?: readonly string[];
  /** A refusal already given (a tile pressed in the row was refused): shown as the picker opens, in the alert. */
  readonly refusal?: string | null;
  /** The post's reactions row, which the picker opens by. */
  readonly anchor: RefObject<HTMLElement | null>;
  readonly onClose: (refocus: boolean) => void;
  /** A landed kind was pressed: it can't be taken back, and the row sounds it. */
  readonly dead?: () => void;
}

export function Picker({ subject, as, own, pending, local = [], onlyNew, onPost = [], press, undo, refusal: given = null, anchor, onClose, dead }: Props) {
  const { instance, ui, settings } = useKayfa();
  const secrets = useSecrets();
  const [placed, setPlaced] = useState<Placed | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [refusal, setRefusal] = useState<string | null>(given);
  /* The tooltip of an own sent kind: the kind it stands on, the button it stands by, and a count that restarts its 3 seconds. */
  const [tipKind, setTipKind] = useState<string | null>(null);
  const [tipOpen, setTipOpen] = useState(false);
  const [tipRestart, setTipRestart] = useState(0);
  const tipAt = useRef<HTMLElement | null>(null);
  const countId = useId();
  const describedId = useId();
  const cap = settings.reactionCap;
  const sentKinds = new Set(own.map((o) => o.kind));
  const waiting = new Set(pending.map((p) => p.kind));
  /* What counts toward the cap: sent and pending alike. */
  const kinds = new Set([...sentKinds, ...waiting]);
  const left = Math.max(0, cap - kinds.size);
  const columns = KIND_COLUMNS[placed === 'sheet' ? 'sheet' : 'popover'];
  const buttons = () => [...(grid.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];

  /* The grid tip (tips/store.ts): the first time a picker opens, over it, with the grid in the cut-out; the layer is already open, and the store lets a tip about the open layer's own contents through. */
  useTip('grid', grid, { when: left > 0 });

  const move = (e: KeyboardEvent) => {
    const all = buttons();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (all.length === 0 || at < 0) return;
    let to: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp') to = target(e.key, all, at) ?? at;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = all.length - 1;
    if (to === null) return;
    e.preventDefault();
    all.forEach((b, i) => { b.tabIndex = i === to ? 0 : -1; });
    all[to]!.focus();
  };

  const choose = (kind: string, el: HTMLElement) => {
    setRefusal(null);
    /* Pending: the same press again is the undo, and the picker stays. */
    if (waiting.has(kind)) { undo(kind); return; }
    /* Sent: it can't be taken back. The tooltip says so and the picker stays; a press while it is open restarts its 3 seconds. */
    if (sentKinds.has(kind)) {
      dead?.();
      tipAt.current = el;
      if (tipOpen && tipKind === kind) setTipRestart((n) => n + 1); else { setTipKind(kind); setTipOpen(true); }
      return;
    }
    if (press(kind) === 'held') onClose(true);
  };

  let first = true;
  /* A quadrant's kinds: the instance's, then the ones cards added to this post that are still live. */
  const taken = onlyNew ? new Set(onPost) : null;
  const kindsOf = (q: Quadrant) => [
    ...offeredReactions(instance).filter((r) => r.quadrant === q && !taken?.has(r.key)).map((r) => ({ key: r.key, emoji: r.emoji, name: `${readable(r.key)}, ${ui.quadrantLabels[q]}` })),
    ...local.filter((k) => k.quadrant === q && !k.ended && !onlyNew).map((k) => ({ key: k.key, emoji: k.emoji, name: localName(k.emoji, ui.quadrantLabels[q], secrets) })),
  ];
  const at = cells(GRID.map((q) => kindsOf(q).length), columns);
  return (
    <Overlay
      title={<span>React</span>} label={`React to ${subject}`} surface="react" className="kb-picker" sounds="pane"
      describedBy={describedId} anchor={anchor} sheetBelow={POPOVER_ROOM} onPlace={setPlaced} onClose={() => onClose(true)}
      aside={<span id={countId} className="kb-picker-left" role="status">{left} of {cap} left</span>}
    >
      {/* What the dialog is described by: the count, and the mask the reaction goes out under (the HUD's, which the overlay dims). */}
      <span id={describedId} hidden>{left} of {cap} left{as ? `, reacting as ${as.name}` : ''}</span>
      <div className="kb-picker-body" onKeyDown={move}>
        {left === 0 && <p className="kb-picker-none">You have left all {cap} of your reactions on this post. You cannot leave another.</p>}
        {left > 0 && (
          <div className="kb-picker-field">
            <span className="kb-picker-axis" data-kb-axis="top" aria-hidden="true">Excited</span>
            <div ref={grid} className="kb-picker-grid" data-kb-columns={columns} style={{ '--kb-picker-columns': columns } as CSSProperties}>
              {GRID.map((q, qi) => {
                const cls = ui.quadrantClasses?.[q];
                const worn = cls === undefined ? undefined : ({
                  '--kb-picker-large': `var(--kb-glass-class-${cls}-large)`,
                  '--kb-picker-fill': `var(--kb-glass-class-${cls}-fill)`,
                } as CSSProperties);
                return (
                  <div key={q} className="kb-picker-quad" role="group" aria-labelledby={`${countId}-${q}`} data-kb-quadrant={q} style={worn}>
                    <div id={`${countId}-${q}`} className="kb-picker-label kb-glass-display">{ui.quadrantLabels[q]}</div>
                    <div className="kb-picker-kinds">
                      {kindsOf(q).map((r, ki) => {
                        const yours = sentKinds.has(r.key);
                        const waits = waiting.has(r.key);
                        /* A kind already left is shut (aria-disabled), so it is not lit; every other is a control on the glass's lit state, which draws its hover and its keys. */
                        /* The grid is drawn only with a slot left, so every kind in it is pressable; the player's own are aria-disabled so they can be reached. */
                        const tab = first;
                        first = false;
                        return (
                          <button
                            key={r.key} type="button" className={yours ? 'kb-picker-kind' : 'kb-picker-kind kb-glass-lit'} aria-disabled={yours ? 'true' : undefined} tabIndex={tab ? 0 : -1}
                            data-kb-reaction={r.key} data-kb-row={at[qi]![ki]!.row} data-kb-col={at[qi]![ki]!.col} data-kb-own={yours || waits ? '' : undefined} data-kb-pending={waits ? '' : undefined}
                            aria-label={`${r.name}${waits ? ', your reaction, sending. Press again to undo' : yours ? ', your reaction' : ''}`}
                            onClick={(e) => choose(r.key, e.currentTarget)}
                          >
                            <span aria-hidden="true"><EmojiText text={r.emoji} /></span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <span className="kb-picker-axis" data-kb-axis="bottom" aria-hidden="true">Low-key</span>
            <span className="kb-picker-cross" data-kb-cross="across" aria-hidden="true" />
            <span className="kb-picker-cross" data-kb-cross="down" aria-hidden="true" />
          </div>
        )}
        {refusal && <RefusalLine className="kb-notice kb-picker-refusal" data-kb-tone="refusal">{refusal}</RefusalLine>}
        {left > 0 && <p className="kb-picker-hint">Arrow keys move, Enter reacts. Outlined: yours.</p>}
      </div>
      {/* Mounted from the first press on, so its exit plays when it closes, and keyed by the last kind pressed (see Reactions.tsx). */}
      {tipKind !== null && <Tooltip key={tipKind} anchor={tipAt} open={tipOpen} onClose={() => setTipOpen(false)} restart={tipRestart}>{CANT_TAKE_BACK}</Tooltip>}
    </Overlay>
  );
}
