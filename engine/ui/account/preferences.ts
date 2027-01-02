/**
 * The account's preferences as a screen holds and saves them: read once when the screen opens, a choice shown and applied to the page at
 * once (applyAppearance), its save waiting for the ones before it (one out at a time, so the account ends with the last choice made).
 * Settings and the welcome page's Before you start draw their rows with one control each (appearanceRows.tsx) and save them with this, so
 * a choice made on either behaves the same.
 *
 * The page has one holder of the account's choices (pagePreferences.ts), and every screen that saves reads from it and writes to it: a
 * choice shown here is merged onto the latest the page holds (a choice made on another screen since this one read is kept), a screen
 * that mounts later starts from it, and what boot read when the page loaded (`supplied`) is used only while the holder knows nothing of
 * the account. So no screen's own copy, boot's least of all, stands in for what the account has now.
 *
 * What the screen read is kept with the account it was read for and returned only while that account is the one signed in: when the
 * session changes in another tab, the next account's reads are still out for a commit or more, and the last account's choices never
 * stand in. A refusal puts back that choice alone, to what the account last confirmed for it, and only while the screen still shows the
 * refused value: a later choice of the same setting, still to be saved, is left on the screen for its own answer. An answer that comes
 * once the player has signed out, another account has signed in or the screen has gone puts nothing on the page: the app has put the
 * next look on the root by then.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER, type Answer, type Preferences, type PreferencesPatch } from '../data/api.ts';
import { applyAppearance } from '../appearance.ts';
import { announceToastChoice } from '../alerts/toast-choice.ts';
import { setTiltPreference } from '../shine/tilt.ts';
import { setSoundPreference } from '../audio/sound.ts';
import { pagePreferences } from './pagePreferences.ts';

/** A patch of exactly one setting: `change` saves one at a time, so it takes one. */
export type SinglePatch = { readonly [K in keyof PreferencesPatch]-?: { readonly [P in K]: Required<PreferencesPatch>[K] } }[keyof PreferencesPatch];

export type TipsChange = 'skip' | 'resume' | 'restore' | 'replay';

export interface SavedPreferences {
  /** The account's choices as the page holds them now; null until they are read for the account signed in. */
  readonly prefs: Preferences | null;
  /** What to say if a read or a save was refused, in plain words. */
  readonly refusal: string | null;
  /** Whether the last thing done was saved to the account. */
  readonly saved: boolean;
  /** Choose one setting: shown and applied at once, saved in its turn. */
  readonly change: (patch: SinglePatch) => void;
  /**
   * Change the tips (Settings' Tips row), in its turn behind the choices before it: `skip` turns them off, `resume` on with nothing forgotten,
   * `restore` on with the tips seen and the cards met forgotten, `replay` on with the HUD tour's steps forgotten (and the welcome marked seen).
   * `skip` and `resume` are shown at once and put back on a refusal; `restore` and `replay` are shown once the account has answered.
   */
  readonly changeTips: (how: TipsChange) => void;
  /** The `restore` or `replay` still to be answered, for the account signed in now. */
  readonly tipsOut: 'restore' | 'replay' | null;
  /** Reads the choices again after a failed read, clearing what was said of it. */
  readonly readAgain: () => void;
  /** Say a refusal of the screen's own (something other than a preference went wrong). */
  readonly refuse: (text: string) => void;
}

/**
 * `supplied` is for a caller that has read the account's preferences itself (the tips' provider, which reads them once for the page):
 * `undefined` reads them here, `null` waits for the caller's read, and a value stands for what the account had when the page loaded:
 * it is used, with no read of its own, only while the page's holder knows nothing of the account, and then it is what the holder holds.
 */
export function usePreferenceSaves(account: string | null, supplied?: Preferences | null): SavedPreferences {
  const { api, ui } = useKayfa();
  const [read, setRead] = useState<{ readonly account: string; readonly prefs: Preferences } | null>(null);
  const [refusalFor, setRefusal] = useState<{ readonly account: string | null; readonly text: string } | null>(null);
  const [savedFor, setSaved] = useState<string | null>(null);
  /* The restore or replay last asked for and not yet answered, by its place in the line. */
  const [asking, setAsking] = useState<{ readonly account: string; readonly how: 'restore' | 'replay'; readonly mine: number } | null>(null);
  const tipsOut = asking && asking.account === account ? asking.how : null;
  const prefs = read?.account === account ? read.prefs : null;
  /* Counts Try again, which reads them once more. */
  const [attempt, setAttempt] = useState(0);
  const readAgain = useCallback(() => { setRefusal(null); setAttempt((n) => n + 1); }, []);
  const refusal = refusalFor && refusalFor.account === account ? refusalFor.text : null;
  const saved = account !== null && savedFor === account;
  /* The choices as the page holds them now (before the server has answered), what the account last confirmed, and the saves in line. */
  const current = useRef<Preferences | null>(null);
  const confirmed = useRef<Preferences | null>(null);
  const line = useRef<Promise<void>>(Promise.resolve());
  /* The number of the last save queued: "Saved" is said only by the save that is last in line, never while a later one is still out. */
  const queued = useRef(0);
  /* The number of the clicks on the Tips switch (skip, resume) alone: no other choice moves it, so an answer can tell a later switch click from a later theme. */
  const switchClicks = useRef(0);
  /* The account the screen is for now, and null once it is gone: a save answered after either changed is that account's no longer. */
  const showing = useRef<string | null>(null);
  /* The account this render is for, set as it renders (a cleanup that runs as the screen goes sees it before any effect): a choice made for an earlier account,
     as a pending release of a volume is when the account changes, is dropped and never saved to the next. */
  const rendered = useRef<string | null>(account);
  rendered.current = account;
  useEffect(() => {
    showing.current = account;
    return () => { showing.current = null; };
  }, [account]);

  /* The page's latest choices for this account are held in one place; this screen's `current` follows it, so a choice made on another screen is this one's starting point. */
  useEffect(() => {
    if (!account) return undefined;
    return pagePreferences.subscribe((who, p) => {
      if (who !== account || p === current.current) return;
      current.current = p;
      setRead({ account, prefs: p });
    });
  }, [account]);

  useEffect(() => {
    if (!account) { pagePreferences.clear(); return undefined; }
    let live = true;
    /* What the account has: a read, or what the page already holds, or (only with nothing held) what the caller supplied. */
    const take = (p: Preferences) => { current.current = p; confirmed.current = p; setRead({ account, prefs: p }); setTiltPreference(p.tilt); setSoundPreference(p); };
    if (supplied !== undefined) {
      const held = pagePreferences.get(account);
      const known = held ?? supplied;
      if (known !== null) {
        if (held === undefined) pagePreferences.set(account, known);
        take(known);
      }
      return () => { live = false; };
    }
    void api.preferences().then((p) => { if (live) { pagePreferences.set(account, p); take(p); } }, () => { if (live) setRefusal({ account, text: 'Your settings could not be read right now.' }); });
    return () => { live = false; };
  }, [api, account, supplied, attempt]);

  /* Shows a value for the account and makes it the page's: every screen's copy follows. */
  const commit = useCallback((who: string, next: Preferences) => {
    current.current = next;
    pagePreferences.set(who, next);
    setRead({ account: who, prefs: next });
  }, []);

  const change = useCallback((patch: SinglePatch) => {
    /* What the patch shows: `titlebarDefault` is the two title bar colors back to null, the one choice that is two settings. */
    const shown: Partial<Preferences> = 'titlebarDefault' in patch ? { titlebarFrom: null, titlebarTo: null } : (patch as Partial<Preferences>);
    const keys = Object.keys(shown) as (keyof Preferences)[];
    const key = Object.keys(patch)[0];
    /* A refusal puts back the patch's setting if it still shows what was asked, and no other. */
    const putBack = (now: Preferences, then: Preferences): Preferences => {
      let out = now;
      for (const k of keys) if (now[k] === shown[k]) out = { ...out, [k]: then[k] };
      return out;
    };
    const mine = ++queued.current;
    const madeFor = account;
    if (madeFor === null || current.current === null || rendered.current !== madeFor) return;
    const show = (next: Preferences) => { commit(madeFor, next); applyAppearance(document, next, ui.themes, ui.glass); setTiltPreference(next.tilt); setSoundPreference(next); };
    show({ ...current.current, ...shown });
    setRefusal(null);
    setSaved(null);
    line.current = line.current.then(async () => {
      let r: Answer<Preferences>;
      try { r = await api.setPreferences(patch as PreferencesPatch); } catch { r = { ok: false, error: LOST_ANSWER }; }
      if (showing.current !== madeFor) return;
      if (r.ok) {
        confirmed.current = { ...confirmed.current!, ...Object.fromEntries(keys.map((k) => [k, r.value[k]])) };
        if (queued.current === mine) setSaved(madeFor);
        /* The HUD read the choice when it mounted; it hears this one as the account has it. */
        if (key === 'toasts') announceToastChoice(r.value.toasts);
        return;
      }
      show(putBack(current.current!, confirmed.current!));
      setRefusal({ account: madeFor, text: r.error });
    }).catch(() => {
      /* Nothing in the line may end it: a choice after a throw is still sent, and it is said and put back as a lost answer is. */
      if (showing.current !== madeFor) return;
      if (current.current && confirmed.current) show(putBack(current.current, confirmed.current));
      setRefusal({ account: madeFor, text: LOST_ANSWER });
    });
  }, [api, ui, account, commit]);

  /*
   * It waits its turn behind the choices before it. `skip` and `resume` are shown at once, as `change` shows a choice, and put back on a
   * refusal only while the switch still shows the refused value; so the last click wins. `restore` and `replay` change more than the switch
   * and are shown once the account has answered. An answer never puts the switch back over a later click still to be saved.
   */
  const changeTips = useCallback((how: TipsChange) => {
    const madeFor = account;
    if (madeFor === null || current.current === null) return;
    const mine = ++queued.current;
    const asked = how === 'skip' ? 'off' : how === 'resume' ? 'on' : null;
    if (asked !== null) {
      ++switchClicks.current;
      commit(madeFor, { ...current.current, tips: asked });
    }
    if (how === 'restore' || how === 'replay') setAsking({ account: madeFor, how, mine });
    setRefusal(null);
    setSaved(null);
    const clicks = switchClicks.current;
    const putBack = () => {
      if (asked !== null && current.current && confirmed.current && current.current.tips === asked) {
        commit(madeFor, { ...current.current, tips: confirmed.current.tips });
      }
    };
    line.current = line.current.then(async () => {
      let r: Answer<Preferences>;
      try { r = await (how === 'skip' ? api.skipTips() : how === 'resume' ? api.resumeTips() : how === 'restore' ? api.restoreTips() : api.replayTour()); } catch { r = { ok: false, error: LOST_ANSWER }; }
      if (showing.current !== madeFor) return;
      if (r.ok) {
        const kept = { cuesClosed: r.value.cuesClosed, cuesFollowed: r.value.cuesFollowed, tips: r.value.tips, tipsSeen: r.value.tipsSeen, welcomedAt: r.value.welcomedAt };
        confirmed.current = { ...confirmed.current!, ...kept };
        /* A later click on the switch (not on another choice) is still to be saved: the screen keeps what it shows for it. */
        commit(madeFor, { ...current.current!, ...kept, tips: switchClicks.current === clicks ? kept.tips : current.current!.tips });
        if (queued.current === mine) setSaved(madeFor);
        return;
      }
      putBack();
      setRefusal({ account: madeFor, text: r.error });
    }).catch(() => { if (showing.current === madeFor) { putBack(); setRefusal({ account: madeFor, text: LOST_ANSWER }); } })
      /* Answered, refused or thrown: the wait ends, unless a later ask has taken its place. */
      .finally(() => setAsking((a) => (a?.mine === mine ? null : a)));
  }, [api, account, commit]);

  const refuse = useCallback((text: string) => { if (account !== null) setRefusal({ account, text }); }, [account]);

  return { prefs, refusal, saved, change, changeTips, tipsOut, refuse, readAgain };
}
