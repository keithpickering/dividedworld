/**
 * Builds the site's end-to-end bundle with the ad's stage (stage.tsx) in it, into a folder outside the repository:
 *   node docs/research/2026-12-27-short-ad/build.mjs <folder>
 *   npx vite preview web --port 4319 --strictPort --outDir <folder>
 * The stage is linked beside the instance's stories for the build alone, and the link goes whatever the build does.
 */
import { spawnSync } from 'node:child_process';
import { rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';

const out = process.argv[2];
if (!out || !path.isAbsolute(out)) throw new Error('say where the build goes, as an absolute path outside the repository');
const link = 'instances/divided-world/ui/hype/ShortAd.board.stories.tsx';
symlinkSync(path.relative(path.dirname(link), 'docs/research/2026-12-27-short-ad/stage.tsx'), link);
try {
  const r = spawnSync('npx', ['vite', 'build', 'web', '--mode', 'e2e', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'], { stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
} finally { rmSync(link, { force: true }); }
