/**
 * Deplatformer's platforms as meshes (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): each wears its piece of the post on
 * its top and front, a belt's words scroll, a roller and a turning block are prisms with the piece on every side and trim along
 * their edges, and a bridge's piece is cut over its five blocks, each as far down as it has fallen. Posed each frame from the
 * tower's own `pose`, `turned` and `warns`.
 */
import { BoxGeometry, type BufferAttribute, type BufferGeometry, CanvasTexture, CylinderGeometry, Group, LinearMipmapLinearFilter, type Material, Mesh, MeshLambertMaterial, type Object3D, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import type { Picture } from './picture.ts';
import type { Piece } from './pieces.ts';
import type { Skin } from './skin.ts';
import { blocks as oneGeometry, faceFit, prism, setRegion, sliceFit, wordsPlane, type Fit } from './meshes.ts';
import { pose, turned, warns, type Platform, type Tower } from './tower.ts';
import { apothemOf } from './turning.ts';

/** A peg as turning.ts has it. */
const PEG = { r: 0.17, h: 0.55 };
const BELT = 2;
/** What warns: a sink, its pegs. */
const WARN = '#e8483a';

export interface Platforms {
  readonly group: Group;
  update(t: number): void;
  /** The paint changes with the theme. */
  paint(skin: Skin): void;
  dispose(): void;
}

const lit = (color: string) => new MeshLambertMaterial({ color });

/** The rows of a piece that are read, and the pixels counted along each. */
const ROWS = 5, ACROSS = 60;

/**
 * The paper color of a piece, so that the words' plane meets the face without a seam: the color most of it has, counted over a few
 * rows of the picture. Any one pixel may fall on a letter. Null where most of what is read is see-through, or nothing can be read.
 */
function paperOf(picture: Picture | null, piece: Piece | undefined): string | null {
  if (!picture || !piece || piece.w <= 0 || piece.h <= 0) return null;
  try {
    const x = picture.canvas.getContext('2d');
    if (!x) return null;
    const left = Math.floor(piece.x * picture.scale), wide = Math.max(1, Math.floor(piece.w * picture.scale)), step = Math.max(1, Math.ceil(wide / ACROSS));
    const seen = new Map<string | null, number>();
    for (let row = 0; row < ROWS; row++) {
      const d = x.getImageData(left, Math.floor((piece.y + ((row + 0.5) / ROWS) * piece.h) * picture.scale), wide, 1).data;
      for (let i = 0; i < wide; i += step) {
        const at = i * 4;
        const color = d[at + 3]! < 200 ? null : `#${[d[at]!, d[at + 1]!, d[at + 2]!].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        seen.set(color, (seen.get(color) ?? 0) + 1);
      }
    }
    return [...seen].reduce((most, next) => (next[1] > most[1] ? next : most))[0];
  } catch {
    return null;
  }
}

export function platforms(tower: Tower, picture: Picture | null, pieces: readonly Piece[], skin: Skin, anisotropy: number): Platforms {
  const group = new Group();
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const made = <M extends Material>(m: M): M => { materials.push(m); return m; };
  const shape = <G extends BufferGeometry>(g: G): G => { geometries.push(g); return g; };
  const trim = made(lit(skin.trim)), low = made(lit(skin.deep)), warn = made(lit(WARN));
  const papers: { material: MeshLambertMaterial; own: string | null }[] = [];

  let words: MeshLambertMaterial | null = null;
  let map: Texture | null = null;
  if (picture) {
    map = new CanvasTexture(picture.canvas);
    map.colorSpace = SRGBColorSpace;
    map.wrapS = RepeatWrapping;
    map.anisotropy = anisotropy;
    map.generateMipmaps = true;
    map.minFilter = LinearMipmapLinearFilter;
    words = made(new MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.28, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  }

  const mesh = (parent: Object3D, g: BufferGeometry, m: Material | Material[]) => {
    const out = new Mesh(shape(g), m);
    parent.add(out);
    return out;
  };

  /** The words of a span of a face as a plane of their own, placed by `put`. */
  const words_ = (parent: Object3D, x0: number, x1: number, h: number, region: { x: number; y: number; w: number; h: number }, put: (g: BufferGeometry) => void) => {
    if (!words || !picture) return null;
    const g = wordsPlane(x0, x1, h, region, picture.w, picture.h);
    put(g);
    return mesh(parent, g, words);
  };
  /** On a top: flat, the head of the words away from the reader, the slack left at the near edge and the far split. */
  const onTop = (parent: Object3D, fit: Fit, y: number, d: number, x0: number, x1: number, region: Fit['region']) => words_(parent, x0, x1, fit.h, region, (g) => g.rotateX(-Math.PI / 2).translate(0, y, -(d - fit.h) / 2));
  const onFront = (parent: Object3D, fit: Fit, h: number, z: number, x0: number, x1: number, region: Fit['region']) => words_(parent, x0, x1, fit.h, region, (g) => g.translate(0, (h - fit.h) / 2, z));

  /* Several platforms wear one piece, and it is read once. */
  const read = pieces.map((piece) => paperOf(picture, piece));
  const movers = tower.platforms.map((p, i) => {
    const piece = pieces.length ? pieces[i % pieces.length] : undefined;
    const own = read.length ? read[i % read.length]! : null;
    const paper = made(lit(own ?? skin.paper));
    papers.push({ material: paper, own });
    const holder = new Group();
    holder.rotation.order = 'YXZ';
    group.add(holder);
    const edge = p.kind === 'sink' ? warn : trim;
    let belt: { mesh: Mesh[]; fit: Fit; p: Platform } | null = null;
    let blocks: { mesh: Mesh; base: Float32Array; upTo: readonly number[] } | null = null;

    if (p.kind === 'roll' || p.kind === 'tick') {
      const n = p.kind === 'roll' ? 6 : 4, a = apothemOf(p.kind), wide = 2 * a * Math.tan(Math.PI / n), c = a / Math.cos(Math.PI / n);
      mesh(holder, prism(n, a, p.w, wide), [paper, low]);
      const fit = faceFit(piece, p.w, wide, 'top');
      for (let k = 0; k < n; k++) {
        if (fit) {
          const turn = (k * 2 * Math.PI) / n;
          words_(holder, -fit.w / 2, fit.w / 2, fit.h, fit.region, (g) => g.rotateX(-Math.PI / 2).translate(0, a + 0.001, -(wide - fit.h) / 2).rotateX(turn));
        }
        const q = ((k + 0.5) * 2 * Math.PI) / n;
        const lip = mesh(holder, new BoxGeometry(p.w + 0.06, 0.11, 0.11), trim);
        lip.position.set(0, Math.cos(q) * c * 0.985, Math.sin(q) * c * 0.985);
        lip.rotation.x = q;
      }
      for (const g of p.pegs ?? []) {
        const q = (g.side * 2 * Math.PI) / n;
        const peg = mesh(holder, new CylinderGeometry(PEG.r, PEG.r, PEG.h, 14), warn);
        peg.position.set(g.x, Math.cos(q) * (a + PEG.h / 2), Math.sin(q) * (a + PEG.h / 2));
        peg.rotation.x = q;
      }
      mesh(holder, new CylinderGeometry(0.2, 0.2, p.w + 0.7, 12).rotateZ(Math.PI / 2), low);
    } else if (p.blocks) {
      const each = p.w / p.blocks.length;
      const top = faceFit(piece, p.w, p.d, 'top'), front = faceFit(piece, p.w, p.h, 'flat');
      const parts = p.blocks.flatMap((_, j) => {
        const middle = (j + 0.5) * each - p.w / 2;
        /* Paints: 0 trim, 1 paper, 2 low, 3 words. */
        const out = [{ g: new BoxGeometry(each - 0.05, p.h, p.d).translate(middle, 0, 0) as BufferGeometry, block: j, of: (side: number) => [0, 0, 1, 2, 1, 0][side]! }];
        if (!words || !picture) return out;
        const span = (fit: Fit | null) => fit && sliceFit(fit, middle - each / 2 + 0.025, middle + each / 2 - 0.025);
        const t = span(top), f = span(front);
        if (top && t) out.push({ g: wordsPlane(t.x0, t.x1, top.h, t.region, picture.w, picture.h).rotateX(-Math.PI / 2).translate(0, p.h / 2 + 0.002, -(p.d - top.h) / 2), block: j, of: () => 3 });
        if (front && f) out.push({ g: wordsPlane(f.x0, f.x1, front.h, f.region, picture.w, picture.h).translate(0, (p.h - front.h) / 2, p.d / 2 + 0.002), block: j, of: () => 3 });
        return out;
      });
      const { geometry, upTo } = oneGeometry(parts);
      const built = mesh(holder, geometry, [trim, paper, low, ...(words ? [words] : [])]);
      /* Its blocks fall out of any bounds taken now. */
      built.frustumCulled = false;
      blocks = { mesh: built, base: Float32Array.from(geometry.getAttribute('position').array), upTo };
    } else {
      mesh(holder, new BoxGeometry(p.w, p.h, p.d), [edge, edge, paper, low, paper, edge]);
      for (const s of [-1, 1]) {
        const lip = mesh(holder, new BoxGeometry(p.w + 0.1, 0.1, 0.09), edge);
        lip.position.set(0, p.h / 2 - 0.02, (s * p.d) / 2);
      }
      const top = faceFit(piece, p.w, p.d, 'top'), front = faceFit(piece, p.w, p.h, 'flat');
      if (top) {
        const first = onTop(holder, top, p.h / 2 + 0.002, p.d, -top.w / 2, top.w / 2, top.region);
        if (p.kind === 'belt' && first) {
          const second = onTop(holder, top, p.h / 2 + 0.002, p.d, -top.w / 2, top.w / 2, top.region);
          if (second) belt = { mesh: [first, second], fit: top, p };
        }
      }
      if (front) onFront(holder, front, p.h, p.d / 2 + 0.002, -front.w / 2, front.w / 2, front.region);
      if (p.kind === 'spin') mesh(holder, new CylinderGeometry(0.34, 0.34, 1.5, 16), low).position.y = -0.9;
      if (p.kind === 'lift') mesh(holder, new CylinderGeometry(0.12, 0.12, 5, 10), low).position.y = -2.8;
    }
    return { p, holder, belt, blocks };
  });

  /** The belt's words go along with it, and come round again: two planes, one from where the cut is to the end, and one from the start. */
  function scroll(belt: { mesh: Mesh[]; fit: Fit; p: Platform }, t: number): void {
    const { fit, p, mesh: [first, second] } = belt;
    const cut = (((-p.dir * t * BELT) / fit.w) % 1 + 1) % 1;
    for (const [m, from, to, at] of [[first!, cut, 1, -fit.w / 2], [second!, 0, cut, fit.w / 2 - cut * fit.w]] as const) {
      const x = m.geometry.getAttribute('position') as BufferAttribute;
      const wide = Math.max(0, to - from) * fit.w;
      for (let v = 0; v < 4; v++) x.setX(v, v % 2 ? at + wide : at);
      x.needsUpdate = true;
      m.geometry.computeBoundingSphere();
      setRegion(m.geometry, { x: fit.region.x + from * fit.region.w, y: fit.region.y, w: Math.max(0, to - from) * fit.region.w, h: fit.region.h }, picture!.w, picture!.h);
    }
  }

  /** Each block as far down as it has fallen, trembling from when it is stood on, and out of sight once far down. */
  function sink({ mesh: { geometry }, base, upTo }: { mesh: Mesh; base: Float32Array; upTo: readonly number[] }, p: Platform, t: number): void {
    const at = geometry.getAttribute('position') as BufferAttribute;
    let v = 0;
    upTo.forEach((end, j) => {
      const k = p.blocks![j]!;
      const down = k.drop < 9 ? -k.drop + (k.load > 0 && !k.drop ? Math.sin(t * 65 + j) * 0.045 : 0) : -999;
      for (; v < end; v++) at.setY(v, base[v * 3 + 1]! + down);
    });
    at.needsUpdate = true;
  }

  function update(t: number): void {
    for (const { p, holder, belt, blocks } of movers) {
      const q = pose(p, t);
      const shake = p.kind === 'sink' && p.load > 0 ? Math.sin(t * 60) * 0.035 : 0;
      holder.position.set(q.x + shake, q.y - p.h / 2, q.z);
      holder.rotation.set(p.kind === 'roll' || p.kind === 'tick' ? turned(p, t) + (warns(p, t) ? Math.sin(t * 70) * 0.035 : 0) : 0, q.yaw, 0);
      if (blocks) sink(blocks, p, t);
      if (belt) scroll(belt, t);
    }
  }

  return {
    group,
    update,
    paint(s) {
      trim.color.set(s.trim);
      low.color.set(s.deep);
      for (const { material, own } of papers) material.color.set(own ?? s.paper);
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      map?.dispose();
    },
  };
}
