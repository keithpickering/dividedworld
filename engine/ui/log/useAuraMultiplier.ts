/**
 * What the open window counts by, for the log's readout, or null while it is not known (docs/plans/2026-12-27-aura-multiplier-plan.md, Task 3's note of
 * 2026-12-28). The page holds one boot for as long as it is open, so an old window's figure would stand beside a log read after a settlement. A boot
 * whose window was due to close by the time the log is drawn, or that was read before a settlement the log holds, is read again, for the readout alone.
 * Its answer is kept beside the page's boot, for the next time the log is opened. (The first is judged by the device's clock, the second by nobody's.)
 */
import { useEffect, useMemo, useState } from 'react';
import type { Boot } from '../data/api.ts';
import { useBoot, useBootAgain } from '../boot.tsx';
import { useKayfa } from '../context.tsx';
import { micros } from '../data/log-page.ts';
import type { LogDoc } from '../glass-docs.ts';

/** Whether the window a boot's figure counts for was due to close by `now`. */
function closed(boot: Boot, now: number): boolean {
  const until = boot.auraMultiplierUntil === undefined ? boot.nextSettlementAt : boot.auraMultiplierUntil;
  return until !== null && Date.parse(until) <= now;
}

/** Whether the log holds a settlement the boot was read before, whatever the device's clock says of its window: one on its
 *  first page, or the newest, which the page names where newer lines have pushed it off. */
function behind(boot: Boot, doc: LogDoc): boolean {
  const { lastSettledAt } = boot;
  const later = (end: string | undefined) => end !== undefined && (lastSettledAt === null || micros(end) > micros(lastSettledAt));
  return later(doc.page.log.settlements[0]?.endsAt) || later(doc.page.newestSettlement?.endsAt);
}

/** `doc` is the log's document: each one is judged by the time it is first drawn at. */
export function useAuraMultiplier(doc: LogDoc): number | null {
  const { api } = useKayfa();
  const boot = useBoot();
  const again = useBootAgain();
  const [read, setRead] = useState<{ readonly doc: object; readonly boot: Boot; readonly multiplier: number | null } | null>(null);
  const held = useMemo(() => {
    const newest = again.answer ?? boot;
    const multiplier = newest?.auraMultiplier ?? null;
    /* With no end known, the window may have closed since: only a boot read for this document says. */
    return { multiplier, stale: newest !== null && multiplier !== null && (newest.auraMultiplierUntil === null || closed(newest, api.now()) || behind(newest, doc)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out once for each document, as it is first drawn
  }, [api, boot, again, doc]);
  useEffect(() => {
    if (!held.stale || boot === null) return;
    let live = true;
    void api.boot().then((answer) => {
      if (!live || answer.account !== boot.account) return;
      again.answer = answer;
      /* A settlement that is due and not yet applied still answers the window before's. */
      setRead({ doc, boot, multiplier: closed(answer, api.now()) ? null : answer.auraMultiplier ?? null });
    }, () => { /* no readout; the next read of the log asks again */ });
    return () => { live = false; };
  }, [api, boot, again, doc, held]);
  if (!held.stale) return held.multiplier;
  return read !== null && read.doc === doc && read.boot === boot ? read.multiplier : null;
}
