/**
 * A stand-in WebGL context for the tests of the haze loop's draw and its canvas (the haze in motion plan, Tasks 5, 7 and 8), which run where there is no GPU and no
 * WebGL (jsdom, node). It keeps what the code under test asks of a context that a test can say something about: how many programs, buffers, textures and
 * framebuffers were made, how many draws and uploads, and whether the context is lost. Like a real one, a lost context is the same object when it is asked for
 * again, makes nothing (`createShader` and the rest answer null), and is made usable by `restoreContext`. What the shader draws is e2e/haze-motion.spec.ts's.
 */
export interface FakeCounts {
  draws: number; framebuffers: number; programs: number; textures: number; texImage2D: number; texSubImage2D: number; uniform1f: number;
}

export interface FakeGl {
  readonly gl: WebGLRenderingContext;
  readonly counts: FakeCounts;
  lost: boolean;
  /** Every `uniform1f` the code made, as its location's name and value. */
  readonly uniforms1f: { name: string; value: number }[];
  /** Loses the context, as `WEBGL_lose_context.loseContext` does: the event is told to the canvas. */
  lose(): void;
  restore(): void;
}

/** A context for `target` (a canvas or anything with listeners), which tells it the loss and the restore. */
export function makeFakeGl(target: { dispatchEvent(e: Event): boolean }, size: () => { width: number; height: number } = () => ({ width: 100, height: 100 })): FakeGl {
  const counts: FakeCounts = { draws: 0, framebuffers: 0, programs: 0, textures: 0, texImage2D: 0, texSubImage2D: 0, uniform1f: 0 };
  const uniforms1f: { name: string; value: number }[] = [];
  const state = { lost: false };
  const consts = new Map<string, number>();
  const constant = (name: string) => { if (!consts.has(name)) consts.set(name, 0x1000 + consts.size); return consts.get(name)!; };
  const made = (kind: string) => (state.lost ? null : { kind });
  const fake: FakeGl = {
    gl: null as unknown as WebGLRenderingContext,
    counts,
    get lost() { return state.lost; },
    set lost(v: boolean) { state.lost = v; },
    uniforms1f,
    lose() {
      if (state.lost) return;
      state.lost = true;
      target.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    },
    restore() {
      if (!state.lost) return;
      state.lost = false;
      target.dispatchEvent(new Event('webglcontextrestored'));
    },
  };
  const methods: Record<string, (...a: unknown[]) => unknown> = {
    isContextLost: () => state.lost,
    createShader: () => made('shader'),
    createProgram: () => { if (!state.lost) counts.programs++; return made('program'); },
    createBuffer: () => made('buffer'),
    createTexture: () => { if (!state.lost) counts.textures++; return made('texture'); },
    createFramebuffer: () => { if (!state.lost) counts.framebuffers++; return made('framebuffer'); },
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getUniformLocation: (_p, name) => ({ name }),
    getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext: () => fake.lose(), restoreContext: () => fake.restore() } : null),
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    drawArrays: () => { if (!state.lost) counts.draws++; },
    texImage2D: () => { if (!state.lost) counts.texImage2D++; },
    texSubImage2D: () => { if (!state.lost) counts.texSubImage2D++; },
    uniform1f: (loc, value) => { counts.uniform1f++; uniforms1f.push({ name: (loc as { name: string }).name, value: value as number }); },
  };
  const dims = size;
  (fake as { gl: WebGLRenderingContext }).gl = new Proxy({}, {
    get(_t, prop: string) {
      if (prop === 'drawingBufferWidth') return dims().width;
      if (prop === 'drawingBufferHeight') return dims().height;
      if (prop in methods) return methods[prop];
      if (/^[A-Z0-9_]+$/.test(prop)) return constant(prop);
      return () => undefined;
    },
  }) as WebGLRenderingContext;
  return fake;
}

/** A canvas-shaped object whose one context is a fake one, for the tests with no DOM. Its events are told to the listeners registered on it. */
export function fakeCanvas(): { canvas: HTMLCanvasElement; fake: FakeGl } {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const target = {
    dispatchEvent(e: Event) { for (const l of [...(listeners.get(e.type) ?? [])]) l(e); return !e.defaultPrevented; },
    addEventListener(type: string, l: (e: Event) => void) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(l); },
    removeEventListener(type: string, l: (e: Event) => void) { listeners.get(type)?.delete(l); },
    width: 100,
    height: 100,
    getContext: (): unknown => fake.gl,
  };
  const fake = makeFakeGl(target, () => ({ width: target.width, height: target.height }));
  return { canvas: target as unknown as HTMLCanvasElement, fake };
}
