/** Stub (acceptance pack): snapshot has the right shape and reads nothing. */
import type { KayfaApi } from '../../engine/ui/data/api.ts';

export interface SnapshotThread { id: string; thread: unknown; pages: unknown[]; profiles: Record<string, unknown>; staff: Record<string, unknown> }
export interface DeckSnapshot { format: 'kayfabb-deck-snapshot/1'; at: string; threads: SnapshotThread[] }

export async function snapshot(api: KayfaApi, options: { threads: readonly string[]; effectCards: readonly string[] }): Promise<DeckSnapshot> {
  return { format: 'kayfabb-deck-snapshot/1', at: '', threads: [] };
}
