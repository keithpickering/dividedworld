import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test } from 'vitest';
import { DEFAULT_PREFERENCES, type PreferencesPatch } from '../data/api.ts';
import { LoadedSettings } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { captions } from '../audio/captions.ts';
import { resetSound } from '../audio/sound.ts';
import { fakeSound } from '../audio/test-sound.ts';

const group = (name: string) => screen.getByRole('radiogroup', { name });
const radio = (groupName: string, name: string) => within(group(groupName)).getByRole('radio', { name });

function open() {
  fakeSound();
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  const render = () => renderIn(fake, <LoadedSettings />, { path: '/settings?section=sound' });
  render();
  return { fake, render };
}

afterEach(() => {
  cleanup();
  resetSound();
  captions.setLevel('important');
  captions.reset();
});

describe('Settings > Sound > Captions', () => {
  test('is a radio group after Interface sounds, Off, Important sounds and All sounds, with Important sounds checked', async () => {
    open();
    const row = await screen.findByRole('radiogroup', { name: 'Captions' });
    const all = screen.getAllByRole('radiogroup');
    expect(all.indexOf(row)).toBe(all.indexOf(group('Interface sounds')) + 1);
    expect(within(row).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['Off', 'Important sounds', 'All sounds']);
    expect(radio('Captions', 'Important sounds')).toBeChecked();
  });

  test('says what it is for', async () => {
    open();
    await screen.findByRole('radiogroup', { name: 'Captions' });
    expect(screen.getByText("Words for the sounds the board plays, shown whether or not sound is on. Important sounds are the ones the screen doesn't already show you.")).toBeInTheDocument();
  });

  test('the game sounds row no longer says every sound is captioned', async () => {
    open();
    await screen.findByRole('radiogroup', { name: 'Captions' });
    expect(screen.getByText('Sounds that cards and other game effects make on the board. An iPhone set to silent keeps them silent.')).toBeInTheDocument();
    expect(screen.queryByText(/Every one is also shown as a caption/u)).toBeNull();
  });

  test('choosing All sounds saves it, sets the page level, and is still chosen after a fresh load', async () => {
    const { render } = open();
    await screen.findByRole('radiogroup', { name: 'Captions' });
    await userEvent.click(radio('Captions', 'All sounds').closest('label')!);
    await waitFor(() => expect(captions.level()).toBe('all'));
    cleanup();
    render();
    await screen.findByRole('radiogroup', { name: 'Captions' });
    expect(radio('Captions', 'All sounds')).toBeChecked();
  });

  test('choosing Off sets the page level to off', async () => {
    open();
    await screen.findByRole('radiogroup', { name: 'Captions' });
    await userEvent.click(radio('Captions', 'Off').closest('label')!);
    await waitFor(() => expect(captions.level()).toBe('off'));
  });
});

describe('the Captions preference', () => {
  test('is important by default', () => {
    expect(DEFAULT_PREFERENCES.captions).toBe('important');
  });

  test('the fake refuses a value that is not off, important or all', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('me'));
    const answer = await fake.setPreferences({ captions: 'loud' } as unknown as PreferencesPatch);
    expect(answer).toMatchObject({ ok: false });
    expect(JSON.stringify(answer)).toContain('captions are off, important or all');
  });
});
