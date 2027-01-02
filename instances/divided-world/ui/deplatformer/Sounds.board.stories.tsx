/**
 * Deplatformer's sounds as a story, for the owner's ear (docs/plans/2027-01-01-deplatformer-plan.md, Task 6). The card is not made yet, so nothing else plays them.
 *
 * - `Sounds`: a button for each of the nineteen and the three the game already had (a chair's hit and clang, tape's peel), each at its slot's own level; a loop runs until it is pressed again.
 *   "Play a climb" plays them in the order a climb does, at the rates and gains noises.ts says, then the tune twice round, then the fanfare; "Stop" ends it.
 *
 * Game sounds are held on while the story is open; the browser still wants the first press.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { BoardButton } from '../../../../engine/ui/button/BoardButton.tsx';
import { stageSound, useSound, useWarmSounds, type SoundPlay } from '../../../../engine/ui/audio/sound.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { storyLater, storyWork } from '../../../../engine/ui/story-moves.ts';
import type { World } from '../../../../engine/ui/story.tsx';
import { instanceUi } from '../index.ts';
import { arrange, when } from './music/song.js';
import { noisesOf, slotOf, type Happening, type Noise } from './noises.ts';

const OWN: readonly Noise[] = ['jump', 'land', 'step', 'fall', 'flop', 'slip', 'hose', 'get', 'send', 'away', 'bell', 'chair', 'squash', 'shove', 'star', 'rise', 'gears', 'tune', 'fanfare', 'hit', 'clang', 'peel'];
const SLOTS = OWN.map((noise) => instanceUi.sounds!.slots.find((s) => s.key === slotOf(noise))!);
const KEYS = SLOTS.map((s) => s.key);

const world: World = (fake, instance) => {
  const player = fake.seed.account('story-player', { seasoned: true });
  fake.seed.character(player, 'Pipewrench', instance.classes[0]!.key);
  fake.signInAs(player);
};

/** A step of a climb: what happens, or a noise no event says (said as it is), or a loop held a while; and the wait before the next. */
type Step = ({ readonly event: Happening } | { readonly noise: Noise } | { readonly loop: Noise; readonly ms: number }) & { readonly wait?: number };
const CLIMB: readonly Step[] = [
  { event: { is: 'jump', how: 'jump' } }, { event: { is: 'jump', how: 'double' } }, { event: { is: 'jump', how: 'triple' } }, { event: { is: 'land', fell: 2 } },
  { event: { is: 'step' } }, { event: { is: 'step' } }, { event: { is: 'skid' } }, { event: { is: 'jump', how: 'flip' } }, { event: { is: 'jump', how: 'kick' } },
  { event: { is: 'slip' } }, { event: { is: 'warns' } }, { event: { is: 'falling' }, wait: 1500 }, { event: { is: 'fall', fell: 9 }, wait: 900 },
  { loop: 'gears', ms: 3000 }, { loop: 'hose', ms: 2500 },
  { event: { is: 'take', item: 0 } }, { event: { is: 'take', item: 1 } }, { noise: 'send', wait: 900 }, { event: { is: 'loose', item: 0, why: 'hit' } },
  { event: { is: 'shove', ad: 0 } }, { event: { is: 'off', ad: 0 } }, { event: { is: 'shut', ad: 0, opened: null } }, { event: { is: 'peel', tape: 0 } },
  { event: { is: 'called' }, wait: 1300 }, { event: { is: 'thrown' } }, { event: { is: 'clang' } }, { event: { is: 'hit' }, wait: 1200 },
  { event: { is: 'star' }, wait: 1200 }, { noise: 'rise', wait: 1500 },
];
/** One round of the tune, in milliseconds. */
const ROUND_MS = (when(arrange().steps) - when(arrange().intro)) * 1000;
/** The opening, heard once. */
const OPENING_MS = when(arrange().intro) * 1000;
/** The start of each loop's group: one of its own, since a loop ends whatever else is in its group. */
const GROUP = 'deplatformer-story';

/** Plays the climb, the tune twice round and the fanfare, until `stopped`. */
async function climb(sound: SoundPlay, stopped: AbortSignal, says: (words: string) => void): Promise<void> {
  const wait = (ms: number) => new Promise<void>((done) => {
    const cancel = storyLater(done, ms);
    stopped.addEventListener('abort', () => { cancel(); done(); }, { once: true });
  });
  const hold = async (key: string, ms: number) => {
    const handle = sound.loop(key, { group: `${GROUP}:${key}`, id: `${GROUP}:${key}` });
    handle.setGain(1);
    await wait(ms);
    handle.stop(150);
  };
  let held = 0;
  for (const step of CLIMB) {
    if (stopped.aborted) return;
    if ('loop' in step) { says(step.loop); await hold(slotOf(step.loop), step.ms); continue; }
    if ('event' in step && step.event.is === 'take') held++;
    const heard = 'noise' in step ? [{ noise: step.noise, rate: 1, gain: 1 }] : noisesOf(step.event, { chance: () => 0.5, held, rubbing: false });
    for (const { noise, rate, gain } of heard) { says(noise); void storyWork(sound.play(slotOf(noise), { rate, gain })); }
    await wait(step.wait ?? 600);
  }
  if (stopped.aborted) return;
  says('the tune, twice round');
  await hold('deplatformer.tune', OPENING_MS + 2 * ROUND_MS);
  if (stopped.aborted) return;
  says('the fanfare');
  const played = await sound.play('deplatformer.fanfare');
  await wait(played?.lengthMs ?? 0);
}

function Board() {
  const sound = useSound();
  const [looping, setLooping] = useState<readonly string[]>([]);
  const [playing, setPlaying] = useState('');
  const loops = useRef(new Map<string, ReturnType<SoundPlay['loop']>>());
  const run = useRef<AbortController | null>(null);
  useEffect(() => stageSound({ gameSound: 'on' }), []);
  useWarmSounds(KEYS);
  const stop = () => {
    run.current?.abort();
    run.current = null;
    for (const handle of loops.current.values()) handle.stop(100);
    loops.current.clear();
    setLooping([]);
    setPlaying('');
  };
  useEffect(() => () => { run.current?.abort(); for (const handle of loops.current.values()) handle.stop(100); }, []);
  const press = (key: string, loop: boolean) => {
    if (!loop) { void storyWork(sound.play(key)); return; }
    const on = loops.current.get(key);
    if (on) { on.stop(100); loops.current.delete(key); } else {
      const handle = sound.loop(key, { group: `${GROUP}:button:${key}`, id: `${GROUP}:button:${key}` });
      handle.setGain(1);
      loops.current.set(key, handle);
    }
    setLooping([...loops.current.keys()]);
  };
  const play = () => {
    stop();
    const mine = new AbortController();
    run.current = mine;
    void storyWork(climb(sound, mine.signal, setPlaying)).then(() => { if (run.current === mine) stop(); });
  };
  return (
    <Frame>
      <h1>Deplatformer's sounds</h1>
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {SLOTS.map((s) => (
          <BoardButton key={s.key} type="button" size="small" aria-pressed={s.loop ? looping.includes(s.key) : undefined} onClick={() => press(s.key, s.loop === true)}>
            {s.key}{s.loop ? ' (loop)' : ''}
          </BoardButton>
        ))}
      </p>
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <BoardButton type="button" onClick={play}>Play a climb</BoardButton>
        <BoardButton type="button" onClick={stop}>Stop</BoardButton>
      </p>
      <p role="status">{playing && `Playing: ${playing}`}</p>
    </Frame>
  );
}

const meta: Meta<typeof Board> = {
  title: 'Boards/102 Deplatformer sounds',
  component: Board,
  parameters: { world, layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Board>;

export const Sounds: Story = {};
