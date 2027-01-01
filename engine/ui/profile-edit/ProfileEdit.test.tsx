import { useState } from 'react';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, holdReads, renderIn } from '../test-world.tsx';
import { Link } from '../router.tsx';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { LoadedCharacters } from '../loaded.tsx';
import { ProfileEdit } from './ProfileEdit.tsx';
import type { MyCharactersPage } from '../data/api.ts';
import { readEntrants } from '../glass/entrants.ts';
import type { Picture } from './crops.ts';
import { webpBlob } from './fixtures.ts';
import { browserIo } from './picture.ts';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'face');
  const waiting = fake.seed.character(me, 'Spritey', 'heel', { debuted: false, pronouns: PRONOUN_PRESETS.they });
  const stranger = fake.seed.character(other, 'Stranger', 'heel');
  fake.signInAs(me);
  return { fake, me, pipe, waiting, stranger };
}
/** Opens the one address the page has; `name` picks a character in the page, as a player does. */
const open = async (w: ReturnType<typeof world>, name?: string) => {
  renderIn(w.fake, <LoadedCharacters />, { path: '/characters/edit' });
  if (name) await userEvent.selectOptions(await screen.findByLabelText('Character'), name);
};

describe('profile edit', () => {
  test('the character is chosen in the page, from the player\'s own characters only, and defaults to the HUD\'s', async () => {
    const w = world();
    await open(w);
    const select = await screen.findByLabelText('Character');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Pipewrench', 'Spritey']);
    expect(select).toHaveValue(w.pipe);
    expect(await screen.findByLabelText('Title')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/characters/edit');
  });

  test('a character carried from the My characters link in history.state opens first; a stranger\'s id there is ignored', async () => {
    const w = world();
    renderIn(w.fake, <><Link to="/characters/edit" state={{ character: w.waiting }}>mine</Link><Link to="/characters/edit" state={{ character: w.stranger }}>theirs</Link><LoadedCharacters /></>, { path: '/characters' });
    await userEvent.click(await screen.findByRole('link', { name: 'mine' }));
    expect(await screen.findByLabelText('Character')).toHaveValue(w.waiting);
    expect(await screen.findByText(/waiting to debut/iu)).toBeInTheDocument();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/characters/edit');
    await userEvent.click(screen.getByRole('link', { name: 'theirs' }));
    expect(await screen.findByLabelText('Character')).toHaveValue(w.pipe);
  });

  test('choosing another character in the page puts nothing in the address', async () => {
    const w = world();
    await open(w);
    await screen.findByLabelText('Title');
    await userEvent.selectOptions(screen.getByLabelText('Character'), 'Spritey');
    expect(window.location.href).not.toContain(w.waiting);
    expect(window.location.href).not.toContain(w.pipe);
    expect(window.location.pathname).toBe('/characters/edit');
  });

  test('no link on the page puts a character in an address', async () => {
    const w = world();
    await open(w);
    await screen.findByLabelText('Title');
    for (const a of document.querySelectorAll('a[href]')) {
      for (const id of [w.pipe, w.waiting]) expect(a.getAttribute('href')).not.toContain(id);
    }
  });

  test('says plainly that a player with no characters has no profile to edit, and links to making one', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('lonely'));
    renderIn(fake, <LoadedCharacters />, { path: '/characters/edit' });
    expect(await screen.findByText(/no characters yet/iu)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Make a character' })).toHaveAttribute('href', '/characters/new');
  });

  test('a retired she/her character says an admin can restore her, and that her profile cannot be edited', async () => {
    const w = world();
    const gone = w.fake.seed.character(w.me, 'Gloomba', 'heel', { pronouns: PRONOUN_PRESETS.she });
    w.fake.seed.retire(gone);
    await open(w, 'Gloomba');
    expect(await screen.findByText('Gloomba is retired. An admin can restore her; until then her profile cannot be edited.')).toBeInTheDocument();
  });

  test('a character waiting to debut has no profile to edit yet', async () => {
    const w = world();
    await open(w, 'Spritey');
    expect(await screen.findByText(/waiting to debut/iu)).toBeInTheDocument();
    expect(screen.getByText('Spritey is waiting to debut at the next settlement. They have no profile to edit until they have debuted.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Title')).toBeNull();
  });

  test('starts on the stored pronouns, saves a new set with the rest, and a bad custom set disables saving', async () => {
    const w = world();
    const xe = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
    const setProfile = vi.spyOn(w.fake, 'setProfile');
    await open(w);
    await screen.findByLabelText('Title');
    const group = screen.getByRole('group', { name: 'Pronouns' });
    expect(within(group).getByRole('checkbox', { name: 'it/its' })).toBeChecked();
    const save = screen.getByRole('button', { name: 'Save the profile' });
    await userEvent.click(within(group).getByRole('checkbox', { name: 'it/its' }));
    expect(save).toBeDisabled();
    await userEvent.click(within(group).getByRole('checkbox', { name: 'Custom…' }));
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Subject'), 'abcdefghijklm');
    expect(screen.getByText('the subject has 13 characters; at most 12')).toBeInTheDocument();
    expect(save).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('Subject'));
    for (const [label, v] of [['Subject', 'Xe'], ['Object', 'xem'], ['Possessive adjective', 'xyr'], ['Possessive', 'xyrs'], ['Reflexive', 'xemself']] as const) { await userEvent.clear(screen.getByLabelText(label)); await userEvent.type(screen.getByLabelText(label), v); }
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => expect(setProfile).toHaveBeenCalledWith(w.pipe, '', '', 'default', xe));
    expect((await w.fake.characters([w.pipe]))[0]!.pronouns).toEqual(xe);
  });

  test('saves two sets in the order of the row', async () => {
    const w = world();
    const setProfile = vi.spyOn(w.fake, 'setProfile');
    await open(w);
    await screen.findByLabelText('Title');
    await userEvent.click(screen.getByRole('checkbox', { name: 'she/her' }));
    await userEvent.click(within(screen.getByRole('group', { name: 'Which comes first?' })).getByRole('radio', { name: 'she/her' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
    await waitFor(() => expect(setProfile).toHaveBeenCalledWith(w.pipe, '', '', 'default', { ...PRONOUN_PRESETS.she, also: [PRONOUN_PRESETS.it] }));
  });

  test('choosing another character starts the picker on that one\'s pronouns', async () => {
    const w = world();
    w.fake.seed.character(w.me, 'Wrench Two', 'heel', { pronouns: { ...PRONOUN_PRESETS.she, also: [PRONOUN_PRESETS.they] } });
    const setProfile = vi.spyOn(w.fake, 'setProfile');
    await open(w);
    await screen.findByLabelText('Title');
    await userEvent.click(screen.getByRole('checkbox', { name: 'he/him' }));
    await userEvent.selectOptions(screen.getByLabelText('Character'), 'Wrench Two');
    const checked = within(screen.getByRole('group', { name: 'Pronouns' })).getAllByRole<HTMLInputElement>('checkbox').filter((b) => b.checked);
    expect(checked.map((b) => b.closest('label')?.textContent)).toEqual(['they/them', 'she/her']);
    await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
    await waitFor(() => expect(setProfile).toHaveBeenCalledWith(expect.any(String), '', '', 'default', { ...PRONOUN_PRESETS.she, also: [PRONOUN_PRESETS.they] }));
  });

  test('a face whose read carried no set shows no picker, says so, disables Save, and a submit sends nothing', async () => {
    const w = world();
    const real = w.fake.myCharactersPage.bind(w.fake);
    vi.spyOn(w.fake, 'myCharactersPage').mockImplementation(async () => { const page = await real(); return { ...page, faces: page.faces.map((f) => ({ ...f, pronounsUnread: true as const })) }; });
    const setProfile = vi.spyOn(w.fake, 'setProfile');
    await open(w);
    const title = await screen.findByLabelText('Title');
    expect(screen.queryByRole('group', { name: 'Pronouns' })).toBeNull();
    expect(screen.getByText("Pipewrench's pronouns could not be loaded, so this profile cannot be saved right now. Nothing has been changed. Reload the page to try again.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save the profile' })).toBeDisabled();
    await userEvent.type(title, 'Champ{Enter}');
    fireEvent.submit(screen.getByRole('form', { name: 'Profile' }));
    expect(setProfile).not.toHaveBeenCalled();
  });

  test('opens on a stored custom set with its fields filled, and saves it untouched as it was', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me2');
    const xe = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
    const gloomba = fake.seed.character(me, 'Gloomba', 'face', { pronouns: xe });
    fake.signInAs(me);
    const setProfile = vi.spyOn(fake, 'setProfile');
    renderIn(fake, <LoadedCharacters />, { path: '/characters/edit' });
    expect(await screen.findByLabelText('Title')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Custom…' })).toBeChecked();
    expect(screen.getByLabelText('Subject')).toHaveValue('xe');
    expect(screen.getByLabelText('Reflexive')).toHaveValue('xemself');
    await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
    await waitFor(() => expect(setProfile).toHaveBeenCalledWith(gloomba, '', '', 'default', xe));
  });

  test('a later document that carries the set brings the picker back on the stored set', async () => {
    const w = world();
    const boot = await w.fake.boot();
    const good = await w.fake.myCharactersPage();
    const unread = { ...good, faces: good.faces.map((f) => ({ ...f, pronounsUnread: true as const })) };
    function Host() {
      const [doc, setDoc] = useState<MyCharactersPage>(unread);
      return <><button type="button" onClick={() => setDoc(good)}>read again</button><ProfileEdit doc={doc} /></>;
    }
    renderIn(w.fake, <Host />, { path: '/characters/edit', boot });
    expect(screen.getByRole('button', { name: 'Save the profile' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'read again' }));
    expect(within(screen.getByRole('group', { name: 'Pronouns' })).getByRole('checkbox', { name: 'it/its' })).toBeChecked();
    expect(screen.queryByText(/pronouns could not be loaded/u)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save the profile' })).toBeEnabled();
  });

  test('edits the title, the signature and the pip style', async () => {
    const w = world();
    const setProfile = vi.spyOn(w.fake, 'setProfile');
    await open(w);
    const title = await screen.findByLabelText('Title');
    await userEvent.type(title, 'Professional Wrench');
    await userEvent.click(screen.getByLabelText('Signature'));
    await userEvent.paste('I [b]brought[/b] a wrench.');
    expect(screen.getByLabelText('Pip style')).toHaveValue('default');
    expect(within(screen.getByLabelText('Pip style')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Default']);
    await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
    await waitFor(() => expect(setProfile).toHaveBeenCalledWith(w.pipe, 'Professional Wrench', 'I [b]brought[/b] a wrench.', 'default', PRONOUN_PRESETS.it));
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect((await w.fake.characters([w.pipe]))[0]).toMatchObject({ title: 'Professional Wrench', signature: 'I [b]brought[/b] a wrench.' });
  });

  test('Save the profile is a busy button while the save is out: aria-busy, its name kept, and a second press saves once', async () => {
    const w = world();
    let release!: () => void;
    const real = w.fake.setProfile.bind(w.fake);
    const setProfile = vi.spyOn(w.fake, 'setProfile').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await open(w);
    await userEvent.type(await screen.findByLabelText('Title'), 'Professional Wrench');
    const save = screen.getByRole('button', { name: 'Save the profile' });
    await userEvent.click(save);
    expect(save).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Save the profile' })).toBe(save);
    await userEvent.click(save);
    expect(setProfile).toHaveBeenCalledTimes(1);
    release();
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
  });

  test('previews the postbit as the board will draw it, beside the fields, following what is typed and sending nothing', async () => {
    const w = world();
    const setProfile = vi.spyOn(w.fake, 'setProfile');
    await open(w);
    const aside = await screen.findByRole('complementary', { name: 'What everyone will see' });
    const postbit = await within(aside).findByRole('group', { name: 'About Pipewrench' });
    /* The page is two columns: the fields, and the preview beside them. */
    expect(aside.closest('.kb-profile-columns')).toBe(screen.getByLabelText('Title').closest('.kb-profile-columns'));
    expect(within(postbit).queryByText('Magenta enthusiast')).toBeNull();
    await userEvent.type(screen.getByLabelText('Title'), 'Magenta enthusiast');
    expect(within(postbit).getByText('Magenta enthusiast')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Signature'));
    await userEvent.paste('I [b]brought[/b] it.');
    expect(within(aside).getByText('brought').tagName).toBe('STRONG');
    expect(within(postbit).getByText(/^Posts: \d+$/u)).toBeInTheDocument();
    /* The preview is the form's own values: nothing was sent, and the post is drawn as the thread draws it, a name that links nowhere. */
    expect(setProfile).not.toHaveBeenCalled();
    expect(within(postbit).queryByRole('link')).toBeNull();
    expect(aside).toHaveTextContent('The preview follows what you type. Nothing changes on the board until you save.');
  });

  test('its whole page, preview included, is in the first render, from the document, and nothing is read for it', async () => {
    const w = world();
    const boot = await w.fake.boot();
    const doc = await w.fake.myCharactersPage();
    const read = holdReads(w.fake, ['session']);
    renderIn(w.fake, <ProfileEdit doc={doc} />, { path: '/characters/edit', boot });
    expect(screen.getByLabelText('Title')).toBeInTheDocument();
    const aside = screen.getByRole('complementary', { name: 'What everyone will see' });
    expect(within(aside).getByRole('group', { name: 'About Pipewrench' })).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(read).toEqual([]);
  });

  test('the preview says the class its player made public, as the thread does, and no more', async () => {
    const w = world();
    const { thread } = w.fake.seed.thread('general', w.pipe, 'A thread', 'Hi.');
    expect((await w.fake.unmask(w.pipe, thread, '')).ok).toBe(true);
    await open(w);
    const postbit = await within(await screen.findByRole('complementary', { name: 'What everyone will see' })).findByRole('group', { name: 'About Pipewrench' });
    expect(postbit.querySelector('.kb-group-bar[data-kb-class="face"]')).toHaveTextContent(/^Face$/u);
    expect(postbit).not.toHaveTextContent(/Has Turned/u);
  });

  test('says the title and the signature each on their count line, the hint at the left', async () => {
    const w = world();
    await open(w);
    const title = await screen.findByLabelText('Title');
    const titleCount = document.getElementById(title.getAttribute('aria-describedby')!)!;
    expect(titleCount.children[0]).toHaveTextContent('Under the name on every post.');
    expect(titleCount.children[1]).toHaveTextContent('0 of 40');
    const signatureCount = document.getElementById(screen.getByLabelText('Signature').getAttribute('aria-describedby')!)!;
    expect(signatureCount.children[0]).toHaveTextContent('BBCode, as in a post.');
    expect(signatureCount.children[1]).toHaveTextContent('0 of 500');
  });

  test('sets the lead under the title', async () => {
    const w = world();
    await open(w);
    await screen.findByLabelText('Title');
    expect(screen.getByText(/What you set here is public/u).closest('.kb-page-head')).toHaveAttribute('data-kb-lead', 'under');
  });

  test('holds the title to 40 characters and the signature to 500, and counts them', async () => {
    const w = world();
    await open(w);
    const title = await screen.findByLabelText('Title');
    expect(title).toHaveAttribute('maxlength', '40');
    expect(screen.getByLabelText('Signature')).toHaveAttribute('maxlength', '500');
    await userEvent.type(title, 'abc');
    expect(screen.getAllByText('3 of 40')).toHaveLength(1);
  });

  test('shows a refusal in the server\'s words', async () => {
    const w = world();
    vi.spyOn(w.fake, 'setProfile').mockResolvedValue({ ok: false, error: 'a title is at most 40 characters' });
    await open(w);
    await screen.findByLabelText('Title');
    await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A title is at most 40 characters');
  });

  test('has the avatar cropper: a secondary button labels a file input the eye never sees, beside the two crops\' frames', async () => {
    const w = world();
    await open(w);
    const input = await screen.findByLabelText('Choose a picture');
    expect(input).toHaveAttribute('type', 'file');
    /* Only the button is in the accessibility tree: one control named Choose a picture, not two. */
    expect(input).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByRole('button', { name: 'Choose a picture' })).toHaveLength(1);
    expect(document.querySelectorAll('input[type=file]:not([aria-hidden=true])')).toHaveLength(0);
    expect(input).toHaveClass('kb-visually-hidden');
    const button = screen.getByRole('button', { name: 'Choose a picture' });
    expect(button).toHaveAttribute('data-kb-kind', 'secondary');
    /* The button opens the picker the input holds; the input itself is out of the tab order, as the button stands for it. */
    const picker = vi.spyOn(input as HTMLInputElement, 'click');
    await userEvent.click(button);
    expect(picker).toHaveBeenCalled();
    expect(input).toHaveAttribute('tabindex', '-1');
    const frames = document.querySelectorAll('.kb-avatar-frame');
    expect([...frames].map((f) => f.getAttribute('data-kb-frame'))).toEqual(['portrait', 'square']);
    expect(screen.getByText('No picture yet.')).toBeInTheDocument();
  });
});

/* Two masks of one player: nothing chosen, said or sent for one may show under the other (#3090). */
describe('choosing another character leaves the last one\'s work behind', () => {
  const pic = (release = () => {}): Picture => ({ width: 400, height: 400, url: 'blob:mine', source: {} as CanvasImageSource, release });
  const later = <T,>() => { let answer!: (value: T) => void; let fail!: (error: Error) => void; const promise = new Promise<T>((yes, no) => { answer = yes; fail = no; }); return { promise, answer, fail }; };
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const choose = (name: string) => userEvent.selectOptions(screen.getByLabelText('Character'), name);
  const upload = () => userEvent.upload(screen.getByLabelText('Choose a picture'), new File([Uint8Array.from([1])], 'me.png', { type: 'image/png' }));
  /** Pipewrench, who has an avatar, and Wrench Two, who has none. The browser's pieces are stood in for, since jsdom has no canvas. */
  const two = async () => {
    const w = world();
    const second = w.fake.seed.character(w.me, 'Wrench Two', 'heel');
    const frame = { x: 0, y: 0, w: 1, h: 1 };
    expect((await w.fake.setAvatar({ character: w.pipe, square: webpBlob(256, 256), portrait: webpBlob(400, 400), squareFrame: frame, portraitFrame: frame })).ok).toBe(true);
    vi.spyOn(browserIo, 'loadFile').mockImplementation(async () => pic());
    vi.spyOn(browserIo, 'loadUrl').mockImplementation(async () => pic());
    vi.spyOn(browserIo, 'encode').mockImplementation(async (_p, _cut, out) => webpBlob(out.width, out.height));
    const sendAvatar = w.fake.setAvatar.bind(w.fake);
    const setAvatar = vi.spyOn(w.fake, 'setAvatar');
    await open(w, 'Pipewrench');
    await screen.findByLabelText('Title');
    return { ...w, second, setAvatar, sendAvatar };
  };
  const face = async (w: Awaited<ReturnType<typeof two>>, id: string) => (await w.fake.characters([id]))[0]!;
  const noCropper = () => {
    expect(screen.getByLabelText('Character')).toHaveDisplayValue('Wrench Two');
    expect(screen.queryByRole('group', { name: 'Square frame' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save the (?:avatar|new square)$/u })).toBeNull();
  };

  test('a picture chosen for one is not in the next one\'s cropper, and is let go', async () => {
    await two();
    const release = vi.fn();
    vi.mocked(browserIo.loadFile).mockResolvedValue(pic(release));
    await upload();
    await screen.findByRole('button', { name: 'Save the avatar' });
    await choose('Wrench Two');
    noCropper();
    expect(release).toHaveBeenCalled();
  });

  test('a recrop started for one is not in the next one\'s cropper, so its portrait never gives the other\'s square', async () => {
    await two();
    await userEvent.click(screen.getByRole('button', { name: 'Recrop the square from my stored portrait' }));
    await screen.findByRole('button', { name: 'Save the new square' });
    await choose('Wrench Two');
    noCropper();
  });

  test('a picture still opening when the character changes does not open in the next one\'s cropper', async () => {
    await two();
    const opening = later<Picture>();
    vi.mocked(browserIo.loadFile).mockReturnValue(opening.promise);
    await upload();
    await choose('Wrench Two');
    opening.answer(pic());
    await settle();
    noCropper();
  });

  test('a line about one\'s avatar, saved or refused, is not shown under the next', async () => {
    const w = await two();
    await upload();
    await userEvent.click(await screen.findByRole('button', { name: 'Save the avatar' }));
    await screen.findByText('Avatar saved.');
    await choose('Wrench Two');
    expect(screen.queryByText('Avatar saved.')).toBeNull();
    w.setAvatar.mockResolvedValueOnce({ ok: false, error: 'Not that one.' });
    await upload();
    await userEvent.click(await screen.findByRole('button', { name: 'Save the avatar' }));
    await screen.findByText('Not that one.');
    await choose('Pipewrench');
    expect(screen.queryByText('Not that one.')).toBeNull();
  });

  test('an avatar save that answers after the character changed is the first one\'s alone, and leaves the next one\'s cropper as it is', async () => {
    const w = await two();
    const before = await face(w, w.pipe);
    const gate = later<null>();
    w.setAvatar.mockImplementationOnce(async (sent) => { await gate.promise; return w.sendAvatar(sent); });
    await upload();
    await userEvent.click(await screen.findByRole('button', { name: 'Save the avatar' }));
    await waitFor(() => expect(w.setAvatar).toHaveBeenCalledTimes(1));
    await choose('Wrench Two');
    await upload();
    await screen.findByRole('button', { name: 'Save the avatar' });
    gate.answer(null);
    await waitFor(async () => expect((await face(w, w.pipe)).avatarSquare).not.toBe(before.avatarSquare));
    await settle();
    expect(screen.queryByText('Avatar saved.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save the avatar' })).toBeEnabled();
    expect((await face(w, w.second)).avatarSquare).toBeNull();
  });

  test.each([
    ['saves', (out: ReturnType<typeof later<'real' | 'refuse'>>) => out.answer('real'), 'Profile saved.'],
    ['is refused', (out: ReturnType<typeof later<'real' | 'refuse'>>) => out.answer('refuse'), 'Not that title.'],
    ['never arrives', (out: ReturnType<typeof later<'real' | 'refuse'>>) => out.fail(new Error('offline')), 'The profile could not be saved. Check your connection and try again.'],
  ])('a profile save that %s after the character changed says nothing under the next one', async (_how, finish, line) => {
    const w = await two();
    const out = later<'real' | 'refuse'>();
    const real = w.fake.setProfile.bind(w.fake);
    vi.spyOn(w.fake, 'setProfile').mockImplementationOnce(async (...args) => (await out.promise) === 'real' ? real(...args) : { ok: false, error: 'Not that title.' });
    await userEvent.type(screen.getByLabelText('Title'), 'Champ');
    await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
    await choose('Wrench Two');
    await userEvent.type(screen.getByLabelText('Title'), 'Nobody');
    finish(out);
    await settle();
    expect(screen.queryByText(line)).toBeNull();
    expect(screen.getByLabelText('Title')).toHaveValue('Nobody');
    expect((await face(w, w.second)).title).toBe('');
  });

  test('a profile save that never arrives is said under its own character', async () => {
    const w = await two();
    vi.spyOn(w.fake, 'setProfile').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The profile could not be saved. Check your connection and try again.');
  });

  test('a saved avatar is in its frames at once, before the page is read again', async () => {
    const w = await two();
    const portrait = () => document.querySelector('.kb-avatar-frame[data-kb-frame="portrait"] img')?.getAttribute('src');
    const before = portrait();
    vi.spyOn(w.fake, 'myCharactersPage').mockReturnValue(new Promise(() => {}));
    await upload();
    await userEvent.click(await screen.findByRole('button', { name: 'Save the avatar' }));
    await screen.findByText('Avatar saved.');
    const now = (await face(w, w.pipe)).avatarPortrait;
    expect(now).not.toBe(before);
    expect(portrait()).toBe(now);
  });

  test('a profile save still out holds only its own character\'s Save: the next one saves at once, and the first is still busy on coming back', async () => {
    const w = await two();
    const gate = later<null>();
    const real = w.fake.setProfile.bind(w.fake);
    const setProfile = vi.spyOn(w.fake, 'setProfile').mockImplementationOnce(async (...args) => { await gate.promise; return real(...args); });
    const save = () => screen.getByRole('button', { name: 'Save the profile' });
    await userEvent.click(save());
    await choose('Wrench Two');
    expect(save()).not.toHaveAttribute('aria-busy', 'true');
    await userEvent.click(save());
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect(setProfile.mock.calls.map(([id]) => id)).toEqual([w.pipe, w.second]);
    await choose('Pipewrench');
    expect(save()).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(save());
    expect(setProfile).toHaveBeenCalledTimes(2);
    gate.answer(null);
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect(save()).not.toHaveAttribute('aria-busy', 'true');
  });
});

/* The entrance's marks (the entrance coverage plan, Task 5), read as the entrance reads them. */
describe('Edit profile, as an entrance reads it', () => {
  test('the preview post (the postbit beside a made-up post) is a picture, so its words enter with it', async () => {
    await open(world());
    await screen.findByLabelText('Title');
    const post = document.querySelector<HTMLElement>('.kb-profile-preview-post')!;
    const found = readEntrants(document.querySelector<HTMLElement>('.kb-profile-edit')!, 5000);
    expect(found.find((f) => f.el === post)?.role).toBe('picture');
  });
});
