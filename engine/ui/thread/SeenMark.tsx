/**
 * The mark on a post a persona read and did not answer (docs/plans/2026-12-29-summoned-staff-design.md, section 4): a small gray eye, on the post's date row
 * just left of its number, and on the ORIGIN box's byline. It is one button named by its words, "Seen by" and each persona once, in the order they passed; a
 * press shows the glass's tooltip with the same words, and so does a mouse resting on it. It never moves or flashes. Who it draws for is the caller's to
 * decide (thread/seen.tsx): none under a veil that hides the post's author.
 */
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { EyeIcon } from '../board/Icons.tsx';
import { Tooltip } from '../glass/Tooltip.tsx';
import './seen.css';

/** "Seen by A", "Seen by A and B", "Seen by A, B and C": each name once, in the order first given. */
export function seenWords(names: readonly string[]): string {
  const once = [...new Set(names)];
  return `Seen by ${once.length < 2 ? once.join('') : `${once.slice(0, -1).join(', ')} and ${once.at(-1)}`}`;
}

export function SeenMark({ names }: { readonly names: readonly string[] }): ReactNode {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [restart, setRestart] = useState(0);
  /* The tooltip holds its words in the page while it is mounted, so it is mounted only from its first open: a page of eyes holds no words of theirs. */
  const [mounted, setMounted] = useState(false);
  /* A mouse is resting on the eye: the tooltip's 3 seconds do not run under it. */
  const [resting, setResting] = useState(false);
  /* Whether a press opened or held the tooltip that is up: the mouse leaving then does not close it. */
  const pressed = useRef(false);
  if (names.length === 0) return null;
  const words = seenWords(names);
  const show = () => { setMounted(true); setOpen(true); };
  const press = () => {
    pressed.current = true;
    /* A press while it is open gives it its time again, and never closes it. */
    if (open) setRestart((n) => n + 1);
    else show();
  };
  /* A touch's emulated hover is no mouse resting on it: the tap's own press opens it. */
  const rest = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    setResting(true);
    if (!open) { pressed.current = false; show(); }
  };
  const leave = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    setResting(false);
    if (!pressed.current) setOpen(false);
  };
  return (
    <span className="kb-seen">
      <button ref={button} type="button" className="kb-seen-button" aria-label={words} onClick={press} onPointerEnter={rest} onPointerLeave={leave}>
        <EyeIcon />
      </button>
      {mounted && <Tooltip anchor={button} open={open} onClose={() => { pressed.current = false; setOpen(false); }} restart={restart} held={resting}>{words}</Tooltip>}
    </span>
  );
}
