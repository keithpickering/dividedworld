/**
 * The haze's loop, as a window reads it (docs/plans/2026-12-10-haze-motion-plan.md, Task 6). The controller (haze-motion.ts) is the page's one; a window
 * does not make one. `HazeMotionContext` lets a test hand a window a stand-in; with no provider, which is every page a player sees, the page's own is used.
 *
 * `useHazeMotionStatus` is what a smoke calls: it asks the controller for the field's loop at the player's Smoke level, asks again when what the answer depends
 * on changes (the loop's size class, the player's Motion setting, which the controller keys its remembered no on), and follows the status it reports.
 */
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { subscribeMotion } from '../appearance.ts';
import type { FieldMotion } from '../types.ts';
import { hazeMotion, type HazeMotion, type HazeMotionStatus, type SmokeLevel } from './haze-motion.ts';

export const HazeMotionContext = createContext<HazeMotion | null>(null);

/** The controller a window talks to: the provider's, else the page's. */
export function useHazeMotion(): HazeMotion {
  return useContext(HazeMotionContext) ?? hazeMotion();
}

/** A count of the changes to the player's Motion setting and the device's, so a window asks again on one without reading the media query at every render. */
let motionChanges = 0;
const subscribeMotionChanges = (onChange: () => void) => subscribeMotion(() => { motionChanges++; onChange(); });
const motionEpoch = () => motionChanges;

/**
 * `asks` false follows the status without asking: the controller is shared, so a request from a window that does not own the loop (a smoke at another level, or
 * one with no recipe) would tear it down for the page. Only the window that owns the canvas asks (Smoke.tsx, `loop: 'owner'`).
 */
export function useHazeMotionStatus(motion: { readonly wide: FieldMotion; readonly narrow?: FieldMotion } | undefined, level: SmokeLevel, narrow: boolean, asks = true): HazeMotionStatus {
  const controller = useHazeMotion();
  const epoch = useSyncExternalStore(subscribeMotionChanges, motionEpoch, () => 0);
  useEffect(() => { if (asks) controller.request(motion, level); }, [controller, motion, level, narrow, epoch, asks]);
  return useSyncExternalStore(controller.onStatus, controller.status, () => 'still');
}
