/**
 * AdFlock's sounds, as the toys play them (docs/plans/2026-12-19-adflock-toys-plan.md, Task 4): the slots are in ui/sounds.ts, written by ui/sounds/adflock/make.mjs;
 * these are the names and numbers the toys use to pick and play them.
 */
import { alertOf, type Ad, type Alert } from './ads.ts';

/** The slot an ad's pop-up plays on arriving: its look's alert (`alertOf`), or the ad's own `alert`, under `adflock.`. */
export const alertKey = (ad: Ad): string => `adflock.${alertOf(ad)}`;

/** The group the alerts share, so a flock arriving together is one family of voices and not a pile of them. */
export const ALERT_GROUP = 'adflock.alerts';
/** How many alerts of the group sound at once; the rest of a flock arrives silent. */
export const ALERT_VOICES = 3;
/** The rate a dodging pop-up's sound plays at: a hurried version of its own. */
export const DODGE_RATE = 1.5;
/** The Wiggler's squeak rate for a count of pink segments: it climbs with the count and stays at the fourth step beyond it. */
export const squeakRate = (pink: number): number => [1, 1.12, 1.25, 1.4][Math.min(pink, 3)]!;
/** How long the Wiggler's landing is heard, in milliseconds. */
export const LANDING_MS = 900;
/** The landing's caption: it is played with the steel chair's can-settle sounds, which carry no words of their own that fit. */
export const LANDING_CAPTION = 'Wiggler lands somewhere';

/** The four alerts a window can arrive with. */
export const ALERTS: readonly Alert[] = ['chord', 'ding', 'chimes', 'error'];
/**
 * The alert a window plays on arriving. A toy ad keeps its own (`alertOf`); every other ad's is drawn at random from the four, never `last`, the alert played just before it.
 * One random is used for a drawn alert, none for a toy's.
 */
export const drawAlert = (ad: Ad, random: () => number, last?: Alert): Alert => {
  if (ad.toy) return alertOf(ad);
  const from = ALERTS.filter((a) => a !== last);
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))]!;
};
/** One alert for each ad, in order, each avoiding the one before it (the first, `before`). */
export const drawAlerts = (ads: readonly Ad[], random: () => number, before?: Alert): Alert[] => {
  const out: Alert[] = [];
  let last = before;
  for (const a of ads) { last = drawAlert(a, random, last); out.push(last); }
  return out;
};
