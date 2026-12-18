/**
 * Stub (the effect bands plan, Tasks 1 and 2): the exports the acceptance tests import, doing nothing yet. The build replaces it.
 */
import type { RefObject } from 'react';
import type { Id } from '../data/api.ts';

export type EffectBand = 'ground' | 'surface' | 'thrown' | 'air' | 'screen';

/** Stub: empty. */
export const EFFECT_BANDS: readonly EffectBand[] = [];

/** Stub: all zero. */
export const BAND_Z: Readonly<Record<EffectBand, number>> = { ground: 0, surface: 0, thrown: 0, air: 0, screen: 0 };

export interface SlotKey {
  readonly play: Id;
  readonly at: string;
  readonly piece?: string;
  readonly beneath?: boolean;
}

/** Stub: a detached div. */
export function bandSlot(_area: HTMLElement, _band: EffectBand, _key: SlotKey): HTMLElement {
  return document.createElement('div');
}

/** Stub: does nothing. */
export function dropSlot(_slot: HTMLElement): void {}

/** Stub: always null. */
export function useBand(_host: RefObject<HTMLElement | null>, _band: EffectBand, _key: SlotKey | null): HTMLElement | null {
  return null;
}
