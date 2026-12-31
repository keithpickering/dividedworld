/**
 * The Strategy Guide's tree (markdown.ts) drawn as React elements. Nothing here sets HTML from a string: text is a child, so a `<script>`
 * in the prose is the characters it is, and a link is drawn only if the reader kept it (markdown.ts's `safeHref`). A site path is a
 * router link, so it moves without a reload; a fragment is this page's own; any other address is an ordinary link out.
 *
 * A `when` block (a passage under `<!-- kayfabb:if system-on -->` or `system-off`) is drawn as its blocks while the instance's switch matches, and as nothing otherwise.
 *
 * An aside (`{ t: 'aside' }`) is the fill's `GuideAside` of that name, or nothing: one `figure` named for a screen reader by the instance's alt
 * text, holding the instance's drawing hidden from it, with the two widths as custom properties the guide's CSS places it by.
 *
 * A marker is drawn by `marker`, which the screen gives (engine/ui/guide/markers.tsx), and a `{{setting:<path>}}` by `settingText`
 * against the live settings: a path it cannot say is a dash, never a number made up, and tools/check-guide.mjs refuses the path at build.
 * A `{{icon:<name>}}` is `icon`'s picture inside a span hidden from a screen reader, or nothing for a name it does not have; a list item
 * that opens with a drawn icon is a `kb-prose-icon-item`, which wears the icon where its bullet was (render.css).
 */
import { Component, type CSSProperties, type ReactNode } from 'react';
import type { ScreenSettings } from '../data/api.ts';
import { GlassLink } from '../glass/Link.tsx';
import type { GuideAside } from '../types.ts';
import { settingText, type Block, type Inline } from './markdown.ts';
import './render.css';

export interface Fill {
  readonly settings: ScreenSettings;
  /** The page's path, for a link to a fragment of it. */
  readonly path: string;
  /** What a marker draws; nothing for a name it does not know. */
  readonly marker: (name: string) => ReactNode;
  /** The instance's prose icon of this name (`InstanceUi.proseIcons`); none, or nothing returned, draws no icon. */
  readonly icon?: (name: string) => ReactNode;
  /** The instance's aside of this name; none, or undefined returned, draws nothing. */
  readonly aside?: (name: string) => GuideAside | undefined;
}

export const DASH = '—';

/** A `Fill.aside` over the instance's `guide.asides`: its own names alone, so `constructor` names none. */
export const asideOf = (asides: Readonly<Record<string, GuideAside>> | undefined) => (name: string): GuideAside | undefined =>
  (asides !== undefined && Object.hasOwn(asides, name) ? asides[name] : undefined);

function Inlines({ nodes, fill }: { readonly nodes: readonly Inline[]; readonly fill: Fill }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text': return n.text;
          case 'strong': return <strong key={i}><Inlines nodes={n.children} fill={fill} /></strong>;
          case 'em': return <em key={i}><Inlines nodes={n.children} fill={fill} /></em>;
          case 'br': return <br key={i} />;
          case 'code': return <code key={i}>{n.text}</code>;
          case 'setting': return settingText(n.path, fill.settings, n.opens === true) ?? DASH;
          case 'icon': {
            const picture = fill.icon?.(n.name) ?? null;
            return picture === null ? null : <span key={i} className="kb-prose-icon" aria-hidden="true">{picture}</span>;
          }
          case 'link': {
            const words = <Inlines nodes={n.children} fill={fill} />;
            if (n.href.startsWith('#')) return <GlassLink key={i} to={`${fill.path}${n.href}`}>{words}</GlassLink>;
            if (n.href.startsWith('/')) return <GlassLink key={i} to={n.href}>{words}</GlassLink>;
            return <a key={i} href={n.href} rel="noopener noreferrer">{words}</a>;
          }
        }
      })}
    </>
  );
}

/** A heading's level in the tag it is drawn as: `demote` levels down (the letter's `##` is a `###` inside a section), at most the sixth. */
const tag = (level: number, demote: number): 'h2' | 'h3' | 'h4' | 'h5' | 'h6' => `h${Math.min(6, Math.max(2, level + demote))}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

/**
 * An instance's drawing is its own code, and it may load a piece late (a picture's chunk). If it throws while it renders, only it is lost: the
 * figure stays, named by its alt text, and draws nothing, and the guide's words around it are not unmounted with the page.
 */
class AsideDrawing extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  override render(): ReactNode { return this.state.failed ? null : this.props.children; }
}

export function Blocks({ blocks, fill, demote = 0 }: { readonly blocks: readonly Block[]; readonly fill: Fill; readonly demote?: number }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'heading': {
            const H = tag(b.level, demote);
            return <H key={i}><Inlines nodes={b.children} fill={fill} /></H>;
          }
          case 'p': return <p key={i}><Inlines nodes={b.children} fill={fill} /></p>;
          case 'ul':
          case 'ol': {
            const List = b.t;
            return (
              <List key={i}>
                {b.items.map((item, j) => {
                  const lead = item[0];
                  /* Asks the fill as Inlines will when it draws the lead, so the item is marked exactly when its icon is drawn. */
                  const iconed = lead?.t === 'icon' && (fill.icon?.(lead.name) ?? null) !== null;
                  return <li key={j} className={iconed ? 'kb-prose-icon-item' : undefined}><Inlines nodes={item} fill={fill} /></li>;
                })}
              </List>
            );
          }
          case 'quote': return <blockquote key={i}><Blocks blocks={b.blocks} fill={fill} demote={demote} /></blockquote>;
          case 'hr': return <hr key={i} />;
          case 'when': {
            /* Drawn only while the setting says so; while it is not a boolean (settings not loaded) neither passage is. No wrapper: the blocks are the section's own. */
            const on = fill.settings.systemEnabled;
            return on === (b.system === 'on') && typeof on === 'boolean' ? <Blocks key={i} blocks={b.blocks} fill={fill} demote={demote} /> : null;
          }
          case 'aside': {
            const a = fill.aside?.(b.name);
            if (a === undefined) return null;
            const style = { '--kb-guide-aside-width': `${a.width.desktop}px`, '--kb-guide-aside-width-phone': `${a.width.phone}px` } as CSSProperties;
            return <figure key={i} className="kb-guide-aside" role="img" aria-label={a.alt} style={style}><div className="kb-guide-aside-drawing" aria-hidden="true"><AsideDrawing>{a.draw}</AsideDrawing></div></figure>;
          }
          case 'marker': {
            const drawn = fill.marker(b.name);
            return drawn == null ? null : <div key={i} className="kb-guide-marker">{drawn}</div>;
          }
          case 'table':
            return (
              <div key={i} className="kb-guide-table-wrap" tabIndex={0}>
                <table className="kb-guide-table">
                  <thead><tr>{b.head.map((c, j) => <th key={j} scope="col"><Inlines nodes={c} fill={fill} /></th>)}</tr></thead>
                  <tbody>{b.rows.map((row, r) => <tr key={r}>{row.map((c, j) => <td key={j}><Inlines nodes={c} fill={fill} /></td>)}</tr>)}</tbody>
                </table>
              </div>
            );
        }
      })}
    </>
  );
}
