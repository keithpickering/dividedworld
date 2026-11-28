/** Which of the account's two sound settings a sound answers to. */
export type SoundBus = 'game' | 'interface';
/** One sound an instance supplies (InstanceUi.sounds): a file the bundler resolved, its bus, and its caption, which the engine shows whenever it plays unless that play gives its own words (`SoundPlay.play`'s `caption`); the ink stays the slot's. */
export interface SoundSlot {
  readonly key: string;
  readonly src: string;
  readonly bus: SoundBus;
  /** What the caption bar says while it sounds, in sentence case ("The audience boos"); the bar draws it in capitals. Never empty. */
  readonly caption: string;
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
}
export interface SoundsUi {
  readonly slots: readonly SoundSlot[];
  /** The sound a category's volume control plays when released, by key. */
  readonly preview?: Partial<Record<SoundBus, string>>;
}
