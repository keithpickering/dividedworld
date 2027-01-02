/**
 * The game's own steel chair in Deplatformer's tower (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): the chair's three parts
 * from steel-chair/art, rigged by the game's own `rigOf` and `piecesFor`, each surface looked up in its material's lit ball by the
 * way it faces (the bench's shader; the game's wear pictures are left out, being too fine to see at this size). Loaded when first
 * asked for; where the art cannot be had the chair is not drawn, and the mark and its ring still say where it lands.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, ShaderMaterial, Texture } from 'three';
import { piecesFor } from '../steel-chair/chair.ts';
import { readMeshes, rigOf, UNIT, VERTEX_BYTES, type Meshes } from '../steel-chair/mesh.ts';

export interface ChairArt { readonly meshes: Meshes; readonly caps: TexImageSource }
export type LoadChair = () => Promise<ChairArt | null>;

export const loadChair: LoadChair = async () => {
  try {
    const [index, bytes, caps] = await Promise.all([
      import('../steel-chair/art/meshes.json?url'), import('../steel-chair/art/meshes.bin?url'), import('../steel-chair/art/matcaps.webp?url'),
    ]);
    const get = async (url: unknown) => {
      const r = await fetch(url as string);
      if (!r.ok) throw new Error(`${r.status}`);
      return r;
    };
    const meshes = readMeshes(await (await get(index.default)).json(), await (await get(bytes.default)).arrayBuffer());
    const image = new Image();
    image.src = caps.default as string;
    await image.decode();
    return { meshes, caps: image };
  } catch {
    return null;
  }
};

const VERTEX = 'attribute float aMat; attribute float aShade; varying vec3 vNor; varying float vMat; varying float vShade; void main() { vNor = normalMatrix * normal; vMat = aMat; vShade = aShade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const fragment = (materials: number) => `uniform sampler2D caps; varying vec3 vNor; varying float vMat; varying float vShade; void main() { vec3 n = normalize(vNor); if (!gl_FrontFacing) n = -n; vec2 b = n.xy * 0.46 + 0.5; vec3 c = texture2D(caps, vec2((floor(vMat + 0.5) + b.x) / ${materials}.0, b.y)).rgb; gl_FragColor = vec4(c * mix(0.45, 1.0, vShade), 1.0); }`;

/** World units to a px of the art, whose y runs down. */
const SCALE = 0.019;

export interface Chair3d { readonly object: Group; dispose(): void }

export function chair3d(art: ChairArt): Chair3d {
  const { meshes: m } = art;
  const view = new DataView(m.vertices);
  const n = m.vertexCount;
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), mat = new Float32Array(n), shade = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      position[i * 3 + k] = view.getInt16(i * VERTEX_BYTES + k * 2, true) / UNIT;
      normal[i * 3 + k] = view.getInt8(i * VERTEX_BYTES + 6 + k) / 127;
    }
    mat[i] = view.getUint8(i * VERTEX_BYTES + 9);
    shade[i] = view.getUint8(i * VERTEX_BYTES + 10) / 255;
  }
  const caps = new Texture(art.caps as TexImageSource);
  caps.needsUpdate = true;
  const material = new ShaderMaterial({ side: DoubleSide, uniforms: { caps: { value: caps } }, vertexShader: VERTEX, fragmentShader: fragment(m.materials.length) });
  const object = new Group(), scaled = new Group();
  scaled.scale.set(SCALE, -SCALE, SCALE);
  object.add(scaled);
  const geometries: BufferGeometry[] = [];
  const pieces = new Map(piecesFor('chair', 0, false).map((p) => [p.name, p.matrix]));
  for (const { part, piece } of rigOf('chair', false)) {
    const p = m.parts.get(part)!;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('aMat', new BufferAttribute(mat, 1));
    g.setAttribute('aShade', new BufferAttribute(shade, 1));
    g.setIndex(new BufferAttribute(m.indices.slice(p.first, p.first + p.count), 1));
    geometries.push(g);
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    const at = piece === null ? undefined : pieces.get(piece);
    if (at) {
      mesh.matrixAutoUpdate = false;
      mesh.matrix.fromArray(at as unknown as number[]);
    }
    scaled.add(mesh);
  }
  return {
    object,
    dispose() {
      for (const g of geometries) g.dispose();
      material.dispose();
      caps.dispose();
    },
  };
}
