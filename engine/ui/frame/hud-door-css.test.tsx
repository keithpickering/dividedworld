/**
 * The front door's block in the HUD (the phone HUD tab design, sections 3 and 5), read from the stylesheet: the padding that keeps it clear of the plate's
 * slanted edges, the centered words with a balanced line, the phone's actions as one grid, the lone button taking the row, the title's reach, and the note
 * centered on the phone alone (the desk's note stays right-aligned under its buttons, as the board holds).
 */
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';

const css = fs.readFileSync('engine/ui/frame/frame.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const PHONE = ":where(:root[data-kb-layout='phone'])";
/** Every declaration block whose selector list holds exactly this selector, joined. */
const decls = (selector: string): string => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).includes(selector)).map((m) => m[2]!.replace(/\s+/g, ' ')).join(';');

describe('the front door\'s block', () => {
  test('the desk\'s block is padded by the xl step and the 2xs above it; the phone\'s is not', () => {
    expect(decls('.kb-hud-door')).toMatch(/padding:\s*0 calc\(var\(--kb-glass-space-xl\) \+ var\(--kb-glass-space-2xs\)\)/u);
    expect(decls(`${PHONE} .kb-hud-door`)).toMatch(/padding:\s*0;/u);
  });
  test('the words are centered and the line is balanced', () => {
    expect(decls('.kb-hud-door-words')).toMatch(/text-align:\s*center/u);
    expect(decls('.kb-hud-door-line')).toMatch(/text-wrap:\s*balance/u);
  });
  test('the phone\'s actions are a grid of the wide button and the narrow one, the note across both', () => {
    const d = decls(`${PHONE} .kb-hud-door-actions`);
    expect(d).toMatch(/display:\s*grid/u);
    expect(d).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) auto/u);
    expect(decls(`${PHONE} .kb-hud-door-note`)).toMatch(/grid-column:\s*1 \/ -1/u);
  });
  test('Sign in alone takes the row: it is the only child of the buttons\' row (the row holds only buttons), not the only one of its type', () => {
    expect(decls(`${PHONE} .kb-hud-door-in:only-child`)).toMatch(/grid-column:\s*1 \/ -1/u);
    expect(css).not.toMatch(/:only-of-type/u);
  });
  test('the phone title\'s margin gives the display face\'s reach the room the row gap does not', () => {
    expect(decls(`${PHONE} .kb-hud-door-title`)).toMatch(/margin-top:\s*max\(0px, calc\(0\.25em - var\(--kb-hud-row-gap\)\)\)/u);
  });
  test('the note is centered on the phone only: the desk\'s note keeps the right edge its buttons have', () => {
    expect(decls('.kb-hud-door-note')).not.toMatch(/text-align/u);
    expect(decls(`${PHONE} .kb-hud-door-note`)).toMatch(/text-align:\s*center/u);
  });
});
