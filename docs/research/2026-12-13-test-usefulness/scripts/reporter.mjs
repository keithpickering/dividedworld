// node:test reporter: one JSON line per leaf test, {file, name, line, ok}
export default async function* (source) {
  for await (const e of source) {
    if (e.type !== 'test:pass' && e.type !== 'test:fail') continue;
    const d = e.data; if (d.details?.type === 'suite') continue;
    if (d.nesting === 0 && d.file && d.name === d.file) continue;
    yield JSON.stringify({ file: d.file, name: d.name, line: d.line, ok: e.type === 'test:pass' }) + '\n';
  }
}
