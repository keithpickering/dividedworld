/**
 * The glass's shared parts, drawn for the owner before any screen uses them (the glass polish plan,
 * Task 2): each button kind and size, a row of three, a disabled control, and a page head whose long
 * lead goes under its title, and what is lit (hover, focus or press a control) and a control over art. Each is shown on the Main layout and, at 390 wide, on the Phone one;
 * narrow the canvas to watch the row break between controls and the lead drop under the title.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { playerWorld } from '../story.tsx';
import { ButtonRow, GlassButton } from './Button.tsx';
import { Page } from './Page.tsx';
import { PageHead } from './PageHead.tsx';
import { Stat, Stats } from './Stat.tsx';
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
      <TabsAndTags />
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
