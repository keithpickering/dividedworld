/**
 * The signed-in player as the HUD and every screen see them: their session, their own
 * characters, the HUD's character, their wallet, the cards they hold, and the live estimate.
 *
 * The HUD's character is the player's own choice on this device: kept in the browser under the
 * account (`kb-hud:<account>`), sent nowhere, broadcast to nobody and carried by no address
 * ("What could vary with a private fact"). Only a character that has debuted and is not retired
 * can be chosen, since only one of those can act.
 *
 * The estimate is asked for on events, never on a timer (the clues design; the estimate function's
 * header): when the HUD opens, when a reaction lands on one of the player's own Acts, and after the
 * player's own reaction. An ask while one is out, or before the last answer's `freshAfter`, is held
 * and answered by one ask at `freshAfter`, however many came; so a post under a storm of reactions
 * costs one read of the window every thirty seconds at most, and none once the storm passes.
 *
 * The rows stay current by themselves. The account's own channel carries a bare `self` poke when a wallet, a hand or one of the
 * player's characters changed (a trap, a refund, a ban, an infraction): one read follows about 300 ms later, joined by any poke that
 * lands meanwhile. A settlement pokes no one; the HUD hears `settled` on `reach` and reads at a random moment within the alert feed's
 * spread (`REACH_SPREAD_MS`), so a busy instance's readers do not all read in one second. A poke during a read runs one more read after
 * it, never two at once. Both are dropped with the account. A read a poke starts is one the player did not ask for: if it fails it keeps
 * the last good rows and shows no error (#1240), while the read the player's own action starts reports a failure as it always did.
 *
 * A sign-in arrives in one move (docs/plans/2026-12-29-one-move-in-design.md, section 3). With an `arrive` given, a session that gets the
 * board (`playsNow`) heard while the one held does not is not taken: `arrive` reads what the board needs behind the screen, the page stays
 * as it was, and then the session, the rows and the estimate are taken in the same block as the arrival's own commit, so they are one
 * commit. Any other session heard meanwhile aborts it. A session that does not get the board is shown its own screen at once.
 *
 * An account a bar holds reads none of its own rows, which the server refuses. A suspension ends by itself: at its date the session is read
 * again, and the account arrives as from a sign-in, with everything read afresh. Whether a bar holds is judged once, as the session is taken,
 * so no redraw after the date shows a page before that arrival.
 *
 * At a settlement the wallet moves; the wallet last shown on this device (`kb-wallet-seen:<account>`)
 * is where the orbs' cascade runs from.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Answer, Boot, Bought, Estimate, HeldCard, Id, KayfaApi, MyCharacter, Opened, Session, Slot, Wallet } from './data/api.ts';
import { clearDrafts } from './composer/draft.ts';
import { signingOut } from './data/signing-out.ts';
import { presses, useAsking } from './data/unanswered.ts';
import { clearStamps } from './glass/stamp-seen.ts';
import { REACH_SPREAD_MS } from './alerts/useAlertFeed.ts';
import { useKayfa } from './context.tsx';
import { useKeptFaces, type KeptFaces } from './kept-faces.ts';
import { barHolds, playsNow } from './data/arrive.ts';

/** How long after a suspension's date a server that still holds it is asked again (this device's clock may be ahead), and after a read of it that failed. */
export const BAR_AGAIN_MS = 30_000;
/** A poke on the player's own channel is read after this long, so a trap's wallet move and its card's ledger row come as one read. */
const SELF_DEBOUNCE_MS = 300;

/** The longest wait a timer can count; a longer one runs at once. */
const TIMER_MAX_MS = 2 ** 31 - 1;

/** A session with what it may do, judged on the clock as it was taken. */
interface Standing { readonly session: Session; readonly plays: boolean; readonly barred: boolean }
const standingOf = (session: Session, now: number): Standing => ({ session, plays: playsNow(session, now), barred: barHolds(session.bar, now) });

export interface Player extends KeptFaces {
  readonly session: Session;
  /** Whether the session has been read yet: until then `session` stands signed out without being known to be. */
  readonly sessionKnown: boolean;
  /** Every character the player plays, waiting and retired ones included. */
  readonly characters: readonly MyCharacter[];
  /** Those that can act now: debuted, not retired and not waiting in the Pound. */
  readonly actingCharacters: readonly MyCharacter[];
  /**
   * The masks whose own posts the player answers for: every debuted one, retired among them. Only what is on a post the mask
   * wrote is saved through it (a Whoops! washed clean, supabase/migrations/0038_retired_author_washes.sql); every other act
   * goes through `actingCharacters`.
   */
  readonly writingCharacters: readonly MyCharacter[];
  readonly hudCharacter: MyCharacter | null;
  readonly setHudCharacter: (id: Id) => void;
  readonly wallet: Wallet | null;
  /** The wallet last shown on this device, when a settlement has moved it since: the cascade's start. */
  readonly walletSeen: number | null;
  readonly markWalletSeen: () => void;
  /** The estimate's sum, signed hundredths. */
  readonly pending: number;
  readonly estimate: Estimate | null;
  readonly cards: readonly HeldCard[];
  /** A reaction landed on one of the player's own Acts, or the player reacted: ask for the estimate. */
  readonly reactionLanded: () => void;
  /** Read the player's own rows again, after an action of theirs that changes them. */
  readonly refresh: () => Promise<boolean>;
  /** The last read of the player's own rows failed, so `characters` may be empty for want of a read, not because there are none: a screen says so rather than draw its empty state. */
  readonly charactersFailed: boolean;
  /** Buy a card from its slot of the Vending Machine; once it is bought the wallet and the hand are read again, so every screen shows the new ones. */
  readonly buyCard: (slot: Slot) => Promise<Answer<Bought>>;
  /** Buy a pack from its slot, the same way: the wallet and the hand are read again, and the cards it gave come back in pull order. */
  readonly buyPack: (slot: Slot) => Promise<Answer<Opened>>;
  /** Post, take or withdraw a Trading Post offer; the hand is read again after, since a post sets cards aside and a take or a withdrawal moves them. */
  readonly postOffer: KayfaApi['postOffer'];
  readonly takeOffer: KayfaApi['takeOffer'];
  readonly withdrawOffer: KayfaApi['withdrawOffer'];
  readonly loaded: boolean;
  /** An arrival is out: a session that gets the board was heard and is not taken yet. */
  readonly arriving: boolean;
  /** The last session heard, taken or not: a screen that signed someone in tells by it whether the answer's session came. */
  readonly heard: Session | null;
  /** Keeps an arrival's reads going and its commit waiting, until the returned release (safe to call twice). Holds are counted. */
  readonly holdArrival: () => () => void;
  /**
   * Drops the arrival out, for a way out that has just signed out: the backend tells the session a moment after the call answers, and a
   * settled arrival, let go by the hold's release or the screen's unmount, would land the account in between.
   */
  readonly dropArrival: () => void;
  /** Whether the session held gets the board (data/arrive.ts). */
  readonly plays: boolean;
  /** Whether a bar held the session's account when the session was taken: the gate's locked screen stands until another is. */
  readonly barred: boolean;
}

/** What a sign-in's arrival brought (the composition root reads it): boot, the estimate, and the change of page to make with them. */
export interface Arrival {
  readonly boot: Boot | null;
  readonly estimate: Estimate | null;
  /** The estimate's ask when it had not landed: its answer is taken as an ask's own; a failure is no estimate. */
  readonly estimateLater?: Promise<Estimate | null>;
  /** Shows what was read: called in the block that takes the session. */
  readonly commit: () => void;
}
/** Reads what a session that gets the board needs. It never rejects; `signal` aborts it, and `released()` settles once no hold stands. */
export type Arrive = (session: Session, signal: AbortSignal, released: () => Promise<void>, held: boolean) => Promise<Arrival>;

const PlayerContext = createContext<Player | null>(null);

const SIGNED_OUT: Session = { signedIn: false, account: null, bar: null, conductAccepted: true };

const store = {
  get(key: string): string | null {
    try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
  },
  set(key: string, value: string): void {
    try { globalThis.localStorage?.setItem(key, value); } catch { /* a private window keeps nothing; the default holds */ }
  },
};

/** Where this device keeps the account's HUD character. */
export const hudKey = (account: Id) => `kb-hud:${account}`;

/** The account's HUD character leaves this device with the account's sign-out or switch, as its drafts do. */
function clearHud(account: Id): void {
  try { globalThis.localStorage?.removeItem(hudKey(account)); } catch { /* nothing kept, nothing to clear */ }
}

/* A retired character can not be acted through, nor one waiting in the Pound. Both are still the player's (`characters`), and their posts theirs to wash. */
const canAct = (c: MyCharacter) => c.debutedAt !== null && c.retiredAt === null && c.inPoundSince === undefined;

/** The player's rows as the provider holds them, with the account they were read for. */
interface Held {
  readonly for: Id | null;
  readonly characters: readonly MyCharacter[];
  readonly chosen: Id | null;
  readonly wallet: Wallet | null;
  readonly walletSeen: number | null;
  readonly cards: readonly HeldCard[];
  readonly loaded: boolean;
  /** The last read failed and none has landed since. */
  readonly failed: boolean;
}

/** Nothing read yet for `account`. */
const emptyFor = (account: Id | null): Held => ({ for: account, characters: [], chosen: null, wallet: null, walletSeen: null, cards: [], loaded: false, failed: false });

/**
 * What the first load already read (the forum-load plan, Task 12): the session, boot's rows and the estimate if it landed in time
 * (else its ask, still out, which lands in the provider on its own). The provider starts from these, reads none of them again on mount,
 * and refreshes as it always did.
 */
export interface PlayerInitial {
  readonly session: Session;
  readonly boot: Boot | null;
  readonly estimate: Estimate | null;
  /** The estimate's ask when it had not landed: its answer is taken as an ask's own; a failure is no estimate. */
  readonly estimateLater?: Promise<Estimate | null>;
}

/** The rows boot brought, held for its account as a refresh would hold them. */
function heldFrom(boot: Boot): Held {
  const account = boot.account;
  const seen = account ? store.get(`kb-wallet-seen:${account}`) : null;
  return {
    for: account, characters: boot.characters, wallet: boot.wallet, cards: boot.cards, loaded: true, failed: false,
    walletSeen: seen !== null && Number(seen) !== boot.wallet.balance ? Number(seen) : null,
    chosen: account ? store.get(hudKey(account)) : null,
  };
}

export function PlayerProvider({ api, initial, arrive, children }: { readonly api: KayfaApi; readonly initial?: PlayerInitial; readonly arrive?: Arrive; readonly children: ReactNode }) {
  const { chance } = useKayfa();
  const [standing, setStanding] = useState<Standing>(() => standingOf(initial?.session ?? SIGNED_OUT, api.now()));
  const { session, plays, barred } = standing;
  const [sessionKnown, setSessionKnown] = useState(() => initial !== undefined);
  /*
   * What the provider holds is kept with the account it was read for, and read in render against
   * the account signed in now: a value read for another account, or for none, reads as not loaded
   * and empty in the very commit the account changes, before any effect has run. So a signed-in
   * load never shows the empty roster for a commit, and the next player on a shared device never
   * sees the last one's characters, wallet, cards or HUD character (issue #56).
   */
  const [held, setHeld] = useState<Held>(() => (initial?.boot ? heldFrom(initial.boot) : emptyFor(null)));
  const [estimateHeld, setEstimateHeld] = useState<{ readonly for: Id | null; readonly estimate: Estimate | null }>(() => ({ for: initial?.boot ? initial.boot.account : null, estimate: initial?.boot ? initial.estimate : null }));
  /* What the first load or an arrival read, for the account it was read for: nothing is read again for it (until the account changes). */
  const adopted = useRef(initial?.boot ?? null);
  /* The estimate that came with it: held already if it landed in time, else the ask still out. */
  const brought = useRef<{ readonly estimate: Estimate | null; readonly estimateLater?: Promise<Estimate | null> } | null>(initial?.boot ? { estimate: initial.estimate, ...(initial.estimateLater ? { estimateLater: initial.estimateLater } : {}) } : null);
  /* The session heard last, as state, for the screens that wait on one. */
  const [heard, setHeard] = useState<Session | null>(null);
  const [arriving, setArriving] = useState(false);
  /* The account last signed in on this page, one still arriving included, and not yet forgotten: it stays through a session told with no account, so a sign-out that follows one still finds whose drafts to take. */
  const last = useRef<Id | null>(initial?.session.account ?? null);
  /* The arrival out, if one is, with the newest session heard for its account. */
  const out = useRef<{ readonly account: Id; session: Session; readonly controller: AbortController } | null>(null);
  /* The session taken, as the listener reads it: it runs outside render. */
  const taken = useRef(standing);
  taken.current = standing;
  const arriveNow = useRef(arrive);
  arriveNow.current = arrive;
  const holds = useRef<{ count: number; readonly waiting: (() => void)[] }>({ count: 0, waiting: [] });
  const released = useCallback(() => (holds.current.count === 0 ? Promise.resolve() : new Promise<void>((resolve) => { holds.current.waiting.push(resolve); })), []);
  const holdArrival = useCallback(() => {
    holds.current.count += 1;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      holds.current.count -= 1;
      if (holds.current.count === 0) for (const free of holds.current.waiting.splice(0)) free();
    };
  }, []);

  const account = session.account;
  /* Nothing read yet for the account signed in now: one value per account, not a new one each render. */
  const empty = useMemo(() => emptyFor(account), [account]);
  const mine = held.for === account ? held : empty;
  const { characters, chosen, wallet, walletSeen, cards } = mine;
  const charactersFailed = account !== null && mine.failed;
  /* No account has nothing to load; an account's rows are loaded once they were read for it. */
  const loaded = account === null ? true : mine.loaded;
  const estimate = estimateHeld.for === account ? estimateHeld.estimate : null;

  /* The account the screen is on now: an answer for another one (a sign-out or a switch since it was asked) is dropped. */
  const current = useRef<Id | null>(null);
  current.current = account;

  const { keptFaces, keepFace, holdReadFaces } = useKeptFaces(session);
  /* What came of a press with no answer is asked for here, for every form's presses (data/unanswered.ts). */
  useAsking(api, account, loaded);

  /* Each call is numbered: an earlier read landing after a later one changes nothing, and answers as the later one's rows stand. */
  const calls = useRef(0);
  /* The newest read that landed with rows: a failure is dropped only when a later read has landed, never for one merely started. */
  const landed = useRef(0);
  /* A quiet read is one the player did not ask for (a poke): it fails without a trace, keeping the rows held. */
  const readRows = useCallback(async (quiet: boolean): Promise<boolean> => {
    if (!account) return true;
    const mineCall = ++calls.current;
    try {
      const [chars, w, hand] = await Promise.all([api.myCharacters(), api.wallet(), api.myCards()]);
      if (current.current !== account || landed.current > mineCall) return true;
      landed.current = mineCall;
      const seen = store.get(`kb-wallet-seen:${account}`);
      setHeld({
        for: account, characters: chars, wallet: w, cards: hand, loaded: true, failed: false,
        walletSeen: seen !== null && Number(seen) !== w.balance ? Number(seen) : null,
        chosen: store.get(hudKey(account)),
      });
      return true;
    } catch {
      /* A quiet read keeps the rows and sets no flag; the player's own read's failure is shown. */
      if (quiet) return false;
      /* The rows as they were: the next action or page asks again. Loading still ends, so the HUD is never blank. */
      if (current.current === account && landed.current < mineCall) setHeld((h) => ({ ...(h.for === account ? h : emptyFor(account)), loaded: true, failed: true }));
      return false;
    }
  }, [api, account]);
  const refresh = useCallback(() => readRows(false), [readRows]);

  const take = useCallback((s: Session) => {
    taken.current = standingOf(s, api.now());
    if (s.account !== null) last.current = s.account;
    setStanding(taken.current);
    setSessionKnown(true);
  }, [api]);
  const abort = useCallback(() => {
    if (!out.current) return;
    out.current.controller.abort();
    out.current = null;
    setArriving(false);
  }, []);
  /* The arrival has landed: its commit, the session and its rows, in one synchronous block so they are one commit. */
  const land = useCallback((arrival: Arrival, next: Session) => {
    /* The same account agreeing to the code: its rows are loaded already (perhaps newer than boot) and its estimate is not asked again. */
    const same = taken.current.session.account === next.account && !taken.current.barred;
    arrival.commit();
    take(next);
    setArriving(false);
    const { boot, estimate: came, estimateLater } = arrival;
    if (same) { setHeld((h) => (boot && !(h.for === next.account && h.loaded && !h.failed) ? heldFrom(boot) : h)); return; }
    adopted.current = boot;
    brought.current = boot ? { estimate: came, ...(estimateLater ? { estimateLater } : {}) } : null;
    if (boot) setHeld(heldFrom(boot));
    setEstimateHeld({ for: boot ? boot.account : null, estimate: boot ? came : null });
  }, [take]);
  /*
   * Signing out, or switching to another account, takes the account's unsent drafts, what its sign-out came to, its HUD character and the
   * ban-stamp memory (which names the viewer's own banned masks and is kept for no one account) off this device.
   */
  const forgetOnDevice = useCallback((was: Id) => { clearDrafts(was); presses(api).forget(was); signingOut(api).forget(); clearHud(was); clearStamps(); }, [api]);
  /* The account dropped was signed in on this device too, and the session told after this finds no arrival to forget it by. */
  const dropArrival = useCallback(() => {
    const was = out.current?.account;
    abort();
    if (was) forgetOnDevice(was);
  }, [abort, forgetOnDevice]);
  /* Every session the backend tells, however it came about, is heard here. */
  const hear = useCallback((s: Session) => {
    setHeard(s);
    /* Signed in with no account for a moment (a token refresh, a whoami that failed) keeps what the device holds. An account still arriving was signed in on this device too. */
    const was = last.current;
    if (was !== null && (!s.signedIn || (s.account !== null && s.account !== was))) {
      last.current = null;
      forgetOnDevice(was);
    }
    const arriver = arriveNow.current;
    const now = api.now();
    /* A switch from one account to another is taken at once, as ever, even from one that could not play (the design, section 3). */
    const held = taken.current.session.account;
    if (!arriver || (held !== null && held !== s.account) || taken.current.plays || !playsNow(s, now)) { abort(); take(s); return; }
    /* Heard again for the account already on its way: nothing is read twice, and the newer session is the one taken. */
    if (out.current && out.current.account === s.account) { out.current.session = s; return; }
    abort();
    const mine = { account: s.account!, session: s, controller: new AbortController() };
    out.current = mine;
    last.current = mine.account;
    setArriving(true);
    /* What was read before a bar is as old as the bar: an account let back in reads everything, as at a sign-in. */
    void arriver(s, mine.controller.signal, released, held !== null && !taken.current.barred).then((arrival) => {
      if (mine.controller.signal.aborted) return;
      out.current = null;
      land(arrival, mine.session);
    });
  }, [api, abort, take, land, released, forgetOnDevice]);

  useEffect(() => {
    let live = true;
    /*
     * A session that cannot be read is read as signed out, so a screen shows its sign-in line rather than nothing. With the first load's
     * session in hand it is read once more here, since a change between the first load and this effect (before the subscription below) would
     * otherwise be lost: that read is taken only if no change was heard meanwhile and it differs from what is held, and a failure keeps it.
     */
    let told = false;
    void api.session().then(
      (s) => {
        if (!live) return;
        if (!initial) { hear(s); return; }
        if (!told && (s.signedIn !== initial.session.signedIn || s.account !== initial.session.account || s.bar?.until !== initial.session.bar?.until || (s.bar === null) !== (initial.session.bar === null) || s.conductAccepted !== initial.session.conductAccepted)) hear(s);
      },
      () => { if (live && !initial) take(SIGNED_OUT); },
    );
    const off = api.onSession((s) => { told = true; hear(s); });
    return () => { live = false; off(); abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `initial` is the first load's, read on mount only
  }, [api]);

  useEffect(() => {
    /* The first load's rows are kept only for the account they were read for: any other state, signed out included, forgets them, so signing in again as the same account reads afresh. */
    if (adopted.current && (adopted.current.account !== account || barred)) adopted.current = null;
    if (!account || barred) return;
    /* The rows the first load brought are the account's already: read again only for another account, or after an action. */
    if (adopted.current?.account === account) return;
    void refresh();
  }, [account, barred, refresh]);

  /* A suspension ends by itself: at its date the session is read again, and the player is let in with nothing to press. A ban, and a bar whose end is not known, have no date. */
  const until = barred ? session.bar?.until ?? null : null;
  useEffect(() => {
    if (until === null) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = (ms: number) => { timer = setTimeout(look, Math.min(ms, TIMER_MAX_MS)); };
    const look = () => {
      const left = Date.parse(until) - api.now();
      if (left > 0) { wait(left); return; }
      void api.session().then(
        (s) => {
          if (!live) return;
          if (s.bar?.until === until) wait(BAR_AGAIN_MS);
          else hear(s);
        },
        () => { if (live) wait(BAR_AGAIN_MS); },
      );
    };
    look();
    return () => { live = false; clearTimeout(timer); };
  }, [api, until, hear]);

  /* The player's own channel and the settlements: a poke becomes one read, joined with the pokes near it and never run beside another. */
  useEffect(() => {
    if (!account || barred) return;
    let live = true;
    let out = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let due = 0;
    const read = () => {
      if (!live) return;
      if (out) { again = true; return; }
      out = true;
      void readRows(true).finally(() => {
        out = false;
        if (live && again) { again = false; read(); }
      });
    };
    /* One timer at a time: a poke joins the one waiting unless it would come sooner, which it then replaces. */
    const soon = (delay: number) => {
      const at = Date.now() + delay;
      if (timer !== null && due <= at) return;
      if (timer !== null) clearTimeout(timer);
      due = at;
      timer = setTimeout(() => { timer = null; read(); }, delay);
    };
    const offAccount = api.subscribeAccount({ onSelf: () => soon(SELF_DEBOUNCE_MS) });
    const offReach = api.subscribeReach({ onSettled: () => soon(chance.random() * REACH_SPREAD_MS) });
    return () => {
      live = false;
      if (timer !== null) clearTimeout(timer);
      offAccount();
      offReach();
    };
  }, [api, account, barred, readRows, chance]);

  /*
   * The estimate's asks: one out at a time, none before freshAfter, a held ask answered once at
   * freshAfter. Each account has its own generation: what an earlier one asked lands nowhere.
   */
  const asking = useRef<{ gen: number; out: boolean; held: boolean; timer: ReturnType<typeof setTimeout> | null; freshAt: number }>({ gen: 0, out: false, held: false, timer: null, freshAt: 0 });
  /* One ask at a time: `source` is an ask already out (the first load's), else the estimate is asked now. */
  const run = useCallback((source?: Promise<Estimate | null>) => {
    const a = asking.current;
    /*
     * An ask is its account's: kept by something that outlived the account (the picker's choose,
     * answering after its await), it asks nothing once another account is signed in, so the
     * other account's estimate is never filed as this one's.
     */
    if (!account || current.current !== account) return;
    /*
     * The same check on the held timer and on the answer below is defense in depth: with the
     * generation and this check, either can only run between the next account's render and the
     * cleanup that resets them. This one is the check the tests hold.
     */
    const gen = a.gen;
    const later = (ms: number) => { a.timer = setTimeout(() => { if (a.gen !== gen || current.current !== account) return; a.timer = null; a.held = false; run(); }, ms); };
    const wait = a.freshAt - Date.now();
    if (!source && (a.out || wait > 0)) {
      a.held = true;
      if (!a.out && a.timer === null) later(wait);
      return;
    }
    a.out = true;
    void (source ?? api.estimate()).then((e) => {
      if (a.gen !== gen || current.current !== account || !e) return;
      setEstimateHeld({ for: account, estimate: e });
      /* Counted from receipt, as the function's header says: freshAfter - asOf from now. */
      const hold = e.asOf && e.freshAfter ? Date.parse(e.freshAfter) - Date.parse(e.asOf) : 0;
      a.freshAt = Date.now() + Math.max(0, hold);
    }, () => { /* No estimate is a ghost fill of nothing; the next event asks again. */ }).finally(() => {
      if (a.gen !== gen) return;
      a.out = false;
      if (a.held && a.timer === null) later(Math.max(0, a.freshAt - Date.now()));
    });
  }, [api, account]);
  const ask = useCallback(() => run(), [run]);

  useEffect(() => {
    if (!account || barred) return;
    const a = asking.current;
    const first = brought.current;
    if (adopted.current?.account === account && first) {
      /* What came with the first load or an arrival: held already if it landed in time, else its ask is taken as the one out; a failed one is no estimate. */
      const e = first.estimate;
      if (e) {
        const hold = e.asOf && e.freshAfter ? Date.parse(e.freshAfter) - Date.parse(e.asOf) : 0;
        a.freshAt = Date.now() + Math.max(0, hold);
      } else run(first.estimateLater ?? Promise.resolve(null));
    } else ask();
    return () => {
      if (a.timer) clearTimeout(a.timer);
      a.gen += 1;
      a.timer = null;
      a.out = false;
      a.held = false;
      a.freshAt = 0;
    };
  }, [account, barred, ask, run]);

  const buyCard = useCallback(async (slot: Slot): Promise<Answer<Bought>> => {
    const bought = await api.buyCard(slot);
    /* A lost answer may have spent the Aura, so the rows are read again whatever came back. */
    if (bought.ok || bought.uncertain) await refresh();
    return bought;
  }, [api, refresh]);
  const buyPack = useCallback(async (slot: Slot): Promise<Answer<Opened>> => {
    const opened = await api.buyPack(slot);
    if (opened.ok || opened.uncertain) await refresh();
    return opened;
  }, [api, refresh]);

  /* A lost answer may have moved the cards, so the rows are read again whatever came back, as a purchase's are. */
  const postOffer = useCallback<Player['postOffer']>(async (give, want) => { const a = await api.postOffer(give, want); if (a.ok || a.uncertain) await refresh(); return a; }, [api, refresh]);
  const takeOffer = useCallback<Player['takeOffer']>(async (offer, picks) => { const a = await api.takeOffer(offer, picks); if (a.ok || a.uncertain) await refresh(); return a; }, [api, refresh]);
  const withdrawOffer = useCallback<Player['withdrawOffer']>(async (offer) => { const a = await api.withdrawOffer(offer); if (a.ok || a.uncertain) await refresh(); return a; }, [api, refresh]);

  const actingCharacters = useMemo(() => characters.filter(canAct), [characters]);
  const writingCharacters = useMemo(() => characters.filter((c) => c.debutedAt !== null), [characters]);
  const hudCharacter = actingCharacters.find((c) => c.id === chosen) ?? actingCharacters[0] ?? null;

  const setHudCharacter = useCallback((id: Id) => {
    setHeld((h) => (h.for === account ? { ...h, chosen: id } : h));
    if (account) store.set(hudKey(account), id);
  }, [account]);

  const markWalletSeen = useCallback(() => {
    if (!account || !wallet) return;
    store.set(`kb-wallet-seen:${account}`, String(wallet.balance));
    setHeld((h) => (h.for === account ? { ...h, walletSeen: null } : h));
  }, [account, wallet]);

  /* A first visit on this device has seen nothing to cascade from: start from the wallet as it is. */
  useEffect(() => {
    if (account && wallet && store.get(`kb-wallet-seen:${account}`) === null) store.set(`kb-wallet-seen:${account}`, String(wallet.balance));
  }, [account, wallet]);

  const pending = estimate ? estimate.entries.reduce((s, e) => s + e.amount, 0) + (estimate.crowd?.amount ?? 0) : 0;

  const value = useMemo<Player>(() => ({
    arriving, heard, holdArrival, dropArrival, plays, barred,
    session, sessionKnown, characters, actingCharacters, writingCharacters, hudCharacter, setHudCharacter, keptFaces, keepFace, holdReadFaces, wallet, walletSeen, markWalletSeen,
    pending, estimate, cards, reactionLanded: ask, refresh, charactersFailed, buyCard, buyPack, postOffer, takeOffer, withdrawOffer, loaded,
  }), [session, sessionKnown, characters, actingCharacters, writingCharacters, hudCharacter, setHudCharacter, keptFaces, keepFace, holdReadFaces, wallet, walletSeen, markWalletSeen, pending, estimate, cards, ask, refresh, charactersFailed, buyCard, buyPack, postOffer, takeOffer, withdrawOffer, loaded, arriving, heard, holdArrival, dropArrival, plays, barred]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

/**
 * For a tree that is leaving (an exit animation, beside RouterHold): while `held`, a tree that was signed out, or was this same account
 * before it got the board (agreeing to the code), keeps drawing the player it had, so the arriving account does not redraw it as the page
 * that replaced it; and so does a board left because a bar landed on its account, so the locked screen is drawn once, on the glass. Any
 * other tree reads the live player, so no account's rows are kept past its session.
 */
export function PlayerHold({ held, children }: { readonly held: boolean; readonly children: ReactNode }) {
  const live = useContext(PlayerContext);
  const kept = useRef(live);
  if (!held) kept.current = live;
  const was = kept.current;
  const keep = held && was !== null && live !== null && (was.session.account === null || (was.session.account === live.session.account && (!was.plays || live.barred)));
  return <PlayerContext.Provider value={keep ? was : live}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): Player {
  const p = useContext(PlayerContext);
  if (!p) throw new Error('a screen is rendered inside a PlayerProvider');
  return p;
}

/** The player where there is one, else null: for a screen that is also drawn without a player (sign-in, the admin screens, a story). */
export function usePlayerIfAny(): Player | null {
  return useContext(PlayerContext);
}
