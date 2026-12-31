/**
 * The application whose name was taken before its code was used (docs/plans/2026-12-30-short-application-plan.md, Task 6), for a player
 * with no character; null otherwise, and undefined until the read has settled.
 */
import { useEffect, useRef, useState } from 'react';
import { engineFlags } from '../../flags.ts';
import { useKayfa } from '../context.tsx';
import type { Id, MyApplication } from '../data/api.ts';
import { usePlayer } from '../player.tsx';
import { WHERE } from '../where.ts';

export function useTakenName(): MyApplication | null | undefined {
  const { api, instance } = useKayfa();
  const { session, characters, loaded } = usePlayer();
  const account = session.account;
  /* Dark, nothing is asked: `my_application` is not granted until the flag lifts. */
  const wants = engineFlags.lit('application-form', WHERE) && account !== null && loaded && characters.length === 0;
  /* Kept once held, so a form filled from it does not empty while the move after making a character is under way. */
  const [held, setHeld] = useState<{ readonly for: Id; readonly answer: MyApplication | null } | null>(null);
  const asked = useRef<Id | null>(null);
  useEffect(() => {
    if (!wants || asked.current === account) return;
    asked.current = account;
    api.myApplication().then(
      /* An answer that lands after a switch is for an account no longer here. */
      (answer) => { if (asked.current === account) setHeld({ for: account, answer }); },
      /* A failed read is no answer. */
      () => { if (asked.current === account) setHeld({ for: account, answer: null }); },
    );
  }, [api, account, wants]);
  if (held !== null && held.for === account) {
    /* The server keeps an application it refused for its class too (one the instance has dropped since). Its name was not what failed, so nothing is said of it. */
    return held.answer !== null && instance.classes.some((c) => c.key === held.answer!.class) ? held.answer : null;
  }
  return wants ? undefined : null;
}
