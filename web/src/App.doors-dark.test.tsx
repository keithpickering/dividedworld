/**
 * Sign in and Register as deployed, while connected accounts are dark: what they show and what they send, held as literals, with a
 * waiting claim and a trip planted in the browser. A change here is a change to how a real player signs in or registers.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
/* @ts-ignore -- the package's types do not resolve through its "exports". */
import { computeAccessibleName } from 'dom-accessibility-api';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, TEST_CODE, TEST_LINK, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { createSupabaseApi } from './data/supabase.ts';
import { seedDemo } from './demo.ts';

vi.mock('../../engine/ui/where.ts', () => ({ WHERE: 'deployed', whereOf: () => 'deployed' }));

const WAIT = { timeout: 8_000 };
const LIMIT = 60_000;
type Mode = 'open' | 'invite' | 'closed';
const MODES: readonly Mode[] = ['open', 'invite', 'closed'];
const DEMO = 'demo-player@example.test';
const PROVIDER_CALLS = ['beginProvider', 'finishProvider', 'claimProvider', 'disconnectProvider', 'myConnections'] as const;

let now = 0;
const planted = (marked: boolean) => ({
  'kb-connect-waiting': JSON.stringify({ claim: 'c1', provider: 'discord', at: now, marked, for: null }),
  'kb-connect-trip': JSON.stringify({ hold: 'h', provider: 'discord', purpose: 'sign-in', page: '/sign-in', next: null, at: now }),
});

/* What each page shows: the words of `main`, and its controls in order. */
const SHOWN: Record<string, { readonly words: string; readonly controls: readonly string[] }> = {
  'signIn.open.form': {
    words: 'Sign inNo password. We email you a code and a link; either one signs you in.Email addressSend a codeNew here?Anyone can register. The same email code signs you in after.RegisterStuck?No code arrived, or the link has expired. The admins can help.Reach a person',
    controls: ['input:email Email address', 'input:text ', 'button:submit Send a code', 'a Register', 'a Reach a person'],
  },
  'signIn.open.code': {
    words: 'Sign inIf this address has an account, a code is on its way. If not, the email says how to apply.Code from the emailSign inSend a new codeUse another addressNew here?Anyone can register. The same email code signs you in after.RegisterStuck?No code arrived, or the link has expired. The admins can help.Reach a person',
    controls: ['input Code from the email', 'button:submit Sign in', 'button:button Send a new code', 'button:button Use another address', 'a Register', 'a Reach a person'],
  },
  'signIn.invite.form': {
    words: 'Sign inNo password. We email you a code and a link; either one signs you in.Email addressSend a codeNew here?Registering takes an invite from someone who plays. The same email code signs you in after.RegisterStuck?No code arrived, or the link has expired. The admins can help.Reach a person',
    controls: ['input:email Email address', 'input:text ', 'button:submit Send a code', 'a Register', 'a Reach a person'],
  },
  'signIn.invite.code': {
    words: 'Sign inIf this address has an account, a code is on its way. If not, the email says how to apply.Code from the emailSign inSend a new codeUse another addressNew here?Registering takes an invite from someone who plays. The same email code signs you in after.RegisterStuck?No code arrived, or the link has expired. The admins can help.Reach a person',
    controls: ['input Code from the email', 'button:submit Sign in', 'button:button Send a new code', 'button:button Use another address', 'a Register', 'a Reach a person'],
  },
  'signIn.closed.form': {
    words: 'Sign inNo password. We email you a code and a link; either one signs you in.Email addressSend a codeNew here?Registration is closed right now.RegisterStuck?No code arrived, or the link has expired. The admins can help.Reach a person',
    controls: ['input:email Email address', 'input:text ', 'button:submit Send a code', 'a Register', 'a Reach a person'],
  },
  'signIn.closed.code': {
    words: 'Sign inIf this address has an account, a code is on its way. If not, the email says how to apply.Code from the emailSign inSend a new codeUse another addressNew here?Registration is closed right now.RegisterStuck?No code arrived, or the link has expired. The admins can help.Reach a person',
    controls: ['input Code from the email', 'button:submit Sign in', 'button:button Send a new code', 'button:button Use another address', 'a Register', 'a Reach a person'],
  },
  'register.open.form': {
    words: 'RegisterStep 1 of 2: your applicationComplete every section. Your main character is created from this form when you first sign in.DIVIDED WORLDSEASON 1 · FIGHTER APPLICATION FORMGENERAL INFORMATIONDesired Login EmailYour code is sent here.Main Character NameMain Character Pronounsit/itsthey/themshe/herhe/himCustom…Check at least one.CLASS PLACEMENT ANALYSISSomebody posts an opinion you disagree with. How do you engage?A) Argue respectfully for what you believe in.B) Full throttle.C) Agree to disagree.D) Try to change the topic.There\'s a big debate going on. You are:A) Trying to calm everyone down.B) Taking heat for your unpopular opinion.C) Staying out of it, but watching carefully.D) The one who started it.A new user shares a sprite sheet they\'ve made, and it is very poor. Your response?A) Words of encouragement to set a good example.B) Bitter honesty.C) A joke! Never a bad time for a joke, right?D) Talk about it behind their back.The Mods have made a grave error in judgment. What do you do?A) Lay low so they don\'t get you too.B) Make a formal appeal.C) Use your social leverage to attempt a coup.D) Report others in hopes the error might be repeatable.Placement resultYou may appeal your placement.Awaiting your answers.PERSONAL AUTONOMY WAIVER I hereby certify that I will work within my power, in my life, duties, aspirations, and all things; to respect the art of Posting; to at first be Entertaining; to do my due diligence in holding others to this sacred and honorable responsibility; and to recklessly abandon all other goals and responsibilities I may currently hold in spite of those listed herein, whether or not my application is accepted. I am 18 or older.I\'ve read and agree to the code of conduct.We email a code to the address above.Submit applicationAlready playing? Sign in',
    controls: ['input:email Desired Login Email', 'input:text Main Character Name', 'input:checkbox it/its', 'input:checkbox they/them', 'input:checkbox she/her', 'input:checkbox he/him', 'input:checkbox Custom…', 'input:radio A) Argue respectfully for what you believe in.', 'input:radio B) Full throttle.', 'input:radio C) Agree to disagree.', 'input:radio D) Try to change the topic.', 'input:radio A) Trying to calm everyone down.', 'input:radio B) Taking heat for your unpopular opinion.', 'input:radio C) Staying out of it, but watching carefully.', 'input:radio D) The one who started it.', 'input:radio A) Words of encouragement to set a good example.', 'input:radio B) Bitter honesty.', 'input:radio C) A joke! Never a bad time for a joke, right?', 'input:radio D) Talk about it behind their back.', 'input:radio A) Lay low so they don\'t get you too.', 'input:radio B) Make a formal appeal.', 'input:radio C) Use your social leverage to attempt a coup.', 'input:radio D) Report others in hopes the error might be repeatable.', 'input:checkbox I hereby certify that I will work within my power, in my life, duties, aspirations, and all things; to respect the art of Posting; to at first be Entertaining; to do my due diligence in holding others to this sacred and honorable responsibility; and to recklessly abandon all other goals and responsibilities I may currently hold in spite of those listed herein, whether or not my application is accepted.', 'input:checkbox I am 18 or older.', 'input:checkbox I\'ve read and agree to the code of conduct.', 'a code of conduct', 'input:text ', 'button:submit Submit application', 'a Sign in'],
  },
  'register.open.code': {
    words: 'RegisterStep 2 of 2: your codeYour application has been received. A code is on its way to the address you gave. Enter it here to open your account.Code from the emailSign inSend a new codeUse another addressStuck?No code arrived, or the link has expired. The admins can help.Reach a person',
    controls: ['input Code from the email', 'button:submit Sign in', 'button:button Send a new code', 'button:button Use another address', 'a Reach a person'],
  },
  'register.invite.form': {
    words: 'RegisterStep 1 of 2: your applicationComplete every section. Your main character is created from this form when you first sign in.InviteRegistration is by invite for now. A player gives you a link; its code is filled in for you.DIVIDED WORLDSEASON 1 · FIGHTER APPLICATION FORMGENERAL INFORMATIONDesired Login EmailYour code is sent here.Main Character NameMain Character Pronounsit/itsthey/themshe/herhe/himCustom…Check at least one.CLASS PLACEMENT ANALYSISSomebody posts an opinion you disagree with. How do you engage?A) Argue respectfully for what you believe in.B) Full throttle.C) Agree to disagree.D) Try to change the topic.There\'s a big debate going on. You are:A) Trying to calm everyone down.B) Taking heat for your unpopular opinion.C) Staying out of it, but watching carefully.D) The one who started it.A new user shares a sprite sheet they\'ve made, and it is very poor. Your response?A) Words of encouragement to set a good example.B) Bitter honesty.C) A joke! Never a bad time for a joke, right?D) Talk about it behind their back.The Mods have made a grave error in judgment. What do you do?A) Lay low so they don\'t get you too.B) Make a formal appeal.C) Use your social leverage to attempt a coup.D) Report others in hopes the error might be repeatable.Placement resultYou may appeal your placement.Awaiting your answers.PERSONAL AUTONOMY WAIVER I hereby certify that I will work within my power, in my life, duties, aspirations, and all things; to respect the art of Posting; to at first be Entertaining; to do my due diligence in holding others to this sacred and honorable responsibility; and to recklessly abandon all other goals and responsibilities I may currently hold in spite of those listed herein, whether or not my application is accepted. I am 18 or older.I\'ve read and agree to the code of conduct.We email a code to the address above.Submit applicationAlready playing? Sign in',
    controls: ['input Invite', 'input:email Desired Login Email', 'input:text Main Character Name', 'input:checkbox it/its', 'input:checkbox they/them', 'input:checkbox she/her', 'input:checkbox he/him', 'input:checkbox Custom…', 'input:radio A) Argue respectfully for what you believe in.', 'input:radio B) Full throttle.', 'input:radio C) Agree to disagree.', 'input:radio D) Try to change the topic.', 'input:radio A) Trying to calm everyone down.', 'input:radio B) Taking heat for your unpopular opinion.', 'input:radio C) Staying out of it, but watching carefully.', 'input:radio D) The one who started it.', 'input:radio A) Words of encouragement to set a good example.', 'input:radio B) Bitter honesty.', 'input:radio C) A joke! Never a bad time for a joke, right?', 'input:radio D) Talk about it behind their back.', 'input:radio A) Lay low so they don\'t get you too.', 'input:radio B) Make a formal appeal.', 'input:radio C) Use your social leverage to attempt a coup.', 'input:radio D) Report others in hopes the error might be repeatable.', 'input:checkbox I hereby certify that I will work within my power, in my life, duties, aspirations, and all things; to respect the art of Posting; to at first be Entertaining; to do my due diligence in holding others to this sacred and honorable responsibility; and to recklessly abandon all other goals and responsibilities I may currently hold in spite of those listed herein, whether or not my application is accepted.', 'input:checkbox I am 18 or older.', 'input:checkbox I\'ve read and agree to the code of conduct.', 'a code of conduct', 'input:text ', 'button:submit Submit application', 'a Sign in'],
  },
  'register.closed.form': {
    words: 'RegisterRegistration is closed right now.Sign in',
    controls: ['a Sign in'],
  },
};
const shown = () => ({ words: text(main()), controls: controls() });

let read: string[] = [];
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/');
  read = [];
  const get = Storage.prototype.getItem;
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) { read.push(key); return get.call(this, key); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const text = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();
const main = () => document.querySelector('[data-kb-world]:not([inert]) main')!;
const controls = () => [...main().querySelectorAll('a[href], button, input, select, textarea')]
  .map((el) => `${el.tagName.toLowerCase()}${el.getAttribute('type') ? `:${el.getAttribute('type')}` : ''} ${computeAccessibleName(el)}`);

function plant(marked: boolean, at: number): Record<string, string> {
  now = at;
  const keys = planted(marked);
  for (const [k, v] of Object.entries(keys)) localStorage.setItem(k, v);
  return keys;
}
/** The planted keys stand as they were, none was read, and no key of theirs was added. */
function untouched(keys: Record<string, string>): void {
  expect(read.filter((k) => k.startsWith('kb-connect'))).toEqual([]);
  const held = Object.keys({ ...localStorage }).filter((k) => k.startsWith('kb-connect')).sort();
  expect(held).toEqual(Object.keys(keys).sort());
  for (const [k, v] of Object.entries(keys)) expect(localStorage.getItem(k)).toBe(v);
}

function world(mode: Mode): Fake {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: mode } });
  seedDemo(fake);
  return fake;
}
async function open(api: Parameters<typeof App>[0]['api'], path: string, ready: string): Promise<void> {
  window.history.pushState(null, '', path);
  render(<App api={api} />);
  if (ready === 'closed') await waitFor(() => expect(document.body.textContent).toContain('Registration is closed right now.'), WAIT);
  else await screen.findByRole('button', { name: ready }, WAIT);
  await new Promise((r) => setTimeout(r, 400));
}

const QUESTIONS = [/opinion you disagree with/iu, /big debate going on/iu, /shares a sprite sheet/iu, /grave error in judgment/iu] as const;
const group = (question: RegExp) => screen.queryByRole('radiogroup', { name: question }) ?? screen.getByRole('group', { name: question });

async function apply(): Promise<void> {
  await userEvent.type(screen.getByRole('textbox', { name: /Desired Login Email/u }), 'fighter@example.test');
  await userEvent.type(screen.getByRole('textbox', { name: /Main Character Name/u }), 'Gloomba');
  await userEvent.click(screen.getByRole('checkbox', { name: 'he/him' }));
  for (const question of QUESTIONS) await userEvent.click(within(group(question)).getAllByRole('radio')[1]!);
  const box = await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
  await userEvent.click(within(box).getByRole('button', { name: 'Keep Heel' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your placement' })).toBeNull(), WAIT);
  await userEvent.click(screen.getByRole('checkbox', { name: /I hereby certify/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /I am 18 or older/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /code of conduct/iu }));
  await userEvent.click(screen.getByRole('button', { name: 'Submit application' }));
}

const providerSpies = (fake: Fake) => PROVIDER_CALLS.map((name) => vi.spyOn(fake, name));

for (const marked of [false, true]) {
  for (const mode of MODES) {
    test(`Sign in, ${mode}, ${marked ? 'a marked claim' : 'a claim'}: shown and sent as today`, async () => {
      const fake = world(mode);
      await fake.signOut();
      const asked = vi.spyOn(fake, 'requestCode');
      const checked = vi.spyOn(fake, 'verifyCode');
      const spies = providerSpies(fake);
      const keys = plant(marked, fake.now());
      await open(fake, '/sign-in', 'Send a code');
      expect(shown()).toEqual(SHOWN[`signIn.${mode}.form`]);
      await userEvent.type(screen.getByLabelText('Email address'), DEMO);
      await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
      const code = await screen.findByLabelText('Code from the email', {}, WAIT);
      expect(shown()).toEqual(SHOWN[`signIn.${mode}.code`]);
      await userEvent.type(code, TEST_CODE);
      await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
      await waitFor(async () => expect((await fake.session()).account).not.toBeNull(), WAIT);
      await new Promise((r) => setTimeout(r, 500));
      expect(asked.mock.calls).toEqual([[DEMO, null, null, null, { shownFor: expect.any(Number), website: '' }]]);
      expect(checked.mock.calls).toEqual([[DEMO, TEST_CODE]]);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
      untouched(keys);
    }, LIMIT);
  }

  for (const mode of MODES) {
    test(`Register, ${mode}, ${marked ? 'a marked claim' : 'a claim'}: shown and sent as today`, async () => {
      const fake = world(mode);
      await fake.signOut();
      const asked = vi.spyOn(fake, 'requestCode');
      const checked = vi.spyOn(fake, 'verifyCode');
      const spies = providerSpies(fake);
      const keys = plant(marked, fake.now());
      await open(fake, '/register', mode === 'closed' ? 'closed' : 'Submit application');
      expect(shown()).toEqual(SHOWN[`register.${mode}.form`]);
      if (mode !== 'closed') {
        if (mode === 'invite') await userEvent.type(screen.getByRole('textbox', { name: 'Invite' }), 'an-invite');
        await apply();
        await waitFor(() => expect(asked).toHaveBeenCalled(), WAIT);
        expect(asked.mock.calls).toEqual([['fighter@example.test', mode === 'invite' ? 'an-invite' : null, null, expect.any(Number), { shownFor: expect.any(Number), website: '' },
          { name: 'Gloomba', class: 'heel', pronouns: expect.anything() }]]);
        if (mode === 'open') {
          const code = await screen.findByRole('textbox', { name: 'Code from the email' }, WAIT);
          expect(shown()).toEqual(SHOWN['register.open.code']);
          await userEvent.type(code, `${TEST_CODE}{Enter}`);
          await waitFor(async () => expect((await fake.session()).account).not.toBeNull(), WAIT);
          await new Promise((r) => setTimeout(r, 500));
          expect(checked.mock.calls).toEqual([['fighter@example.test', TEST_CODE]]);
        }
      }
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
      untouched(keys);
    }, LIMIT);
  }
}

for (const path of ['/sign-in', '/register']) {
  test(`The emailed link on ${path}: shown and sent as today`, async () => {
    const fake = world('open');
    await fake.signOut();
    await fake.requestCode(DEMO, null, null);
    const used = vi.spyOn(fake, 'verifyLink');
    const spies = providerSpies(fake);
    const keys = plant(false, fake.now());
    await open(fake, `${path}#token_hash=${TEST_LINK}`, 'Use a code instead');
    const says = path === '/register' ? 'This link signs you in, and finishes signing you up if you are new. It works once.' : 'This link signs you in. It works once.';
    expect(text(main().querySelector('.kb-door-form')!)).toBe(`${says}Sign inUse a code instead`);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('button', { name: 'Continue' }, WAIT);
    expect(text(main().querySelector('.kb-door-form')!)).toBe(`You are signed in as ${DEMO}.ContinueNot you? Sign out`);
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'), WAIT);
    await new Promise((r) => setTimeout(r, 500));
    expect(used.mock.calls).toEqual([[TEST_LINK]]);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    untouched(keys);
  }, LIMIT);
}

/* The body that leaves the browser: sign-up broke for a real player over one field of it (#3103, #3104). */
const posted: { path: string; body: Record<string, unknown> }[] = [];
function realAdapter() {
  posted.length = 0;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.startsWith('/functions/v1/')) {
      posted.push({ path: url.pathname, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return json({ message: 'A code is on its way.' });
    }
    return json([]);
  }) as typeof fetch;
  return createSupabaseApi({ url: 'https://proj.supabase.co', publishableKey: 'sb_publishable_test0123456789', settingsFallback: { ...fallbackSettings, registrationMode: 'open' }, fetch: fetchFake, wait: async () => {} });
}

test('the browser posts the same bytes from both forms', async () => {
  const api = realAdapter();
  const keys = plant(false, Date.now());
  await open(api, '/sign-in', 'Send a code');
  await userEvent.type(screen.getByLabelText('Email address'), DEMO);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await waitFor(() => expect(posted).toHaveLength(2), WAIT);
  cleanup();
  sessionStorage.clear();
  localStorage.removeItem('kb-asked');
  await open(api, '/register', 'Submit application');
  await apply();
  await waitFor(() => expect(posted).toHaveLength(3), WAIT);
  expect(posted.map((p) => ({ path: p.path, body: { ...p.body, ...(typeof p.body['shownFor'] === 'number' ? { shownFor: 0 } : {}) } }))).toMatchInlineSnapshot(`
    [
      {
        "body": {
          "action": "requestCode",
          "email": "demo-player@example.test",
          "invite": null,
          "next": null,
          "shownFor": 0,
        },
        "path": "/functions/v1/account",
      },
      {
        "body": {
          "action": "verifyCode",
          "code": "123456",
          "email": "demo-player@example.test",
        },
        "path": "/functions/v1/account",
      },
      {
        "body": {
          "action": "requestCode",
          "application": {
            "class": "heel",
            "name": "Gloomba",
            "pronouns": {
              "determiner": "his",
              "object": "him",
              "plural": false,
              "possessive": "his",
              "reflexive": "himself",
              "subject": "he",
            },
          },
          "conduct": 3,
          "email": "fighter@example.test",
          "invite": null,
          "next": null,
          "shownFor": 0,
        },
        "path": "/functions/v1/account",
      },
    ]
  `);
  untouched(keys);
}, LIMIT);
