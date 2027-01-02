/**
 * The Menu's move (the HUD's Menu button and its Esc): open the glass at My characters, keeping the
 * board's place, with the thread being read carried along so the Reveal there can start on it. The press names its load, so the
 * control pressed shows the wait (`source`), and while that load is out (`pending`) the move does nothing, so a second press does not
 * start it over.
 */
import { useCallback, useMemo } from 'react';
import { GLASS_NAV } from '../glass/nav.ts';
import { useNavigate } from '../router.tsx';
import { useOpenThread } from '../thread/open.tsx';

/** The move itself, naming the load it starts, and the way as `Link` props too (the HUD's account menu goes the same way for My characters). */
export function useOpenMenu({ source, pending }: { readonly source: string; readonly pending: boolean }): { readonly open: () => void; readonly toCharacters: { readonly state?: { readonly thread: NonNullable<ReturnType<typeof useOpenThread>> } } } {
  const navigate = useNavigate();
  const openThread = useOpenThread();
  const toCharacters = useMemo(() => (openThread ? { state: { thread: openThread } } : {}), [openThread]);
  const open = useCallback(() => { if (!pending) navigate(GLASS_NAV.characters, { source, ...toCharacters }); }, [navigate, source, pending, toCharacters]);
  return { open, toCharacters };
}
