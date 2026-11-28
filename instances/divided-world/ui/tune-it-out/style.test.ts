/**
 * Tune It Out's stylesheet for a reader whose device forces its own colors: the knob's notch, the lamp and the panel must stay visible by borders and system colors, since the
 * wood and the brass are backgrounds the device removes. Read from the file, since jsdom does not apply a forced-colors query.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/style.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const css = fs.readFileSync(new URL('./tune-it-out.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');
const forced = /@media \(forced-colors: active\) \{(.*)\}\s*(?:@|$)/u.exec(`${css} @`)?.[1] ?? '';

test('has a forced-colors block that draws the knob, its notch, the lit lamp, the panel and the focus ring in system colors', () => {
  assert.notEqual(forced, '', 'a forced-colors block');
  for (const sel of ['.dw-tune-knob', '.dw-tune-knob::after', '.dw-tune-lamp', '.dw-tune-panel', '.dw-tune-knob:focus-visible']) assert.ok(forced.includes(sel), `${sel} is styled there`);
  assert.match(forced, /\.dw-tune-lamp \{[^}]*border: [^;]*CanvasText/u, 'the lamp has a border');
  assert.match(forced, /\[data-on='true'\] \.dw-tune-lamp \{[^}]*Highlight/u, 'the lit lamp differs from the dark one');
  assert.match(forced, /\.dw-tune-knob::after \{[^}]*CanvasText/u, 'the notch');
});
