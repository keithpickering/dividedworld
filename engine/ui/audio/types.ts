/** Which of the account's two sound settings a sound answers to. */
export type SoundBus = 'game' | 'interface';
/** One sound an instance supplies (InstanceUi.sounds): a file the bundler resolved, its bus, and its caption, which the engine shows whenever it plays unless that play gives its own words (`SoundPlay.play`'s `caption`); the ink stays the slot's. */
export interface SoundSlot {
  readonly key: string;
  readonly src: string;
  readonly bus: SoundBus;
  /** What the caption bar says while it sounds, in sentence case ("The audience boos"); the bar draws it in capitals. Never empty. */
  readonly caption: string;
  /**
   * Whether the caption tells the reader something the screen does not (`important`: the audience's laughter, a lid landing out of sight, a build-up)
   * or accompanies something the reader can see (`incidental`: a chair's hit, a door's slam, foley under the reader's own hand). A play may override it for one play.
   */
  readonly captionKind: 'important' | 'incidental';
  /** A loop (a build-up) rather than a sound that ends. */
  readonly loop?: true;
  /** The caption's leading dot, any CSS color; none draws no dot. */
  readonly ink?: string;
  /** A multiplier on the sound's own level (1 when absent), by which an instance levels its files against each other. */
  readonly gain?: number;
  /**
   * A sound the instance makes itself rather than ships (a hiss, a test tone): its WAV bytes, made the first time the mixer needs them and decoded as a file's are. `src` is then only the
   * slot's name in the mixer's caches (nothing is fetched), so it must be unique among the slots. A generator that throws is a sound that failed to load, tried again on the next play.
   */
  readonly bytes?: () => ArrayBuffer;
  /** A loop built with a lowpass filter that its handle's `setTone(hz)` drives (open at 20 000 Hz until then). A context that cannot make a filter plays the loop unfiltered. */
  readonly tone?: true;
  /**
   * A loop sent, after its volume, through a ringing metal plate: a convolver whose impulse holds the plate's lowest modes (`baseHz` is the lowest, `aspect` the plate's width over its height),
   * each dying in about `decayS` seconds at its base, faster the higher it is by `damping` (per kHz), mixed in at `wet`. The engine builds the impulse once when the slot warms; the ring rises and falls
   * with the loop's volume and rings out after it stops. A context that cannot make a convolver or a buffer plays the loop dry.
   */
  readonly resonance?: { readonly baseHz: number; readonly decayS: number; readonly damping: number; readonly aspect: number; readonly wet: number };
  /** The time constant, in milliseconds, of a loop's gain and tone changes (50 when absent): the shorter, the closer a change follows what the owner sets. */
  readonly glideMs?: number;
  /** A loop's start, in seconds from the file's beginning: a loop plays the file from its beginning once, and then repeats from here to the file's end (an intro, then a loop). Absent, or not a finite number above 0 and below the file's length, the whole file loops. A one-shot play ignores it. */
  readonly loopFrom?: number;
}
export interface SoundsUi {
  readonly slots: readonly SoundSlot[];
  /** The sound a category's volume control plays when released, by key. */
  readonly preview?: Partial<Record<SoundBus, string>>;
}
