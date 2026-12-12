/**
 * A mockup for the owner (2026-12-12), not a design: candidate resting faces for the glass's primary button, each beside a text field so the two can be told
 * apart. Every variant overrides only the resting face; the lit state (hover, focus, press) stays the shared neon fill.
 *
 * The second story (Depth) follows the owner's choice of B and C: the secondary is drawn with depth (a 1px ring that runs from a highlight
 * at the top to a violet foot, over a translucent fill) and the primary is flat, so each of B and C is shown three ways: the primary given
 * the secondary's depth in cyan, the secondary made flat like the primary, and both meeting in the middle.
 *
 * The Hud stories put the four the owner kept (B1, C1, B3, C3), the two between B1 and C1 (BC1, BC2) and the current face on the front door's HUD (Sign in beside Register).
 * The variant's name is written on the root element, so the styles reach the HUD wherever the frame draws it.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect } from 'react';
import { Frame } from '../frame/Frame.tsx';
import { LoadedIndex } from '../loaded.tsx';
import type { World } from '../story.tsx';
import { playerWorld } from '../story.tsx';
import { ButtonRow, GlassButton } from './Button.tsx';
import { Page } from './Page.tsx';
import { Pane } from './Pane.tsx';
import '../characters/characters.css';

const VARIANTS = [
  { id: 'current', name: 'A. Current', note: '2px neon outline, neon ink, no fill.' },
  { id: 'react', name: 'B. Like React', note: 'The React tile: 2px sweet edge over an 18% cyan wash, white ink.' },
  { id: 'deep', name: 'C. Deep fill', note: 'A dark cyan fill (neon 32% into the field), neon edge, white ink. Filled, but far from the bright lit fill.' },
  { id: 'glow', name: 'D. Charged', note: 'Wash and edge as B, plus a faint outer bloom. Reads as powered, not lit.' },
  { id: 'caps', name: 'E. End caps', note: 'Hairline top and bottom, thick neon bars on the slanted ends, light wash. A shape no field has.' },
  { id: 'duo', name: 'F. Two-tone edge', note: 'Neon-to-violet gradient edge over a violet wash. No field has a two-color ring.' },
] as const;

const CSS = `
.mock-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--kb-glass-space-l); margin-top: var(--kb-glass-space-l); }
.mock-pane { padding: var(--kb-glass-space-l); display: flex; flex-direction: column; gap: var(--kb-glass-space-m); }
.mock-pane h2 { margin: 0; font-size: var(--kb-glass-type-lead-size); color: var(--kb-glass-text-hi); }
.mock-pane p { margin: 0; color: var(--kb-glass-text-2); }

/* Each variant's resting face; lit states are excluded so the shared neon fill still draws. */
[data-mock="react"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-color: var(--kb-glass-sweet);
  background: color-mix(in srgb, var(--kb-glass-sweet) 18%, var(--kb-glass-field));
  color: var(--kb-glass-text-hi);
}
[data-mock="deep"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-color: var(--kb-glass-neon);
  background: color-mix(in srgb, var(--kb-glass-neon) 32%, var(--kb-glass-field));
  color: var(--kb-glass-text-hi);
}
[data-mock="glow"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-color: var(--kb-glass-neon);
  background: color-mix(in srgb, var(--kb-glass-neon) 18%, var(--kb-glass-field));
  color: var(--kb-glass-text-hi);
  box-shadow: 0 0 14px color-mix(in srgb, var(--kb-glass-neon) 35%, transparent), inset 0 0 10px color-mix(in srgb, var(--kb-glass-neon) 25%, transparent);
}
[data-mock="caps"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-style: solid;
  border-width: 1px 6px;
  border-color: var(--kb-glass-neon);
  background: color-mix(in srgb, var(--kb-glass-neon) 10%, var(--kb-glass-field));
  color: var(--kb-glass-text-hi);
}
[data-mock="duo"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-color: transparent;
  background:
    linear-gradient(color-mix(in srgb, var(--kb-glass-violet) 22%, var(--kb-glass-field)), color-mix(in srgb, var(--kb-glass-violet) 22%, var(--kb-glass-field))) padding-box,
    linear-gradient(100deg, var(--kb-glass-neon), var(--kb-glass-violet)) border-box;
  color: var(--kb-glass-text-hi);
}
`;

function Variant({ id, name, note }: { readonly id: string; readonly name: string; readonly note: string }) {
  return (
    <Pane className="mock-pane" data-mock={id} aria-label={name}>
      <h2>{name}</h2>
      <p>{note}</p>
      <label className="kb-glass-field">
        <span>Name</span>
        <input className="kb-glass-input" defaultValue="Mrs. Hooligan" />
      </label>
      <ButtonRow align="end">
        <GlassButton>Cancel</GlassButton>
        <GlassButton kind="primary" data-mock-primary="">Make the character</GlassButton>
      </ButtonRow>
      <ButtonRow align="end">
        <GlassButton kind="primary" size="s" data-mock-hover="">Hover me</GlassButton>
        <GlassButton kind="primary" size="s" disabled>Disabled</GlassButton>
      </ButtonRow>
    </Pane>
  );
}

function PrimaryMock() {
  return (
    <Page surface="characters">
      <style>{CSS}</style>
      <div className="mock-grid">
        {VARIANTS.map((v) => <Variant key={v.id} {...v} />)}
      </div>
    </Page>
  );
}

/* The resting state both kinds are overridden in: never disabled, hovered, focused or pressed, so the lit fill still draws over every variant. */
const REST = ':not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active)';
const P = (id: string) => `[data-mock="${id}"] .kb-glass-button[data-kb-kind="primary"]${REST}`;
const S = (id: string) => `[data-mock="${id}"] .kb-glass-button[data-kb-kind="secondary"]${REST}`;

/* The secondary's own ring, in cyan: a pale highlight at the top, the neon dimmed through the middle, a violet-cyan foot. */
const CYAN_RING = 'linear-gradient(to bottom, var(--kb-glass-pale), color-mix(in srgb, var(--kb-glass-neon) 55%, transparent) 50%, color-mix(in srgb, var(--kb-glass-neon) 55%, var(--kb-glass-violet))) border-box';
/* A fill that is lighter at the top than the foot, from `top`% to `foot`% of the neon. */
const cyanFill = (top: number, foot: number) =>
  `linear-gradient(to bottom, color-mix(in srgb, var(--kb-glass-neon) ${top}%, var(--kb-glass-field)), color-mix(in srgb, var(--kb-glass-neon) ${foot}%, var(--kb-glass-field))) padding-box`;
/* A flat primary as round one drew it, at `mix`% of the neon. */
const flat = (mix: number) => `border-color: var(--kb-glass-neon); background: color-mix(in srgb, var(--kb-glass-neon) ${mix}%, var(--kb-glass-field)); color: var(--kb-glass-text-hi);`;
/* A secondary made flat: the control's fill with no blur and an even hairline. */
const FLAT_SECONDARY = 'background: var(--kb-glass-pane-solid); border-color: color-mix(in srgb, var(--kb-glass-text) 32%, transparent); -webkit-backdrop-filter: none; backdrop-filter: none;';
/* The middle: an even ring that fades a little toward the foot, a fill a shade lighter at the top, and a 1px inner highlight under the top edge. */
const MID_HI = 'box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);';
const MID_SECONDARY = `border-color: transparent; background: linear-gradient(to bottom, rgba(40, 34, 70, 0.75), rgba(14, 10, 30, 0.75)) padding-box, linear-gradient(to bottom, color-mix(in srgb, var(--kb-glass-text) 42%, transparent), color-mix(in srgb, var(--kb-glass-text) 18%, transparent)) border-box; ${MID_HI}`;
const midPrimary = (top: number, foot: number) =>
  `border-color: transparent; background: ${cyanFill(top, foot)}, linear-gradient(to bottom, var(--kb-glass-neon), color-mix(in srgb, var(--kb-glass-neon) 60%, var(--kb-glass-field))) border-box; color: var(--kb-glass-text-hi); ${MID_HI}`;

const DEPTH = [
  { id: 'b-up', name: 'B1. React, raised', note: 'B given the secondary\'s depth in cyan: a ring from a pale top through dim neon to a violet foot, and a wash lighter at the top (24% to 10%).',
    css: `${P('b-up')} { border-color: transparent; background: ${cyanFill(24, 10)}, ${CYAN_RING}; color: var(--kb-glass-text-hi); }` },
  { id: 'c-up', name: 'C1. Deep, raised', note: 'C given the same: the cyan ring over a deep fill lighter at the top (40% to 22%).',
    css: `${P('c-up')} { border-color: transparent; background: ${cyanFill(40, 22)}, ${CYAN_RING}; color: var(--kb-glass-text-hi); }` },
  { id: 'b-flat', name: 'B2. React, both flat', note: 'B as it was; the secondary loses its gradient ring and blur for an even hairline on a solid face.',
    css: `${P('b-flat')} { ${flat(18)} } ${S('b-flat')} { ${FLAT_SECONDARY} }` },
  { id: 'c-flat', name: 'C2. Deep, both flat', note: 'C as it was, beside the same flat secondary.',
    css: `${P('c-flat')} { ${flat(32)} } ${S('c-flat')} { ${FLAT_SECONDARY} }` },
  { id: 'b-mid', name: 'B3. React, in the middle', note: 'Both share one recipe: an even ring that fades toward the foot, a fill a shade lighter at the top, a 1px inner highlight. The secondary\'s ring is pale, the primary\'s neon.',
    css: `${P('b-mid')} { ${midPrimary(22, 12)} } ${S('b-mid')} { ${MID_SECONDARY} }` },
  { id: 'c-mid', name: 'C3. Deep, in the middle', note: 'The same shared recipe on the deep fill (38% to 24%).',
    css: `${P('c-mid')} { ${midPrimary(38, 24)} } ${S('c-mid')} { ${MID_SECONDARY} }` },
  { id: 'bc-even', name: 'BC1. Between, even', note: 'Halfway between B1 and C1: the cyan ring over a fill from 32% at the top to 16% at the foot.',
    css: `${P('bc-even')} { border-color: transparent; background: ${cyanFill(32, 16)}, ${CYAN_RING}; color: var(--kb-glass-text-hi); }` },
  { id: 'bc-steep', name: 'BC2. Between, steep', note: 'C1\'s top over B1\'s foot: the fill falls from 40% to 10%, so the top is as bright as C1 and the whole is nearly as dark as B1.',
    css: `${P('bc-steep')} { border-color: transparent; background: ${cyanFill(40, 10)}, ${CYAN_RING}; color: var(--kb-glass-text-hi); }` },
] as const;

/** Round four: B1 and C1 with the two faces between them. */
const BETWEEN = ['b-up', 'bc-even', 'bc-steep', 'c-up'];
function Between() {
  const shown = DEPTH.filter((v) => BETWEEN.includes(v.id)).sort((a, b) => BETWEEN.indexOf(a.id) - BETWEEN.indexOf(b.id));
  return (
    <Page surface="characters">
      <style>{CSS + shown.map((v) => v.css).join('\n')}</style>
      <div className="mock-grid">
        {shown.map((v) => <Variant key={v.id} id={v.id} name={v.name} note={v.note} />)}
      </div>
    </Page>
  );
}

function Depth() {
  return (
    <Page surface="characters">
      <style>{CSS + DEPTH.map((v) => v.css).join('\n')}</style>
      <div className="mock-grid">
        {DEPTH.filter((v) => !v.id.startsWith('bc-')).map((v) => <Variant key={v.id} id={v.id} name={v.name} note={v.note} />)}
      </div>
    </Page>
  );
}

/** No one signed in: the front door, as its own stories draw it. */
const visitor: World = () => {};

function HudMock({ id }: { readonly id: string }) {
  useLayoutEffect(() => {
    document.documentElement.dataset['mock'] = id;
    return () => { delete document.documentElement.dataset['mock']; };
  }, [id]);
  return <><style>{DEPTH.map((v) => v.css).join('\n')}</style><Frame><LoadedIndex /></Frame></>;
}

const meta: Meta<typeof PrimaryMock> = {
  title: 'Boards/Primary button mock',
  component: PrimaryMock,
  parameters: { world: playerWorld, path: '/characters/new', layout: 'fullscreen' },
};
export default meta;

export const Main: StoryObj<typeof PrimaryMock> = {};
/** Round two: B and C with the secondary's depth, without it, and met in the middle. */
export const DepthRound: StoryObj<typeof PrimaryMock> = { name: 'Depth', render: () => <Depth /> };
/** Round four: between B1 and C1. */
export const BetweenRound: StoryObj<typeof PrimaryMock> = { name: 'Between B1 and C1', render: () => <Between /> };

const door = (id: string, name: string): StoryObj<typeof PrimaryMock> => ({ name, parameters: { world: visitor, path: '/' }, render: () => <HudMock id={id} /> });
export const HudCurrent = door('current', 'HUD: current');
export const HudB1 = door('b-up', 'HUD: B1 React, raised');
export const HudC1 = door('c-up', 'HUD: C1 Deep, raised');
export const HudB3 = door('b-mid', 'HUD: B3 React, in the middle');
export const HudC3 = door('c-mid', 'HUD: C3 Deep, in the middle');
export const HudBC1 = door('bc-even', 'HUD: BC1 Between, even');
export const HudBC2 = door('bc-steep', 'HUD: BC2 Between, steep');
