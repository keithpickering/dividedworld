/**
 * Whether this window is the one in front (the window title bar design, section 3): the document has focus, and no modal is
 * open over it. A window that is not in front draws its title bar in Windows' inactive gray. The document's focus is read on
 * mount and follows `focus` and `blur` on the window.
 */
import { useEffect, useState } from 'react';
import { useModalOpen } from '../modal.tsx';

const focused = () => typeof document !== 'undefined' && document.hasFocus();

export function useWindowActive(): boolean {
  const [focus, setFocus] = useState(focused);
  const modal = useModalOpen();
  useEffect(() => {
    const sync = () => setFocus(focused());
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    return () => { window.removeEventListener('focus', sync); window.removeEventListener('blur', sync); };
  }, []);
  return focus && !modal;
}
