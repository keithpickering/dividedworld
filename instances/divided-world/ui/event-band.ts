/**
 * Divided World's event band sounds (docs/plans/2026-12-14-event-band-design.md, section 7): each cue the band asks for, and each class's hit, to the key of its slot in sounds.ts
 * (the files are sounds/event/, written by make.mjs). A class this map leaves out takes `cues.hit`, which it names none of, so it is silent.
 */
import type { InstanceUi } from '../../../engine/ui/types.ts';

const CLASSES = ['face', 'heel', 'jabroni', 'technician', 'tweener', 'lurker'] as const;

export const eventBand: NonNullable<InstanceUi['eventBand']> = Object.freeze({
  cues: Object.freeze({ open: 'event.open', latch: 'event.latch', blade: 'event.blade', arrive: 'event.arrive', empty: 'event.empty' }),
  hits: Object.freeze(Object.fromEntries(CLASSES.map((c) => [c, `event.hit-${c}`]))),
});
