/**
 * The feels, drawn for the owner to tune before any screen takes them on (glass polish plan, Task
 * 12): the crossing out and back, a screen change left and right, an overlay from an anchor, a modal,
 * a staggered screen of twenty rows and the roster's swap. The switch at the top is Follow my device,
 * Off, Smooth or Snappy; it sets the root's marks as Settings does (`data-kb-motion`,
 * `data-kb-motion-feel`), so the story shows what the player would get. Each demo has a button to
 * play it again. It is a demo built from the presets and the glass parts; the glass screens use them now. `Entrances` is the glass page's entrance (enter.ts) and its strip of moves.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { playerWorld } from '../story.tsx';
import { ButtonRow, GlassButton } from './Button.tsx';
import { enterScreen, type Entering } from './enter.ts';
import { play, type MoveName } from './moves.ts';
import { backdrop, crossing, modal, overlay, screen, stagger, staggerItem, swap, useFeel } from './motion.ts';
import { Page } from './Page.tsx';
import { PageHead } from './PageHead.tsx';

type Setting = 'system' | 'reduce' | 'smooth' | 'snappy';
const SETTINGS: ReadonlyArray<readonly [Setting, string]> = [['system', 'Follow my device'], ['reduce', 'Off'], ['smooth', 'Smooth'], ['snappy', 'Snappy']];

/** Marks the root the way applyAppearance does for a motion preference. */
function setRoot(s: Setting): void {
  const root = document.documentElement;
  if (s === 'system') root.removeAttribute('data-kb-motion');
  else root.setAttribute('data-kb-motion', s === 'reduce' ? 'reduce' : 'full');
  if (s === 'smooth' || s === 'snappy') root.setAttribute('data-kb-motion-feel', s);
  else root.removeAttribute('data-kb-motion-feel');
}

const STAGE: React.CSSProperties = { position: 'relative', height: 260, overflow: 'hidden', border: '1px solid var(--kb-glass-pale)', marginBottom: 'var(--kb-glass-space-s)' };
const CARD: React.CSSProperties = { background: 'var(--kb-glass-ground)', border: '1px solid var(--kb-glass-pale)', padding: 'var(--kb-glass-space-m)' };
const TAB = { x: 16, y: 12, width: 120, height: 36 } as const;
const STAGE_SIZE = { width: 720, height: 260 } as const;
const TABS = ['Log', 'Characters', 'Settings'] as const;
const NAMES = ['Gabe', 'Mandy', 'Piranha'] as const;

function Demo({ title, children, replay }: { title: string; children: React.ReactNode; replay: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 'var(--kb-glass-space-xl)' }}>
      <h2 style={{ fontFamily: 'var(--kb-glass-font-body)', fontSize: 'var(--kb-glass-type-body-size)', fontWeight: 'var(--kb-glass-weight-regular)' }}>{title}</h2>
      <div style={STAGE}>{children}</div>
      <ButtonRow>{replay}</ButtonRow>
    </section>
  );
}

function Crossing({ feel }: { feel: ReturnType<typeof useFeel> }) {
  const [open, setOpen] = useState(true);
  return (
    <Demo title="The crossing" replay={<GlassButton size="s" onClick={() => setOpen(!open)}>{open ? 'Back to the board' : 'Open the menu'}</GlassButton>}>
      <div style={{ position: 'absolute', left: TAB.x, top: TAB.y, width: TAB.width, height: TAB.height, border: '1px solid var(--kb-glass-pale)', display: 'grid', placeItems: 'center' }}>HUD tab</div>
      <AnimatePresence>
        {open && <motion.div key="window" {...crossing(feel, { tab: TAB, within: STAGE_SIZE, rested: true })} style={{ ...CARD, position: 'absolute', inset: 0 }}>The glass page’s window, opened from the tab.</motion.div>}
      </AnimatePresence>
    </Demo>
  );
}

function Screens({ feel }: { feel: ReturnType<typeof useFeel> }) {
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const go = (to: number) => { setDir(to > at ? 1 : -1); setAt(to); };
  return (
    <Demo
      title="Between screens"
      replay={<><GlassButton size="s" onClick={() => go((at + TABS.length - 1) % TABS.length)}>Tab to the left</GlassButton><GlassButton size="s" onClick={() => go((at + 1) % TABS.length)}>Tab to the right</GlassButton></>}
    >
      <AnimatePresence initial={false} custom={dir}>
        <motion.div key={at} custom={dir} {...screen(feel)} style={{ ...CARD, position: 'absolute', inset: 0 }}>{TABS[at]} screen</motion.div>
      </AnimatePresence>
    </Demo>
  );
}

function Overlay({ feel }: { feel: ReturnType<typeof useFeel> }) {
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  return (
    <Demo
      title="An overlay from an anchor"
      replay={<><GlassButton size="s" onClick={() => setAnchor(anchor ? null : { x: 0, y: 0 })}>{anchor ? 'Close it' : 'Open from the corner'}</GlassButton></>}
    >
      <AnimatePresence>
        {anchor && <motion.div key="o" {...overlay(feel, anchor)} style={{ ...CARD, position: 'absolute', left: 16, top: 16, width: 280 }}>An overlay, grown from the button’s corner.</motion.div>}
      </AnimatePresence>
    </Demo>
  );
}

function Modal({ feel }: { feel: ReturnType<typeof useFeel> }) {
  const [open, setOpen] = useState(false);
  return (
    <Demo title="A modal" replay={<GlassButton size="s" onClick={() => setOpen(!open)}>{open ? 'Close the modal' : 'Open the modal'}</GlassButton>}>
      <AnimatePresence>
        {open && <motion.div key="dim" {...backdrop(feel)} style={{ position: 'absolute', inset: 0, background: 'var(--kb-overlay)' }} />}
        {open && <motion.div key="m" {...modal(feel)} style={{ ...CARD, position: 'absolute', left: '25%', top: 40, width: '50%' }}>A modal, with the board dimmed in step.</motion.div>}
      </AnimatePresence>
    </Demo>
  );
}

function Rows({ feel }: { feel: ReturnType<typeof useFeel> }) {
  const [run, setRun] = useState(0);
  const delays = stagger(feel, 20);
  return (
    <Demo title="A staggered screen of twenty rows" replay={<GlassButton size="s" onClick={() => setRun(run + 1)}>Play it again</GlassButton>}>
      <div key={run} style={{ columns: 2, padding: 'var(--kb-glass-space-xs)' }}>
        {Array.from({ length: 20 }, (_, i) => <motion.div key={i} {...staggerItem(feel, delays, i)} style={{ padding: 'var(--kb-glass-space-3xs) var(--kb-glass-space-xs)' }}>Row {i + 1}</motion.div>)}
      </div>
    </Demo>
  );
}

function Swap({ feel }: { feel: ReturnType<typeof useFeel> }) {
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const go = (to: number) => { setDir(to > at ? 1 : -1); setAt(to); };
  return (
    <Demo title="The roster’s swap" replay={<>{NAMES.map((n, i) => <GlassButton key={n} size="s" kind={i === at ? 'primary' : 'secondary'} onClick={() => go(i)}>{n}</GlassButton>)}</>}>
      <AnimatePresence initial={false} mode="popLayout" custom={dir}>
        <motion.div key={at} custom={dir} {...swap(feel)} style={{ ...CARD, position: 'absolute', inset: 0 }}>{NAMES[at]}’s panel</motion.div>
      </AnimatePresence>
    </Demo>
  );
}

/** The moves the strip shows, in the order the entrance's roles reach for them; `unroll` (a pane's roll-down), `pop` (a count's landing) and `ram` (a page title's arrival from the left) are the newest. */
const STRIP: readonly MoveName[] = ['wipe', 'rise', 'ram', 'unroll', 'fade', 'slam', 'pop', 'drift', 'open'];
const STRIP_STEP = 140;
const STRIP_MS = 520;
const TILE: React.CSSProperties = { ...CARD, display: 'grid', placeItems: 'center', minHeight: 72, fontFamily: 'var(--kb-glass-font-body)' };

/**
 * A glass page's entrance, played again on a press (`enterScreen`, enter.ts, the engine's own call: the same one Page makes when a screen
 * mounts), full or brief, on the feel chosen at the top. The parts are marked with the roles the engine reads (`data-kb-enter`), so the demo
 * shows what a real screen does: its slab and title, a pane with its heading and rows, tags, a figure and counts. At rest it is a still page.
 */
function Entrance({ feel }: { feel: ReturnType<typeof useFeel> }) {
  const screenEl = useRef<HTMLDivElement>(null);
  const playing = useRef<Entering | null>(null);
  const replay = (kind: 'full' | 'brief') => {
    playing.current?.stop();
    if (screenEl.current) playing.current = enterScreen(feel, screenEl.current, kind);
  };
  useEffect(() => () => playing.current?.stop(), []);
  return (
    <Demo
      title="A glass page’s entrance, full and brief"
      replay={<><GlassButton size="s" onClick={() => replay('full')}>Replay the full entrance</GlassButton><GlassButton size="s" onClick={() => replay('brief')}>Replay the brief entrance</GlassButton></>}
    >
      <div ref={screenEl} style={{ padding: 'var(--kb-glass-space-xs)', display: 'grid', gap: 'var(--kb-glass-space-xs)' }}>
        <div data-kb-enter="slab" style={{ ...CARD, padding: 'var(--kb-glass-space-xs)' }}><span data-kb-enter="title">Market</span></div>
        <div data-kb-enter="pane" style={CARD}>
          <h3 style={{ margin: 0 }}>Today’s stock</h3>
          <div data-kb-enter="row" style={{ display: 'flex', gap: 'var(--kb-glass-space-xs)', alignItems: 'center' }}>
            <span data-kb-enter="text">Hammer</span>
            <span data-kb-enter="tag">New</span>
            <span data-kb-enter="count">3</span>
            <span data-kb-enter="figure">120</span>
          </div>
          <div data-kb-enter="row" style={{ display: 'flex', gap: 'var(--kb-glass-space-xs)', alignItems: 'center' }}>
            <span data-kb-enter="text">Banana</span>
            <span data-kb-enter="count">9</span>
            <span data-kb-enter="figure">45</span>
          </div>
        </div>
      </div>
    </Demo>
  );
}

/** One tile for each of the moves, played one after another on a press, so each can be seen on its own. */
function Strip({ feel }: { feel: ReturnType<typeof useFeel> }) {
  const tiles = useRef<Array<HTMLDivElement | null>>([]);
  const animations = useRef<Animation[]>([]);
  const run = () => {
    animations.current.forEach((a) => a.cancel());
    animations.current = [];
    if (!feel) return;
    STRIP.forEach((name, i) => { const el = tiles.current[i]; if (el) animations.current.push(play(el, name, STRIP_MS, i * STRIP_STEP, feel)); });
  };
  useEffect(() => () => animations.current.forEach((a) => a.cancel()), []);
  return (
    <Demo title="The moves, one after another, with unroll and pop among them" replay={<GlassButton size="s" onClick={run}>Play the moves</GlassButton>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 'var(--kb-glass-space-xs)', padding: 'var(--kb-glass-space-xs)' }}>
        {STRIP.map((name, i) => <div key={name} ref={(el) => { tiles.current[i] = el; }} style={TILE}>{name}</div>)}
      </div>
    </Demo>
  );
}

function Motion() {
  const [setting, setSetting] = useState<Setting>('smooth');
  useEffect(() => {
    setRoot(setting);
    return () => setRoot('system');
  }, [setting]);
  const feel = useFeel();
  return (
    <Page surface="settings">
      <PageHead title="Motion" eyebrow="Glass polish" lead="Choose a feel, then play each demo. Off stops every animation." />
      <ButtonRow>
        {SETTINGS.map(([key, label]) => <GlassButton key={key} size="s" kind={setting === key ? 'primary' : 'secondary'} aria-pressed={setting === key} onClick={() => setSetting(key)}>{label}</GlassButton>)}
      </ButtonRow>
      <p>Now playing: {feel ? feel.name : 'off'}</p>
      <Crossing feel={feel} />
      <Screens feel={feel} />
      <Overlay feel={feel} />
      <Modal feel={feel} />
      <Rows feel={feel} />
      <Swap feel={feel} />
    </Page>
  );
}

/** The entrance and the moves it is made of, on the feel chosen at the top (the glass entrances plan, Task 8). */
function EntrancesDemo() {
  const [setting, setSetting] = useState<Setting>('smooth');
  useEffect(() => {
    setRoot(setting);
    return () => setRoot('system');
  }, [setting]);
  const feel = useFeel();
  return (
    <Page surface="settings">
      <PageHead title="Entrances" eyebrow="Glass entrances" lead="Choose a feel, then replay the entrance full or brief. The strip plays each move on its own." />
      <ButtonRow>
        {SETTINGS.map(([key, label]) => <GlassButton key={key} size="s" kind={setting === key ? 'primary' : 'secondary'} aria-pressed={setting === key} onClick={() => setSetting(key)}>{label}</GlassButton>)}
      </ButtonRow>
      <p>Now playing: {feel ? feel.name : 'off'}</p>
      <Entrance feel={feel} />
      <Strip feel={feel} />
    </Page>
  );
}

const meta: Meta<typeof Motion> = {
  title: 'Boards/Motion feels',
  component: Motion,
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Motion>;

/** Smooth is the first feel shown; switch to Snappy or Off at the top. */
export const Feels: Story = {};

/** The entrance of a glass page, played full or brief on each feel, and the strip of its moves (`unroll` and `pop` among them). */
export const Entrances: Story = { render: () => <EntrancesDemo />, parameters: { replay: false } };
