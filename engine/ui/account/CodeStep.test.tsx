/** The code's step on its own, for the pages that show it: what it says, what it asks its caller to do, and what it does with the browser's note. */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TEST_CODE } from '../data/fake.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { askedFor, noteAsked } from './asked.ts';
import { CodeStep } from './CodeStep.tsx';
import { useLanding } from './landing.ts';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const EMAIL = 'known@example.test';
type Props = Omit<Parameters<typeof CodeStep>[0], 'landing'>;
/** The step in a page that holds the landing, as both of its pages do. */
function Step(props: Props) { return <CodeStep {...props} landing={useLanding()} />; }
async function open(over: Partial<Props> = {}) {
  const fake = buildWorld();
  fake.seed.account('known', { email: EMAIL });
  await fake.requestCode(EMAIL, null, null, null, { shownFor: 9999, website: '' });
  noteAsked(localStorage, EMAIL, fake.now());
  const props = { email: EMAIL, sent: { message: 'A code is on its way.', invite: 'Your invite holds.' }, onResend: vi.fn(async () => null), onBack: vi.fn(), onBarred: vi.fn(), onSignedIn: vi.fn(), ...over } satisfies Props;
  renderIn(fake, <Step {...props} />);
  const field = screen.getByLabelText<HTMLInputElement>('Code from the email');
  return { fake, props, field, kept: () => askedFor(localStorage, fake.now()) };
}
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('the code\'s step', () => {
  test('says the answer to the ask and its invite note, and takes the keyboard', async () => {
    const { field } = await open();
    expect(screen.getByText('A code is on its way.')).toBeInTheDocument();
    expect(screen.getByText('Your invite holds.')).toBeInTheDocument();
    expect(field).toHaveFocus();
  });
  test('come back to after a reload, says neither', async () => {
    await open({ sent: null });
    expect(document.querySelector('.kb-acct-notice')).toBeNull();
  });
  test('a new code shows its answer, clears the field and says it was asked for', async () => {
    const { field } = await open({ onResend: vi.fn(async () => ({ message: 'Sent again.' })) });
    await userEvent.type(field, '12');
    await press('Send a new code');
    expect(await screen.findByText('Sent again.')).toBeInTheDocument();
    expect(screen.queryByText('Your invite holds.')).toBeNull();
    expect(field).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('Another code was asked for.');
  });
  test('a new code refused is an alert, and the digits stay', async () => {
    const { field } = await open({ onResend: vi.fn(async () => ({ refusal: 'Not so fast.' })) });
    await userEvent.type(field, '12');
    await press('Send a new code');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not so fast.');
    expect(field).toHaveValue('12');
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('status')).toHaveTextContent('');
  });
  test('a new code clears the refusal of the last one as it is asked for', async () => {
    const { field } = await open({ onResend: vi.fn(() => new Promise<null>(() => {})) });
    await userEvent.type(field, '000000');
    await press('Sign in');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await press('Send a new code');
    expect(screen.queryByRole('alert')).toBeNull();
  });
  test('an ask the caller took elsewhere says nothing', async () => {
    const { field, props } = await open();
    await userEvent.type(field, '12');
    await press('Send a new code');
    await waitFor(() => expect(props.onResend).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('');
    expect(screen.getByText('A code is on its way.')).toBeInTheDocument();
    expect(field).toHaveValue('12');
  });
  test('a second press while one ask is out asks nothing', async () => {
    let answer!: () => void;
    const onResend = vi.fn(() => new Promise<null>((done) => { answer = () => done(null); }));
    await open({ onResend });
    await press('Send a new code');
    await press('Send a new code');
    expect(onResend).toHaveBeenCalledTimes(1);
    await act(async () => answer());
  });
  test('Use another address forgets the note, then tells the caller', async () => {
    let atBack: string | null = 'unread';
    const { kept } = await open({ onBack: () => { atBack = localStorage.getItem('kb-asked'); } });
    await press('Use another address');
    expect(atBack).toBeNull();
    expect(kept()).toBeNull();
  });
  test('a wrong code is an alert on the field, its digits selected', async () => {
    const { field, props, kept } = await open();
    await userEvent.type(field, '000000{Enter}');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveFocus();
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);
    expect(props.onSignedIn).not.toHaveBeenCalled();
    expect(kept()).toBe(EMAIL);
  });
  test('a barred login is handed to the caller, the note kept', async () => {
    const { fake, field, props, kept } = await open();
    vi.spyOn(fake, 'verifyCode').mockResolvedValue({ ok: true, value: { account: false, barred: { until: null } } });
    await userEvent.type(field, `${TEST_CODE}{Enter}`);
    await waitFor(() => expect(props.onBarred).toHaveBeenCalledWith({ until: null }));
    expect(props.onSignedIn).not.toHaveBeenCalled();
    expect(kept()).toBe(EMAIL);
  });
  test('a code that signs in forgets the note, then tells the caller', async () => {
    const { field, props, kept } = await open();
    await userEvent.type(field, `${TEST_CODE}{Enter}`);
    await waitFor(() => expect(props.onSignedIn).toHaveBeenCalledTimes(1));
    expect(kept()).toBeNull();
  });
  test('the caller\'s further button stands in the row', async () => {
    await open({ stay: <button type="button">Stay</button> });
    expect(screen.getByRole('button', { name: 'Stay' })).toBeInTheDocument();
  });
});
