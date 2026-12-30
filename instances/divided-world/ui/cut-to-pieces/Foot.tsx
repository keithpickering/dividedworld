/**
 * Under the puzzle (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4): how many pieces are in place, and the way through by words. The status stands whether the group is open or not, since a live region that is
 * made as it speaks says nothing; shut, it is for a screen reader alone.
 */
import { useId, type Ref } from 'react';
import { BoardButton } from '../../../../engine/ui/button/BoardButton.tsx';
import type { Key } from './words.ts';

const ARROWS = [['left', 'Left', '◀'], ['up', 'Up', '▲'], ['down', 'Down', '▼'], ['right', 'Right', '▶']] as const;

export function Foot({ placed, of, open, held, said, onToggle, onKey, onAgain, ref }: {
  readonly placed: number; readonly of: number; readonly open: boolean; readonly held: boolean; readonly said: string;
  readonly onToggle: () => void; readonly onKey: (key: Key) => void; readonly onAgain: () => void; readonly ref?: Ref<HTMLDivElement>;
}) {
  const id = useId();
  const button = (label: string, onClick: () => void, more?: Record<string, unknown>) => (
    <BoardButton type="button" size="small" press="quiet" onClick={onClick} {...more}>{label}</BoardButton>
  );
  return (
    <div className="dw-cut-foot" ref={ref}>
      <div className="dw-cut-bar">
        <span>{placed} of {of} in place</span>
        {button('Solve by words', onToggle, { 'aria-expanded': open, 'aria-controls': open ? id : undefined })}
      </div>
      <p className={open ? 'dw-cut-said' : 'kb-visually-hidden'} role="status">{said}</p>
      {open && (
        <div className="dw-cut-pad" id={id} role="group" aria-label="Solve by words">
          {ARROWS.map(([key, name, mark]) => (
            <BoardButton key={key} type="button" size="small" press="quiet" aria-label={name} onClick={() => onKey(key)}><span aria-hidden="true">{mark}</span></BoardButton>
          ))}
          {button(held ? 'Drop it' : 'Pick up', () => onKey('go'))}
          {button('Put back', () => onKey('back'))}
          {button('Say again', onAgain)}
        </div>
      )}
    </div>
  );
}
