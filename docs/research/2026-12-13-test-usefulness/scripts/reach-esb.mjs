import * as esbuild from 'esbuild';
import fs from 'node:fs';
const [out, ...entries] = process.argv.slice(2);
const ext = { name: 'ext', setup(b) { b.onResolve({ filter: /^(npm:|jsr:|https?:|node:)/ }, a => ({ path: a.path, external: true })); } };
const r = await esbuild.build({ entryPoints: entries, bundle: true, write: false, metafile: true, outdir: '/tmp/x', platform: 'neutral', format: 'esm', plugins: [ext], logLevel: 'silent', packages: 'external', loader: { '.sql': 'text', '.md': 'text', '.css':'empty', '.webp':'empty','.png':'empty','.svg':'text','.json':'json','.wav':'empty','.mp3':'empty','.ogg':'empty','.webm':'empty' } }).catch(e => { console.error(e.errors.slice(0,5).map(x=>x.text+' '+x.location?.file)); process.exit(1); });
fs.writeFileSync(out, Object.keys(r.metafile.inputs).filter(i=>!i.includes('node_modules')).sort().join('\n'));
