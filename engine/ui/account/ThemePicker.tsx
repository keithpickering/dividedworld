/**
 * The board's look, as Settings › The board draws it (docs/research/2026-11-06-board-look/19-theme-picker.html, 20 and 21 on the phone) and as the
 * welcome page's Before you start shares it: a theme row and a mode row, the two things the account holds apart (appearance.ts).
 *
 * ThemeRow is one radio group of tiles, a thumbnail and the theme's name and modes each, so arrows move between them, and a choice applies at
 * once (preferences.ts) as a theme alone: the player's own mode is kept, so choosing the house theme again returns them to it. In Settings it
 * also draws the chosen theme's preview, the board's first screen in miniature. Both are drawn from `ThemeOption.preview`, the theme's own
 * tokens read from its file at build time (tools/theme-preview.mjs), set on the miniature itself as `--tp-*` properties: the page wears the
 * player's current theme, so a miniature that read the page's tokens would show that theme and not the one it names. The miniature and the
 * thumbnails are decoration (aria-hidden); the radio group carries the names.
 *
 * ModeRow is Follow my device, Light and Dark. A theme that holds one mode holds the row to it, the others greyed, and says why on the screen
 * and names the house theme, which holds both: the way out of a held mode is on the screen where it shows.
 */
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useKayfa } from '../context.tsx';
import type { Preferences } from '../data/api.ts';
import type { ThemeOption, ThemePreview } from '../types.ts';
import { ChoiceRow, type Option } from './appearanceRows.tsx';
import './account.css';

/** What the rows read of the account's choice: an appearance with no mode stored (where a page draws before it has read one) follows the device. */
export type LookValue = Pick<Preferences, 'theme'> & { readonly mode?: Preferences['mode'] };

export const MODE: readonly Option<Preferences['mode']>[] = [
  { value: 'system', label: 'Follow my device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const MODE_WORDS: Readonly<Record<ThemeOption['modes'], string>> = { both: 'Light and dark', light: 'Light only', dark: 'Dark only' };

/** The theme a stored choice names: "default" is the instance's first (the house theme), and a key it does not offer falls back to it. */
export function chosenTheme(themes: readonly ThemeOption[], theme: string): ThemeOption {
  const house = themes[0];
  if (!house) throw new Error('an instance offers at least one theme, its house theme');
  return themes.find((t) => t.key === theme && theme !== 'default') ?? house;
}

function subscribeDevice(onChange: () => void): () => void {
  const query = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : undefined;
  query?.addEventListener?.('change', onChange);
  return () => query?.removeEventListener?.('change', onChange);
}
/** Whether the device is in its dark mode, kept current. */
function useDeviceDark(): boolean {
  return useSyncExternalStore(subscribeDevice, () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false, () => false);
}

/** The mode a theme is drawn in: the one it holds, or for a theme that holds both, the player's, else the device's. */
export function shownMode(theme: ThemeOption, mode: Preferences['mode'] | undefined, deviceDark: boolean): 'light' | 'dark' {
  if (theme.modes !== 'both') return theme.modes;
  return mode === 'light' || mode === 'dark' ? mode : deviceDark ? 'dark' : 'light';
}

/** A theme's tokens in a mode (the other mode's if the theme holds only that one, so a tile is never blank). */
function previewIn(theme: ThemeOption, mode: 'light' | 'dark'): ThemePreview {
  return theme.preview[mode] ?? theme.preview.light ?? theme.preview.dark ?? {};
}

/** The preview's tokens as the miniature's own custom properties. */
const SCOPE: readonly (readonly [string, string])[] = [
  ['--tp-page', '--kb-bg'], ['--tp-fg', '--kb-fg'], ['--tp-link', '--kb-link'], ['--tp-grid', '--kb-grid'], ['--tp-frame', '--kb-frame'],
  ['--tp-banner', '--kb-banner-bg'], ['--tp-logo', '--kb-logo-fg'], ['--tp-nav', '--kb-nav-bg'], ['--tp-navfg', '--kb-nav-fg'],
  ['--tp-head', '--kb-head-bg'], ['--tp-headfg', '--kb-head-fg'], ['--tp-r1', '--kb-row-1'], ['--tp-r2', '--kb-row-2'], ['--tp-r3', '--kb-row-3'],
  ['--tp-button', '--kb-button-create-bg'], ['--tp-button-edge', '--kb-button-create-edge'], ['--tp-button-fg', '--kb-button-create-fg'], ['--tp-button-case', '--kb-button-case'],
  ['--tp-radius', '--kb-radius'], ['--tp-font-heading', '--kb-font-heading'],
  ['--tp-logo-font', '--kb-font-logo'], ['--tp-logo-weight', '--kb-logo-weight'], ['--tp-logo-weight-2', '--kb-logo-weight-2'], ['--tp-logo-style', '--kb-logo-style'],
  ['--tp-logo-case', '--kb-logo-case'], ['--tp-logo-2', '--kb-logo-fg-2'], ['--tp-logo-rule', '--kb-logo-rule'],
  ['--tp-table-tl', '--kb-table-radius-tl'], ['--tp-table-tr', '--kb-table-radius-tr'], ['--tp-button-radius', '--kb-button-radius'], ['--tp-button-skew', '--kb-button-skew'],
];
/* The page is drawn from the theme's page ground when it gives one (a tiled page), else from its plain background. */
const scoped = (p: ThemePreview): CSSProperties => Object.fromEntries([...SCOPE.flatMap(([own, token]) => (p[token] === undefined ? [] : [[own, p[token]]])), ...(p['--kb-page-bg'] === undefined ? [] : [['--tp-page', p['--kb-page-bg']]])]) as CSSProperties;

/** The sample threads the miniature lists: plain words, the board's own title and the new-thread mark on the first two. */
const SAMPLE: readonly { readonly title: string; readonly by: string; readonly replies: string; readonly fresh: boolean }[] = [
  { title: 'Rate my avatar', by: 'Ann', replies: '0', fresh: true },
  { title: 'The long one', by: 'Bo', replies: '169', fresh: true },
  { title: 'Who keeps reacting with a thumbs up?', by: 'Cy', replies: '3', fresh: false },
];

/** The board's first screen in miniature: the banner, the boards bar, a title, Start a thread and the thread list, in one theme's tokens. */
function BoardPreview({ tokens }: { readonly tokens: ThemePreview }) {
  const { ui } = useKayfa();
  return (
    <div className="kb-tp-big" aria-hidden="true" data-kb-art="" style={scoped(tokens)}>
      <div className="kb-tp-banner"><b>{ui.copy.siteName.split(/(\s+)/u).map((part, i) => (part.trim() === '' ? part : <span key={i} className="kb-tp-word">{part}</span>))}</b><i /></div>
      <div className="kb-tp-nav"><span>Index</span><span>General</span><span>Announcements</span></div>
      <div className="kb-tp-title">General</div>
      <div className="kb-tp-btn"><span>Start a thread</span></div>
      <div className="kb-tp-table">
        <div className="kb-tp-h"><span /><span>Thread</span><span>Replies</span><span>Last post</span></div>
        {SAMPLE.map((r, i) => (
          <div key={r.title} className="kb-tp-r" style={{ '--tp-row': `var(--tp-r${i % 2 ? 2 : 1})` } as CSSProperties}>
            <span><i className={r.fresh ? 'kb-tp-f kb-tp-f-new' : 'kb-tp-f'} /></span>
            <span><u>{r.title}</u><small>{r.by}</small></span>
            <span className="kb-tp-c">{r.replies}</span>
            <span><u>{r.by}</u><small>Oct 6, 2026</small></span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A tile's thumbnail: the banner, the bar, the head and three rows, drawn in the theme's tokens. */
function Thumb({ tokens }: { readonly tokens: ThemePreview }) {
  return (
    <span className="kb-tp-thumb" aria-hidden="true" data-kb-art="" style={scoped(tokens)}>
      <i className="kb-tp-tb" /><i className="kb-tp-tn" /><i className="kb-tp-th" />
      {[0, 1, 2].map((n) => <i key={n} className="kb-tp-tr"><s /><s /></i>)}
    </span>
  );
}

/**
 * How many columns `count` tiles take in a row `width` wide, each tile at least `floor` wide with `gap` between: the tiles lie in even rows, and
 * never one tile alone on a row. The largest column count from 2 to `count` that fits and divides `count`; where none does (a prime count on a
 * narrow row), the largest that fits and leaves no row of one; where not even 2 fit, 1 (one column is even rows, so no tile is alone on a ragged row), and where 2 fit but each leaves a lone tile, 2. Pure, so it holds for any
 * instance's count of themes.
 */
export function tileColumns(count: number, width: number, floor = 120, gap = 12): number {
  if (count <= 2) return Math.max(count, 1);
  const fits: number[] = [];
  for (let c = 2; c <= count; c++) if (c * floor + (c - 1) * gap <= width) fits.push(c);
  const even = fits.filter((c) => count % c === 0);
  if (even.length) return even[even.length - 1]!;
  const noLone = fits.filter((c) => count % c !== 1);
  if (!fits.length) return 1;
  return noLone.length ? noLone[noLone.length - 1]! : 2;
}

/** The column count the tile row takes at its measured width (the tiles' own widest line and the stylesheet's gap); undefined before the first measure. */
function useTileColumns(count: number) {
  const box = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState<number | undefined>(undefined);
  /* A layout effect, so the first measure lands before paint and the row never jumps from its fallback. */
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      const tiles = [...el.querySelectorAll<HTMLElement>('.kb-tp-tile')];
      const grid = el.firstElementChild;
      if (!tiles.length || !grid) return;
      /* What a tile needs is its own: the widest of its two nowrap lines (a text range's width, whatever column the line is drawn in) plus the tile's padding and border. */
      const text = (line: Element) => { const r = document.createRange(); r.selectNodeContents(line); return r.getBoundingClientRect().width; };
      const floor = Math.max(...tiles.map((t) => {
        /* The tile's own padding and border, and its name plate's (the plate holds the two lines). */
        const around = (e: Element) => { const cs = getComputedStyle(e); return parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth) + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight); };
        const plate = t.querySelector('.kb-tp-plate');
        const edges = around(t) + (plate ? around(plate) : 0);
        return Math.max(...[...t.querySelectorAll('.kb-tp-plate > b, .kb-tp-plate > span:last-child')].map(text)) + edges;
      }));
      const gap = parseFloat(getComputedStyle(grid).columnGap);
      const width = el.getBoundingClientRect().width;
      if (!(floor > 0) || !(width > 0)) return;
      setCols(tileColumns(count, width, floor, Number.isNaN(gap) ? 0 : gap));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    /* The words' widths change when a face finishes loading, though the box does not. */
    const fonts = document.fonts;
    fonts?.addEventListener?.('loadingdone', measure);
    return () => { watch.disconnect(); fonts?.removeEventListener?.('loadingdone', measure); };
  }, [count]);
  return { box, cols };
}

/**
 * The theme row: one tile per theme as a radio group, and in Settings (`previewed`) the chosen theme's miniature over them and the sentence
 * under. A choice is a theme alone: `onChange` is given the theme to save, "default" for the house theme.
 */
export function ThemeRow({ value, onChange, previewed = false, level = 3 }: {
  readonly value: LookValue;
  readonly onChange: (theme: string) => void;
  /** Draw the chosen theme's miniature above the tiles, and the sentence under them. */
  readonly previewed?: boolean;
  /** The row label's heading level: 3 under Settings' sections, 4 under the welcome page's h3. */
  readonly level?: 3 | 4;
}) {
  const { ui } = useKayfa();
  const name = useId();
  const deviceDark = useDeviceDark();
  const house = ui.themes[0];
  const chosen = chosenTheme(ui.themes, value.theme);
  const { box, cols } = useTileColumns(ui.themes.length);
  const Label = level === 3 ? 'h3' : 'h4';
  return (
    <fieldset className="kb-acct-row kb-glass-stat-row kb-glass-choice kb-acct-choice" role="radiogroup">
      <legend className="kb-acct-row-legend"><Label className="kb-acct-row-label">Theme</Label></legend>
      <div className="kb-acct-row-body">
        {previewed && <BoardPreview tokens={previewIn(chosen, shownMode(chosen, value.mode, deviceDark))} />}
        <div className="kb-tp-box" ref={box}>
          <div className="kb-tp-tiles" data-cols={cols} style={cols === undefined ? undefined : ({ '--kb-tp-cols': cols } as CSSProperties)}>
            {ui.themes.map((t) => (
              <label key={t.key} className="kb-tp-tile">
                <input type="radio" name={name} value={t.key} checked={t === chosen} onChange={() => onChange(t === house ? 'default' : t.key)} />
                {/* The name plate is the part that lights (the design's section 8: a thing that holds art lights its plate), under the pointer anywhere on the tile (its reach, account.css) and under the keys (the Choice's own rule). The thumbnail, a picture, is drawn above it. */}
                <span className="kb-tp-plate kb-glass-lit"><i className="kb-tp-reach" aria-hidden="true" /><b>{t.name}</b><span>{MODE_WORDS[t.modes]}</span></span>
                <Thumb tokens={previewIn(t, shownMode(t, value.mode, deviceDark))} />
              </label>
            ))}
          </div>
        </div>
        {previewed && <p className="kb-acct-row-sentence">Applies to the board at once, on every device you sign in on.</p>}
      </div>
    </fieldset>
  );
}

/**
 * The mode row. For a theme that holds one mode the row is held to it and the others are greyed; the player's own mode stays stored, so
 * choosing a theme that holds both returns them to it.
 */
export function ModeRow({ value, onChange }: { readonly value: LookValue; readonly onChange: (mode: Preferences['mode']) => void }) {
  const { ui } = useKayfa();
  const chosen = chosenTheme(ui.themes, value.theme);
  const house = ui.themes[0]!;
  if (chosen.modes === 'both') {
    return (
      <ChoiceRow legend="Mode" level={3} options={MODE} value={value.mode ?? 'system'} onChange={onChange} stack
        sentence="The 2003 board stays 2003 whichever you choose. Only its look changes. The game's own pieces (orbs, cards, reactions, marks) keep theirs." />
    );
  }
  const only = chosen.modes;
  return (
    <ChoiceRow legend="Mode" level={3} stack value={only} onChange={onChange}
      options={MODE.map((o) => ({ ...o, disabled: o.value !== only }))}
      sentence={`${chosen.name} comes in ${only} only, so the board stays ${only} whatever your device says.${chosen === house ? '' : ` Choose ${house.name} for light and dark.`}`} />
  );
}
