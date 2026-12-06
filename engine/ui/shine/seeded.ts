/**
 * The shine's seeded generator now lives with the engine's other chance (`../chance.ts`); this keeps the shine's
 * importers as they were.
 *
 * Engine code: it names no card and no instance.
 */
export { seededRng } from '../chance.ts';
