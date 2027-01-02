/** Deplatformer's bridge: five blocks side by side that give way when stood on (docs/plans/2027-01-01-deplatformer-plan.md, Task 1). Only tower.ts imports it. */
import type { Block, Platform } from './tower.ts';

const BLOCKS = 5;
/** How long a block holds after it is stood on, and how long after giving way it is back, in seconds. */
const HOLD = 0.55;
const BACK = 3.4;
/** How fast a fallen block speeds up, per second per second. */
const FALL = 24;

export const newBlocks = (): Block[] => Array.from({ length: BLOCKS }, () => ({ load: 0, drop: 0, speed: 0, gone: 0 }));

/** The middle of a block, in the platform's frame. */
export const blockMiddle = (p: Platform, i: number): number => ((i + 0.5) / BLOCKS - 0.5) * p.w;
export const blockWidth = (p: Platform): number => p.w / BLOCKS;
/** The block under a place along the bridge; past either end it is the end block. */
export const blockAt = (p: Platform, lx: number): number => Math.max(0, Math.min(BLOCKS - 1, Math.floor((lx / p.w + 0.5) * BLOCKS)));

/** Moves every block on by `dt`. `stoodOn` is the block the body stands on, if it stands on this bridge, and `inTheWay` says whether the body is where a block would come back. */
export function runBridge(blocks: readonly Block[], stoodOn: number | null, dt: number, inTheWay: (i: number) => boolean): void {
  blocks.forEach((block, i) => {
    if (i === stoodOn || block.load > 0) block.load += dt;
    if (block.load > HOLD) {
      block.speed += FALL * dt;
      block.drop += block.speed * dt;
      block.gone += dt;
    }
    if (block.gone > BACK && !inTheWay(i)) Object.assign(block, { load: 0, drop: 0, speed: 0, gone: 0 });
  });
}
