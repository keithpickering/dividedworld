import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const ids = new Set();
await build({
  configFile: 'web/vite.config.ts', logLevel: 'error',
  build: { outDir: process.argv[2], emptyOutDir: true, write: true },
  plugins: [{ name: 'record', generateBundle() { for (const id of this.getModuleIds()) ids.add(id); } }],
});
const root = process.cwd() + '/';
fs.writeFileSync(process.argv[3], [...ids].filter(i => i.startsWith(root) && !i.includes('node_modules')).map(i => i.slice(root.length).split('?')[0]).sort().join('\n'));
