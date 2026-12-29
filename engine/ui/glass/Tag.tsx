/**
 * The skewed chip (the glass look plan, Task 7; the glass language design, section 9): a label at the tag skew (`--kb-glass-skew-tag`), its
 * words upright, in the `label` role. Its tone is one of three. `yours` is the neon fill and its ink (something of your own: an offer in the Trading Post); a class's
 * is the instance's own fill and ink for that key, `--kb-glass-class-<key>-fill` and `-ink` (engine/ui/glass/apply.ts writes them from the
 * instance's classes, so the engine names no class: the key is the caller's); `outline` is the pane's edge and the text color.
 *
 * A key the instance has written no colors for reads the outline tone's look: each property below names the key's own token and, where there is none,
 * the outline's (no fill, the text color, the pane's edge for a ring), so the chip is never blank. A key that could not be part of a token's name
 * (anything outside lowercase letters, digits and hyphens, which are the keys instances write) is the outline tone and says so in development.
 *
 * A `lead` is what stands before the words, on the chip's own slant and not in the words' upright: Alerts' face (ListFace.tsx) is one.
 *
 * The chip is a span with no role: its words are read where it stands, in the line they belong to. Forced colors tells the tones apart by a
 * system color and a ring (tabs.css).
 */
import type { CSSProperties, ReactNode } from 'react';
import './tabs.css';

export type TagTone = 'yours' | 'outline' | { readonly class: string };

/** What a class key may be: the shape of a token name's part, as the instances' keys are written. */
const KEY = /^[a-z0-9-]+$/u;

export function Tag({ tone, lead, children, className }: { readonly tone: TagTone; readonly lead?: ReactNode; readonly children?: ReactNode; readonly className?: string }) {
  const cls = `kb-glass-tag kb-glass-skew-tag${className ? ` ${className}` : ''}`;
  const face = <>{lead}<span className="kb-glass-upright">{children}</span></>;
  if (typeof tone === 'string') return <span className={cls} data-kb-tone={tone}>{face}</span>;
  if (!KEY.test(tone.class)) {
    if (import.meta.env.DEV) console.warn(`Tag: class key ${JSON.stringify(tone.class)} is not lowercase letters, digits and hyphens, so the chip is drawn as an outline.`);
    return <span className={cls} data-kb-tone="outline">{face}</span>;
  }
  const fill = `--kb-glass-class-${tone.class}-fill`;
  const look = {
    '--kb-tag-fill': `var(${fill}, transparent)`,
    '--kb-tag-ink': `var(--kb-glass-class-${tone.class}-ink, var(--kb-glass-text))`,
    '--kb-tag-ring': `var(${fill}, var(--kb-glass-control-edge))`,
  } as CSSProperties;
  return <span className={cls} data-kb-tone="class" style={look}>{face}</span>;
}
