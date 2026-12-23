/**
 * What the slot of a machine move sells, with its price as the move landed, read once for a page (see `batchedRead`). Apart from move-words.ts so that file stays pure, which the node
 * runner tests.
 */
import { useEffect, useState } from 'react';
import { moveKind } from '../../system/moves.ts';
import { useKayfa } from '../context.tsx';
import type { KayfaApi, MoveSlot } from '../data/api.ts';
import { batchedRead } from './batched-read.ts';

interface Item { readonly act: string | null; readonly slot: string }
const movedSlot = batchedRead<KayfaApi, Item, MoveSlot>((api, items) => api.moveSlots(items), (i) => i.act ?? i.slot);

/**
 * The slot a move is about, asked for by the move's Act when it has landed, else by the slot it will act on: null until read, for a kind that names no slot, and when the read fails or
 * answers nothing, so a sentence says "a slot" rather than guess.
 */
export function useMoveSlot(kind: string, params: Readonly<Record<string, unknown>>, act: string | null | undefined): MoveSlot | null {
  const { api } = useKayfa();
  const slot = moveKind(kind)?.derived?.includes('slotName') === true && typeof params['slot'] === 'string' ? params['slot'] : null;
  const key = slot === null ? null : `${act ?? ''}|${slot}`;
  /* The answer is kept with the move it was read for, so a sentence handed another move shows nothing of the one before while the next is read. */
  const [got, setGot] = useState<{ readonly key: string; readonly answer: MoveSlot } | null>(null);
  useEffect(() => {
    if (slot === null || key === null) return;
    let live = true;
    setGot(null);
    void movedSlot(api, { slot, act: act ?? null }).then((answer) => { if (live && answer) setGot({ key, answer }); });
    return () => { live = false; };
  }, [api, slot, act, key]);
  return got !== null && got.key === key ? got.answer : null;
}
