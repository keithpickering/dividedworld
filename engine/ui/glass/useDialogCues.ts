/**
 * A dialog's notes, shared by the glass's two dialog surfaces (Overlay.tsx, the modal one; Float.tsx, the Lens's non-modal one): one
 * `dialog.open` as it mounts and one `dialog.close` as it starts to leave, each with the feel as the glass has it, however it was closed.
 * `present` is `useIsPresent()`: it goes false in the render that starts an exit. Where there is no exit to play the surface is simply
 * removed, and its cleanup sounds the close a tick later, so a StrictMode rehearsal (which runs the effect again at once) is not a close.
 * `sounds` says which pair: `'dialog'` (the default) plays `dialog.open` and `dialog.close`; `'pane'` (the React picker's Overlay) plays `pane.open` and
 * `pane.close` by the same effects, so a pane lands softly where a dialog takes its seat. An instance whose map names no sound for a cue leaves it silent.
 *
 * Engine code: it names no card and no instance.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useKayfa } from '../context.tsx';
import { useFeel } from './motion.ts';
import { useCue } from './useCue.ts';

export function useDialogCues(present: boolean, sounds: 'dialog' | 'pane' = 'dialog'): void {
  const { ui } = useKayfa();
  const cue = useCue();
  const feel = useFeel(ui.glass.motion);
  const feelNow = useRef(feel);
  feelNow.current = feel;
  const names = { open: `${sounds}.open`, close: `${sounds}.close` } as const;
  const sounded = useRef({ open: false, closed: false });
  useEffect(() => {
    if (sounded.current.open) return;
    sounded.current.open = true;
    cue(names.open, { feel: feelNow.current?.name ?? null });
  }, [cue, names.open]);
  const closeNow = useCallback(() => {
    if (sounded.current.closed) return;
    sounded.current.closed = true;
    cue(names.close, { feel: feelNow.current?.name ?? null });
  }, [cue, names.close]);
  useEffect(() => {
    if (present) sounded.current.closed = false; else closeNow();
  }, [present, closeNow]);
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (leaving.current !== null) { clearTimeout(leaving.current); leaving.current = null; }
    /* The timeout is what keeps StrictMode's rehearsal (cleanup, then the effect again at once) from counting as a close; a real unmount with no exit sounds the close a tick later. */
    return () => { leaving.current = setTimeout(closeNow, 0); };
  }, [closeNow]);
}
