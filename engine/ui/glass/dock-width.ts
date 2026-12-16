/**
 * The docked float's width (the Lens's dock, engine/ui/glass/Float.tsx). Pure and importing nothing, so the end-to-end specs read the same
 * rule the page draws by (e2e/board-window.spec.ts) rather than restating it.
 */
/** The dock's widest and narrowest, and the share of the window it takes between them: 460px at 1440, 360px at a tablet's 834. */
export const DOCK_MAX = 460;
export const DOCK_MIN = 360;
const DOCK_SHARE = 0.32;
/** How wide the dock is in a window `viewport` px wide. */
export const dockWidth = (viewport: number): number => Math.round(Math.min(DOCK_MAX, Math.max(DOCK_MIN, viewport * DOCK_SHARE)));
