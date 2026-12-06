/**
 * The skewed chip (the glass look plan, Task 7; the glass language design, section 9): a label at the tag skew (`--kb-glass-skew-tag`), its
 * words upright, in the `label` role. Its tone is one of three. `yours` is the neon fill and its ink (your own character in a list); a class's
 * is the instance's own fill and ink for that key, `--kb-glass-class-<key>-fill` and `-ink` (engine/ui/glass/apply.ts writes them from the
 * instance's classes, so the engine names no class: the key is the caller's); `outline` is the pane's edge and the text color.
 *
 * The chip is a span with no role: its words are read where it stands, in the line they belong to.
 */
import type { CSSProperties, ReactNode } from 'react';
import './tabs.css';

export type TagTone = 'yours' | 'outline' | { readonly class: string };

export function Tag({ tone, children, className }: { readonly tone: TagTone; readonly children?: ReactNode; readonly className?: string }) {
  const cls = `kb-glass-tag kb-glass-skew-tag${className ? ` ${className}` : ''}`;
  const face = <span className="kb-glass-upright">{children}</span>;
  if (typeof tone === 'string') return <span className={cls} data-kb-tone={tone}>{face}</span>;
  const look = { '--kb-tag-fill': `var(--kb-glass-class-${tone.class}-fill)`, '--kb-tag-ink': `var(--kb-glass-class-${tone.class}-ink)` } as CSSProperties;
  return <span className={cls} data-kb-tone="class" style={look}>{face}</span>;
}
