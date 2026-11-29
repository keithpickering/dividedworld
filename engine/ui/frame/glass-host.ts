/**
 * The element glass drawn by a screen is mounted in when it must stand outside every jolted part
 * (`[data-kb-jolt]`, engine/ui/frame/jolt.ts): the `.kb-frame` itself. A transform on a jolted part
 * would pull a position:fixed descendant to that part's box, so a fixed bar (the thread's new-posts
 * bar) is portaled here, where it still keeps the frame's tokens. Null where a screen is drawn with
 * no frame (stories, tests), and the screen then draws in place.
 */
import { createContext } from 'react';

export const GlassHostCtx = createContext<HTMLElement | null>(null);
