/**
 * A staged page: a made-up screen (the front door's sample thread) drawn with the game's own pieces, where nothing is sent to anyone
 * (docs/plans/2026-11-07-front-door-play-design.md, section 2). The pieces that would reach the server or another page read it: a
 * reaction is answered on the reader's screen alone, an effect saves nothing, and a play's Lens offers no Spin thread. False everywhere
 * but inside a staged page.
 */
import { createContext, useContext } from 'react';

export const StagedCtx = createContext(false);

/**
 * The sound switch a staged page offers a card's Lens toggle (docs/plans/2026-12-11-door-sound-design.md, section 2). On the front door
 * it is the door's one switch, shown as heard: `on` is what the door's button reads, `set` is the visitor's own mute, and `label` is what the
 * toggle is called there. It lives here, beside `StagedCtx`, so the audio's hook can read it and this file imports nothing of the audio's.
 */
export type GameSoundSwitch = { readonly on: boolean; set(on: boolean): void; readonly label: string };
export const StagedSoundCtx = createContext<GameSoundSwitch | null>(null);

/** Whether this is a staged page, where nothing is sent and a reload forgets what the reader did. */
export const useStaged = (): boolean => useContext(StagedCtx);
