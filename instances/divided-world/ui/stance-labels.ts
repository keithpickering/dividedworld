/**
 * What this instance calls each stance a staff character takes toward the crowd at its daily meeting, as a staff profile's Crowd Response section names it
 * (`InstanceUi.stanceLabels`). The engine knows the three stances (`engine/system/recap.ts`); the words are the instance's.
 */
import type { Stance } from '../../../engine/system/recap.ts';

export const stanceLabels: Readonly<Record<Stance, string>> = Object.freeze({
  listen: 'Listening',
  doubleDown: 'Doubling down',
  shrug: 'Shrugging',
});
