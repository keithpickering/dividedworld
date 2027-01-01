/*
 * Record, written 2026-12-31. The goop on a post: one field of how deep it lies, in the post's own space, so every platform that wears a piece of the post wears that piece's goop, and washing
 * one place washes it wherever it shows. The drawing, the slip and the wash all read this one field.
 */
import * as T from 'three';
export const LINE = 0.42;
export function goop(w, h, words, rnd) {
  const k = Math.min(1, 560 / w), cw = Math.round(w * k), ch = Math.round(h * k), f = new Float32Array(cw * ch);
  const blob = (x, y, r) => { x *= k; y *= k; r *= k; for (let j = Math.max(0, Math.floor(y - r * 2.2)); j < Math.min(ch, y + r * 2.2); j++) for (let i = Math.max(0, Math.floor(x - r * 2.2)); i < Math.min(cw, x + r * 2.2); i++) f[j * cw + i] += Math.exp((-1.1 * ((i - x) ** 2 + (j - y) ** 2)) / (r * r)); };
  /* Spills first: each a few deep places run together, wide enough to fill most of a platform. Then the spatter they threw. */
  const n = Math.max(1, Math.round((words.w * words.h) / 27000));
  for (let i = 0; i < n; i++) {
    const x = words.x + ((i + 0.25 + rnd() * 0.5) / n) * words.w, y = words.y + (((i * 0.618 + rnd() * 0.3) % 1) * 0.7 + 0.15) * words.h, size = i % 3 === 2 ? 0.6 : 1, lie = rnd() * 6.283;
    for (let j = 0; j < 6; j++) { const a = lie + (j % 2 ? Math.PI : 0) + (rnd() - 0.5) * 1.5, d = j ? (18 + rnd() * 40) * size : 0; blob(x + Math.cos(a) * d * 1.35, y + Math.sin(a) * d * 0.8, (25 + rnd() * 15) * size); }
    for (let j = 0; j < 7; j++) { const a = rnd() * 6.283, d = (62 + rnd() * 55) * size; blob(x + Math.cos(a) * d * 1.3, y + Math.sin(a) * d, 4 + rnd() * rnd() * 14); }
  }
  const bytes = new Uint8Array(cw * ch); for (let i = 0; i < f.length; i++) bytes[i] = 255 * Math.min(1, f[i] < 0.8 ? f[i] * 0.78 : 0.624 + (1 - Math.exp(-(f[i] - 0.8) * 0.9)) * 0.37);
  const map = new T.DataTexture(bytes, cw, ch, T.RedFormat, T.UnsignedByteType); map.wrapS = T.RepeatWrapping; map.minFilter = map.magFilter = T.LinearFilter; map.unpackAlignment = 1; map.needsUpdate = true;
  let all = 0; for (const b of bytes) if (b > LINE * 255) all++;
  const at = (x, y) => { const i = Math.floor((((x * k) % cw) + cw) % cw), j = Math.floor(y * k); return j < 0 || j >= ch ? 0 : bytes[j * cw + i] / 255; };
  return {
    map, w, h, at,
    wet: (x, y) => at(x, y) > LINE,
    /** Washes a round place; answers whether there was goop in it. */
    wash(x, y, r) {
      let did = false; x = ((x % w) + w) % w * k; y *= k; r *= k;
      for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(ch, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(cw, x + r); i++) { const d = Math.hypot(i - x, j - y) / r, o = j * cw + i; if (d >= 1 || !bytes[o]) continue; const keep = d < 0.55 ? 0.55 : 0.55 + 0.45 * ((d - 0.55) / 0.45); if (bytes[o] > LINE * 255) did = true; bytes[o] = bytes[o] < 24 ? 0 : bytes[o] * keep; }
      if (did) map.needsUpdate = true; return did;
    },
    /**
     * A foot sliding from one place to another: it ploughs the goop it is in, throws some up at its sides, and carries some on, so the slide draws itself in streaks that thin out on the clean words past the spill. What is carried came from
     * somewhere: nothing is added. `foot` is { load } and is the foot's own. It marks only what is behind the foot, so what is ahead is still what was there.
     */
    smear(x0, y0, x1, y1, r, foot) {
      x0 *= k; y0 *= k; x1 *= k; y1 *= k; r *= k; const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy); if (len < 0.5 || len > 60) return false;
      const ux = dx / len, uy = dy / len, full = r * r * 0.5; let did = false;
      for (let s = 0; s < len; s++) {
        const cx = x0 + ux * s, cy = y0 + uy * s, load = Math.min(1, foot.load / full);
        for (let j = Math.max(0, Math.floor(cy - r * 1.5)); j < Math.min(ch, cy + r * 1.5); j++) for (let i = Math.floor(cx - r * 1.5); i < cx + r * 1.5; i++) {
          const on = (i - cx) * ux + (j - cy) * uy, off = (i - cx) * -uy + (j - cy) * ux, far = Math.abs(off) / r; const behind = 1 - Math.abs(on + r * 0.55) / (r * 0.4); if (behind <= 0 || far > 1.35) continue;
          const o = j * cw + (((i % cw) + cw) % cw), was = bytes[o] / 255; let to;
          if (far < 0.85) { const streak = 0.5 + 0.5 * Math.cos((off / r) * 6.4 + 0.5), want = (0.34 + streak * 0.42) * (0.72 + load * 0.4); to = want < was ? was + (want - was) * 0.2 * behind : load < 0.05 ? was : was + (want - was) * 0.3 * behind; }
          else to = was + 0.05 * load * behind * Math.max(0, 1 - Math.abs(far - 1.08) / 0.28);
          to = Math.max(0, Math.min(1, to)); foot.load += was - to; bytes[o] = to * 255; did = true;
        }
        foot.load = Math.max(0, foot.load * (1 - 0.16 / r));
      }
      if (did) map.needsUpdate = true; return did;
    },
    /** Something landing in it: a dent, and what was there in lumps round it. */
    splat(x, y, r) {
      x = ((x % w) + w) % w * k; y *= k; r *= k; let out = 0; const near = [];
      for (let j = Math.max(0, Math.floor(y - r * 1.6)); j < Math.min(ch, y + r * 1.6); j++) for (let i = Math.max(0, Math.floor(x - r * 1.6)); i < Math.min(cw, x + r * 1.6); i++) { const a = Math.atan2(j - y, i - x), d = Math.hypot(i - x, j - y) / r, o = j * cw + i; if (d < 0.8) { const to = bytes[o] * (0.35 + 0.65 * (d / 0.8) ** 3); out += bytes[o] - to; bytes[o] = to; } else { const most = 1.2 + 0.28 * Math.sin(a * 5 + 1) * Math.sin(a * 3); if (d < most) near.push([o, (1 - Math.abs(d - (0.8 + most) / 2) / ((most - 0.8) / 2)) * (0.6 + 0.4 * Math.sin(a * 7))]); } }
      let all_ = 0; for (const [, v] of near) all_ += v; if (out < 200 || !all_) return false; for (const [o, v] of near) bytes[o] = Math.min(255, bytes[o] + (out * v) / all_); map.needsUpdate = true; return true;
    },
    left() { let n = 0; for (const b of bytes) if (b > LINE * 255) n++; return all ? n / all : 0; },
    /** What is left of it, for the post as the reader finds it. */
    picture() { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const x = c.getContext('2d'), d = x.createImageData(cw, ch); for (let i = 0; i < bytes.length; i++) { const v = bytes[i] / 255, up = i >= cw * 2 ? bytes[i - cw * 2] / 255 : v, lit = Math.max(0, Math.min(1, (v - up) * 7)); d.data[i * 4] = 28 + lit * 190; d.data[i * 4 + 1] = 18 + lit * 200; d.data[i * 4 + 2] = 46 + lit * 200; d.data[i * 4 + 3] = Math.max(0, Math.min(1, (v - LINE + 0.05) * 12)) * 255; } x.putImageData(d, 0, 0); return c; },
  };
}
/** A sheet of goop over one face of a platform: domed where it is deep, with a wet shine and the sky in it. `reg` is the piece of the post under it, as shares of the post. */
export function sheet(goo, wide, tall, sky, front) {
  const g = new T.PlaneGeometry(wide, tall, Math.round(wide * 12), Math.max(4, Math.round(tall * 12))); if (!front) g.rotateX(-Math.PI / 2);
  const m = new T.ShaderMaterial({
    transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { map: { value: goo.map }, reg: { value: new T.Vector4() }, px: { value: new T.Vector2(1.5 / goo.map.image.width, 1.5 / goo.map.image.height) }, sky: { value: new T.Color(sky) }, down: { value: front ? new T.Vector3(0, -1, 0) : new T.Vector3(0, 0, 1) }, time: { value: 0 } },
    vertexShader: `uniform sampler2D map; uniform vec4 reg; varying vec2 p; varying vec3 at;
      void main(){ p = reg.xy + vec2(uv.x, 1. - uv.y) * reg.zw; float h = texture2D(map, p).r; vec3 q = position + normal * (smoothstep(.3, .95, h) * .15 + .012); vec4 v = modelViewMatrix * vec4(q, 1.); at = v.xyz; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform sampler2D map; uniform vec2 px; uniform vec3 sky, down; uniform float time; uniform mat3 normalMatrix; varying vec2 p; varying vec3 at;
      float H(vec2 q){ return smoothstep(.3, .95, texture2D(map, q).r); }
      void main(){ float v = texture2D(map, p).r; if (v < ${LINE}) discard;
                float dx = H(p + vec2(px.x, 0.)) - H(p - vec2(px.x, 0.)), dy = H(p + vec2(0., px.y)) - H(p - vec2(0., px.y));
        /* A wide spill is flat in the middle, so slow waves cross it for the light to catch. */
        vec2 g = p / px; float rx = (sin(g.x * .10 + g.y * .05 + time * 1.1) + sin(g.y * .13 - g.x * .04 - time * .8)) * .055, ry = (sin(g.y * .11 - g.x * .06 + time * .9) + cos(g.x * .12 + g.y * .03 + time * .7)) * .055;
        vec3 up = abs(down.z) > .5 ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
        vec3 n = normalize(normalMatrix * (up * .32 + vec3(1., 0., 0.) * (-dx + rx) + down * (-dy + ry)));
        vec3 e = normalize(-at), l = normalize(vec3(-.35, .8, .5)), l2 = normalize(vec3(.7, .5, .3));
        float s = pow(max(dot(n, normalize(l + e)), 0.), 90.) * 1.3 + pow(max(dot(n, normalize(l2 + e)), 0.), 40.) * .35, f = pow(1. - max(dot(n, e), 0.), 3.);
        vec3 oil = .5 + .5 * cos(6.283 * (vec3(0., .33, .67) + f * 1.3 + v * .8));
        vec3 c = vec3(.055, .03, .11) * (.6 + max(dot(n, l), 0.)) + sky * f * .55 + oil * .09 * (f + .25) + s;
        gl_FragColor = vec4(c, smoothstep(${LINE}, ${LINE + 0.05}, v));
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(g, m);
}
