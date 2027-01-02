/** Stub for Task 2 of docs/plans/2027-01-01-moving-avatars-plan.md: always the still. The build replaces it. */
import { useRef, type RefObject } from 'react';

export function useMovingPicture(still: string | null): { readonly ref: RefObject<HTMLImageElement | null>; readonly src: string | null; readonly onError: () => void } {
  const ref = useRef<HTMLImageElement>(null);
  return { ref, src: still, onError: () => {} };
}
