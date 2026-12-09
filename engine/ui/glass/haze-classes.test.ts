/**
 * The size classes the haze is baked at (haze-classes.ts): the table is in order, and a layer is drawn for its class's viewport and its own drift travel more.
 * Which class a window is shown, and how far it is stretched, is field.test.tsx's.
 */
import assert from 'node:assert/strict';
import { describe, test as it } from 'node:test';
import { HAZE_CLASSES, HAZE_DENSITIES, hazeLayerSize } from './haze-classes.ts';

describe('the classes', () => {
  it('rise in width, wide ones from 600px up and narrow ones below it, each of a size a window can have', () => {
    for (const kind of ['wide', 'narrow'] as const) {
      const widths = HAZE_CLASSES[kind].map((c) => c.width);
      assert.deepEqual(widths, [...widths].sort((a, b) => a - b), kind);
      assert.equal(new Set(widths).size, widths.length, kind);
    }
    assert.ok(HAZE_CLASSES.wide.every((c) => c.width >= 600), 'a wide class is for windows of 600px and over');
    assert.ok(HAZE_CLASSES.narrow.every((c) => c.width < 600), 'a narrow class is for windows under 600px');
  });

  it('are baked at a density of 1 and of 2, the pixel ratios a screen has', () => {
    assert.deepEqual([...HAZE_DENSITIES], [1, 2]);
  });

  it('draw a layer for the class\'s viewport and the layer\'s drift travel more across, so sliding it by the travel never bares its edge', () => {
    assert.deepEqual(hazeLayerSize({ drift: { seconds: 30, travel: 110 } }, { width: 1440, height: 900 }), { width: 1550, height: 900 });
  });
});
