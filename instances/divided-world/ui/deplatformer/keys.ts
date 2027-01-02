/**
 * Deplatformer's keys, heard on the stage and handed to hands.ts (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). Whoever
 * draws the stage (the story's, and Task 8's cover) listens with this. macOS swallows the keyups of keys held while Command is, so
 * Command pressed lets go of everything, as a blur does; a pause does so in the scene.
 */
import type { Hands } from './hands.ts';

/** A button in the stage keeps the keys that press it, and no others: arrows and WASD steer on. */
const pressesIt = (e: KeyboardEvent) => e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter');

export function listenKeys(el: HTMLElement, hands: Hands, on: { escape?: () => void; letGo?: () => void } = {}): () => void {
  const down = (e: KeyboardEvent) => {
    if (e.code === 'MetaLeft' || e.code === 'MetaRight') return hands.drop();
    if (e.code === 'Escape' && on.escape) {
      e.preventDefault();
      return on.escape();
    }
    if (e.code === 'KeyX' && on.letGo && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) return on.letGo();
    if (pressesIt(e)) return;
    if (hands.down(e)) e.preventDefault();
  };
  const up = (e: KeyboardEvent) => {
    if (hands.up(e) && !pressesIt(e)) e.preventDefault();
  };
  const blur = () => hands.drop();
  el.addEventListener('keydown', down);
  el.addEventListener('keyup', up);
  el.addEventListener('blur', blur);
  return () => {
    el.removeEventListener('keydown', down);
    el.removeEventListener('keyup', up);
    el.removeEventListener('blur', blur);
  };
}
