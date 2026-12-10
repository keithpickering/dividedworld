import { describe, expect, it } from 'vitest';
import { instanceUi } from './index.ts';

/* The instance supplies the field's loops (docs/plans/2026-12-10-haze-motion-plan.md, Task 3): one band for each layer of the field it moves, inside its frame. */
describe('the field in motion', () => {
  const field = instanceUi.glass.smoke.field;
  const cases = [
    ['wide', field.motion?.wide, field.layers],
    ['narrow', field.motion?.narrow, field.narrow ?? []],
  ] as const;
  for (const [name, motion, layers] of cases) {
    it(`supplies the ${name} loop with a band for each of its layers, inside the frame`, () => {
      expect(motion, `${name} loop`).toBeDefined();
      if (!motion) return;
      expect(motion.src).toMatch(/\.webm/);
      expect(motion.layers).toHaveLength(layers.length);
      for (const { rect, view } of motion.layers) {
        expect(rect.x + rect.width).toBeLessThanOrEqual(motion.width);
        expect(rect.y + rect.height).toBeLessThanOrEqual(motion.height);
        expect(view.y + view.height).toBeLessThanOrEqual(motion.view.height);
        expect(view.height).toBe(rect.height);
      }
    });
  }
});
