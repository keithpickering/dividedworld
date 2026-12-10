/**
 * The haze's loop, as a window reads it (docs/plans/2026-12-10-haze-motion-plan.md, Task 6). The controller (haze-motion.ts) is the page's one; a window
 * does not make one. `HazeMotionContext` lets a test hand a window a stand-in; with no provider, which is every page a player sees, the page's own is used.
 *
 * `useHazeMotionState` is what a smoke calls: it follows the status the controller reports and asks for nothing. `HazeLoop` is the one that asks.
 */
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { subscribeMotion, useSmokeLevel } from '../appearance.ts';
import { useKayfa } from '../context.tsx';
import { useFieldEnv } from './field.ts';
import { hazeMotion, type HazeMotion, type HazeMotionStatus } from './haze-motion.ts';

export const HazeMotionContext = createContext<HazeMotion | null>(null);

/** The controller a window talks to: the provider's, else the page's. */
export function useHazeMotion(): HazeMotion {
  return useContext(HazeMotionContext) ?? hazeMotion();
}

/** A count of the changes to the player's Motion setting and the device's, so a window asks again on one without reading the media query at every render. */
let motionChanges = 0;
const subscribeMotionChanges = (onChange: () => void) => subscribeMotion(() => { motionChanges++; onChange(); });
const motionEpoch = () => motionChanges;

/** The status the controller reports, followed. A window that draws the loop reads this; it never asks. */
export function useHazeMotionState(): HazeMotionStatus {
  const controller = useHazeMotion();
  return useSyncExternalStore(controller.onStatus, controller.status, () => 'still');
}

/**
 * The page's one request for the loop, made from the glass root (web/src/App.tsx's `Shell`, once for every screen that draws glass: a glass page, a board page with its
 * HUD, the Lens and the board's pickers over it), so the loop moves wherever glass is drawn and no window has to ask. The controller is shared, so a request from a window
 * that drew no glass, or one fixed at another level, would tear the page's down: no smoke asks, and this is the only place that does. It asks at the player's own
 * Smoke level, and again when what the answer depends on changes (the loop's size class, the player's Motion setting, which the controller keys its remembered no on);
 * at `off`, or for a field with no loop, the controller lets the loop go. Renders nothing.
 */
export function HazeLoop(): null {
  const controller = useHazeMotion();
  const { ui } = useKayfa();
  const { field } = ui.glass.smoke;
  const level = useSmokeLevel();
  const env = useFieldEnv();
  const narrow = env.narrow && field.narrow !== undefined && field.narrow.length > 0;
  const epoch = useSyncExternalStore(subscribeMotionChanges, motionEpoch, () => 0);
  const motion = field.layers.length > 0 ? field.motion : undefined;
  useEffect(() => { controller.request(motion, level); }, [controller, motion, level, narrow, epoch]);
  return null;
}
