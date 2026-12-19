// STUB (acceptance pack, moment plate, Task 2): the slot's context, which is only a context object. The build replaces this file with the real one (its header comment says what a place that shows a post in a bordered box owes a moment).
import { createContext } from 'react';

export const MomentSlotCtx = createContext<{ readonly plate: HTMLElement | null; readonly frame: HTMLElement | null; readonly keep: boolean } | null>(null);
