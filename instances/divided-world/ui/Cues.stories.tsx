/**
 * Every sound of the glass in one place (docs/plans/2026-12-14-glass-sounds-plan.md, Task 8): each cue of the engine's table
 * (engine/ui/glass/cues.ts) with each variant Divided World's map names (glass-sounds.ts), grouped as the design's section 2 table, as a
 * button that plays it through `useCue`; then a mock reaction row (press, the three ticks, the landing, undo), a `Tabs`, a `Stepper`, a
 * `Choice` and a button that opens an `Overlay`, so the controls' own cues are heard where they are made; and the caption bar the four
 * captioned cues speak in.
 *
 * Interface sounds are held on for the story (`stageSound`, as the front door's sound button does), since a story's account starts with
 * them off; the browser still wants one press before it sounds. The caption store's level is set to All while the story is mounted (`captions.setLevel`, since a story's
 * account starts at Important and `setSoundPreference` is what would otherwise set it) and put back when it unmounts, so the bar shows a line for a captioned cue
 * and none for a button press. The buttons are `cue={null}`
 * GlassButtons, so a press sounds the cue it names and nothing else; the demo controls below sound their own.
 */
import { useEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Captions } from '../../../engine/ui/audio/Captions.tsx';
import { captions } from '../../../engine/ui/audio/captions.ts';
import { stageSound } from '../../../engine/ui/audio/sound.ts';
import { Choice } from '../../../engine/ui/glass/Choice.tsx';
import { GlassButton } from '../../../engine/ui/glass/Button.tsx';
import { Overlay } from '../../../engine/ui/glass/Overlay.tsx';
import { Page } from '../../../engine/ui/glass/Page.tsx';
import { Stepper } from '../../../engine/ui/glass/Stepper.tsx';
import { Tabs } from '../../../engine/ui/glass/Tabs.tsx';
import { LAND_LEAD_MS, cueName, graceTicks, landDelay, type CueVariant, type GlassCue } from '../../../engine/ui/glass/cues.ts';
import { useCue, useFill } from '../../../engine/ui/glass/useCue.ts';
import { playerWorld } from '../../../engine/ui/story.tsx';
import { GROUPS, variantsOf } from './cue-groups.ts';
import { glassSounds } from './glass-sounds.ts';

function CueButton({ cue, variant }: { readonly cue: GlassCue; readonly variant: CueVariant }) {
  const play = useCue();
  const name = cueName(cue, variant);
  return <GlassButton kind="secondary" size="s" cue={null} data-cue={name} onClick={() => play(cue, variant)}>{name}</GlassButton>;
}

/** A button for one tick of an entrance's fill (`fill.text:2`), played through `useFill` at full level, the way an entrance plays it; the fills are not cues of the table, so they have a section of their own. */
function FillButton({ name }: { readonly name: string }) {
  const play = useFill();
  const [, kind, step] = /^fill\.(text|set|count):(\d+)$/.exec(name)!;
  return <GlassButton kind="secondary" size="s" cue={null} data-cue={name} onClick={() => play({ entrant: 0, at: 0, kind: kind as 'text' | 'set' | 'count', level: 1, step: Number(step) })}>{name}</GlassButton>;
}

const QUADRANTS = ['excitedPositive', 'calmPositive', 'boredNegative', 'excitedNegative'] as const;
const QUADRANT_LABEL: Readonly<Record<(typeof QUADRANTS)[number], string>> = {
  excitedPositive: 'Excited positive', calmPositive: 'Calm positive', boredNegative: 'Bored negative', excitedNegative: 'Excited negative',
};

/**
 * A stand-in for the reaction row, not the real one: it sends nothing and has no picker. It uses the real timing helpers (`graceTicks` for the
 * ticks, `landDelay` at the smooth feel with no picker exit for the landing), so a press holds it for 3.5 seconds (the ticks at 1, 2 and 3 seconds
 * before, then the landing) and a press on the held kind undoes it. The real row is heard on a thread page. Cues.test.tsx holds this one to that order.
 */
function MockReactions() {
  const play = useCue();
  const [held, setHeld] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  const clear = () => { for (const t of timers.current) window.clearTimeout(t); timers.current = []; };
  useEffect(() => clear, []);
  const DUE = 3500;
  const press = (quadrant: (typeof QUADRANTS)[number]) => {
    if (held === quadrant) { clear(); setHeld(null); play('react.undo'); return; }
    clear();
    setHeld(quadrant);
    play('react.press', { quadrant });
    for (const t of graceTicks(DUE)) timers.current.push(window.setTimeout(() => play('react.tick', { step: t.step }), t.inMs));
    timers.current.push(window.setTimeout(() => {
      setHeld(null);
      timers.current.push(window.setTimeout(() => play('react.land', { quadrant }), landDelay('smooth', 0)));
    }, DUE));
  };
  return (
    <div role="group" aria-label="Mock reactions" style={{ display: 'flex', gap: '0.5em', flexWrap: 'wrap' }}>
      {QUADRANTS.map((q) => (
        <GlassButton key={q} cue={null} aria-pressed={held === q} onClick={() => press(q)}>{held === q ? `Undo ${QUADRANT_LABEL[q].toLowerCase()}` : QUADRANT_LABEL[q]}</GlassButton>
      ))}
    </div>
  );
}

function Controls() {
  const [tab, setTab] = useState('standings');
  const [sub, setSub] = useState('a');
  const [count, setCount] = useState('3');
  const [feel, setFeel] = useState<string | null>('smooth');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tabs as="tablist" label="Tabs" items={[{ id: 'standings', label: 'Standings' }, { id: 'news', label: 'News' }, { id: 'past', label: 'Past seasons' }]} current={tab} onSelect={setTab} />
      <Tabs as="toggles" label="Toggles" items={[{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }]} current={sub} onSelect={setSub} />
      <Stepper value={count} onChange={setCount} min={0} max={5} label="Whoops!" fewer="One fewer Whoops!" more="One more Whoops!" />
      <Choice label="Motion" options={[{ value: 'smooth', label: 'Smooth' }, { value: 'snappy', label: 'Snappy' }, { value: 'off', label: 'Off' }]} value={feel} onChange={setFeel} />
      <GlassButton kind="secondary" cue={null} onClick={() => setOpen(true)}>Open an Overlay</GlassButton>
      {open && (
        <Overlay title="An Overlay" surface="settings" onClose={() => setOpen(false)}>
          <p>Its opening and closing sound, and Confirm is a primary button inside it.</p>
          <GlassButton kind="primary" onClick={() => setOpen(false)}>Confirm</GlassButton>
        </Overlay>
      )}
    </>
  );
}

function Cues() {
  useEffect(() => stageSound({ gameSound: 'on', interfaceSound: 'on' }), []);
  useEffect(() => {
    const found = captions.level();
    captions.setLevel('all');
    return () => captions.setLevel(found);
  }, []);
  return (
    <Page surface="settings">
      <p>
        Every cue of the glass, with each variant Divided World names. A button plays its cue alone. Landing delay for a Smooth stamp: {landDelay('smooth', 0)}ms (the file opens with {LAND_LEAD_MS}ms of air).
      </p>
      {GROUPS.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2>{g.title}</h2>
          <div style={{ display: 'flex', gap: '0.5em', flexWrap: 'wrap' }}>
            {g.cues.flatMap((cue) => variantsOf(cue).map((v) => <CueButton key={cueName(cue, v)} cue={cue} variant={v} />))}
          </div>
        </section>
      ))}
      <section aria-label="The fill's ticks">
        <h2>The fill&apos;s ticks</h2>
        <div style={{ display: 'flex', gap: '0.5em', flexWrap: 'wrap' }}>
          {Object.keys(glassSounds.cues).filter((n) => n.startsWith('fill.')).map((n) => <FillButton key={n} name={n} />)}
        </div>
      </section>
      <section aria-label="Heard in place">
        <h2>Heard in place</h2>
        <MockReactions />
        <Controls />
      </section>
      <Captions />
    </Page>
  );
}

const meta: Meta<typeof Cues> = {
  title: 'Glass/Cues',
  component: Cues,
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
};
export default meta;

/** Every cue and variant, the controls that sound their own, and the caption bar. */
export const AllCues: StoryObj<typeof Cues> = { name: 'All cues' };
