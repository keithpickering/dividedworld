/**
 * The face a glass list draws beside a character's name (docs/plans/2026-12-17-list-faces-design.md, section 2): the character's square avatar, or its
 * first letter, small enough that no row grows. Every list draws it with this one piece, so the lists never drift apart. It is decoration, as every
 * avatar is, and its picture is fetched only when its row comes near the screen. `own` edges it in neon, and is the caller's to say from the player's own
 * rows on their screen: no read says whose a character is.
 */
import type { ReactNode } from 'react';
import { Avatar } from './Avatar.tsx';
import './list-face.css';

export interface ListFaceProps {
  readonly src: string | null;
  readonly name: string;
  readonly own: boolean;
  /** `card` is the season podium's larger face; every other list takes `line`. */
  readonly size?: 'line' | 'card';
}

export function ListFace({ src, name, own, size = 'line' }: ListFaceProps) {
  return <Avatar src={src} name={name} lazy className="kb-list-face" {...(own ? { 'data-kb-own': '' } : {})} {...(size === 'card' ? { 'data-kb-size': 'card' } : {})} />;
}

/** A line face and the name's own link (or words), in one box so the two never part across a line. */
export function ListWho({ src, name, own, children }: Omit<ListFaceProps, 'size'> & { readonly children: ReactNode }) {
  return <span className="kb-list-who"><ListFace src={src} name={name} own={own} />{children}</span>;
}
