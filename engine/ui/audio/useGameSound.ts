/**
 * The account's game-sound choice and the way to change it, saved as Settings saves it (`usePreferenceSaves`), for a card's Lens
 * toggle. It lives apart from `sound.ts` because `preferences.ts` imports `sound.ts`, and this imports `preferences.ts`.
 * `set` keeps its identity while the saver's `change` does (it depends on the api, the ui and the account alone).
 *
 * On the front door the page provides its own switch (`StagedSoundCtx`), and this returns that: the door's mute, shown as heard, called
 * "Sound" because it mutes the toy too. Outside it the toggle is the account's, called "Game sounds".
 *
 * Engine code: it names no card and no instance.
 */
import { useCallback, useContext } from 'react';
import { usePreferenceSaves } from '../account/preferences.ts';
import { usePlayer } from '../player.tsx';
import { StagedSoundCtx, type GameSoundSwitch } from '../staged.ts';

export function useGameSound(): GameSoundSwitch {
  const staged = useContext(StagedSoundCtx);
  const { session } = usePlayer();
  const { prefs, change } = usePreferenceSaves(session.account);
  const on = prefs?.gameSound === 'on';
  const set = useCallback((next: boolean) => change({ gameSound: next ? 'on' : 'off' }), [change]);
  return staged ?? { on, set, label: 'Game sounds' };
}
