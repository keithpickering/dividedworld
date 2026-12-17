/** The move strip: what the builder holds beyond the acceptance pack (the stylesheet's own promises for the strip). */
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { MoveStrip } from './MoveStrip.tsx';

afterEach(cleanup);

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'move-band.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

describe('MoveStrip', () => {
  test('draws no class color and nothing outside its own root', () => {
    const { container } = render(<MoveStrip strip={{ kind: 'kept', tag: 'Move kept', plate: 'Kept', said: 'This move was kept.' }} line={<i />} toMove={<i />} meta={<i />} />);
    expect(container.children).toHaveLength(1);
    expect(container.querySelector('[style], [data-kb-class]')).toBeNull();
  });

  test('the stylesheet gives the strip, its tag, its plate and its meta a rule', () => {
    for (const c of ['.kb-move-strip', '.kb-move-strip-tag', '.kb-move-strip-plate', '.kb-move-strip-line', '.kb-move-strip-meta']) expect(css, c).toContain(c);
    const forced = css.split('@media (forced-colors: active)').slice(1).join('\n');
    for (const c of ['.kb-move-strip', '.kb-move-strip-tag', '.kb-move-strip-plate']) expect(forced, c).toContain(c);
  });
});
