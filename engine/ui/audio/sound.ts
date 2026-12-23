/**
 * The page's sound (docs/plans/2026-11-11-laugh-track-plan.md, Task 4): the one mixer, the gesture that unlocks it, the tab
 * that suspends it, the account's two sound settings reaching its buses, and the hooks the screens and cards use. It follows
 * `engine/ui/shine/tilt.ts`'s module shape: the screens that hold the account's preferences tell it through
 * `setSoundPreference`, and nothing is made until something uses it.
 *
 * The listeners (`pointerdown`, `pointerup`, `click`, `keydown`, `touchend` for the unlock, `visibilitychange` for suspend and resume) are added on
 * first use, the unlock ones removed after the first gesture, so a page that never uses sound starts nothing.
 *
 * A caption is said once a play resolves, because a play is async (a file is fetched and decoded before it sounds): for the
 * longer of the sound's length and `CAPTION_MS` if it sounded, and for `CAPTION_MS` if it was skipped (locked, its bus off, a
 * failed load) and it is a game sound. An interface sound's caption is said only when it sounds: a sound the board itself makes, apart from the game, is
 * captioned while it is heard and not when its bus is off (the owner, on the first interface sounds, 2026-12-07). A skipped
 * play resolves at once (nothing is fetched), so its caption appears at once; a sound that sounds says it as it starts. A
 * loop's caption is held while its gain is above `HELD_FROM`, and a skipped game loop still holds it.
 *
 * Every caption has a kind, `important` or `incidental`: the slot's, which one play may override (`play`'s `captionKind`).
 * The account's captions level, which `setSoundPreference` passes to the caption store, decides which kinds show. A said
 * caption shows at least `CAPTION_MS`: a sound that sounded says the longer of its length and that floor.
 *
 * The page also says whether it is unlocked (`unlocked`, `onUnlock`, and `useSoundUnlocked` over them), and a stage may hold the interface
 * bus as well as the game bus, so the front door's one button can turn both on and know when they are heard (docs/plans/2026-12-11-door-sound-design.md,
 * section 2).
 *
 * `createSound(deps)` makes an instance with its own mixer and listeners, for tests; the module's own instance uses the real
 * `AudioContext` and `fetch`, and `resetSound(deps)` swaps it for a fresh one (a test's).
 *
 * Engine code: it names no card and no instance.
 */
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useKayfa, useKayfaIfAny } from '../context.tsx';
import { captions, type CaptionKind, type CaptionLevel, type CaptionWords } from './captions.ts';
import { createMixer, type AudioContextLike, type LoopHandle, type MediaElementLike, type Mixer, type MixerDeps } from './mixer.ts';
import type { SoundBus, SoundSlot } from './types.ts';

/** The least any said caption shows, in milliseconds: a skipped game sound's caption lasts exactly this, and a sounded one lasts the longer of this and its sound. */
export const CAPTION_MS = 2500;
/** A loop's caption is held while its gain is above this, and released below it. */
export const HELD_FROM = 0.15;

export interface SoundPreference {
  readonly gameSound: 'off' | 'on';
  readonly gameVolume: number;
  readonly interfaceSound: 'off' | 'on';
  readonly interfaceVolume: number;
  readonly captions: CaptionLevel;
}

/**
 * What a stage holds the buses at; the volumes stay the preference's. `gameSound` is always named. `interfaceSound` is optional: a stage
 * that names it holds the interface bus too (the front door's button turns the board's own sounds on with the game's, and the page must
 * tell when that bus is audible; docs/plans/2026-12-11-door-sound-design.md, section 2), and one that does not leaves it to the stages
 * under it and then to the preference, so the stages that came before the door keep their meaning.
 */
export interface SoundStage {
  readonly gameSound: 'off' | 'on';
  readonly interfaceSound?: 'off' | 'on';
}

const GESTURES = ['pointerdown', 'pointerup', 'click', 'keydown', 'touchend'] as const;

export interface SoundPage {
  readonly mixer: Mixer;
  setSoundPreference(p: SoundPreference): void;
  /** Hold the game bus at `gameSound` over the account's preference until the returned release is called (the front door's, see `stageSound`). */
  stageSound(s: SoundStage): () => void;
  /** Whether the game bus is set on now (a stage's setting over the preference's). */
  gameOn(): boolean;
  /** Tell `fn` each time the buses are set with the game bus on (a loop the bus ended asks the mixer again then); returns the way to stop. */
  onGameOn(fn: () => void): () => void;
  /** Whether the interface bus is set on now (the newest stage that names it, else the preference's). */
  interfaceOn(): boolean;
  /** Tell `fn` each time the buses are set with the interface bus on (a warm of the glass's cues asks the mixer again then); returns the way to stop. */
  onInterfaceOn(fn: () => void): () => void;
  /** Add the listeners, once; called by everything that uses the page's sound. */
  arm(): void;
  /** Whether the first gesture has unlocked the mixer; it stays true. */
  unlocked(): boolean;
  /** Tell `fn` once, at the first unlock; returns the way to stop (see `useSoundUnlocked`). */
  onUnlock(fn: () => void): () => void;
  /** Remove every listener, for a test. */
  dispose(): void;
}

export function createSound(deps: MixerDeps): SoundPage {
  const mixer = createMixer(deps);
  let armed = false;
  let gesturing = false;
  const removeGestures = (): void => {
    if (!gesturing) return;
    gesturing = false;
    for (const g of GESTURES) document.removeEventListener(g, onGesture, true);
  };
  /* Every gesture until one unlocks asks the mixer again: a browser that ignores a gesture (a modifier's keydown) or leaves its resume
     unanswered is asked again by the next, and a call made while another is out is harmless, because the mixer settles them together.
     The first success removes the listeners. */
  const onGesture = (): void => {
    void mixer.unlock().then((unlocked) => { if (unlocked) removeGestures(); });
  };
  const onVisibility = (): void => { void (document.hidden ? mixer.suspend() : mixer.resume()); };
  const arm = (): void => {
    if (armed || typeof document === 'undefined') return;
    armed = true;
    gesturing = true;
    for (const g of GESTURES) document.addEventListener(g, onGesture, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibility);
  };
  /* The last preference told, and the stages held, oldest first; the newest stage's game setting wins over the preference's. */
  let preference: SoundPreference | null = null;
  const stages: SoundStage[] = [];
  const gameOnListeners = new Set<() => void>();
  const gameOn = (): boolean => {
    const top = stages.at(-1);
    return (top ? top.gameSound : preference?.gameSound) === 'on';
  };
  const interfaceOnListeners = new Set<() => void>();
  /* The interface setting the newest stage that names it holds; a stage that does not name it is passed over. */
  const heldInterfaceSound = (): SoundStage['interfaceSound'] => [...stages].reverse().find((s) => s.interfaceSound !== undefined)?.interfaceSound;
  const interfaceOn = (): boolean => {
    const held = heldInterfaceSound();
    return (preference ? (held ?? preference.interfaceSound) : held) === 'on';
  };
  const applyBuses = (): void => {
    applyBusesNow();
    if (gameOn()) for (const fn of [...gameOnListeners]) fn();
    if (interfaceOn()) for (const fn of [...interfaceOnListeners]) fn();
  };
  const applyBusesNow = (): void => {
    const p = preference;
    const top = stages.at(-1);
    const heldInterface = heldInterfaceSound();
    if (!p) {
      /* Before any preference is told, only a stage speaks: it sets whether each bus is on, at full volume; with none held, the
         buses go back to the mixer's default, off at full volume. */
      mixer.setBus('game', { on: top?.gameSound === 'on', volume: 100 });
      mixer.setBus('interface', { on: heldInterface === 'on', volume: 100 });
      return;
    }
    mixer.setBus('game', { on: (top ? top.gameSound : p.gameSound) === 'on', volume: p.gameVolume });
    mixer.setBus('interface', { on: (heldInterface ?? p.interfaceSound) === 'on', volume: p.interfaceVolume });
  };
  return {
    mixer,
    setSoundPreference(p) {
      preference = p;
      captions.setLevel(p.captions);
      applyBuses();
      arm();
    },
    stageSound(s) {
      const mine: SoundStage = s.interfaceSound === undefined ? { gameSound: s.gameSound } : { gameSound: s.gameSound, interfaceSound: s.interfaceSound };
      stages.push(mine);
      applyBuses();
      arm();
      return () => {
        const i = stages.indexOf(mine);
        if (i < 0) return;
        stages.splice(i, 1);
        applyBuses();
      };
    },
    gameOn,
    onGameOn(fn) {
      gameOnListeners.add(fn);
      return () => { gameOnListeners.delete(fn); };
    },
    interfaceOn,
    onInterfaceOn(fn) {
      interfaceOnListeners.add(fn);
      return () => { interfaceOnListeners.delete(fn); };
    },
    arm,
    unlocked: () => mixer.unlocked(),
    onUnlock: (fn) => mixer.onUnlock(fn),
    dispose() {
      removeGestures();
      document.removeEventListener('visibilitychange', onVisibility);
      armed = false;
    },
  };
}

const realDeps: MixerDeps = {
  makeContext: () => {
    /* 'ambient' mixes with the person's music and follows the silent switch; 'playback' would sound through the switch but pause their music
       (docs/plans/2026-11-27-front-door-impact-design.md, section 1). Where there is no audioSession, or it refuses, nothing changes. */
    try {
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';
    } catch { /* the page's sound still works without it */ }
    const w = window as unknown as { AudioContext?: new () => AudioContextLike; webkitAudioContext?: new () => AudioContextLike };
    const Ctx = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctx) throw new Error('this browser has no Web Audio');
    return new Ctx();
  },
  fetchBytes: async (src) => {
    const r = await fetch(src);
    if (!r.ok) throw new Error(`the sound ${src} answered ${r.status}`);
    return r.arrayBuffer();
  },
  now: () => performance.now(),
};

let page = createSound(realDeps);

/*
 * The visitor's sound switch: whether a signed-out visitor wants the page's sound, one for the page load. It starts on. The front door's
 * button shows and sets it, and every signed-out page holds the buses at it (`useVisitorStage`), so a mute on the door holds on Sign in and
 * back, and the glass's cues sound for a visitor as they do on the door. It is the page's, not a screen's: a screen that unmounts forgets nothing.
 */
let visitorWanted = true;
const visitorListeners = new Set<() => void>();
const setVisitorWanted = (on: boolean): void => {
  if (on === visitorWanted) return;
  visitorWanted = on;
  for (const fn of [...visitorListeners]) fn();
};
const subscribeVisitor = (fn: () => void): (() => void) => { visitorListeners.add(fn); return () => { visitorListeners.delete(fn); }; };
const readVisitor = (): boolean => visitorWanted;

/** For tests: drop the page's sound and make a fresh one over these deps (the real ones with none); the visitor's switch is back on. */
export function resetSound(deps: MixerDeps = realDeps): void {
  page.dispose();
  page = createSound(deps);
  setVisitorWanted(true);
}

/** The visitor's sound switch (what a signed-out visitor wants, not what is heard: the door's button also needs the page unlocked), and the way to set it. */
export function useVisitorSound(): { readonly wanted: boolean; set(on: boolean): void } {
  const wanted = useSyncExternalStore(subscribeVisitor, readVisitor, () => true);
  return useMemo(() => ({ wanted, set: setVisitorWanted }), [wanted]);
}

/**
 * While `held`, stage both buses at the visitor's switch: the app holds it on every signed-out page, so the glass's cues (Sign in, Register,
 * the menu's way back to the board) sound for a visitor under the switch the door shows, and a sign-in, which ends `held`, hands the buses
 * to the account's preference. The door holds its own stage at the same switch, which is the same thing said twice for as long as it is
 * mounted; this one spans the crossings between the door and the glass, so a cue sounded as one leaves and the other arrives is heard.
 */
export function useVisitorStage(held: boolean): void {
  const { wanted } = useVisitorSound();
  useEffect(() => {
    if (!held) return undefined;
    const on = wanted ? 'on' : 'off';
    return page.stageSound({ gameSound: on, interfaceSound: on });
  }, [held, wanted]);
}

/** Subscribes to the page's unlock: one function for every render, which reads the module's `page` when it is called. */
const subscribeUnlock = (onChange: () => void): (() => void) => page.onUnlock(onChange);
const readUnlocked = (): boolean => page.unlocked();

/**
 * Whether the page's sound is unlocked, so a screen can say "sound is on" only once a gesture has made it true (the front door's button,
 * docs/plans/2026-12-11-door-sound-design.md, section 2). It reads the module's `page` when it subscribes, not when the module loaded,
 * so a hook mounted after a test's `resetSound` reads the fresh page; the server and the first render read false. The effect arms the
 * page's gesture listeners, as every other user of the page's sound does, so a screen that only reads this still hears the first gesture.
 */
export function useSoundUnlocked(): boolean {
  useEffect(() => { page.arm(); }, []);
  return useSyncExternalStore(subscribeUnlock, readUnlocked, () => false);
}

/** The screens that hold the account's preferences say it here when it is read or changed. */
export function setSoundPreference(p: SoundPreference): void {
  page.setSoundPreference(p);
}

/** Whether the interface bus is on now, so a part may skip what only a sound it would make calls for (engine/ui/thread/use-stamp.ts, which asks beside it whether the tab is hidden and whether the page is unlocked: a bus is on all the same). */
export function interfaceSoundOn(): boolean {
  return page.interfaceOn();
}

/** Whether the page's first gesture has unlocked its sound: `useSoundUnlocked`'s answer, for code that asks at a moment and draws nothing by it. */
export function soundUnlocked(): boolean {
  return page.unlocked();
}

/**
 * The front door's own sound, held over the account's: it stages the game bus (the first page's sound is on, whatever a visitor's
 * preference says), and the interface bus when it names `interfaceSound`, and calls the release it gets when it unmounts. It is a
 * layer, not a write, because a sign-in settles the account's preference while the door is still mounted, and the door's unmount must not undo it: the release only takes the stage away, and the
 * bus goes to the last preference told, which is the account's. The newest stage held wins, a release removes only its own, and a
 * second call of it does nothing, so a StrictMode double effect leaks and over-releases nothing.
 */
export function stageSound(s: SoundStage): () => void {
  return page.stageSound(s);
}

export interface SoundPlay {
  /**
   * Plays the slot through the mixer and says its caption, or `caption` in its place when one is given (the slot's ink stays), on both the
   * sounded and the skipped path; `caption: null` says none on either (a sound that accompanies what the reader's own hand does). Resolves with what the mixer answered (null when nothing sounded). A play
   * the mixer drops for being later than `lateMs` answers null like any skipped play, so it is captioned through the game-bus branch below.
   * `voices` is the group's cap: how many of its voices may sound at once (1 when it is not given), the oldest fading out to make room.
   * `rate` is the speed the file plays at, and its pitch with it (1 when it is not given); the caption lasts the file as heard at that rate.
   */
  play(key: string, opts?: { group?: string; fadeMs?: number; tailMs?: number; lateMs?: number; voices?: number; rate?: number; gain?: number; caption?: string | null; captionKind?: CaptionKind }): Promise<{ lengthMs: number } | null>;
  /**
   * Starts a loop and returns its handle at once; the handle works before the sound has loaded (a gain set meanwhile applies when it does, the
   * latest winning; a `stop` meanwhile means it never sounds). The loop starts silent, and `setGain` holds the slot's caption under `id` while
   * the gain is above `HELD_FROM`. A key the instance does not supply gives an inert handle (in production).
   */
  loop(key: string, opts: { group?: string; id: string }): LoopHandle;
  /**
   * Routes a media element's sound through the mixer and returns its handle at once, as `loop` does; `bus` is the game bus when not given. Its
   * `caption` is held under `id` while the gain is above `HELD_FROM`, released below it and at `stop`, and a game element stays captioned by gain
   * when its bus is off (the element plays on, silent).
   */
  element(el: MediaElementLike, opts: { id: string; caption: CaptionWords; bus?: SoundBus }): LoopHandle;
  /** Says a slot's caption without playing it. */
  caption(key: string): void;
  /** Holds a slot's caption (its words and ink) under `id` without playing it, until `releaseCaption(id)`; a say of the same words and ink folds into it. */
  holdCaption(key: string, id: string): void;
  /** Releases the caption `holdCaption` held under `id`; an id that holds nothing does nothing. */
  releaseCaption(id: string): void;
}

/** A key the instance does not supply: it throws in development, and in production does nothing. */
function missing(key: string): void {
  if (import.meta.env.DEV) throw new Error(`the instance's ui.sounds has no sound with the key "${key}"`);
}

/** What a loop of an unknown key returns: a handle that does nothing. */
const INERT: LoopHandle = { setGain() { /* nothing sounds */ }, setRate() { /* nothing sounds */ }, setTone() { /* nothing sounds */ }, stop() { /* nothing sounds */ } };

const wordsOf = (slot: SoundSlot, text: string = slot.caption, kind: CaptionKind = slot.captionKind) => ({ text, kind, ...(slot.ink ? { ink: slot.ink } : {}) });

/**
 * Warm the sounds a screen or a card is about to use, so they are fetched (and decoded once the page unlocks) before anything plays
 * them (docs/plans/2026-11-17-sound-preload-design.md). A key the instance does not supply is skipped silently, since the instance's
 * own checks hold that there is none; this never throws, even in development. The effect depends on the keys joined, so a new array
 * of the same keys does not warm again.
 */
export function useWarmSounds(keys: readonly string[] | undefined): void {
  const sounds = useKayfa().ui.sounds;
  const joined = (keys ?? []).join('\n');
  /* The latest sounds, read when the effect runs; a new `ui.sounds` object of its own does not warm again. */
  const latest = useRef(sounds);
  latest.current = sounds;
  useEffect(() => {
    if (!joined) return;
    const wanted = new Set(joined.split('\n'));
    const slots = (latest.current?.slots ?? []).filter((s) => wanted.has(s.key));
    page.arm();
    page.mixer.warm(slots);
  }, [joined]);
}

/**
 * `useWarmSounds` for the glass's cues: warms the keys only while the interface bus is on, and again each time it turns on, so a player
 * who keeps the interface sounds off fetches none of them. Never throws; a key the instance does not supply is skipped.
 */
export function useWarmSoundsWhenInterfaceOn(keys: readonly string[] | undefined): void {
  /* Outside a KayfaProvider there are no sounds and nothing warms. */
  const sounds = useKayfaIfAny()?.ui.sounds;
  const joined = (keys ?? []).join('\n');
  const latest = useRef(sounds);
  latest.current = sounds;
  useEffect(() => {
    if (!joined) return;
    const wanted = new Set(joined.split('\n'));
    const warm = (): void => {
      if (!page.interfaceOn()) return;
      page.arm();
      page.mixer.warm((latest.current?.slots ?? []).filter((s) => wanted.has(s.key)));
    };
    warm();
    return page.onInterfaceOn(warm);
  }, [joined]);
}

/* The slot index of each `sounds` object, built once however many parts ask, so a page of many buttons pays a lookup each, not 128 entries each. */
const slotIndexes = new WeakMap<object, ReadonlyMap<string, SoundSlot>>();
const NO_SLOTS: ReadonlyMap<string, SoundSlot> = new Map();
const slotIndex = (sounds: { readonly slots: readonly SoundSlot[] } | undefined): ReadonlyMap<string, SoundSlot> => {
  if (!sounds) return NO_SLOTS;
  let index = slotIndexes.get(sounds);
  if (!index) { index = new Map(sounds.slots.map((s) => [s.key, s] as const)); slotIndexes.set(sounds, index); }
  return index;
};

/* A part drawn outside a KayfaProvider (a refusal line, a stepper in a bare test) has no slots; the glass cue player asks nothing of it there, since it has no cue map either. */
export function useSound(): SoundPlay {
  const sounds = useKayfaIfAny()?.ui.sounds;
  useEffect(() => { page.arm(); }, []);
  const slots = slotIndex(sounds);
  const find = useCallback((key: string): SoundSlot | undefined => {
    const s = slots.get(key);
    if (!s) missing(key);
    return s;
  }, [slots]);
  return useMemo<SoundPlay>(() => ({
    play(key, opts) {
      const slot = find(key);
      if (!slot) return Promise.resolve(null);
      const text = opts?.caption;
      return page.mixer.play(slot, opts).then((r) => {
        if (text === null) return r;
        if (r) captions.say({ ...wordsOf(slot, text, opts?.captionKind), ms: Math.max(r.lengthMs, CAPTION_MS) });
        else if (slot.bus === 'game') captions.say({ ...wordsOf(slot, text, opts?.captionKind), ms: CAPTION_MS });
        return r;
      });
    },
    loop(key, opts) {
      const slot = find(key);
      if (!slot) return INERT;
      /* The handle is made now and works before the sound has loaded: a gain set meanwhile is kept (the latest wins) and applied when the mixer
         answers (a rate and a tone likewise), and a stop meanwhile means the source is never made (the mixer asks `cancelled` once it has decoded) and the caption is released.
         `live`: the caption follows the gain. A loop the mixer ended because its bus went off releases its caption; a game loop then stays
         captioned by gain alone (the captions-with-sound-off path, as a skipped one is), and an interface loop, or one that was stopped or
         replaced, is done. The caption shows iff the sound would be audible, or is captioned, at that gain. An interface loop is captioned only
         once it sounds, so until the mixer answers (and when it skips) its gain is kept but nothing is held. A game loop the mixer ended for its bus,
         or skipped for it, asks the mixer again when the game bus is next set on (once, and not after a stop), with the kept gain, rate and tone. */
      let live = true;
      let stopped = false;
      let gain: number | null = null;
      let rate: number | null = null;
      let tone: number | null = null;
      let inner: LoopHandle | null = null;
      let answered = false;
      /* A game loop its bus ended is asked for again when the bus is on again, with the kept gain, rate and tone (`ended`); `asking` holds a request still out. */
      let ended = false;
      let asking = false;
      const caption = (): void => {
        if (!live || gain === null || (slot.bus !== 'game' && !inner)) return;
        if (gain > HELD_FROM) captions.hold(opts.id, wordsOf(slot));
        else captions.release(opts.id);
      };
      const request = (): void => {
        asking = true;
        const busWasOn = page.gameOn();
        void page.mixer.loop(slot, {
          ...(opts.group === undefined ? {} : { group: opts.group }),
          cancelled: () => stopped,
          onStop: (why) => {
            captions.release(opts.id);
            if (why !== 'bus' || slot.bus !== 'game') live = false;
            else { inner = null; ended = true; }
          },
        }).then((made) => {
          asking = false;
          answered = true;
          if (stopped) { made?.stop(0); return; }
          inner = made;
          /* A game loop whose bus was off when it was asked answers null at once: it is kept to be asked again when the bus is on. One skipped
             with the bus on (an unknown file, a failed decode) is not: asking again would only fail again. */
          if (!made && slot.bus === 'game' && !busWasOn) ended = true;
          if (gain !== null) inner?.setGain(gain);
          if (rate !== null) inner?.setRate(rate);
          if (tone !== null) inner?.setTone(tone);
          if (!inner && slot.bus !== 'game') live = false;
          caption();
        });
      };
      request();
      const off = slot.bus === 'game' ? page.onGameOn(() => {
        if (!ended || asking) return;
        ended = false;
        request();
      }) : null;
      return {
        setGain(g) {
          if (stopped) return;
          gain = g;
          inner?.setGain(g);
          caption();
        },
        setRate(r) {
          if (stopped) return;
          rate = r;
          inner?.setRate(r);
        },
        setTone(hz) {
          if (stopped) return;
          tone = hz;
          inner?.setTone(hz);
        },
        stop(fadeMs) {
          stopped = true;
          live = false;
          off?.();
          captions.release(opts.id);
          if (answered) inner?.stop(fadeMs);
        },
      };
    },
    element(el, opts) {
      const bus = opts.bus ?? 'game';
      /* No decode to wait for, so the caption follows the gain from the start: held while it is above HELD_FROM, released below it and at stop. */
      let stopped = false;
      const inner = page.mixer.element(el, bus);
      return {
        setGain(g) {
          if (stopped) return;
          inner.setGain(g);
          if (typeof g === 'number' && g > HELD_FROM) captions.hold(opts.id, opts.caption);
          else captions.release(opts.id);
        },
        /* An element plays at its own rate and tone; the mixer's element handle ignores both. */
        setRate(r) { if (!stopped) inner.setRate(r); },
        setTone(hz) { if (!stopped) inner.setTone(hz); },
        stop(fadeMs) {
          stopped = true;
          captions.release(opts.id);
          inner.stop(fadeMs);
        },
      };
    },
    caption(key) {
      const slot = find(key);
      if (slot) captions.say({ ...wordsOf(slot), ms: CAPTION_MS });
    },
    holdCaption(key, id) {
      /* Holds whatever the bus and sound state, as a skipped game loop does: the caption is for a reader with the sound off too. */
      const slot = find(key);
      if (slot) captions.hold(id, wordsOf(slot));
    },
    releaseCaption(id) {
      captions.release(id);
    },
  }), [find]);
}
