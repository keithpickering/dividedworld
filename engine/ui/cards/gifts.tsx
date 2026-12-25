/**
 * A drive's gift pressed safely (docs/plans/2026-12-24-one-press-plan.md, Task 6): `give` as `EffectProps` hands it, the lines a drive's screen says of a
 * gift with no answer, and, for each drive on the post, the listener that hears what the page found by asking on its own. Each drive is its own kind of
 * press: listening to a kind makes the page ask, and a post without the drive must not take the news of it.
 */
import { useCallback, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import type { Donated, Id } from '../data/api.ts';
import { presses } from '../data/unanswered.ts';
import { didNotGo, SAFE_AGAIN, SECOND_GIFT, wentThrough } from '../once-words.ts';
import { usePlayer } from '../player.tsx';
import { useHeard, useOnce, type Earlier } from '../useOnce.ts';
import { driveStore, giftOf, type PlayedDrive } from './drives.ts';
import { SAMPLE } from './release.ts';
import type { EffectProps, GiftLines } from './types.ts';

const kindOf = (drive: Id) => `gift:${drive}`;

function HearGift({ drive, heard }: { readonly drive: Id; readonly heard: (drive: Id, came: Earlier) => boolean }) {
  useHeard(kindOf(drive), (came) => heard(drive, came));
  return null;
}

/** `staged`: a sample page, where nothing is sent or listened for. `drives` are the post's, as its effects are given them. */
export function useGifts(drives: readonly PlayedDrive[], staged: boolean): { readonly give: EffectProps['give']; readonly lines: GiftLines | undefined; readonly hearing: ReactNode } {
  const { api } = useKayfa();
  const { hudCharacter, wallet, refresh, session } = usePlayer();
  const { account } = session;
  const once = useOnce();
  const store = presses(api);
  /* A snapshot of this post's own drives, so a press elsewhere on the page redraws no post. */
  const waitingNow = () => drives.filter((d) => account !== null && store.unanswered(account, kindOf(d.id), d.id).length > 0).map((d) => d.id).join(' ');
  const waits = useSyncExternalStore(store.subscribe, waitingNow, waitingNow).split(' ');
  const now = useRef({ drives, wallet });
  now.current = { drives, wallet };
  /* A drive's news is one account's: another never reads it. */
  const [news, setNews] = useState<ReadonlyMap<Id, { readonly account: Id; readonly text: string }>>(new Map());
  /* The drives a screen draws now: only those are listened for, since what came of a gift is dropped once it is heard, and nobody else would say it. */
  const [drawn, setDrawn] = useState<ReadonlyMap<Id, number>>(new Map());

  const shown = useCallback((act: Donated['act']) => {
    /* The answer shows the gift at once; the same gift heard on the channel is the same gift (drives.ts keeps each by its id). */
    const gift = giftOf(act);
    if (gift) driveStore(api).add(gift.drive, gift.gift);
  }, [api]);

  const give = useCallback<EffectProps['give']>(async (drive, amount) => {
    if (staged) return { ok: false, error: SAMPLE };
    if (!hudCharacter) return { ok: false, error: 'choose a character to give as' };
    const { drives: at, wallet: has } = now.current;
    /* The close is read at the press: the drive's `open` is as of the last draw. */
    const why = (at.find((d) => d.id === drive)?.closes ?? Infinity) <= api.now() ? 'This drive has ended.' : has !== null && amount > has.balance ? 'Your wallet holds less than that.' : null;
    const r = await once<Donated>({ kind: kindOf(drive), about: drive, said: JSON.stringify([hudCharacter.id, amount]), changed: 'stop', blocked: why !== null, send: () => api.donate(hudCharacter.id, drive, amount) });
    switch (r.how) {
      case 'gone': return null;
      case 'second': return { ok: false, error: SECOND_GIFT };
      case 'nothing': return { ok: false, error: `${didNotGo('gift')} ${why}` };
      case 'stopped': return { ok: false, error: SAFE_AGAIN, uncertain: true };
      case 'landed': shown(r.value.act); return { ok: true, value: { act: r.value.act, balance: null } };
      case 'answered': {
        const { answer } = r;
        if (answer.ok) { shown(answer.value.act); void refresh(); return answer; }
        /* It may have gone through: the wallet says. */
        if (answer.uncertain) void refresh();
        return r.kept !== null ? { ok: false, error: SAFE_AGAIN, uncertain: true } : answer;
      }
    }
  }, [api, hudCharacter, once, refresh, shown, staged]);

  const heard = useCallback((drive: Id, came: Earlier) => {
    if (came.landed) { shown((came.value as Donated).act); void refresh(); }
    if (account === null) return false;
    setNews((was) => new Map(was).set(drive, { account, text: came.landed ? wentThrough('gift') : didNotGo('gift') }));
    return true;
  }, [account, refresh, shown]);

  const clear = useCallback((drive: Id) => setNews((was) => {
    if (!was.has(drive)) return was;
    const next = new Map(was);
    next.delete(drive);
    return next;
  }), []);
  const draws = useCallback((drive: Id) => {
    const by = (n: number) => setDrawn((was) => new Map(was).set(drive, (was.get(drive) ?? 0) + n));
    by(1);
    return () => by(-1);
  }, []);

  const lines: GiftLines | undefined = staged ? undefined : {
    account, clear, draws,
    waiting: (drive) => waits.includes(drive),
    news: (drive) => { const n = news.get(drive); return n !== undefined && n.account === account ? n.text : null; },
  };
  const hearing = staged ? null : drives.filter((d) => (drawn.get(d.id) ?? 0) > 0).map((d) => <HearGift key={d.id} drive={d.id} heard={heard} />);
  return { give, lines, hearing };
}
