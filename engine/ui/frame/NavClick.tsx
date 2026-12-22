/**
 * The board's click (the board-click design, sections 2 to 4): `NavClick` draws nothing, and plays the sound an instance's `boardSounds.navigate`
 * names at the press of every move the board starts that `navClicks` passes, in a group of its own with one voice, so a second move while the
 * first still sounds starts it again from its beginning. It is never captioned: it answers the reader's own press. The key is warmed only while
 * the interface bus is on, so the first click is not late and a player with Interface sounds off fetches nothing. It says nothing where the
 * instance names no key; a named key with no slot throws in development, as `useSound` does. Outside a KayfaProvider it is silent.
 * A move made while a board press's mark stands is silent too: the press has clicked for it (`BoardButton`).
 * `isGlass` is the app's predicate of which paths are the glass's, as it is for `keepBoardPlace`.
 *
 * Engine code: it names no instance.
 */
import { useRef } from 'react';
import { useKayfaIfAny } from '../context.tsx';
import { useSound, useWarmSoundsWhenInterfaceOn } from '../audio/sound.ts';
import { useMoveStart } from '../router.tsx';
import { CLICK_PLAY, navClicks, pressMarked } from './nav-click.ts';

export function NavClick({ isGlass }: { readonly isGlass: (path: string) => boolean }): null {
  /* Outside a KayfaProvider there is no key, and the board is silent. */
  const key = useKayfaIfAny()?.ui.boardSounds?.navigate;
  const sound = useSound();
  useWarmSoundsWhenInterfaceOn(key ? [key] : undefined);
  /* The latest of all three, read at the start, so the listener the router holds never has to change. */
  const latest = useRef({ key, sound, isGlass });
  latest.current = { key, sound, isGlass };
  useMoveStart((start) => {
    const { key: k, sound: s, isGlass: g } = latest.current;
    if (!k || pressMarked() || !navClicks(start, g)) return;
    void s.play(k, CLICK_PLAY);
  });
  return null;
}
