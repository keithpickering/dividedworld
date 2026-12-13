/**
 * The art's meshes (docs/plans/2026-12-13-steel-chair-solids-plan.md, Task 1): an index (JSON) and the bytes, read strictly, and the rig that
 * hangs each part on one of chair.ts's pieces. Pure: no DOM, no fetch, no WebGL. Nothing here repairs a file: it is not a model's answer.
 */
import type { ThrownObject } from './objects.ts';

/** Bytes a vertex: int16 x, y, z in 1/UNIT of a CSS px (the object's or the piece's own frame as chair.ts has it: x right, y down, z toward
 *  the reader); int8 normal x, y, z in 1/127; uint8 material (an index of `materials`); uint8 shade (how open the point is, 255 fully); one byte 0. */
export const VERTEX_BYTES = 12;
export const UNIT = 256;

export interface MeshPart {
  readonly name: string;
  /** The part's triangles: `count` indices from `first` in `Meshes.indices`; `count` is a multiple of 3. */
  readonly first: number; readonly count: number;
  /** How the part's wear picture is laid on it: `flat` on its own x and y, `round` about its y axis. */
  readonly wrap: 'flat' | 'round';
  /** The part's size the picture spans, CSS px: width and height (`flat`), or 0 and height (`round`). */
  readonly box: readonly [number, number];
  /** The picture's place in the object's wear file as fractions of it: left, top, width, height; null for a part with no wear. */
  readonly map: readonly [number, number, number, number] | null;
}
export interface Meshes {
  readonly materials: readonly string[];
  /** For each material: the index of the material under it, and how readily it wears through, 0 (never) to 1. */
  readonly under: readonly (readonly [number, number])[];
  readonly parts: ReadonlyMap<string, MeshPart>;
  readonly vertexCount: number;
  /** The vertex block, `vertexCount * VERTEX_BYTES` bytes, and the indices after it. */
  readonly vertices: ArrayBuffer;
  readonly indices: Uint16Array;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isNumbers = <T extends number[]>(v: unknown, n: T['length'], ok: (x: number) => boolean): v is T =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x) && ok(x));

export function readMeshes(index: unknown, bytes: ArrayBuffer): Meshes {
  if (!isObject(index) || index.version !== 1) throw new Error('mesh index: version is not 1');
  const { vertices, indices } = index;
  if (!isCount(vertices) || !isCount(indices) || bytes.byteLength !== vertices * VERTEX_BYTES + indices * 2) {
    throw new Error('mesh bytes: length does not match the index');
  }
  const { materials, under } = index;
  if (!Array.isArray(materials) || !materials.every((m) => typeof m === 'string')) throw new Error('mesh index: materials is not an array of strings');
  if (!Array.isArray(under) || under.length !== materials.length
    || !under.every((u) => isNumbers<[number, number]>(u, 2, () => true) && Number.isInteger(u[0]) && u[0] >= 0 && u[0] < materials.length && u[1] >= 0 && u[1] <= 1)) {
    throw new Error('mesh index: under is not one [material, 0 to 1] pair a material');
  }
  const rawParts = index.parts;
  if (!isObject(rawParts)) throw new Error('mesh index: part table is missing');
  const parts = new Map<string, MeshPart>();
  for (const [name, p] of Object.entries(rawParts)) {
    if (!isObject(p)) throw new Error(`mesh part ${name}: not an object`);
    const { first, count, wrap, box, map } = p;
    if (!isCount(first) || !isCount(count) || count % 3 !== 0 || first + count > indices) throw new Error(`mesh part ${name}: first and count are out of range`);
    if ((wrap !== 'flat' && wrap !== 'round') || !isNumbers<[number, number]>(box, 2, (x) => x >= 0) || (map !== null && !isNumbers<[number, number, number, number]>(map, 4, (x) => x >= 0 && x <= 1))) {
      throw new Error(`mesh part ${name}: wrap, box or map is not valid`);
    }
    parts.set(name, { name, first, count, wrap, box: [box[0], box[1]], map: map === null ? null : [map[0], map[1], map[2], map[3]] });
  }
  const block = bytes.slice(0, vertices * VERTEX_BYTES);
  const view = new DataView(bytes);
  const out = new Uint16Array(indices);
  for (let i = 0; i < indices; i++) {
    const x = view.getUint16(vertices * VERTEX_BYTES + i * 2, true);
    if (x >= vertices) throw new Error(`mesh bytes: index ${i} is past the vertices`);
    out[i] = x;
  }
  for (let v = 0; v < vertices; v++) {
    if (view.getUint8(v * VERTEX_BYTES + 9) >= materials.length) throw new Error(`mesh bytes: vertex ${v} has no such material`);
  }
  return { materials: [...materials], under: under.map((u) => [u[0], u[1]] as const), parts, vertexCount: vertices, vertices: block, indices: out };
}

/** A vertex's place in CSS px. */
export function positionOf(meshes: Meshes, vertex: number): [number, number, number] {
  if (!Number.isInteger(vertex) || vertex < 0 || vertex >= meshes.vertexCount) throw new RangeError(`no vertex ${vertex}`);
  const view = new DataView(meshes.vertices);
  const at = vertex * VERTEX_BYTES;
  return [view.getInt16(at, true) / UNIT, view.getInt16(at + 2, true) / UNIT, view.getInt16(at + 4, true) / UNIT];
}

export interface RigPart { readonly part: string; readonly piece: string | null; readonly lid: boolean }
const rig = (part: string, piece: string | null, lid = false): RigPart => Object.freeze({ part, piece, lid });
const RIGS: Record<ThrownObject, readonly RigPart[]> = {
  chair: Object.freeze([rig('chair-back', null), rig('chair-seat', 'seat'), rig('chair-rear', 'rear')]),
  ladder: Object.freeze([
    rig('ladder-front', null),
    rig('ladder-tread', 'tread-0'), rig('ladder-tread', 'tread-1'), rig('ladder-tread', 'tread-2'), rig('ladder-tread', 'tread-3'),
    rig('ladder-rear', 'rear'), rig('ladder-spreader', 'spreader'),
  ]),
  can: Object.freeze([rig('can-body', null)]),
  extinguisher: Object.freeze([rig('ext-body', null)]),
};
const CAN_LID_ON: readonly RigPart[] = Object.freeze([rig('can-body', null), rig('can-lid', null, true)]);

/** The parts an object is drawn from, in order: each part's name, the piece of `piecesFor` whose matrix moves it (null: the object's own frame), and whether it is the can's lid. */
export function rigOf(object: ThrownObject, lidOn: boolean): readonly RigPart[] {
  return object === 'can' && lidOn ? CAN_LID_ON : RIGS[object];
}
