import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect } from 'react';
import { useNavigate } from '../router.tsx';
import { Routes } from '../routes.tsx';
import { Toolbar, ZoneGlobe } from './Toolbar.tsx';

const meta: Meta<typeof Toolbar> = {
  title: 'Frame/Toolbar',
  /* A path, so the preview gives the story its router and the instance (the toolbar reads both). */
  parameters: { path: '/', layout: 'fullscreen' },
  component: Toolbar,
};
export default meta;

type Story = StoryObj<typeof Toolbar>;

/* At rest: Done, an empty meter, Stop dimmed. */
export const AtRest: Story = {
  render: () => (
    <>
      <Toolbar />
      <Routes routes={[{ path: '/', render: () => <p style={{ paddingTop: '3em' }}>The page shown, with nothing loading behind it.</p> }]} />
    </>
  ),
};

/* A route whose load never answers, so the click stays pending and the toolbar stays mid-load. */
const never = () => new Promise<unknown>(() => {});
function Opens() {
  const navigate = useNavigate();
  useEffect(() => { navigate('/t/3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b'); }, [navigate]);
  return null;
}

/* Opening: the status words name the address, Stop is lit, the meter fills and the throbber turns. */
export const Opening: Story = {
  render: () => (
    <>
      <Toolbar />
      <Routes routes={[
        { path: '/', render: () => <p style={{ paddingTop: '3em' }}>The old page stays on screen while the new one opens.</p> },
        { path: '/t/:id', load: never, render: () => <p>The new page.</p> },
      ]} />
      <Opens />
    </>
  ),
};

/* The zone's Earth at 1x, 2x and 3x of its 14px, to check it still reads as Earth. */
export const ZoneGlobeScales: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '1.5em', padding: '1.5em', alignItems: 'flex-end' }}>
      {[1, 2, 3].map((n) => (
        <figure key={n} style={{ margin: 0 }}>
          <span className="kb-tb-zone" style={{ border: 0, boxShadow: 'none', padding: 0, width: 14 * n, height: 14 * n }}>
            <span style={{ display: 'block', transformOrigin: '0 0', transform: `scale(${n})`, width: 14, height: 14 }}><ZoneGlobe /></span>
          </span>
          <figcaption>The zone pane&apos;s globe at {n}x</figcaption>
        </figure>
      ))}
    </div>
  ),
};
