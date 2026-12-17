/**
 * Divided World's event band sounds (docs/plans/2026-12-14-event-band-design.md, section 7): each cue the band asks for, and each class's hit, to the key of its slot in sounds.ts
 * (the files are sounds/event/, written by make.mjs). A hit with no class, the debut's (docs/plans/2026-12-15-debut-band-plan.md, Task 6), takes `cues.hit`, `event.hit-debut`. A move band's six stories each have a hit of their own, `event.hit-move-<story>` (docs/plans/2026-12-17-move-band-design.md, section 6).
 */
import type { InstanceUi } from '../../../engine/ui/types.ts';

const STORIES = ['land', 'met', 'drain', 'struck', 'short', 'handover'] as const;
const CLASSES = ['face', 'heel', 'jabroni', 'technician', 'tweener', 'lurker'] as const;

export const eventBand: NonNullable<InstanceUi['eventBand']> = Object.freeze({
  cues: Object.freeze({ open: 'event.open', latch: 'event.latch', blade: 'event.blade', arrive: 'event.arrive', empty: 'event.empty', hit: 'event.hit-debut' }),
  hits: Object.freeze(Object.fromEntries(CLASSES.map((c) => [c, `event.hit-${c}`]))),
  moveHits: Object.freeze(Object.fromEntries(STORIES.map((s) => [s, `event.hit-move-${s}`]))),
});
