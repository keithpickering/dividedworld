/**
 * The glass's shared parts, drawn for the owner before any screen uses them (the glass polish plan,
 * Task 2): each button kind and size, a row of three, a disabled control, and a page head whose long
 * lead goes under its title, and what is lit (hover, focus or press a control) and a control over art. Each is shown on the Main layout and, at 390 wide, on the Phone one;
 * narrow the canvas to watch the row break between controls and the lead drop under the title.
 *
 * The stepper (the Trading Post look plan, Task 5) is at the foot. What the parts gained (the glass screens plan, Task 1): a `ready` and a `salty` tone on a primary, toggles and a Choice, a solid pane over art, what was
 * just earned (`.kb-glass-earned`), an icon's keyline, a scrim that blurs, and a row of a label and its control.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { playerWorld } from '../story.tsx';
import { ButtonRow, GlassButton } from './Button.tsx';
import { Choice } from './Choice.tsx';
import { Page } from './Page.tsx';
import { Pane } from './Pane.tsx';
import { PageHead } from './PageHead.tsx';
import { Stat, Stats } from './Stat.tsx';
import { Stepper } from './Stepper.tsx';
import { Tabs, tabsPanelId, tabsTabId, type TabItem } from './Tabs.tsx';
import { Tag } from './Tag.tsx';

const KINDS = ['primary', 'secondary', 'quiet'] as const;
const SIZES = ['m', 's'] as const;

const SEASON: readonly TabItem[] = [{ id: 'rankings', label: 'Rankings' }, { id: 'news', label: 'News' }, { id: 'past', label: 'Past seasons' }];
/** More tabs than a phone's row holds, so the row scrolls and fades, with the current one in the middle of it. */
const MANY: readonly TabItem[] = ['Overview', 'Standings', 'Schedule', 'Results', 'News', 'Players', 'Teams', 'Awards', 'History'].map((label) => ({ id: label.toLowerCase(), label }));
const SECTIONS: readonly TabItem[] = [{ id: 'account', label: 'Account' }, { id: 'accessibility', label: 'Accessibility' }, { id: 'sound', label: 'Sound' }, { id: 'board', label: 'The board' }];

/** A tab list, a column of tabs and a nav of links, each with its own current one; a tag in each tone; and a list of facts. */
function TabsAndTags() {
  const [across, setAcross] = useState('news');
  const [down, setDown] = useState('accessibility');
  const [many, setMany] = useState('players');
  return (
    <>
      <Tabs as="tablist" label="Season" id="parts-season" items={SEASON} current={across} onSelect={setAcross} />
      <div role="tabpanel" id={tabsPanelId('parts-season')} aria-labelledby={tabsTabId('parts-season', across)}>{SEASON.find((i) => i.id === across)!.label}, as a panel.</div>
      <Tabs as="tablist" label="Settings" id="parts-settings" direction="down" items={SECTIONS} current={down} onSelect={setDown} />
      <div role="tabpanel" id={tabsPanelId('parts-settings')} aria-labelledby={tabsTabId('parts-settings', down)}>{SECTIONS.find((i) => i.id === down)!.label}, as a panel.</div>
      <Tabs as="tablist" label="The whole season" id="parts-many" items={MANY} current={many} onSelect={setMany} />
      <div role="tabpanel" id={tabsPanelId('parts-many')} aria-labelledby={tabsTabId('parts-many', many)}>{MANY.find((i) => i.id === many)!.label}, as a panel.</div>
      <Tabs as="nav" label="Pages" items={SEASON.map((i) => ({ ...i, to: `/log?tab=${i.id}` }))} current="rankings" />
      <ButtonRow>
        <Tag tone="yours">Yours</Tag>
        <Tag tone={{ class: 'face' }}>Face</Tag>
        <Tag tone={{ class: 'heel' }}>Heel</Tag>
        <Tag tone="outline">Open</Tag>
        {/* A class the instance gave no colors: the outline look, never a blank chip. */}
        <Tag tone={{ class: 'unlisted' }}>Unlisted</Tag>
      </ButtonRow>
      <Stats label="Facts">
        <Stat label="Class" value="Face" />
        <Stat label="Rank" value="Midcarder" />
        <Stat label="Aura" value="14.20" />
        <Stat label="A label long enough to wrap on the narrowest phone, with a value to match" value="A value that is long, too, and wraps at the end of the line, even with an unbroken name like Supercalifragilisticexpialidocious_DragonOfTheEasternReaches" />
      </Stats>
    </>
  );
}

/** A tone on a primary, toggles, a Choice, and the three base classes: the earned bloom, the keyline and the scrim. */
function Gains() {
  const [filter, setFilter] = useState('all');
  const [show, setShow] = useState('mine');
  return (
    <>
      {SIZES.map((size) => (
        <ButtonRow key={`tone-${size}`}>
          <GlassButton kind="primary" size={size} tone="ready">ready primary {size}</GlassButton>
          <GlassButton kind="primary" size={size} tone="salty">salty primary {size}</GlassButton>
          <GlassButton kind="primary" size={size} tone="ready" disabled>Disabled ready {size}</GlassButton>
          <GlassButton kind="primary" size={size} tone="salty" disabled>Disabled salty {size}</GlassButton>
        </ButtonRow>
      ))}
      <Tabs as="toggles" label="Characters" items={[{ id: 'all', label: 'All' }, { id: 'mine', label: 'Mine' }, { id: 'theirs', label: 'Theirs' }]} current={filter} onSelect={setFilter} />
      <Tabs as="nav" label="On this page" mark="location" items={SEASON.map((i) => ({ ...i, to: `#${i.id}` }))} current="news" />
      <Choice label="Show" options={[{ value: 'all', label: 'Everyone' }, { value: 'mine', label: 'Mine', hint: 'Only your characters' }, { value: 'none', label: 'Nobody' }]} value={show} onChange={setShow} />
      <Choice label="Order" direction="down" options={[{ value: 'new', label: 'Newest' }, { value: 'old', label: 'Oldest' }]} value="new" onChange={() => {}} />
      {/* A solid pane over art: the kind's solid fill and no filter, its edge and cut a pane's. */}
      <div data-kb-over="" style={{ padding: 'var(--kb-glass-space-xl)', background: 'linear-gradient(var(--kb-glass-violet), var(--kb-glass-salty))' }}>
        <Pane solid aria-label="Over art" style={{ padding: 'var(--kb-glass-space-l)' }}>A solid pane over art: the words stand on the pane&apos;s solid fill.</Pane>
      </div>
      <ButtonRow>
        <Tag tone="yours"><span className="kb-glass-earned">Just earned</span></Tag>
        <svg className="kb-glass-keyline" width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12" fill="var(--kb-glass-ready)" /></svg>
      </ButtonRow>
      <div style={{ position: 'relative', padding: 'var(--kb-glass-space-xl)', background: 'linear-gradient(var(--kb-glass-neon), var(--kb-glass-salty))' }}>
        A scrim over what is behind it.
        <div className="kb-glass-scrim" style={{ position: 'absolute', inset: 0, background: 'color-mix(in srgb, var(--kb-glass-ground) 72%, transparent)' }} />
      </div>
      <div role="group" aria-label="Settings">
        <div className="kb-glass-stat-row"><span>Sound</span><GlassButton kind="secondary" size="s">On</GlassButton></div>
        <div className="kb-glass-stat-row"><span>Text size</span><GlassButton kind="secondary" size="s">100%</GlassButton></div>
      </div>
    </>
  );
}

/**
 * The stepper: in a row, at a bound, and in a tile's width, where its three parts share the width so the count stands in the middle. A tray tile is drawn in a dialog, outside the
 * Main board's scaled column, so the tile here is its least width as the window draws it (108px over the board's scale): in the column, at the scale just above the switch, 108px
 * would be drawn about 87px wide, too narrow for three 24px targets.
 */
function Steppers() {
  const [a, setA] = useState('2');
  const [b, setB] = useState('0');
  const [c, setC] = useState('1');
  return (
    <>
      <ButtonRow>
        <div style={{ inlineSize: 'calc(var(--kb-glass-space-3xl) + var(--kb-glass-space-xl))' }}><Stepper value={a} onChange={setA} min={0} max={3} label="Whoops!" fewer="One fewer Whoops!" more="One more Whoops!" /></div>
        <div style={{ inlineSize: 'calc(var(--kb-glass-space-3xl) + var(--kb-glass-space-xl))' }}><Stepper value={b} onChange={setB} min={0} max={3} label="Hot Box" fewer="One fewer Hot Box" more="One more Hot Box" /></div>
      </ButtonRow>
      <div style={{ inlineSize: 'calc((var(--kb-glass-space-4xl) + var(--kb-glass-space-s)) / var(--kb-board-scale, 1))', padding: 'var(--kb-glass-space-xs)', border: 'var(--kb-glass-line-frame) solid var(--kb-glass-edge-lo)', boxSizing: 'border-box' }}>
        <Stepper value={c} onChange={setC} min={0} max={1} label="Kick Me" fewer="One fewer Kick Me" more="One more Kick Me" />
      </div>
    </>
  );
}

function Parts() {
  return (
    <Page surface="settings">
      <PageHead
        title="Your characters"
        count="(2 of 3)"
        eyebrow="Out of character"
        lead="This page is out of character, and no other player can see it. Classes are shown here and nowhere else unless you reveal them, and the lead is long enough to want its own line when the title is wide."
        actions={<><GlassButton kind="primary">Make a character</GlassButton><GlassButton>Edit profile</GlassButton></>}
      />
      {SIZES.map((size) => (
        <ButtonRow key={size}>
          {KINDS.map((kind) => <GlassButton key={kind} kind={kind} size={size}>{kind} {size}</GlassButton>)}
          <GlassButton kind="secondary" size={size} disabled>Disabled {size}</GlassButton>
          <GlassButton kind="primary" size={size} disabled>Disabled primary {size}</GlassButton>
          <GlassButton kind="quiet" size={size} to="/log">Link {size}</GlassButton>
        </ButtonRow>
      ))}
      {/* Busy: each kind and a link; the label gives way to the spinner at the control's own width. */}
      {SIZES.map((size) => (
        <ButtonRow key={`busy-${size}`}>
          {KINDS.map((kind) => <GlassButton key={kind} kind={kind} size={size} busy>{kind} {size} busy</GlassButton>)}
          <GlassButton kind="quiet" size={size} to="/log" busy>Link {size} busy</GlassButton>
        </ButtonRow>
      ))}
      {/* Lit is the state under the pointer or the keys; a control over art says so with `data-kb-over` and keeps an opaque face. */}
      <ButtonRow>
        {KINDS.map((kind) => <GlassButton key={kind} kind={kind} data-kb-over="">{kind} over art</GlassButton>)}
      </ButtonRow>
      <ButtonRow align="end">
        <GlassButton kind="quiet">Cancel</GlassButton>
        <GlassButton>Review it</GlassButton>
        <GlassButton kind="primary">Send it to the staff</GlassButton>
      </ButtonRow>
      {/* What is lit, on a surface with no border of its own (a `.kb-glass-lit` tile, as the HUD's bar and a post's reaction tiles are): hover it, Tab to it or press it; a press sends one disc out from where it landed. */}
      <ButtonRow>
        <div className="kb-glass-lit" tabIndex={0} role="group" aria-label="A lit tile" style={{ padding: 'var(--kb-glass-space-s) var(--kb-glass-space-m)' }}>A lit tile</div>
        <div className="kb-glass-lit" data-kb-tone="ready" tabIndex={0} role="group" aria-label="A lit gold tile" style={{ padding: 'var(--kb-glass-space-s) var(--kb-glass-space-m)' }}>A lit gold tile</div>
      </ButtonRow>
      <TabsAndTags />
      <Gains />
      <Steppers />
    </Page>
  );
}

const meta: Meta<typeof Parts> = {
  title: 'Boards/Glass parts',
  component: Parts,
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Parts>;

/** The Main layout. */
export const Main: Story = {};
/** The Phone layout, 390 wide: controls at 40px and 32px, the row breaking between them. */
export const Phone390: Story = {
  name: 'Phone, 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
