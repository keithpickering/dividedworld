/**
 * Acceptance tests for the guard over how a wait is drawn (Task 11): `waitFaults` over files that hold one line of the plan's
 * table, and its exempt list.
 * Boundary: tools/check-waits.mjs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFaults } from './check-waits.mjs';

const FILE = 'engine/ui/x/X.tsx';
type Rule = 'meter' | 'disabled' | 'aria-busy' | 'words';

/** A file whose third line is `line`. */
const holding = (line: string): string => ['/* A screen. */', 'export function X() {', line, '}', ''].join('\n');
/** The line that returns one element. */
const jsx = (element: string): string => `  return (${element});`;
const button = (attrs: string): string => jsx(`<GlassButton ${attrs}>Go</GlassButton>`);
const faultsOf = (files: Record<string, string>, exempt: { file: string; rule: Rule; why: string }[] = []) =>
  waitFaults(files, exempt).faults.map(({ file, line, rule }) => ({ file, line, rule })).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
const one = (rule: Rule) => [{ file: FILE, line: 3, rule }];

function each(title: string, lines: readonly string[], expected: ReturnType<typeof one>) {
  for (const line of lines) {
    test(`${title}: ${line.trim()}`, () => {
      assert.deepEqual(faultsOf({ [FILE]: holding(line) }), expected);
    });
  }
}

test('an import of the Spinner is a meter fault, on its own line', () => {
  assert.deepEqual(faultsOf({ [FILE]: "/* A screen. */\n\nimport { Spinner } from '../glass/Spinner.tsx';\n" }), one('meter'));
});

each('a meter drawn by hand', [
  jsx('<span className="kb-spinner" />'),
  jsx('<span className="a kb-spinner b" />'),
  jsx('<span className={`a kb-spinner ${tone}`} />'),
], one('meter'));

each('a control dead for a wait', [
  button('disabled={busy}'),
  button('disabled={write.busy || !chosen}'),
  button('disabled={i === 0 || sending}'),
  button('disabled={pending !== null}'),
  button('disabled={!saving && x}'),
  jsx('<button disabled={loading}>Go</button>'),
  jsx('<button aria-disabled={busy}>Go</button>'),
], one('disabled'));

each('a wait\'s name, read as an identifier or a property', ['busy', 'pending', 'loading', 'sending', 'saving', 'working', 'reading', 'submitting', 'opening']
  .flatMap((name) => [button(`disabled={${name}}`), button(`disabled={write.${name}}`)]), one('disabled'));

each('a disabled that reads no wait', [
  button('disabled={!chosen}'),
  button('disabled={atCap}'),
  button('disabled'),
], []);

each('a busy region drawn by hand', [
  jsx('<div aria-busy="true">Go</div>'),
  jsx('<div aria-busy={busy}>Go</div>'),
], one('aria-busy'));

each('a wait said through the parts', [
  button('busy={sending}'),
  jsx('<WaitSwap on={busy}>Go</WaitSwap>'),
  jsx('<button {...waitAttrs(busy)}>Go</button>'),
], []);

each('words that draw a wait', [
  jsx('<p>Loading the trophies.</p>'),
  jsx('<p>Loading your characters.</p>'),
  "  const said = 'Saving…';",
  "  const said = 'Working…';",
  "  const said = 'Sending…';",
  '  const said = "Loading…";',
], one('words'));

each('words that are no wait', [
  jsx('<p>Loading a screen changes nothing.</p>'),
  jsx('<button aria-label="Upload">Go</button>'),
], []);

const commented = [
  "import { Spinner } from '../glass/Spinner.tsx'",
  '<span className="kb-spinner" />',
  '<GlassButton disabled={busy}>',
  'aria-disabled={busy}',
  '<div aria-busy="true">',
  '<p>Loading the trophies.</p>',
  "'Saving…'",
];

test('none of it is a fault in a line comment', () => {
  assert.deepEqual(faultsOf({ [FILE]: holding(commented.map((c) => `  // ${c}`).join('\n')) }), []);
});

test('none of it is a fault in a block comment', () => {
  assert.deepEqual(faultsOf({ [FILE]: holding(`  /*\n${commented.join('\n')}\n  */`) }), []);
});

test('none of it is a fault in a comment among elements', () => {
  assert.deepEqual(faultsOf({ [FILE]: holding(jsx(`<div>\n${commented.map((c) => `{/* ${c} */}`).join('\n')}\n</div>`)) }), []);
});

const FAULTY = holding(jsx('<p>Loading the trophies.</p>'));

for (const file of ['engine/ui/x/X.css', 'engine/ui/x/X.test.tsx', 'engine/ui/x/X.stories.tsx']) {
  test(`${file} has no faults`, () => {
    const meter = holding(jsx('<span className="kb-spinner" />'));
    const text = file.endsWith('.css') ? '.kb-spinner { color: red; }\n' : meter;
    assert.deepEqual(faultsOf({ [file]: text, [FILE]: FAULTY }), one('words'));
  });
}

const BOTH = holding(`${jsx('<span className="kb-spinner" />')}\n${button('disabled={busy}')}`);

test('an exempt entry takes away its rule\'s faults in its file, and no other rule\'s or file\'s', () => {
  const other = 'engine/ui/x/Y.tsx';
  const got = waitFaults({ [FILE]: BOTH, [other]: BOTH }, [{ file: FILE, rule: 'meter', why: 'a reason' }]);
  assert.deepEqual(faultsOf({ [FILE]: BOTH, [other]: BOTH }, [{ file: FILE, rule: 'meter', why: 'a reason' }]), [
    { file: FILE, line: 4, rule: 'disabled' },
    { file: other, line: 3, rule: 'meter' },
    { file: other, line: 4, rule: 'disabled' },
  ]);
  assert.deepEqual(got.unused, []);
});

test('an exempt entry that took nothing away is in unused', () => {
  const got = waitFaults({ [FILE]: FAULTY }, [{ file: FILE, rule: 'words', why: 'a reason' }, { file: FILE, rule: 'meter', why: 'a reason' }]);
  assert.deepEqual(got.faults, []);
  assert.deepEqual(got.unused.map(({ file, rule }) => ({ file, rule })), [{ file: FILE, rule: 'meter' }]);
});
