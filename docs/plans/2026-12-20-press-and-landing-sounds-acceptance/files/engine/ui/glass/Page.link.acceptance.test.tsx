import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MixerDeps } from '../audio/mixer.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { Link } from '../router.tsx';
import { renderInWorld } from '../test-world.tsx';
import { GlassButton } from './Button.tsx';
import { GlassLink } from './Link.tsx';
import { Page } from './Page.tsx';

/* The sounds are heard as a source's `start`, carrying the src through the bytes, the decoded buffer and the source. */
const started: string[] = [];
const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
const deps: MixerDeps = {
  makeContext: () => ({
    currentTime: 0, destination: {},
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => ({ duration: 1, src: new TextDecoder().decode(bytes) })),
    createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => {
      const source = { buffer: null as unknown, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), stop: vi.fn(), start: vi.fn(() => { started.push((source.buffer as { src: string }).src); }) };
      return source;
    },
  }) as unknown as ReturnType<MixerDeps['makeContext']>,
  fetchBytes: async (src) => new TextEncoder().encode(src).buffer as ArrayBuffer,
  now: () => 0,
};

const CUES = { link: 'g.link', 'btn.secondary': 'g.secondary' };
const slots = Object.values(CUES).map((key) => ({ key, src: `/${key}.wav`, bus: 'interface' as const, caption: key, captionKind: 'incidental' as const }));
/** The sounds heard so far as their keys, and forgotten. */
const heard = () => started.splice(0).map((s) => s.slice(1, -'.wav'.length));

const ticks = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise<void>((r) => setTimeout(r, 0)); }); };

/* Every click that reaches the document, whether the page's own handlers prevented it: the test then stops the browser's navigation. */
const reached: boolean[] = [];
const stopNavigation = (e: Event) => { reached.push(e.defaultPrevented); e.preventDefault(); };

function Column() {
  return (
    <>
      <GlassLink to="/log">Glass link</GlassLink>
      <Link to="#somewhere">Within the page</Link>
      <a href="/t/4">Plain anchor</a>
      <div aria-disabled="true"><a href="/t/4">Disabled anchor</a></div>
      <a href="https://example.com/">Other origin</a>
      <div data-kb-cue=""><a href="/t/5">Cued anchor</a></div>
      <GlassButton to="/log">Button link</GlassButton>
      <a>No href</a>
      <p>Just words</p>
    </>
  );
}

async function setup() {
  renderInWorld(<Page surface="characters"><Column /></Page>, { path: '/characters', sounds: { slots }, glassSounds: { cues: CUES }, seed: (fake) => fake.signInAs(fake.seed.account('me')) });
  await screen.findByText('Just words');
  await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  await ticks();
  await act(async () => { await new Promise<void>((r) => setTimeout(r, 30)); });
  started.length = 0;
}

beforeEach(() => {
  started.length = 0;
  reached.length = 0;
  document.addEventListener('click', stopNavigation);
  resetSound(deps);
  setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
});
afterEach(() => { document.removeEventListener('click', stopNavigation); cleanup(); resetSound(); });

describe('a plain click on a link in the glass column', () => {
  test('a GlassLink to another glass path sounds the link cue once', async () => {
    await setup();
    await userEvent.click(screen.getByText('Glass link'));
    await ticks();
    expect(heard()).toEqual(['g.link']);
  });

  test('a router Link to a place on the page sounds the link cue once', async () => {
    await setup();
    await userEvent.click(screen.getByText('Within the page'));
    await ticks();
    expect(heard()).toEqual(['g.link']);
  });

  test('a plain anchor in the column sounds the link cue once', async () => {
    await setup();
    await userEvent.click(screen.getByText('Plain anchor'));
    await ticks();
    expect(heard()).toEqual(['g.link']);
  });

  test('the page neither prevents the click\'s default nor stops it reaching the document', async () => {
    await setup();
    await userEvent.click(screen.getByText('Plain anchor'));
    await ticks();
    expect(heard()).toEqual(['g.link']);
    expect(reached).toEqual([false]);
  });

  test('a click on the text inside a link counts as a click on the link', async () => {
    await setup();
    const inner = document.createElement('span');
    inner.textContent = 'inside';
    screen.getByText('Plain anchor').appendChild(inner);
    await userEvent.click(inner);
    await ticks();
    expect(heard()).toEqual(['g.link']);
  });

  test('a keyboard\'s Enter on a link, which arrives as a click, sounds it once', async () => {
    await setup();
    screen.getByText('Plain anchor').focus();
    await userEvent.keyboard('{Enter}');
    await ticks();
    expect(heard()).toEqual(['g.link']);
  });
});

describe('a click that sounds nothing', () => {
  test('[holds] a link inside an element with aria-disabled="true"', async () => {
    await setup();
    await userEvent.click(screen.getByText('Disabled anchor'));
    await ticks();
    expect(heard()).toEqual([]);
  });

  test('[holds] a link to another origin', async () => {
    await setup();
    await userEvent.click(screen.getByText('Other origin'));
    await ticks();
    expect(heard()).toEqual([]);
  });

  test.each([['Ctrl', { ctrlKey: true }], ['Meta', { metaKey: true }], ['Shift', { shiftKey: true }], ['Alt', { altKey: true }], ['the middle button', { button: 1 }]])('[holds] a GlassLink clicked with %s', async (_name, init) => {
    await setup();
    fireEvent.click(screen.getByText('Glass link'), init);
    await ticks();
    expect(heard()).toEqual([]);
  });

  test('[holds] an anchor inside an element with data-kb-cue', async () => {
    await setup();
    await userEvent.click(screen.getByText('Cued anchor'));
    await ticks();
    expect(heard()).toEqual([]);
  });

  test('[holds] an anchor with no href', async () => {
    await setup();
    await userEvent.click(screen.getByText('No href'));
    await ticks();
    expect(heard()).toEqual([]);
  });

  test('[holds] text that is not a link', async () => {
    await setup();
    await userEvent.click(screen.getByText('Just words'));
    await ticks();
    expect(heard()).toEqual([]);
  });
});

describe('a GlassButton drawn as a link', () => {
  test('[holds] sounds its own kind\'s cue, and not link', async () => {
    await setup();
    await userEvent.click(screen.getByText('Button link'));
    await ticks();
    expect(heard()).toEqual(['g.secondary']);
  });
});

describe('a map that names no link', () => {
  test('[holds] a click on a link sounds nothing', async () => {
    renderInWorld(<Page surface="characters"><Column /></Page>, { path: '/characters', sounds: { slots }, glassSounds: { cues: { 'btn.secondary': 'g.secondary' } }, seed: (fake) => fake.signInAs(fake.seed.account('me')) });
    await screen.findByText('Just words');
    await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    await ticks();
    started.length = 0;
    await userEvent.click(screen.getByText('Plain anchor'));
    await ticks();
    expect(heard()).toEqual([]);
  });
});
