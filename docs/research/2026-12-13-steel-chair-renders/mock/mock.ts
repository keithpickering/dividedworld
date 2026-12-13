/*
 * The mock's script: the game's own bodies (body.ts) drawn twice from one world. On the left, the flat pieces of chair.ts in flat colors, as
 * the page draws them today. On the right, solid meshes (models.py) drawn by one small WebGL program: a surface's color is looked up in a
 * ball of its material that Blender lit once, by the way the surface faces, and each body casts a shadow on the floor. The WebGL canvas is
 * never shown: each frame is copied into a plain 2D canvas, as it would be copied into the engine's tiles. Bundled to mock.js by esbuild;
 * nothing here is product code.
 */
import { addThrow, bodies, cornersOf, createWorld, rng, SHAPES, step, STEP, throwOf } from '../../../../instances/divided-world/ui/steel-chair/body.ts';
import { depthOf, INSET, K, PERSPECTIVE, piecesFor, project, shadeOf, transformOf, Z_FRONT, type Piece } from '../../../../instances/divided-world/ui/steel-chair/chair.ts';

type Thing = 'chair' | 'can' | 'ladder' | 'extinguisher';
type V3 = readonly [number, number, number];
const q = new URLSearchParams(location.search);
const W = Number(q.get('w') ?? 560), H = Number(q.get('h') ?? 420);
const SHADOW = q.get('shadow') !== '0';

/* Which mesh hangs on which of chair.ts's pieces (its matrix moves the part as the hinge folds); null is the object's own frame. */
const RIG: Record<Thing, readonly (readonly [string, string | null])[]> = {
  chair: [['chair-back', null], ['chair-seat', 'seat'], ['chair-rear', 'rear']],
  can: [['can-body', null], ['can-lid', null]],
  extinguisher: [['ext-body', null]],
  ladder: [['ladder-front', null], ['ladder-tread', 'tread-0'], ['ladder-tread', 'tread-1'], ['ladder-tread', 'tread-2'], ['ladder-tread', 'tread-3'], ['ladder-rear', 'rear'], ['ladder-spreader', 'spreader']],
};
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const turned = (m: readonly number[], v: V3): V3 => [m[0]! * v[0] + m[4]! * v[1] + m[8]! * v[2], m[1]! * v[0] + m[5]! * v[1] + m[9]! * v[2], m[2]! * v[0] + m[6]! * v[1] + m[10]! * v[2]];
const rotation = (o: { w: number; x: number; y: number; z: number }): number[] => {
  const { w, x, y, z } = o;
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
};

const VERT = `
attribute vec3 aPos; attribute vec3 aNor; attribute float aMat; attribute float aEdge;
uniform mat4 uPart; uniform mat4 uRot; uniform float uScale; uniform vec3 uBody; uniform vec2 uSize; uniform vec4 uView; /* K, perspective, inset, floor */
uniform mediump vec4 uShadow; /* on, jitter x, jitter z, depth */
varying vec3 vNor; varying float vMat; varying float vFade; varying vec3 vAt;
void main() {
  vAt = aPos + 0.0 * aEdge;
  vec3 l = (uPart * vec4(aPos, 1.0)).xyz;
  vec3 r = (uRot * vec4(l, 0.0)).xyz * uScale;
  vMat = aMat; vFade = 1.0;
  vec2 px; float depth;
  if (uShadow.x > 0.5) {
    /* the shadow: the point carried down the light to the floor, softer and fainter the higher it was */
    vec3 p = uBody + r; float h = max(0.0, uView.w - p.y);
    vec3 s = vec3(p.x + 0.2 * h + uShadow.y * (1.0 + h / 22.0), uView.w, min(${Z_FRONT.toFixed(2)}, p.z - 0.3 * h + uShadow.z * (1.0 + h / 22.0)));
    px = vec2(s.x + uView.z, s.y - uView.x * (${Z_FRONT.toFixed(2)} - s.z));
    depth = uShadow.w; vFade = clamp(1.0 - h / 150.0, 0.0, 1.0);
  } else {
    /* chair.ts transformOf: the body's middle projected obliquely, then its own mild perspective, the depth lift, the scale and the turn */
    vec2 at = vec2(uBody.x + uView.z, uBody.y - uView.x * (${Z_FRONT.toFixed(2)} - uBody.z));
    float w = 1.0 - r.z / uView.y;
    px = at + vec2(r.x, r.y + uView.x * r.z) / w;
    depth = -(uBody.z + r.z) / 600.0;
    vec3 n = (uRot * vec4(mat3(uPart[0].xyz, uPart[1].xyz, uPart[2].xyz) * aNor, 0.0)).xyz;
    float a = atan(uView.x); /* the reader looks a little down on the floor */
    vNor = vec3(n.x, n.y * cos(a) + n.z * sin(a), n.z * cos(a) - n.y * sin(a));
  }
  gl_Position = vec4(px.x / uSize.x * 2.0 - 1.0, 1.0 - px.y / uSize.y * 2.0, depth, 1.0);
}`;
const FRAG = `
precision mediump float;
uniform sampler2D uCaps; uniform sampler2D uWearMap; uniform float uCount; uniform vec4 uShadow; uniform float uInk; uniform float uWear; uniform vec2 uUnder[20]; uniform vec4 uMap; uniform vec2 uMapBox;
varying vec3 vNor; varying float vMat; varying float vFade; varying vec3 vAt;
vec3 cap(float m, vec3 n) { return texture2D(uCaps, vec2((m + 0.5 + n.x * 0.47) / uCount, 0.5 + n.y * 0.47)).rgb; }
void main() {
  if (uShadow.x > 0.5) { float a = uInk * vFade * vFade; gl_FragColor = vec4(vec3(0.08, 0.11, 0.17) * a, a); return; }
  vec3 n = normalize(vNor); if (n.z < 0.0) n = -n;
  float m = floor(vMat + 0.5);
  /* the wear: the part's own picture, laid flat on it. Alpha is where the finish is worn through to the metal under it; the color is grime and scuffs */
  vec2 under = vec2(0.0); for (int i = 0; i < 20; i++) if (float(i) == m) under = uUnder[i];
  vec4 mark = uMap.z > 0.0 ? texture2D(uWearMap, uMap.xy + (vAt.xy / uMapBox + 0.5) * uMap.zw) : vec4(1.0, 1.0, 1.0, 0.0);
  vec3 color = mix(cap(m, n), cap(under.x, n), mark.a * uWear * step(0.01, under.y)) * mix(vec3(1.0), mark.rgb, uWear);
  gl_FragColor = vec4(color, 1.0);
}`;

interface Mesh { buffer: WebGLBuffer; count: number }
interface Drawn { thing: Thing; group: HTMLElement; nodes: HTMLElement[]; list: Piece[]; fold: number }

async function main(): Promise<void> {
  const art = await (await fetch('art/meshes.json')).json() as { materials: string[]; under: [number, number][]; parts: Record<string, { pos: number[]; nor: number[]; mat: number[] }> };
  const caps = new Image(); caps.src = 'art/matcaps.webp'; await caps.decode();
  const density = Math.min(2, devicePixelRatio || 1);
  const glCanvas = document.createElement('canvas'); glCanvas.width = W * density; glCanvas.height = H * density;
  const gl = glCanvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true })!;
  const shown = document.querySelector<HTMLCanvasElement>('#solid canvas')!; shown.width = W * density; shown.height = H * density; shown.style.width = `${W}px`; shown.style.height = `${H}px`;
  const ctx = shown.getContext('2d')!;
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link'); gl.useProgram(prog);
  const U = (name: string) => gl.getUniformLocation(prog, name);
  const meshes = new Map<string, Mesh>();
  let triangles = 0;
  for (const [name, p] of Object.entries(art.parts)) {
    const n = p.mat.length, data = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) data.set([p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!, p.nor[i * 3]!, p.nor[i * 3 + 1]!, p.nor[i * 3 + 2]!, p.mat[i]!, 0], i * 8);
    const buffer = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    meshes.set(name, { buffer, count: n }); triangles += n / 3;
  }
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, caps);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const wearMap = new Image(); wearMap.src = 'art/wear-chair.png'; await wearMap.decode();
  const rects = await (await fetch('art/wear-chair.json')).json() as Record<string, number[]>;
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wearMap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(U('uWearMap'), 1); gl.uniform1i(U('uCaps'), 0);
  const under = new Float32Array(40); art.under.forEach(([to, ready], i) => { under[i * 2] = to; under[i * 2 + 1] = ready; });
  gl.uniform2fv(U('uUnder[0]'), under);
  const wearAt = document.querySelector<HTMLInputElement>('#wear')!; wearAt.value = q.get('wear') ?? '1';
  const setWear = () => gl.uniform1f(U('uWear'), Number(wearAt.value)); wearAt.addEventListener('input', setWear); setWear();
  gl.uniform1f(U('uCount'), art.materials.length);
  gl.uniform2f(U('uSize'), W, H);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const [aPos, aNor, aMat, aEdge] = ['aPos', 'aNor', 'aMat', 'aEdge'].map((n) => gl.getAttribLocation(prog, n)) as [number, number, number, number];
  for (const a of [aPos, aNor, aMat, aEdge]) gl.enableVertexAttribArray(a);

  const world = createWorld(W - 2 * INSET, H - INSET, H - INSET);
  gl.uniform4f(U('uView'), K, PERSPECTIVE, INSET, world.floorY);
  const drawn = new Map<number, Drawn>();
  const today = document.getElementById('today')!;
  for (const s of document.querySelectorAll<HTMLElement>('.stage')) { s.style.width = `${W}px`; s.style.height = `${H}px`; }
  const rand = rng(Number(q.get('seed') ?? 7));

  function add(thing: Thing): void {
    const id = addThrow(world, throwOf(rand, { left: 30, top: 20, width: W - 2 * INSET - 60, height: H - 180 }, thing));
    const list = piecesFor(thing, 1, true);
    const group = document.createElement('div'); group.className = 'group';
    const nodes = list.map((p) => {
      const node = document.createElement('div'); node.className = 'piece'; node.dataset.kind = p.kind;
      Object.assign(node.style, { width: `${p.width}px`, height: `${p.height}px`, left: `${p.left}px`, top: `${p.top}px` });
      if (p.clip) node.style.clipPath = p.clip;
      return group.appendChild(node);
    });
    today.querySelector('.layer')!.appendChild(group);
    drawn.set(id, { thing, group, nodes, list, fold: -1 });
  }

  function paint(): void {
    const views = bodies(world);
    /* today: the flat pieces */
    for (const v of views) {
      const d = drawn.get(v.id); if (!d) continue;
      const m = rotation(v.quaternion);
      if (Math.abs(v.fold - d.fold) > 0.002) { if (SHAPES[d.thing].hinge) d.list = piecesFor(d.thing, v.fold, true); d.fold = v.fold; }
      d.group.style.transform = transformOf({ x: v.position.x + INSET, y: v.position.y, z: v.position.z }, v.scale, m);
      d.group.style.zIndex = String(depthOf(v.position.z));
      d.list.forEach((p, i) => {
        const node = d.nodes[i]!; node.style.transform = `matrix3d(${p.matrix.map((n) => +n.toFixed(5)).join(', ')})`;
        const shade = shadeOf(turned(m, p.normal), p.color); if (p.kind === 'frame') node.style.borderColor = shade; else node.style.background = shade;
      });
    }
    /* solid: shadows first, each pass covering a pixel once (every fragment of a pass has one depth, so the second to arrive fails the test), then the bodies */
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const each = (shadow: readonly [number, number, number, number]): void => {
      gl.uniform4f(U('uShadow'), ...shadow);
      for (const v of views) {
        const d = drawn.get(v.id); if (!d) continue;
        if (shadow[0] && v.phase === 'flying') continue;
        gl.uniformMatrix4fv(U('uRot'), false, rotation(v.quaternion));
        gl.uniform1f(U('uScale'), v.scale); gl.uniform3f(U('uBody'), v.position.x, v.position.y, v.position.z);
        for (const [mesh, piece] of RIG[d.thing]) {
          const m = meshes.get(mesh)!;
          gl.uniformMatrix4fv(U('uPart'), false, piece ? d.list.find((p) => p.name === piece)!.matrix : IDENTITY);
          const r = rects[mesh]; gl.uniform4f(U('uMap'), r?.[0] ?? 0, r?.[1] ?? 0, r?.[2] ?? 0, r?.[3] ?? 0); gl.uniform2f(U('uMapBox'), r?.[4] ?? 1, r?.[5] ?? 1);
          gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer);
          gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(aNor, 3, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(aMat, 1, gl.FLOAT, false, 32, 24); gl.vertexAttribPointer(aEdge, 1, gl.FLOAT, false, 32, 28);
          gl.drawArrays(gl.TRIANGLES, 0, m.count);
        }
      }
    };
    if (SHADOW) {
      const JITTER = [[0, 0], [1.6, 0.6], [-1.6, -0.6], [0.7, -1.8], [-0.7, 1.8], [2.6, -1.2], [-2.6, 1.2], [0, 2.8]] as const;
      gl.uniform1f(U('uInk'), 0.4 / JITTER.length);
      JITTER.forEach(([x, z], j) => each([1, x, z * 3, 0.9 - j * 0.01]));
      gl.clear(gl.DEPTH_BUFFER_BIT);
    }
    each([0, 0, 0, 0]);
    ctx.clearRect(0, 0, shown.width, shown.height); ctx.drawImage(glCanvas, 0, 0);
  }

  let last = 0, clock = 0, frames = 0, spent = 0;
  const until = q.has('t') ? Number(q.get('t')) / 1000 : Infinity;
  const note = document.getElementById('note')!;
  function tick(t: number): void {
    const dt = last ? Math.min(0.05, (t - last) / 1000) : STEP; last = t;
    for (let left = dt; left > 0 && clock < until; left -= STEP, clock += STEP) step(world, STEP);
    const t0 = performance.now(); paint(); spent += performance.now() - t0;
    if (++frames % 30 === 0) { note.textContent = `${Math.round(triangles)} triangles in all the meshes; the solid side's frame costs ${(spent / 30).toFixed(2)} ms on the page's thread`; spent = 0; }
    requestAnimationFrame(tick);
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-throw]')) b.addEventListener('click', () => add(b.dataset.throw as Thing));
  document.getElementById('clear')!.addEventListener('click', () => location.assign(location.pathname));
  /* `?throw=chair,can&t=5000`: throw these 0.35 s apart, run the world to t ms at once and hold it there (for a photograph). */
  const first = (q.get('throw') ?? 'chair').split(',').filter(Boolean) as Thing[];
  if (q.has('t')) {
    first.forEach((thing, i) => { while (clock < i * 0.35) { step(world, STEP); clock += STEP; } add(thing); });
    while (clock < until) { step(world, STEP); clock += STEP; }
  } else first.forEach((thing, i) => setTimeout(() => add(thing), i * 450));
  void cornersOf; void project;
  requestAnimationFrame(tick);
}
void main();
