/**
 * A character's portrait as the Roster and Turn boards draw it: its own portrait cut, else its
 * square, else the boards' hatched placeholder. It is decoration beside the name, which is read in
 * words beside it, so it is hidden from the accessibility tree.
 */
import type { ReactNode } from 'react';
import type { Character } from '../data/api.ts';

/** `banned` grays the picture itself (not the box, which would gray a stamp too); `children` follow it in the box, where a ban stamp goes (glass/BanStamp.tsx). */
export function Portrait({ face, className, banned = false, children }: { readonly face: Character | undefined; readonly className: string; readonly banned?: boolean; readonly children?: ReactNode }) {
  const src = face?.avatarPortrait ?? face?.avatarSquare ?? null;
  return (
    <span className={className} aria-hidden="true">
      {src ? <img src={src} alt="" className={banned ? 'kb-banned' : undefined} /> : <span className={banned ? 'kb-portrait-none kb-banned' : 'kb-portrait-none'} />}
      {children}
    </span>
  );
}
