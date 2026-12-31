/**
 * The player's own faces, kept current with no reload (issue #2333, F1): boot's are read once, so a picture saved, or a character made, since then has to
 * reach what draws them (the HUD's plate and Alerts' tags). Each case goes through the screen the player uses, under the Frame, with boot as the app gives it.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AlertsPage, Character, Id, KayfaApi, MyCharactersPage, Session } from './data/api.ts';
import { AlertsScreen } from './alerts/Alerts.tsx';
import { Characters } from './characters/Characters.tsx';
import { NewCharacter } from './characters/NewCharacter.tsx';
import { Frame } from './frame/Frame.tsx';
import { alertsKey, charactersKey, loadAlerts, loadMyCharacters, type GlassEnv } from './glass-docs.ts';
import { useOwnFaces } from './own-faces.ts';
import { usePlayer } from './player.tsx';
import type { PictureIo } from './profile-edit/crops.ts';
import { webpBlob } from './profile-edit/fixtures.ts';
import { ProfileEdit } from './profile-edit/ProfileEdit.tsx';
import { useNavigate } from './router.tsx';
import { Routes, type Route } from './routes.tsx';
import type { ScreenDoc } from './screen-docs.ts';
import { buildWorld, renderIn } from './test-world.tsx';

beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

const T0 = Date.UTC(2026, 10, 2, 0);
const H = 3_600_000;
const OLD = 'https://avatars.test/old.webp';

const io: PictureIo = {
  loadFile: () => Promise.resolve({ width: 400, height: 2000, url: 'blob:mine', source: {} as CanvasImageSource, release: () => {} }),
  loadUrl: () => Promise.reject(new Error('not used')),
  encode: (_p, _c, out) => Promise.resolve(webpBlob(out.width, out.height)),
  encodeLossless: () => Promise.reject(new Error('not used')),
};

function world() {
  const fake = buildWorld();
  const { seed } = fake;
  const me = seed.account('me');
  const other = seed.account('other');
  const pipe = seed.character(me, 'Pipewrench', 'heel');
  seed.avatar(pipe, { square: OLD });
  const { act: opener } = seed.thread('general', pipe, 'who keeps splatting my posts', 'opening', { at: T0 + H });
  seed.alert(me, { kind: 'hint', act: opener, character: pipe, sub: 'thunder', at: T0 + 5 * H });
  fake.signInAs(me);
  return { fake, me, other, pipe, opener };
}

/** My characters' three addresses and Alerts in one table, each with the document the app's own route loads (glass-routes.tsx). */
function routesOf(api: KayfaApi): readonly Route[] {
  const env: GlassEnv = { api, signedIn: async () => (await api.session()).signedIn };
  const ready = () => Promise.resolve();
  const characters = { load: () => loadMyCharacters(env, ready), key: charactersKey };
  return [
    { path: '/characters', ...characters, render: (_, doc) => <Characters doc={doc as ScreenDoc<MyCharactersPage>} /> },
    { path: '/characters/new', render: () => <NewCharacter /> },
    { path: '/characters/edit', ...characters, render: (_, doc) => <ProfileEdit doc={doc as ScreenDoc<MyCharactersPage>} io={io} /> },
    { path: '/alerts', load: () => loadAlerts(env, ready), key: alertsKey, render: (_, doc) => <AlertsScreen doc={doc as ScreenDoc<AlertsPage>} /> },
  ];
}

/** The pages, and a way to Alerts that is a move and never a load. */
function Pages({ routes }: { readonly routes: readonly Route[] }) {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate('/alerts')}>go to alerts</button>
      <Routes routes={routes} />
    </>
  );
}

const toAlerts = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'go to alerts' }));
  await screen.findByRole('heading', { level: 1, name: 'Alerts' });
};
const tagOf = async (name: string) => {
  const line = await screen.findByText((_t, el) => el?.classList.contains('kb-alerts-line') === true && el.textContent!.includes(name));
  return line.closest('li')!.querySelector<HTMLElement>('.kb-alerts-who')!;
};
const plate = () => document.querySelector<HTMLElement>('.kb-hud-avatar')!;
const pictureIn = (el: HTMLElement) => el.querySelector('img')?.getAttribute('src') ?? null;

describe('a picture saved since the page loaded', () => {
  test('is the face on Alerts\' tag and on the HUD\'s plate, with no reload', async () => {
    const w = world();
    renderIn(w.fake, <Frame><Pages routes={routesOf(w.fake)} /></Frame>, { path: '/characters/edit', boot: await w.fake.boot() });
    await waitFor(() => expect(pictureIn(plate())).toBe(OLD));
    await userEvent.upload(await screen.findByLabelText('Choose a picture'), new File([Uint8Array.from([1])], 'me.png', { type: 'image/png' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save the avatar' }));
    await screen.findByText('Avatar saved.');
    const saved = (await w.fake.characters([w.pipe]))[0]!.avatarSquare!;
    expect(saved).not.toBe(OLD);
    await toAlerts();
    expect(pictureIn(await tagOf('Pipewrench'))).toBe(saved);
    expect(pictureIn(plate())).toBe(saved);
  });
});

describe('a character made since the page loaded', () => {
  test('has its face on Alerts\' tag, its first letter while it has no picture', async () => {
    const w = world();
    renderIn(w.fake, <Frame><Pages routes={routesOf(w.fake)} /></Frame>, { path: '/characters/new', boot: await w.fake.boot() });
    const form = await screen.findByRole('form', { name: 'New character' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Spritey');
    await userEvent.click(within(form).getByRole('radio', { name: /^Heel/u }));
    await userEvent.click(within(form).getByRole('checkbox', { name: 'it/its' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Make the character' }));
    await waitFor(() => expect(window.location.pathname).toBe('/characters'));
    const made = (await w.fake.myCharacters()).find((c) => c.name === 'Spritey')!;
    w.fake.seed.alert(w.me, { kind: 'ruling', act: w.opener, character: made.id, sub: 'x', at: T0 + 6 * H });
    await toAlerts();
    const tag = await tagOf('Spritey');
    await waitFor(() => expect(tag.querySelector('.kb-list-face')).not.toBeNull());
    expect(tag.querySelector('.kb-list-face')!.textContent).toBe('S');
  });
});

describe('which face stands', () => {
  /** A caller of the faces beside the player's own hands on them: what it draws for `id`, and a save. */
  let hands: ReturnType<typeof usePlayer>;
  function Probe({ id }: { readonly id: Id }) {
    hands = usePlayer();
    const faceOf = useOwnFaces([id]);
    return <output>{faceOf(id)?.avatarSquare ?? 'none'}</output>;
  }
  const drawn = () => screen.getByRole('status').textContent;

  test('a read that was out while a picture was saved does not put the old one back', async () => {
    const w = world();
    const [before] = await w.fake.characters([w.pipe]);
    let land: (faces: Character[]) => void = () => {};
    const read = vi.spyOn(w.fake, 'characters').mockImplementation(() => new Promise((resolve) => { land = resolve; }));
    renderIn(w.fake, <Probe id={w.pipe} />);
    await waitFor(() => expect(hands.loaded && hands.session.account).toBe(w.me));
    expect(read).toHaveBeenCalledTimes(1);
    act(() => hands.keepFace({ ...before!, avatarSquare: 'https://avatars.test/new.webp' }));
    expect(drawn()).toBe('https://avatars.test/new.webp');
    await act(async () => { land([before!]); });
    expect(drawn()).toBe('https://avatars.test/new.webp');
  });

  test('what was kept goes with the account: signed in again, the player starts from what is read then', async () => {
    const w = world();
    renderIn(w.fake, <Probe id={w.pipe} />);
    await waitFor(() => expect(drawn()).toBe(OLD));
    const [face] = await w.fake.characters([w.pipe]);
    act(() => hands.keepFace({ ...face!, avatarSquare: 'https://avatars.test/new.webp' }));
    expect(drawn()).toBe('https://avatars.test/new.webp');
    const { keepFace } = hands;
    act(() => w.fake.signInAs(w.other));
    await waitFor(() => expect(hands.session.account).toBe(w.other));
    await waitFor(() => expect(drawn()).toBe(OLD));
    /* A save of the last account's that lands now is not held for this one. */
    act(() => keepFace({ ...face!, avatarSquare: 'https://avatars.test/late.webp' }));
    expect(drawn()).toBe(OLD);
    act(() => w.fake.signInAs(w.me));
    await waitFor(() => expect(hands.session.account).toBe(w.me));
    await waitFor(() => expect(drawn()).toBe(OLD));
  });

  test('a sign-out alone lets them go too, so the same account signed in again does not see a face older than its boot', async () => {
    const w = world();
    renderIn(w.fake, <Probe id={w.pipe} />);
    await waitFor(() => expect(drawn()).toBe(OLD));
    const [face] = await w.fake.characters([w.pipe]);
    act(() => hands.keepFace({ ...face!, avatarSquare: 'https://avatars.test/new.webp' }));
    act(() => w.fake.signInAs(null));
    await waitFor(() => expect(hands.session.account).toBeNull());
    act(() => w.fake.signInAs(w.me));
    await waitFor(() => expect(hands.session.account).toBe(w.me));
    await waitFor(() => expect(drawn()).toBe(OLD));
  });

  test('a session with no account for a moment (a token refresh) keeps them, a save that lands in it included, since boot is not read again', async () => {
    const w = world();
    let emit: (s: Session) => void = () => {};
    vi.spyOn(w.fake, 'onSession').mockImplementation((listener) => { emit = listener; return () => {}; });
    const boot = await w.fake.boot();
    renderIn(w.fake, <Probe id={w.pipe} />, { boot });
    const face = boot.faces.find((f) => f.id === w.pipe)!;
    const { keepFace } = hands;
    act(() => keepFace({ ...face, avatarSquare: 'https://avatars.test/new.webp' }));
    const session: Session = { signedIn: true, account: w.me, bar: null, conductAccepted: true };
    act(() => emit({ ...session, account: null }));
    expect(hands.keptFaces.size).toBe(0);
    act(() => emit(session));
    expect(drawn()).toBe('https://avatars.test/new.webp');
    act(() => emit({ ...session, account: null }));
    act(() => keepFace({ ...face, avatarSquare: 'https://avatars.test/newer.webp' }));
    act(() => emit(session));
    expect(drawn()).toBe('https://avatars.test/newer.webp');
  });
});
