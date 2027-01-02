/** The bytes Sign in and Register post as deployed, held as literals: a change here is a change to how a real player signs in or registers. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TEST_CODE } from '../../engine/ui/data/fake.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { createSupabaseApi } from './data/supabase.ts';

vi.mock('../../engine/ui/where.ts', () => ({ WHERE: 'deployed', whereOf: () => 'deployed' }));

const WAIT = { timeout: 8_000 };
const LIMIT = 60_000;
const DEMO = 'demo-player@example.test';
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function open(api: Parameters<typeof App>[0]['api'], path: string, ready: string): Promise<void> {
  window.history.pushState(null, '', path);
  render(<App api={api} />);
  await screen.findByRole('button', { name: ready }, WAIT);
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
}, LIMIT);
