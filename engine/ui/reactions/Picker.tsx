/**
 * The reaction picker: a 2x2 grid shaped like the circumplex (excited at the top, negative on the
 * left), each quadrant a group of its emoji, as the React board draws it
 * (docs/research/2026-10-29-two-worlds/03-react.html): a glass overlay (engine/ui/glass/Overlay.tsx)
 * on the `react` smoke, named for the post it reacts to, with the count in its bar and, while a
 * reaction is left, the control hints at its foot, under the reactions and staying while those scroll (the overlay's `foot`): the arrows Move
 * and Enter React, drawn as keys (engine/ui/glass/ControlHints.tsx says when they show). Each quadrant wears the class the instance gives it (`InstanceUi.quadrantClasses`): its
 * tint, and its label in the class's large text.
 *
 * Each quadrant is laid by `layQuadrant` (./layout.ts) from its instance kinds and its live card kinds: `columns`,
 * where card kinds stand in stacks beside the instance's block, or `rows` once the quadrant's measured width (a
 * ResizeObserver; `quadrantWidth` until it has been measured or where there is none) cannot hold the stacks. The
 * tiles are drawn at the boxes `boxes` gives them. A retired kind is not offered (`offeredReactions`). Beside the side
 * HUD (glass/side.ts) a quadrant is one row where each tile keeps 44px, 60px from 150% text up, where the emoji have grown.
 *
 * One tab stop; the arrow keys call `step` over those boxes, so they move as the grid looks, into the quadrant
 * beside, above or below (the card kinds are reached like any kind), Home and End to the first and last. A held Enter
 * presses a kind once at most: its repeats do nothing until the key has been let go. Where the window has the popover's room (its
 * 540px with the phone's 16px gutters, and by its post the height for a whole row of reactions) the picker opens by its post; in a
 * narrower or shorter window (a phone, either way up) it is a sheet above the HUD, or over it where the room above it is too short as well;
 * beside the side HUD it is always a sheet, from the rail to the window's right edge. The overlay holds focus and Tab, closes on Esc, Close or a
 * press on the dimmed page, and returns focus to React; a choice made closes it at once (it starts the row's grace, which sends nothing yet).
 * A kind the player has already sent is aria-disabled and not disabled: the arrow keys reach it, and a press shows the glass tooltip
 * "Reactions can't be taken back." and leaves the picker open. A pending kind is drawn as theirs, and a press on it undoes it. The first time it opens, the grid tip is drawn over it (engine/ui/tips).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { useKayfa } from '../context.tsx';
import type { MyCharacter, MyReaction } from '../data/api.ts';
import type { Pending } from './mine.ts';
import type { Quadrant } from '../../rules/types.ts';
import { offeredReactions } from '../../rules/instance.ts';
import { Overlay, type Placed } from '../glass/Overlay.tsx';
import { useTip } from '../tips/Tips.tsx';
import { CANT_TAKE_BACK, localName, readable } from './Reactions.tsx';
import { EmojiText, useSecrets } from '../emoji/SecretEmoji.tsx';
import { ControlHints, Tooltip, type ControlHint } from '../glass/index.ts';
import type { LocalKind } from '../cards/plays.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { boxes, layQuadrant, quadrantWidth, step, type Box, type QuadrantLayout } from './layout.ts';
import { useSideHud } from '../glass/side.ts';
import { useTextSize } from '../appearance.ts';

/** Top-left, top-right, bottom-left, bottom-right. */
const GRID: readonly Quadrant[] = ['excitedNegative', 'excitedPositive', 'boredNegative', 'calmPositive'];
/** The popover's width, the board's: reactions.css draws it at this (Reactions.test.tsx holds the two together). */
export const POPOVER_WIDTH = 540;
/** The room the popover needs: its width with the phone's 16px gutters either side. */
export const POPOVER_ROOM = POPOVER_WIDTH + 2 * 16;
/** The narrowest a tile may be for a quadrant to stand in one row beside the side HUD: at 100% text, and from LARGE_TEXT up. */
const ACROSS = 44;
const ACROSS_AT_LARGE_TEXT = 60;
const LARGE_TEXT = 150;
/** What the keys do here (the grid's `onKey`, and a button's own Enter). */
const HINTS: readonly ControlHint[] = [{ keys: ['arrows'], label: 'Move' }, { keys: ['enter'], label: 'React' }];

/** The smallest whole number of equal tracks along one axis that every fraction in `values` lands on (a box's edge, as a share of the quadrant). The loop ends: every value is a ratio of the layout's own small counts. */
function tracks(values: readonly number[]): number {
  let d = 1;
  while (!values.every((v) => Math.abs(v * d - Math.round(v * d)) < 1e-6)) d++;
  return d;
}

/** Where a quadrant's tiles stand in the grid of its `.kb-picker-kinds`: each box as a share of the quadrant, as grid lines over the fewest equal tracks that hold them. */
function placing(local: readonly Box[]) {
  const dx = tracks(local.flatMap((b) => [b.x, b.w]));
  const dy = tracks(local.flatMap((b) => [b.y, b.h]));
  const units = local.length === 0 ? 1 : Math.round(1 / Math.min(...local.map((b) => b.h)));
  return {
    dx, dy, units,
    at: local.map((b): CSSProperties => ({
      gridColumn: `${Math.round(b.x * dx) + 1} / span ${Math.round(b.w * dx)}`,
      gridRow: `${Math.round(b.y * dy) + 1} / span ${Math.round(b.h * dy)}`,
    })),
  };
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
  const heldFocus = useRef<HTMLElement | null>(null);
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
  /* The width each quadrant's tiles share as drawn, once measured; until then, and where there is no ResizeObserver, the width the layout module guesses for the place. */
  const [measured, setMeasured] = useState<readonly (number | undefined)[]>([]);
  const side = useSideHud();
  const size = useTextSize();
  const across = side ? (size >= LARGE_TEXT ? ACROSS_AT_LARGE_TEXT : ACROSS) : undefined;
  /* Beside the side HUD the picker is a sheet from the start, over the room right of the rail (frame/Hud.tsx publishes its width), so the first draw already has its rows. */
  const guess = side
    ? quadrantWidth('side', window.innerWidth - (parseFloat(document.documentElement.style.getPropertyValue('--kb-hud-side')) || 0))
    : quadrantWidth(placed === 'sheet' ? 'sheet' : 'popover', window.innerWidth);
  const buttons = () => [...(grid.current?.querySelectorAll<HTMLButtonElement>('button[data-kb-reaction]') ?? [])];

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !grid.current) return;
    const watch = new ResizeObserver((entries) => {
      setMeasured((was) => {
        let next: (number | undefined)[] = was as (number | undefined)[];
        for (const entry of entries) {
          const q = Number((entry.target as HTMLElement).dataset.kbSlot);
          const width = entry.contentRect.width;
          if (width > 0 && next[q] !== width) { if (next === was) next = [...was]; next[q] = width; }
        }
        return next;
      });
    });
    grid.current.querySelectorAll('.kb-picker-kinds').forEach((el) => watch.observe(el));
    return () => watch.disconnect();
  }, [left > 0, placed]);

  /* The grid tip (tips/store.ts): the first time a picker opens, over it, with the grid in the cut-out; the layer is already open, and the store lets a tip about the open layer's own contents through. */
  useTip('grid', grid, { when: left > 0 });

  const onKey = (e: KeyboardEvent) => {
    const all = buttons();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (all.length === 0 || at < 0) return;
    /* A native button clicks on every Enter keydown, so a held one (the Enter that opened the picker, above all) would press the kind again at each repeat. Prevented, the repeat makes no click; the next Enter after the key is let go does. */
    if (e.key === 'Enter' && e.repeat) { e.preventDefault(); return; }
    let to: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp') to = step(boxes(layouts).flat(), at, e.key) ?? at;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = all.length - 1;
    if (to === null) return;
    e.preventDefault();
    all.forEach((b, i) => { b.tabIndex = i === to ? 0 : -1; });
    all[to]!.focus();
  };

  /* One tab stop, whatever the layout does: the tile with focus, else the one that already held it, else the first. A card kind landing re-lays the grid and leaves focus where it was. */
  useLayoutEffect(() => {
    const all = buttons();
    const stop = all.find((b) => b === document.activeElement) ?? all.find((b) => b.tabIndex === 0) ?? all[0];
    all.forEach((b) => { b.tabIndex = b === stop ? 0 : -1; });
    /* The tile that held focus was ended and is gone, and focus went with it (to the body): it goes to the stop, so the keys still work. Focus that had moved elsewhere (Close, the tooltip) stays there. */
    if (heldFocus.current && !heldFocus.current.isConnected && (!document.activeElement || document.activeElement === document.body)) stop?.focus();
    /* What the next draw checks against: the tile that has focus now, or none, so a tile left long ago never pulls focus back. */
    heldFocus.current = all.find((b) => b === document.activeElement) ?? null;
  });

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

  /* A quadrant's kinds: the instance's, then the ones cards added to this post that are still live. */
  const taken = onlyNew ? new Set(onPost) : null;
  /* The first tile starts as the tab stop so the overlay has a tile to focus as it opens (it looks for a tabbable one before this component's layout effect runs); from then on the layout effect owns the stop. */
  let first = true;
  const kindsOf = (q: Quadrant) => [
    ...offeredReactions(instance).filter((r) => r.quadrant === q && !taken?.has(r.key)).map((r) => ({ key: r.key, emoji: r.emoji, name: `${readable(r.key)}, ${ui.quadrantLabels[q]}` })),
    ...local.filter((k) => k.quadrant === q && !k.ended && !onlyNew).map((k) => ({ key: k.key, emoji: k.emoji, name: localName(k.emoji, ui.quadrantLabels[q], secrets), card: true })),
  ];
  const lists = GRID.map(kindsOf);
  const layouts = GRID.map((_, qi) => {
    const list = lists[qi]!;
    const cards = list.filter((k) => 'card' in k).length;
    return layQuadrant(list.length - cards, cards, measured[qi] ?? guess, across);
  }) as [QuadrantLayout, QuadrantLayout, QuadrantLayout, QuadrantLayout];
  const placed4 = boxes(layouts).map((q, qi) => q.map((b) => ({ ...b, x: b.x - (qi % 2), y: b.y - Math.floor(qi / 2) })));
  return (
    <Overlay
      title={<span>React</span>} label={`React to ${subject}`} surface="react" className="kb-picker" sounds="pane"
      describedBy={describedId} anchor={anchor} sheetBelow={POPOVER_ROOM} onPlace={setPlaced} onClose={() => onClose(true)}
      aside={<span id={countId} className="kb-picker-left" role="status">{left} of {cap} left</span>}
      foot={left > 0 ? <ControlHints hints={HINTS} /> : undefined}
    >
      {/* What the dialog is described by: the count, and the mask the reaction goes out under (the HUD's, which the overlay dims). */}
      <span id={describedId} hidden>{left} of {cap} left{as ? `, reacting as ${as.name}` : ''}</span>
      <div className="kb-picker-body" onKeyDown={onKey}>
        {left === 0 && <p className="kb-picker-none">You have left all {cap} of your reactions on this post. You cannot leave another.</p>}
        {left > 0 && (
          <div className="kb-picker-field">
            <span className="kb-picker-axis" data-kb-axis="top" aria-hidden="true">Excited</span>
            <div ref={grid} className="kb-picker-grid" onFocus={(e) => { heldFocus.current = e.target; }}>
              {GRID.map((q, qi) => {
                const cls = ui.quadrantClasses?.[q];
                const place = placing(placed4[qi]!);
                const worn = cls === undefined ? undefined : ({
                  '--kb-picker-large': `var(--kb-glass-class-${cls}-large)`,
                  '--kb-picker-fill': `var(--kb-glass-class-${cls}-fill)`,
                } as CSSProperties);
                return (
                  <div key={q} className="kb-picker-quad" role="group" aria-labelledby={`${countId}-${q}`} data-kb-quadrant={q} data-kb-layout={layouts[qi]!.mode} style={worn}>
                    <div id={`${countId}-${q}`} className="kb-picker-label kb-glass-display">{ui.quadrantLabels[q]}</div>
                    <div
                      className="kb-picker-kinds" data-kb-slot={qi}
                      style={{ gridTemplateColumns: `repeat(${place.dx}, 1fr)`, gridTemplateRows: `repeat(${place.dy}, 1fr)`, '--kb-picker-units': place.units } as CSSProperties}
                    >
                      {lists[qi]!.map((r, ki) => {
                        const yours = sentKinds.has(r.key);
                        const waits = waiting.has(r.key);
                        /* A kind already left is shut (aria-disabled), so it is not lit; every other is a control on the glass's lit state, which draws its hover and its keys. */
                        /* The grid is drawn only with a slot left, so every kind in it is pressable; the player's own are aria-disabled so they can be reached. */
                        const tab = first;
                        first = false;
                        return (
                          <button
                            key={r.key} type="button" className={yours ? 'kb-picker-kind' : 'kb-picker-kind kb-glass-lit'} aria-disabled={yours ? 'true' : undefined} tabIndex={tab ? 0 : -1}
                            data-kb-reaction={r.key} data-kb-card={'card' in r ? '' : undefined} style={place.at[ki]} data-kb-own={yours || waits ? '' : undefined} data-kb-pending={waits ? '' : undefined}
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
      </div>
      {/* Mounted from the first press on, so its exit plays when it closes, and keyed by the last kind pressed (see Reactions.tsx). */}
      {tipKind !== null && <Tooltip key={tipKind} anchor={tipAt} open={tipOpen} onClose={() => setTipOpen(false)} restart={tipRestart}>{CANT_TAKE_BACK}</Tooltip>}
    </Overlay>
  );
}
