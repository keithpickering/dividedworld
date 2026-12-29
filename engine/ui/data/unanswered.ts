/**
 * The presses that got no answer, kept on this device so the page can ask what came of them
 * (docs/plans/2026-12-24-one-press-design.md, D3 and section 3). A form makes its press through `make`, which keeps it from the moment
 * it is made; `settle` asks the server and never sends the press again. `kind` says which form owns a press, and `about` what that form
 * presses again.
 *
 * Each press is one localStorage entry under the account's draft prefix, so two tabs never write over each other and the account's
 * sign-out takes them with its drafts. The presses of this page life are held in memory too, which is all a device that keeps nothing has.
 */
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { draftKey } from '../composer/draft.ts';
import { LOST_ANSWER, type Answer, type Id, type KayfaApi, type Refusal, type Settled, type Unanswered } from './api.ts';

/** Plain JSON, the owner's own. */
export type Json = unknown;

export interface Kept {
  readonly press: Unanswered;
  readonly kind: string;
  readonly about: string;
  /** What the press carried: equal strings mean nothing changed. */
  readonly said: string;
  readonly note: Json;
  /** Still being sent: by this page, or by one that may be gone. */
  readonly out: boolean;
}
export type What = Pick<Kept, 'kind' | 'about' | 'said' | 'note'>;
/** What came of a press. `value` is the action's own answer where it landed; `first` is false where another tab settled it already. */
export interface Outcome { readonly kept: Kept; readonly came: 'landed' | 'nothing' | 'old'; readonly value: unknown; readonly first: boolean }

/** What landed where a press waited: the press itself, or an older one that kept it from being sent. `request` is the older one's, none for itself. */
export interface Went { readonly about: string; readonly said: string; readonly note: Json; readonly value: unknown; readonly request?: Id }

export interface Presses {
  /**
   * Hold a place for a press that is not made yet, while older ones are asked after, until it is over: a form of the same thing pressed meanwhile waits for it, so the two never both go. It has no request
   * to ask after, so it is this page's alone: another tab does not see it, and a reload leaves none. The function it gives ends it, once, with what landed or null.
   */
  wait(account: Id, kind: string, about: string): (went: Went | null) => void;
  /** The places held now for any of `abouts`, each with what it comes to. Read before a place is taken behind them. */
  waiting(account: Id, kind: string, abouts: readonly string[]): readonly Promise<Went | null>[];
  /** Send a press and keep it until it has an answer. Never rejects. `kept` is the press left unanswered, else null. */
  make<T>(account: Id, what: What, send: () => Promise<Answer<T>>): Promise<{ readonly answer: Answer<T>; readonly kept: Kept | null }>;
  /** The presses nobody is still sending, oldest first. `any` counts another page's `out` press at any age. */
  unanswered(account: Id, kind: string, about?: string, opts?: { readonly any?: boolean }): readonly Kept[];
  settle(account: Id, kept: Kept): Promise<Answer<Settled>>;
  /** Whether any press of the account is held, one still being sent among them. It only looks: nothing is asked, settled or dropped. */
  any(account: Id): boolean;
  /** This page tells its player that a press can be made again safely: it asks after it from now on, and at once when another tab learns of it first and takes it off the device. */
  hold(account: Id, kept: Kept): void;
  /** Change a held press's note; nothing where it is no longer held. */
  renote(account: Id, kept: Kept, note: Json): void;
  listen(kind: string, fn: (outcome: Outcome) => void): () => void;
  /** Settle what waits for the listened kinds. */
  ask(account: Id): void;
  /** The account on the page, or none. */
  on(account: Id | null): void;
  /** Whether the account has left this device since this was called, though it be back: a form that was left does not hear of it, and nothing of its press is then sent, kept or told. */
  leaving(account: Id): () => boolean;
  /** The account left this device: nothing of it is listed, asked after or written until it is `on` again. */
  forget(account: Id): void;
  subscribe(fn: () => void): () => void;
  version(): number;
}

/** The server forgets a press after seven days. */
const OLD_MS = 6 * 86_400_000;
/** A page sends a press again for 30 s and one try; after this another page's is taken to be over. */
const SENDING_MS = 45_000;
const AGAIN_MS = 5_000;

export const clock = () => Date.now();
const lost = (): Refusal => ({ ok: false, error: LOST_ANSWER, uncertain: true });
const prefix = (account: Id) => draftKey(account, 'press:');

function parse(raw: string | null, request: string): Kept | null {
  try {
    const k = JSON.parse(raw ?? '') as Partial<Kept> | null;
    const p = k?.press;
    if (!k || !p || p.request !== request || typeof p.action !== 'string' || !Number.isFinite(p.at)
      || typeof k.kind !== 'string' || typeof k.about !== 'string' || typeof k.said !== 'string' || typeof k.out !== 'boolean') return null;
    return { press: { request, action: p.action, at: p.at }, kind: k.kind, about: k.about, said: k.said, note: k.note ?? null, out: k.out };
  } catch { return null; }
}

/** Every entry the device holds for the account, by request; a malformed one is dropped. */
function onDevice(account: Id): Map<string, Kept> {
  const found = new Map<string, Kept>();
  try {
    const device = globalThis.localStorage;
    const start = prefix(account);
    for (const key of Object.keys(device)) {
      if (!key.startsWith(start)) continue;
      const request = key.slice(start.length);
      const kept = parse(device.getItem(key), request);
      if (kept) found.set(request, kept);
      else device.removeItem(key);
    }
  } catch { /* nothing kept */ }
  return found;
}

/* The keys of this page's own presses that the device would not take. */
const refused = new Set<string>();
/** Whether this page alone holds a press, or its latest words, so a reload would lose them. */
export const pressesOnlyHere = (): boolean => refused.size > 0;

function write(account: Id, kept: Kept): boolean {
  try {
    globalThis.localStorage.setItem(prefix(account) + kept.press.request, JSON.stringify(kept));
    return true;
  } catch { return false; }
}

function erase(account: Id, request: string): void {
  refused.delete(prefix(account) + request);
  try { globalThis.localStorage.removeItem(prefix(account) + request); } catch { /* nothing kept */ }
}

/** A press this page life made, or holds (`theirs`: another page made it, and may still be sending it). `saved`: the device took its latest write; `everSaved`: it took one at all. `shown`: a line says trying it again is safe. */
interface Own { readonly kept: Kept; readonly saved: boolean; readonly everSaved: boolean; readonly theirs?: boolean; readonly shown?: boolean }
/** An account's asking: what an event asked for, what is to be asked later, and the one timer for that. */
interface Asking { readonly wanted: Set<string>; readonly later: Map<string, number>; events: number; running: boolean; timer: ReturnType<typeof setTimeout> | null }

function createPresses(api: KayfaApi): Presses {
  const own = new Map<Id, Map<string, Own>>();
  const sending = new Set<string>();
  const told = new Set<string>();
  /* Counted up when an account leaves, so an answer to what was asked before changes nothing. */
  const gens = new Map<Id, number>();
  const gone = new Set<Id>();
  /* Off the page and not signed out: a session read with no account for a moment. Nobody can take in what came of a press then, so its presses all stay, and are asked after once it is back. */
  const away = new Set<Id>();
  /* How often each account left the page so. */
  const leaves = new Map<Id, number>();
  const inflight = new Map<string, Promise<Answer<Settled>>>();
  const last = new Map<string, number>();
  const askings = new Map<Id, Asking>();
  /* The last place held for each thing: whoever holds it waits for those before. */
  const places = new Map<string, Promise<Went | null>>();
  /* The things a line was shown for, until one of them is known to have landed: another tab's next press of the same is held here too, so this page says that one's end and not only the first's. */
  const followed = new Map<Id, Set<string>>();
  const thingOf = (kept: What) => JSON.stringify([kept.kind, kept.about]);
  const placeOf = (account: Id, kind: string, about: string) => `${account} ${kind} ${about}`;
  const listeners = new Map<string, Set<(o: Outcome) => void>>();
  const subscribers = new Set<() => void>();
  let page: Id | null = null;
  let version = 0;

  const genOf = (account: Id) => gens.get(account) ?? 0;
  /* Whether the account was off the page at any time from now until it is asked: a form goes with its account, so nobody it left is there to take in an answer, even once it is back. */
  const watch = (account: Id): (() => boolean) => {
    const before = leaves.get(account);
    return () => away.has(account) || leaves.get(account) !== before;
  };
  /* A press that stayed for that is asked after now where its account is back already; else its return asks. */
  const again = (account: Id) => { if (page === account) ask(account); };
  const changed = () => { version += 1; for (const fn of [...subscribers]) fn(); };
  /* A listener that fails is reported, and stops neither the others nor the asking. */
  const tell = (outcome: Outcome) => { for (const fn of [...(listeners.get(outcome.kept.kind) ?? [])]) try { fn(outcome); } catch (e) { globalThis.reportError(e); } };
  const heardBy = (kind: string) => (listeners.get(kind)?.size ?? 0) > 0;

  /* Whether this page made it, so that it knows whether it is still being sent. */
  const made = (account: Id, request: string): boolean => { const mine = own.get(account)?.get(request); return mine !== undefined && !mine.theirs; };

  /* The device's entry wins, since another tab may have changed its note; this page's own stays where the device has none or refused it. */
  function held(account: Id): Map<string, Kept> {
    const all = onDevice(account);
    for (const [request, mine] of own.get(account) ?? []) {
      /* Off the device, another page's press is over there: nobody is still sending it. */
      if (!mine.saved || !all.has(request)) all.set(request, mine.theirs ? { ...mine.kept, out: false } : mine.kept);
      if (!mine.theirs) all.set(request, { ...all.get(request)!, out: sending.has(request) });
    }
    return all;
  }

  function keep(account: Id, kept: Kept): void {
    const before = own.get(account)?.get(kept.press.request);
    const saved = write(account, kept);
    if (saved) refused.delete(prefix(account) + kept.press.request); else refused.add(prefix(account) + kept.press.request);
    const all = own.get(account) ?? new Map<string, Own>();
    own.set(account, all.set(kept.press.request, { ...before, kept, saved, everSaved: saved || before?.everSaved === true }));
  }

  /* What this page now holds of a press. Gone from the device since it was written, another tab settled it: it is not written back, and this page still asks. */
  function change(account: Id, kept: Kept): void {
    const { request } = kept.press;
    const mine = own.get(account)?.get(request);
    if (mine?.everSaved && !onDevice(account).has(request)) own.get(account)!.set(request, { ...mine, kept, saved: false, everSaved: true });
    else if (mine) keep(account, kept);
    else write(account, kept);
  }

  /* Answers whether this is the first to drop it: no other tab has. */
  function drop(account: Id, request: string): boolean {
    const first = onDevice(account).has(request) || own.get(account)?.get(request)?.everSaved === false;
    erase(account, request);
    own.get(account)?.delete(request);
    return first;
  }

  function unanswered(account: Id, kind: string | null, about?: string, opts?: { readonly any?: boolean }): Kept[] {
    if (gone.has(account)) return [];
    const now = clock();
    const found: Kept[] = [];
    for (const [request, kept] of held(account)) {
      if (now - kept.press.at > OLD_MS) {
        /* Dropped only where someone can be told, so the words kept with it are not lost unheard. Told later: this may be a render. */
        if (!heardBy(kept.kind) || away.has(account) || sending.has(request)) continue;
        const gen = genOf(account);
        const first = drop(account, request);
        queueMicrotask(() => {
          if (gen !== genOf(account)) return;
          tell({ kept, came: 'old', value: undefined, first });
          changed();
        });
        continue;
      }
      if ((kind !== null && kept.kind !== kind) || (about !== undefined && kept.about !== about) || sending.has(request)) continue;
      if (kept.out && !opts?.any && !made(account, request) && now - kept.press.at < SENDING_MS) continue;
      found.push(kept);
    }
    return found.sort((a, b) => a.press.at - b.press.at);
  }

  /* `asking` is the page's own asking, which nobody but a listener hears: with none left when the answer comes, the press stays for the next one. */
  function settle(account: Id, kept: Kept, asking = false): Promise<Answer<Settled>> {
    if (gone.has(account)) return Promise.resolve(lost());
    const request = kept.press.request;
    const id = `${account} ${request}`;
    const running = inflight.get(id);
    if (running) return running;
    const gen = genOf(account);
    const missed = watch(account);
    let stayed = false;
    last.set(id, clock());
    const asked = (async (): Promise<Answer<Settled>> => {
      let answer: Answer<Settled>;
      try { answer = await api.settle(kept.press); } catch { answer = lost(); }
      if (gen !== genOf(account)) return lost();
      if (missed()) { stayed = true; return lost(); }
      if (!answer.ok || (asking && !heardBy(kept.kind))) return answer;
      const now = held(account).get(request);
      const first = drop(account, request);
      /* One telling for each press: a second settling of it here says nothing new. */
      if (!told.has(id)) {
        told.add(id);
        const { value } = answer;
        if (value.did === 'landed') followed.get(account)?.delete(thingOf(kept));
        tell({ kept: now ?? kept, came: value.did, value: value.did === 'landed' ? value.value : undefined, first });
      }
      changed();
      return answer;
    })().finally(() => {
      inflight.delete(id);
      if (stayed) again(account);
    });
    inflight.set(id, asked);
    return asked;
  }

  const listened = (account: Id, opts?: { readonly any?: boolean }) => unanswered(account, null, undefined, opts).filter((k) => heardBy(k.kind));

  function arm(account: Id, asking: Asking): void {
    if (asking.timer !== null) clearTimeout(asking.timer);
    asking.timer = null;
    if (asking.later.size === 0) return;
    asking.timer = setTimeout(() => {
      asking.timer = null;
      const now = clock();
      for (const [request, at] of asking.later) if (at <= now) { asking.later.delete(request); asking.wanted.add(request); }
      /* A form hears that a press became askable. */
      changed();
      void pump(account, asking);
    }, Math.max(0, Math.min(...asking.later.values()) - clock()));
  }

  /* One at a time, oldest first, and never a press while an older one of its thing is held: what is told last is what came of the last press. After no answer nothing more is asked until an event asks again. */
  async function pump(account: Id, asking: Asking): Promise<void> {
    if (asking.running) return;
    asking.running = true;
    const gen = genOf(account);
    while (gen === genOf(account)) {
      const all = listened(account);
      const first = all.find((k) => asking.wanted.has(k.press.request));
      if (!first) { asking.wanted.clear(); break; }
      const same = all.filter((k) => thingOf(k) === thingOf(first));
      const next = same[0]!;
      const request = next.press.request;
      asking.wanted.delete(request);
      /* One this page is still sending is not among those listed: the newer ones wait for it too. */
      const older = [...held(account).values()].some((k) => sending.has(k.press.request) && thingOf(k) === thingOf(next) && k.press.at < next.press.at);
      const free = (older ? clock() : last.get(`${account} ${request}`) ?? -Infinity) + AGAIN_MS;
      if (clock() < free) {
        /* The newer ones of the same thing wait with it. */
        asking.later.set(request, free);
        for (const k of same) if (asking.wanted.delete(k.press.request)) asking.later.set(k.press.request, free);
        continue;
      }
      const events = asking.events;
      const answer = await settle(account, next, true);
      if (answer.ok || events !== asking.events) continue;
      if (answer.uncertain || answer.notSent) asking.wanted.clear();
      /* An ask that was refused is not made again until an event, so the newer ones wait for one too. */
      else for (const k of same) asking.wanted.delete(k.press.request);
    }
    asking.running = false;
    if (gen === genOf(account)) arm(account, asking);
  }

  function ask(account: Id, only?: string): void {
    if (gone.has(account)) return;
    const asking = askings.get(account) ?? { wanted: new Set<string>(), later: new Map<string, number>(), events: 0, running: false, timer: null };
    askings.set(account, asking);
    asking.events += 1;
    for (const k of listened(account, { any: true })) {
      if (only !== undefined && k.kind !== only) continue;
      const askableAt = k.press.at + SENDING_MS;
      if (k.out && !made(account, k.press.request) && clock() < askableAt) asking.later.set(k.press.request, askableAt);
      else asking.wanted.add(k.press.request);
    }
    arm(account, asking);
    void pump(account, asking);
  }

  function hold(account: Id, kept: Kept): void {
    const { request } = kept.press;
    if (gone.has(account) || told.has(`${account} ${request}`)) return;
    followed.set(account, (followed.get(account) ?? new Set()).add(thingOf(kept)));
    const all = own.get(account) ?? new Map<string, Own>();
    const mine = all.get(request);
    if (mine) { all.set(request, { ...mine, shown: true }); return; }
    own.set(account, all.set(request, { kept, saved: true, everSaved: true, theirs: true, shown: true }));
    changed();
  }

  /* Another tab's write or removal of a press. */
  const heard = (e: StorageEvent) => {
    if (e.key !== null && !/^kb-draft:[^:]*:press:/.test(e.key)) return;
    /* Read off the event: the press may have ended, and left the device, by now. */
    const start = page === null ? null : prefix(page);
    const next = start !== null && e.key?.startsWith(start) ? parse(e.newValue, e.key.slice(start.length)) : null;
    if (page !== null && next !== null && followed.get(page)?.has(thingOf(next))) hold(page, next);
    changed();
    if (page === null) return;
    const there = onDevice(page);
    /* Learned over there: of those it has a line about, this page asks too, so the line does not stand, or go, without a word. */
    const over = [...(own.get(page) ?? [])].filter(([request, mine]) => mine.shown && mine.everSaved && !there.has(request));
    for (const kind of new Set(over.map(([, mine]) => mine.kept.kind))) ask(page, kind);
  };

  return {
    wait(account, kind, about) {
      const id = placeOf(account, kind, about);
      let end!: (went: Went | null) => void;
      const place = new Promise<Went | null>((r) => { end = r; });
      places.set(id, place);
      return (went) => {
        if (places.get(id) === place) places.delete(id);
        end(went);
        /* A form that offers to ask after it draws again. */
        changed();
      };
    },
    waiting: (account, kind, abouts) => abouts.flatMap((about) => places.get(placeOf(account, kind, about)) ?? []),
    async make<T>(account: Id, what: What, send: () => Promise<Answer<T>>) {
      const gen = genOf(account);
      const missed = watch(account);
      let heardPress = undefined as Unanswered | undefined;
      const stop = api.onPress((press) => {
        if (heardPress || gone.has(account)) return;
        heardPress = press;
        sending.add(press.request);
        keep(account, { ...what, press, out: true });
        changed();
      });
      let sent: Promise<Answer<T>>;
      try { sent = send(); } catch (e) { sent = Promise.reject(e); } finally { stop(); }
      let answer: Answer<T>;
      try { answer = await sent; } catch { answer = { ...lost(), ...(heardPress ? { unanswered: heardPress } : {}) }; }
      if (heardPress) sending.delete(heardPress.request);
      const stays = heardPress !== undefined && missed();
      if (gen !== genOf(account) || gone.has(account)) return { answer, kept: null };
      if (stays) answer = { ...lost(), unanswered: heardPress! };
      const press = !answer.ok && answer.uncertain ? answer.unanswered ?? heardPress : undefined;
      if (answer.ok) followed.get(account)?.delete(thingOf(what));
      if (heardPress && heardPress.request !== press?.request) drop(account, heardPress.request);
      let kept: Kept | null = null;
      if (press) {
        const before = held(account).get(press.request);
        kept = { ...(before ?? what), press, out: false };
        if (own.get(account)?.has(press.request)) change(account, kept);
        else keep(account, kept);
      }
      changed();
      if (stays) again(account);
      return { answer, kept };
    },
    unanswered,
    settle: (account, kept) => settle(account, kept),
    any: (account) => !gone.has(account) && held(account).size > 0,
    hold,
    renote(account, kept, note) {
      const request = kept.press.request;
      const now = gone.has(account) ? undefined : held(account).get(request);
      if (!now) return;
      change(account, { ...now, note });
      changed();
    },
    listen(kind, fn) {
      const set = listeners.get(kind) ?? new Set();
      listeners.set(kind, set.add(fn));
      /* Later, so listeners added together are all there to be told. */
      queueMicrotask(() => { if (page !== null && set.has(fn)) ask(page, kind); });
      return () => { set.delete(fn); };
    },
    ask: (account) => ask(account),
    on(account) {
      if (page !== null && page !== account) { away.add(page); leaves.set(page, (leaves.get(page) ?? 0) + 1); }
      page = account;
      if (account !== null) { gone.delete(account); away.delete(account); }
    },
    leaving(account) {
      const gen = genOf(account);
      return () => gen !== genOf(account);
    },
    forget(account) {
      gens.set(account, genOf(account) + 1);
      gone.add(account);
      away.delete(account);
      if (page === account) page = null;
      const asking = askings.get(account);
      if (asking && asking.timer !== null) clearTimeout(asking.timer);
      askings.delete(account);
      for (const request of own.get(account)?.keys() ?? []) refused.delete(prefix(account) + request);
      own.delete(account);
      followed.delete(account);
      for (const id of places.keys()) if (id.startsWith(`${account} `)) places.delete(id);
      for (const id of inflight.keys()) if (id.startsWith(`${account} `)) inflight.delete(id);
      changed();
    },
    subscribe(fn) {
      if (subscribers.size === 0) globalThis.window?.addEventListener('storage', heard);
      subscribers.add(fn);
      return () => {
        subscribers.delete(fn);
        if (subscribers.size === 0) globalThis.window?.removeEventListener('storage', heard);
      };
    },
    version: () => version,
  };
}

const byApi = new WeakMap<KayfaApi, Presses>();

/** The presses of a backend: the same object each time for the same api. */
export function presses(api: KayfaApi): Presses {
  let store = byApi.get(api);
  if (store === undefined) { store = createPresses(api); byApi.set(api, store); }
  return store;
}

/** The unanswered presses of a form, kept current. */
export function useUnanswered(api: KayfaApi, account: Id | null, kind: string, about?: string): readonly Kept[] {
  const store = useMemo(() => presses(api), [api]);
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return account === null ? [] : store.unanswered(account, kind, about);
}

/** Ask what came of the account's presses: once the player has loaded, when the browser is online again and when the page is seen again. */
export function useAsking(api: KayfaApi, account: Id | null, loaded: boolean): void {
  /* In the same commit as the account goes, so no answer comes between. */
  useLayoutEffect(() => {
    if (account === null || !loaded) return;
    presses(api).on(account);
    return () => presses(api).on(null);
  }, [api, account, loaded]);
  useEffect(() => {
    if (account === null || !loaded) return;
    const ask = () => presses(api).ask(account);
    const seen = () => { if (document.visibilityState === 'visible') ask(); };
    ask();
    window.addEventListener('online', ask);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.removeEventListener('online', ask);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [api, account, loaded]);
}
