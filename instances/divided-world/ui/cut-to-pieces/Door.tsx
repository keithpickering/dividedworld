/**
 * What the engine mounts for Cut to Pieces' row cover: the puzzle (Cover.tsx), whose code loads the first time a post wears the card. The engine hides a row behind a plain cover until its cover has loaded
 * (engine/ui/thread/cover.tsx), which is right for a post that is to stay hidden. One about to be cut is shown until the blade (the design's glimpse), so it stands while the code loads too, or it would blink out and back.
 * It is `inert` all the while, as it is until the cut. Where there is no cut to come (a puzzle begun, motion reduced), it was never to be shown, and the engine's plain cover stands.
 */
import { lazy, Suspense, useLayoutEffect, useState, type ComponentType } from 'react';
import { readerMemory } from '../../../../engine/ui/cards/reader-memory.ts';
import type { CoverProps } from '../../../../engine/ui/cards/types.ts';
import { useFeel } from '../../../../engine/ui/glass/motion.ts';

/** The post is busy (`CoverProps.settling`) until the puzzle is there to say it itself. */
function Loads({ settling }: Pick<CoverProps, 'settling'>) {
  useLayoutEffect(() => { settling(true); return () => settling(false); }, [settling]);
  return null;
}

export function doorOf(load: () => Promise<{ default: ComponentType<CoverProps> }>): ComponentType<CoverProps> {
  const Puzzle = lazy(load);
  return function CutToPiecesDoor(props: CoverProps) {
    const still = useFeel() === null;
    const play = props.plays[0];
    /* As the puzzle itself decides whether it is cut, and read once as it does. */
    const [shows] = useState(() => {
      if (!play || props.released?.has(play.id)) return true;
      const begun = !props.moment && readerMemory(play.id, (raw) => raw).get() !== null;
      return !begun && !still && typeof IntersectionObserver === 'function';
    });
    return shows ? <Suspense fallback={<Loads settling={props.settling} />}><Puzzle {...props} /></Suspense> : <Puzzle {...props} />;
  };
}
