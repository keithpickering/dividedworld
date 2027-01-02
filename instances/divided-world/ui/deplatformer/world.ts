/**
 * What stands around Deplatformer's platforms (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): the sky, the lamps, the column
 * wearing the author's avatar, its cap, the floor and the clockwork gears. Painted in the board's own colors.
 */
import { BackSide, type BufferGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Fog, Group, HemisphereLight, type Material, Mesh, MeshBasicMaterial, MeshLambertMaterial, Path, RepeatWrapping, type Scene as ThreeScene, Shape, SphereGeometry } from 'three';
import { columnCanvas, floorCanvas, skyTexture, texture } from './paint.ts';
import type { Skin } from './skin.ts';
import { COLUMN, FLOOR, type Tower } from './tower.ts';

export interface World {
  readonly dome: Mesh;
  update(t: number): void;
  /** The author's avatar on the column, once it is in. */
  wear(avatar: CanvasImageSource | null): void;
  paint(skin: Skin): void;
  dispose(): void;
}

function gearShape(r: number, teeth: number): BufferGeometry {
  const s = new Shape();
  for (let i = 0; i < teeth; i++) {
    [[0, 0.84], [0.28, 0.84], [0.36, 1], [0.64, 1], [0.72, 0.84]].forEach(([f, k], j) => {
      const a = ((i + f!) / teeth) * Math.PI * 2;
      s[i === 0 && j === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * r * k!, Math.sin(a) * r * k!);
    });
  }
  const hole = new Path();
  hole.absarc(0, 0, r * 0.3, 0, Math.PI * 2, true);
  s.holes.push(hole);
  return new ExtrudeGeometry(s, { depth: r * 0.16, bevelEnabled: false });
}

export function world(scene: ThreeScene, tower: Tower, first: Skin): World {
  const height = tower.top - 0.2;
  const made: { dispose(): void }[] = [];
  const keep = <D extends { dispose(): void }>(d: D): D => { made.push(d); return d; };
  let skin = first;
  let avatar: CanvasImageSource | null = null;

  const fog = new Fog(skin.sky[1], 40, 110);
  scene.fog = fog;
  let sky = skyTexture(skin);
  const domeMaterial = keep(new MeshBasicMaterial({ map: sky, side: BackSide, fog: false }));
  const dome = new Mesh(keep(new SphereGeometry(80, 32, 20)), domeMaterial);
  scene.add(dome);
  const hemisphere = new HemisphereLight('#ffffff', skin.floor, 1.9 * skin.light);
  const sun = new DirectionalLight('#ffffff', 1.5 * skin.light);
  sun.position.set(12, 30, 18);
  scene.add(hemisphere, sun);

  const add = <G extends BufferGeometry>(g: G, m: Material | Material[]) => {
    const out = new Mesh(keep(g), m);
    scene.add(out);
    return out;
  };

  const columnMap = keep(texture(columnCanvas(skin, null)));
  columnMap.wrapS = columnMap.wrapT = RepeatWrapping;
  columnMap.repeat.y = Math.max(1, Math.round(height / 10));
  const column = keep(new MeshLambertMaterial({ map: columnMap }));
  add(new CylinderGeometry(COLUMN, COLUMN, height, 32, 1, true), column).position.y = height / 2;
  const trim = keep(new MeshLambertMaterial({ color: skin.trim })), deep = keep(new MeshLambertMaterial({ color: skin.deep }));
  add(new CylinderGeometry(COLUMN + 0.25, COLUMN + 0.25, 0.4, 40), trim).position.y = tower.top - 0.2;
  const floorMap = keep(texture(floorCanvas(skin)));
  add(new CylinderGeometry(FLOOR, FLOOR - 1.5, 1.4, 48), [deep, keep(new MeshLambertMaterial({ map: floorMap })), deep]).position.y = -0.7;

  /* Clockwork: gears on the column, turning, and great ones far off. */
  const gearMaterial = keep(new MeshLambertMaterial({ color: skin.gear }));
  const small = gearShape(1.7, 12), large = gearShape(9, 18);
  keep(small); keep(large);
  const gears: { mesh: Mesh; rate: number }[] = [];
  const gear = (g: BufferGeometry, at: [number, number, number], yaw: number, rate: number) => {
    const holder = new Group(), mesh = new Mesh(g, gearMaterial);
    holder.position.set(...at);
    holder.rotation.y = yaw;
    holder.add(mesh);
    scene.add(holder);
    gears.push({ mesh, rate });
  };
  const first_ = tower.platforms[0]!.a;
  for (let i = 0; i < height / 3.2; i++) {
    const a = first_ - i * 1.35 - 0.6;
    gear(small, [Math.cos(a) * COLUMN * 0.98, 2.4 + i * 3.2, Math.sin(a) * COLUMN * 0.98], Math.PI / 2 - a, (i % 2 ? -1 : 1) * 0.65);
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9;
    gear(large, [Math.cos(a) * 34, 3 + ((i * 11) % Math.max(12, height)), Math.sin(a) * 34], Math.PI / 2 - a, i % 2 ? 0.12 : -0.12);
  }

  const repaint = () => {
    columnCanvas(skin, avatar, columnMap.image as HTMLCanvasElement);
    columnMap.needsUpdate = true;
  };

  return {
    dome,
    update(t) {
      for (const { mesh, rate } of gears) mesh.rotation.z = t * rate;
    },
    wear(next) {
      avatar = next;
      repaint();
    },
    paint(next) {
      skin = next;
      fog.color.set(skin.sky[1]);
      sky.dispose();
      sky = skyTexture(skin);
      domeMaterial.map = sky;
      hemisphere.groundColor.set(skin.floor);
      hemisphere.intensity = 1.9 * skin.light;
      sun.intensity = 1.5 * skin.light;
      trim.color.set(skin.trim);
      deep.color.set(skin.deep);
      gearMaterial.color.set(skin.gear);
      floorCanvas(skin, floorMap.image as HTMLCanvasElement);
      floorMap.needsUpdate = true;
      repaint();
    },
    dispose() {
      for (const d of made) d.dispose();
      sky.dispose();
    },
  };
}
