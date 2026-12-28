/**
 * `WHERE` as a deployed build reads it (docs/plans/2026-12-19-moment-plate-plan.md, Task 3). `where.test.ts` runs under plain node, which has no `import.meta.env`; this runs under Vite, where
 * `import.meta.env.MODE` written literally follows `vi.stubEnv` and the module can be seen as a production build sees it.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('WHERE reads the mode the build has', () => {
  test('a production mode is deployed', async () => {
    vi.stubEnv('MODE', 'production');
    vi.resetModules();
    const { WHERE } = await import('./where.ts');
    expect(WHERE).toBe('deployed');
  });

  test('the tests are dev', async () => {
    vi.resetModules();
    const { WHERE } = await import('./where.ts');
    expect(WHERE).toBe('dev');
  });
});
