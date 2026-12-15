/**
 * A character's portrait as the Roster and Turn boards draw it: its own portrait cut, else its
 * square, else the boards' hatched placeholder. It is decoration beside the name, which is read in
 * words beside it, so it is hidden from the accessibility tree.
 */
import type { ReactNode } from 'react';
import type { Character } from '../data/api.ts';
import type { EntranceRole } from '../glass/entrance.ts';

/** `banned` grays the picture itself (not the box, which would gray a stamp too); `children` follow it in the box, where a ban stamp goes (glass/BanStamp.tsx). */
export function Portrait({ face, className, banned = false, children, 'data-kb-enter': enter }: { readonly face: Character | undefined; readonly className: string; readonly banned?: boolean; readonly children?: ReactNode; /** The entrance's role for the box, where the screen that draws it says one. */ readonly 'data-kb-enter'?: EntranceRole | 'none' }) {
  const src = face?.avatarPortrait ?? face?.avatarSquare ?? null;
  return (
    <span className={className} aria-hidden="true" data-kb-enter={enter}>
      {src ? <img src={src} alt="" className={banned ? 'kb-banned' : undefined} /> : <span className={banned ? 'kb-portrait-none kb-banned' : 'kb-portrait-none'} />}
      {children}
    </span>
  );
}
