/**
 * Which backend a build runs on. A production build that names no project must refuse rather than
 * run on the demo world, where a player would post into a forum that vanishes with the tab; the
 * end-to-end build (mode "e2e") is the one production build that runs on the fake, even with a
 * project set in the environment.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KayfaApi } from '../../../engine/ui/data/api.ts';
import { createBackend, withFailure } from './backend.ts';
import { MOMENTS } from './fixtures/boards.ts';

const URL_ = 'https://proj.supabase.co';

afterEach(() => {
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});

const at = (search: string) => window.history.replaceState(null, '', `/${search}`);

describe('createBackend', () => {
  it('refuses a production build that names no project, whatever its mode is called', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'staging');
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    await expect(createBackend()).rejects.toThrow(/names no Supabase project/);
  });

  it('refuses a production build that names a URL and no key', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_SUPABASE_URL', URL_);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    await expect(createBackend()).rejects.toThrow(/names no Supabase project: set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY/);
  });

  it('refuses a legacy JWT key at start, by name and never by value', async () => {
    const legacy = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.sig';
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_SUPABASE_URL', URL_);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', legacy);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const refused = await createBackend().then(() => null, (e: Error) => e.message);
    expect(refused).toMatch(/VITE_SUPABASE_PUBLISHABLE_KEY is a legacy JWT key; KayfaBB takes the publishable and secret keys \(sb_publishable_…, sb_secret_…\)/);
    expect(refused).not.toContain(legacy);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('gives the fake in the e2e build, whatever project is set', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'e2e');
    vi.stubEnv('VITE_SUPABASE_URL', URL_);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    const api = await createBackend();
    expect(await api.boards()).not.toHaveLength(0);
  });

  it('gives Supabase only when both the URL and the key are set', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_SUPABASE_URL', URL_);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }));
    const api = await createBackend();
    await api.boards().catch(() => undefined);
    expect(fetchSpy).toHaveBeenCalled();
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain(URL_);
    fetchSpy.mockRestore();
  });

  it('gives the fake in development with no project', async () => {
    vi.stubEnv('PROD', false);
    vi.stubEnv('MODE', 'development');
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    const api = await createBackend();
    expect(await api.boards()).not.toHaveLength(0);
  });
});

/* A bundle that talks to Supabase must not carry the demo world (its seed, its kept preferences). */
describe('createBackend and the demo', () => {
  it('loads the demo module only for the fake, never when it gives Supabase', async () => {
    vi.resetModules();
    const loaded: string[] = [];
    vi.doMock('../demo.ts', () => { loaded.push('demo'); return { seedDemo: () => ({}), recordAvatarUploads: () => undefined, exposeFake: () => undefined }; });
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_SUPABASE_URL', URL_);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    const { createBackend: fresh } = await import('./backend.ts');
    await fresh();
    expect(loaded).toEqual([]);
    vi.stubEnv('MODE', 'e2e');
    await fresh();
    expect(loaded).toEqual(['demo']);
    vi.doUnmock('../demo.ts');
  });

  /* The end-to-end flows play another player's part on the fake (e2e/focus.spec.ts); no other build leaves it reachable. */
  it('leaves the fake and its demo world on globalThis in the end-to-end build only', async () => {
    const reachable = () => '__kbFake' in globalThis || '__kbDemo' in globalThis || '__kbCaptions' in globalThis;
    const clear = () => { delete (globalThis as { __kbFake?: unknown }).__kbFake; delete (globalThis as { __kbDemo?: unknown }).__kbDemo; delete (globalThis as { __kbCaptions?: unknown }).__kbCaptions; };
    clear();
    vi.stubEnv('PROD', false);
    vi.stubEnv('MODE', 'development');
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    await createBackend();
    expect(reachable()).toBe(false);
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'e2e');
    const api = await createBackend();
    expect((globalThis as { __kbFake?: unknown }).__kbFake).toBe(api);
    expect((globalThis as { __kbDemo?: { longThread?: string } }).__kbDemo?.longThread).toEqual(expect.any(String));
    expect((globalThis as { __kbCaptions?: { say?: unknown } }).__kbCaptions?.say).toEqual(expect.any(Function));
    clear();
  });
});

describe('createBackend and the Pound\'s waits', () => {
  it('keeps the instance\'s waits, and drops them in the e2e build alone when the address asks', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'e2e');
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    at('');
    expect(await (await createBackend()).settings()).toHaveProperty('poundWaits');
    at('?waits=none');
    expect(await (await createBackend()).settings()).not.toHaveProperty('poundWaits');
    vi.stubEnv('PROD', false);
    vi.stubEnv('MODE', 'development');
    expect(await (await createBackend()).settings()).toHaveProperty('poundWaits');
  });
});

/* The end-to-end build's fixture: the boards' season at a moment, named by the address. */
describe('createBackend and the boards fixture', () => {
  const e2e = () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'e2e');
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
  };

  it('seeds the named moment in place of the demo, signs in its account and moves the address to its route', async () => {
    e2e();
    at('?fixture=boards&moment=12-log');
    const api = await createBackend();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(MOMENTS['12-log'].route(''));
    expect((await api.session()).signedIn).toBe(true);
    expect((await api.wallet()).balance).toBe(472);
    expect((await api.myCharacters()).map((c) => c.name)).toContain('Pipewrench');
    /* The fixture's General, not the demo's: the night's thread and the two where Thwompson and Gloomba said their classes. */
    const general = (await api.boards()).find((b) => b.slug === 'general')!;
    expect((await api.threads(general.id, { offset: 0, limit: 5 })).threads.map((t) => t.title).sort()).toEqual(['cards on the table', 'i read everything', 'who keeps splatting my posts']);
  });

  it('opens a thread moment on the thread, page 3, as the moment\'s account', async () => {
    e2e();
    at('?fixture=boards&moment=03-react');
    const api = await createBackend();
    expect(window.location.pathname).toMatch(/^\/t\/[^/]+$/);
    expect(window.location.search).toBe('?page=3');
    expect(window.location.hash).toBe('#post-42');
    expect((await api.myCharacters()).map((c) => c.name)).toEqual(['Gloomba']);
  });

  it('does not seed the demo when a moment is named, and still records avatar uploads', async () => {
    vi.resetModules();
    const seeded: string[] = [];
    vi.doMock('../demo.ts', () => ({ seedDemo: () => { seeded.push('demo'); return {}; }, recordAvatarUploads: () => { seeded.push('avatars'); } }));
    e2e();
    at('?fixture=boards&moment=01-main');
    const { createBackend: fresh } = await import('./backend.ts');
    await fresh();
    expect(seeded).toEqual(['avatars']);
    vi.doUnmock('../demo.ts');
  });

  it('throws on a moment it does not have, with the names of the ones it has, for the error screen', async () => {
    e2e();
    at('?fixture=boards&moment=99-nope');
    const failed = await createBackend().then(() => null, (e: unknown) => e);
    expect(failed).toBeInstanceOf(Error);
    for (const name of ['99-nope', ...Object.keys(MOMENTS)]) expect((failed as Error).message).toContain(name);
  });

  it('throws on the boards fixture with no moment, and on a fixture it does not have', async () => {
    e2e();
    at('?fixture=boards');
    await expect(createBackend()).rejects.toThrow(/01-main/);
    at('?fixture=bords&moment=01-main');
    await expect(createBackend()).rejects.toThrow(/no fixture named "bords"/);
  });

  it('leaves a story to the story route, which renders it before any backend is asked: asked anyway, it refuses', async () => {
    e2e();
    at('?fixture=boards&story=boards-04-orbs--board');
    await expect(createBackend()).rejects.toThrow(/story route/);
  });

  it('ignores the fixture parameters in a build that gives the demo without being the e2e build', async () => {
    vi.stubEnv('PROD', false);
    vi.stubEnv('MODE', 'development');
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    at('?fixture=boards&moment=99-nope');
    const api = await createBackend();
    expect(window.location.search).toBe('?fixture=boards&moment=99-nope');
    expect(await api.boards()).not.toHaveLength(0);
  });

  it('never reads the parameters when it gives Supabase, even in a bad one', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_SUPABASE_URL', URL_);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    at('?fixture=boards&moment=99-nope');
    const api = await createBackend();
    expect(window.location.search).toBe('?fixture=boards&moment=99-nope');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }));
    await api.boards().catch(() => undefined);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain(URL_);
    fetchSpy.mockRestore();
  });
});

describe('?fail=<rpc>', () => {
  const stub = () => ({ logPage: vi.fn(async () => 'page'), alertsPage: vi.fn(async () => 'alerts'), version: 3 }) as unknown as KayfaApi & { logPage: ReturnType<typeof vi.fn>; alertsPage: ReturnType<typeof vi.fn> };

  it('returns the api untouched where no parameters are read (a production build)', () => {
    const api = stub();
    expect(withFailure(api, null)).toBe(api);
    expect(withFailure(api, new URLSearchParams(''))).toBe(api);
  });

  it('fails the first call of the named rpc, answers the second, and leaves every other rpc alone', async () => {
    const api = stub();
    const failing = withFailure(api, new URLSearchParams('fail=log_page'));
    await expect(failing.logPage(null)).rejects.toThrow(/log_page to fail once/);
    expect(api.logPage).not.toHaveBeenCalled();
    await expect(failing.logPage(null)).resolves.toBe('page');
    await expect(failing.alertsPage(null)).resolves.toBe('alerts');
    expect((failing as unknown as { version: number }).version).toBe(3);
  });

  it('is read by the end-to-end build from the address and answers the second call', async () => {
    vi.stubEnv('MODE', 'e2e');
    at('?fail=log_page');
    const api = await createBackend();
    await expect(api.logPage(null)).rejects.toThrow(/log_page/);
    await expect(api.logPage(null)).resolves.toBeDefined();
  });
});
