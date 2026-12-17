/**
 * The commentary node (Nodes.tsx) is a button the player presses to start or stop a commentary, so it answers the pointer: its bubble's line thickens (a shape, not a glow or a color, which is the glass's lit state's).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'hype.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the commentary node under the pointer', () => {
  test('its bubble draws a heavier line, and it has no shadow of any kind', () => {
    expect(css).toMatch(/\.dw-hype-node:hover \.dw-hype-node-bubble\s*\{[^}]*stroke-width:\s*4/u);
    expect(css).not.toMatch(/drop-shadow|box-shadow|blur\(/u);
  });
});
