/**
 * The element glass drawn by a screen is mounted in when it must stand outside every jolted part (`[data-kb-jolt]`, jolt.ts):
 * `.kb-glass-host`, a box of the frame's drawn right after the page and before the footer, so what it holds keeps its place in
 * the tab order (after the page's posts, before the footer and the HUD). A transform on a jolted part would pull a fixed
 * descendant to that part's box, so a fixed bar (the thread's new-posts bar) is portaled here, where it still keeps the frame's
 * tokens. Null where a screen is drawn with no frame (stories, tests), and the screen then draws in place.
 */
import { createContext } from 'react';

export const GlassHostCtx = createContext<HTMLElement | null>(null);
