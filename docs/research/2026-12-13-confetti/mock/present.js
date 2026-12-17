"use strict";
(() => {
  // docs/research/2026-12-13-confetti/mock/confetti2.ts
  var NODES = 30;
  function rng(seed) {
    let a = seed | 0;
    return () => {
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  var LIGHT = (() => {
    const v = [-0.45, -0.6, 0.66];
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  })();
  function makeThrow(seed, box2, colors, count = 170, onlyStreamers = false, from = null) {
    const R = rng(seed);
    const H = Math.min(box2.h, 900);
    const G = 900, ps = [], ropes = [];
    for (let i = 0; i < count; i++) {
      const roll = onlyStreamers ? i < 8 ? 0 : 2 : R();
      if (roll > 1) continue;
      const kind = roll < 0.035 ? "streamer" : roll < 0.26 ? "disc" : "slip";
      const foil = kind !== "streamer" && R() < 0.3;
      const pal = foil ? colors.foil : colors.paper;
      const side = R() < 0.5 ? -1 : 1;
      const fromCorner = R() < 0.8;
      let x = fromCorner ? (side < 0 ? 0.04 : 0.96) * box2.w : box2.w * (0.15 + R() * 0.7);
      let ang = fromCorner ? -Math.PI / 2 + side * -(0.12 + R() * 0.75) : -Math.PI / 2 + (R() - 0.5) * 0.9;
      let y0 = box2.h;
      if (from) {
        x = from.x + (R() - 0.5) * 30;
        y0 = from.y;
        ang = -Math.PI / 2 + (R() - 0.5) * 1.7;
      }
      const speed = (from ? Math.max(120, from.y) * 1.25 : H) * (1.5 + R() * 3.4) * (kind === "streamer" ? 0.75 : 1);
      if (kind === "streamer") {
        const v = (from ? Math.max(120, from.y) : H) * (2.1 + R() * 1.5), a = from ? ang : -Math.PI / 2 + (x < box2.w / 2 ? 1 : -1) * (0.2 + R() * 0.55);
        ropes.push({
          x: Array(NODES).fill(x),
          y: Array(NODES).fill(y0 - 4),
          vx: Array(NODES).fill(Math.cos(a) * v),
          vy: Array(NODES).fill(Math.sin(a) * v),
          out: 1,
          seg: (110 + R() * 110) / NODES,
          gone: 0,
          face: hex(colors.paper[Math.floor(R() * colors.paper.length)]),
          born: R() * 0.14,
          rest: -1,
          phase: R() * 6.28,
          age: 0
        });
        continue;
      }
      const big = R();
      ps.push({
        kind,
        x,
        y: y0,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        w: kind === "disc" ? 6 + big * 4 : kind === "streamer" ? 4 : 4 + big * 5,
        h: kind === "disc" ? 6 + big * 4 : kind === "streamer" ? 4 : 9 + R() * 9,
        spin: R() * 6.28,
        vspin: (R() - 0.5) * 5,
        tilt: R() * 6.28,
        vtilt: (6 + R() * 12) * (R() < 0.5 ? -1 : 1),
        face: hex(pal[Math.floor(R() * pal.length)]),
        foil,
        born: R() * 0.14,
        rest: -1
      });
    }
    let clock = 0;
    const floor = box2.h - 2;
    function rope(r, dt) {
      if (clock < r.born) return;
      if (r.rest >= 0) {
        r.rest += dt;
        return;
      }
      r.age += dt;
      const px = r.x.slice(), py = r.y.slice();
      const left = 1 - r.out / NODES;
      for (let i = 0; i < r.out; i++) {
        const roll = i === 0 && r.out < NODES;
        const drag = roll ? 1 + 0.5 * (1 - left) : 3.2, g2 = roll ? 480 : 300;
        const down = r.y[i] >= floor;
        r.vx[i] = r.vx[i] + (-r.vx[i] * (down ? 9 : drag) + (roll || down ? 0 : Math.sin(r.phase + i * 0.5 + r.age * 3.1) * 70)) * dt;
        r.vy[i] = r.vy[i] + (g2 - r.vy[i] * drag) * dt;
        r.x[i] = r.x[i] + r.vx[i] * dt;
        r.y[i] = r.y[i] + r.vy[i] * dt;
      }
      while (r.out < NODES) {
        const last2 = r.out - 1 === 0 ? -1 : r.out - 1;
        const far = last2 < 0 ? r.age * 400 : Math.hypot(r.x[0] - r.x[last2], r.y[0] - r.y[last2]);
        if (far < r.seg && r.y[0] < floor && r.age < 2.5) break;
        const i = r.out;
        r.x[i] = r.x[0];
        r.y[i] = r.y[0];
        r.vx[i] = r.vx[0] * 0.25;
        r.vy[i] = r.vy[0] * 0.25;
        px[i] = r.x[i];
        py[i] = r.y[i];
        r.out += 1;
      }
      const order = [0];
      for (let i = r.out - 1; i >= 1; i--) order.push(i);
      for (let pass = 0; pass < 4; pass++) for (let k = 1; k < order.length; k++) {
        const a = order[k - 1], b = order[k], dx = r.x[b] - r.x[a], dy = r.y[b] - r.y[a], d = Math.hypot(dx, dy);
        if (d <= r.seg || d === 0) continue;
        const wa = a === 0 && r.out < NODES ? 0.12 : 0.5, pull = (d - r.seg) / d;
        r.x[a] = r.x[a] + dx * pull * wa;
        r.y[a] = r.y[a] + dy * pull * wa;
        r.x[b] = r.x[b] - dx * pull * (1 - wa);
        r.y[b] = r.y[b] - dy * pull * (1 - wa);
      }
      let lying = r.out === NODES;
      for (let i = 0; i < r.out; i++) {
        if (r.y[i] > floor) r.y[i] = floor;
        r.vx[i] = (r.x[i] - px[i]) / dt;
        r.vy[i] = (r.y[i] - py[i]) / dt;
        if (r.y[i] < floor - 1.5) lying = false;
      }
      if (lying || r.age > 9) r.rest = 0;
    }
    function step(dt) {
      clock += dt;
      for (const r of ropes) rope(r, dt);
      for (const p of ps) {
        if (clock < p.born || p.rest >= 0) {
          if (p.rest >= 0) p.rest += dt;
          continue;
        }
        const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
        const speed = Math.hypot(p.vx, p.vy);
        const drag = p.kind === "streamer" ? 1.5 : 1.7 + 1.5 * Math.abs(c);
        p.vx += (-p.vx * drag + (p.kind === "streamer" ? 0 : Math.sin(2 * p.tilt) * Math.cos(p.spin) * 330 * Math.min(1, Math.max(0, p.vy) / 120 + 0.15))) * dt;
        p.vy += (G * (p.kind === "streamer" ? 0.5 : 0.36) - p.vy * drag) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.tilt += p.vtilt * dt * (0.55 + Math.min(1, speed / 240));
        p.spin += p.vspin * dt + s * c * dt * 1.5;
        if (p.y >= box2.h - 2 && p.vy > 0) {
          p.y = box2.h - 2 - (p.kind === "streamer" ? 0 : p.x * 7 % 3);
          p.rest = 0;
          p.tilt = Math.PI / 2 - 0.22 + p.x * 13 % 10 / 30;
        }
      }
    }
    const shade = (p) => {
      const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
      const n = [-s * Math.sin(p.spin), s * Math.cos(p.spin), c];
      const front = c >= 0, d = Math.abs(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      let [r, g2, b] = p.face;
      if (p.foil) {
        const k = 0.62 + 0.38 * d, flash = Math.pow(d, 18);
        r = r * k + (255 - r * k) * flash;
        g2 = g2 * k + (255 - g2 * k) * flash;
        b = b * k + (255 - b * k) * flash;
        if (!front) {
          r = r * 0.6 + 150 * 0.4;
          g2 = g2 * 0.6 + 155 * 0.4;
          b = b * 0.6 + 165 * 0.4;
        }
      } else {
        if (!front) {
          r += (255 - r) * 0.38;
          g2 += (255 - g2) * 0.38;
          b += (255 - b) * 0.38;
        }
        const k = 0.8 + 0.2 * d;
        r *= k;
        g2 *= k;
        b *= k;
        const lift = Math.pow(d, 6) * 0.22;
        r += (255 - r) * lift;
        g2 += (255 - g2) * lift;
        b += (255 - b) * lift;
      }
      return { rgb: [r, g2, b], flat: Math.max(0.07, Math.abs(c)) };
    };
    function draw(g2, ox, oy) {
      let live = false;
      g2.lineCap = "butt";
      g2.lineJoin = "round";
      for (const r of ropes) {
        if (clock < r.born) {
          live = true;
          continue;
        }
        const gone2 = r.rest < 0 ? 1 : 1 - Math.max(0, r.rest - 1.6) / 0.5;
        if (gone2 <= 0) continue;
        live = true;
        g2.globalAlpha = gone2;
        const order = [0];
        for (let i = r.out - 1; i >= 1; i--) order.push(i);
        for (let k = 1; k < order.length; k++) {
          const a = order[k - 1], b = order[k], tw = Math.sin(order[k] * 0.62 + r.phase), k2 = 0.72 + 0.28 * Math.abs(tw), back = tw < 0 ? 0.38 : 0;
          const c = r.face.map((v) => (v + (255 - v) * back) * k2);
          g2.strokeStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
          g2.lineWidth = 1.3 + 3.4 * Math.abs(tw);
          g2.beginPath();
          g2.moveTo(ox + r.x[a], oy + r.y[a]);
          g2.lineTo(ox + r.x[b], oy + r.y[b]);
          g2.stroke();
        }
        if (r.out < NODES) {
          const c = r.face;
          g2.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
          g2.beginPath();
          g2.arc(ox + r.x[0], oy + r.y[0], 1.5 + 3 * (1 - r.out / NODES), 0, 6.2832);
          g2.fill();
        }
      }
      for (const p of ps) {
        if (clock < p.born) {
          live = true;
          continue;
        }
        const gone2 = p.rest < 0 ? 1 : 1 - Math.max(0, p.rest - 1.6) / 0.5;
        if (gone2 <= 0) continue;
        live = true;
        g2.globalAlpha = gone2;
        const { rgb, flat } = shade(p);
        g2.save();
        g2.translate(ox + p.x, oy + p.y);
        g2.rotate(p.spin);
        g2.scale(1, flat);
        g2.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`;
        if (p.kind === "disc") {
          g2.beginPath();
          g2.arc(0, 0, p.w / 2, 0, 6.2832);
          g2.fill();
        } else g2.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g2.restore();
      }
      g2.globalAlpha = 1;
      return live;
    }
    return { step, draw };
  }

  // docs/research/2026-12-13-confetti/mock/present.ts
  var q = new URLSearchParams(location.search || window.MOCK_QUERY || "");
  var $ = (id) => document.getElementById(id);
  var sprite = $("sprite");
  var box = $("box");
  var draft = $("draft");
  var note = $("note");
  var me = $("me");
  var canvas = $("paper");
  var g = canvas.getContext("2d");
  var MOUTH = { x: 160.3 / 320, y: 212 / 400 };
  var run = null;
  var busy = false;
  var gone = false;
  var tip = null;
  var tipTimer = 0;
  var frame = (n) => {
    sprite.style.backgroundPosition = `${n / 11 * 100}% 0`;
  };
  var wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function shake(ms) {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      frame(1 + Math.floor((performance.now() - t0) * 24 / 1e3) % 6);
      await wait(16);
    }
    frame(0);
  }
  function say(words) {
    tip?.remove();
    clearTimeout(tipTimer);
    const r = box.getBoundingClientRect(), p = draft.getBoundingClientRect();
    tip = document.createElement("div");
    tip.className = "tip";
    tip.textContent = words;
    tip.style.left = `${r.left - p.left + r.width / 2}px`;
    tip.style.top = `${r.top - p.top + 14}px`;
    draft.appendChild(tip);
    tipTimer = window.setTimeout(() => {
      tip?.remove();
      tip = null;
    }, 3e3);
  }
  function roles() {
    $("oldline").textContent = me.checked ? "A present for you" : "A present for Marigold";
    $("oldctl").innerHTML = me.checked ? '<span style="font-size:13px">Once you open it, everyone can see what was inside.</span><br><button>Open</button>' : "";
    note.textContent = gone ? "" : me.checked ? "Once you open it, everyone can see what was inside." : "";
  }
  async function press() {
    if (busy || gone) return;
    busy = true;
    if (!me.checked) {
      say("Only Marigold can open this.");
      await shake(450);
      busy = false;
      return;
    }
    await shake(700);
    await wait(220);
    for (let i = 0; i < 5; i++) {
      frame(7 + i);
      if (i === 1) burst();
      await wait(100);
    }
    await wait(1500);
    sprite.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(6px) scale(0.94)" }], { duration: 450, fill: "forwards" });
    await wait(450);
    gone = true;
    note.textContent = "";
    note.className = "said";
    note.textContent = "You got Feelin' Fab. It's in your hand.";
    busy = false;
  }
  function burst() {
    const d = draft.getBoundingClientRect(), s = sprite.getBoundingClientRect();
    run = makeThrow(
      77 + Math.floor(performance.now()),
      { w: d.width, h: d.height },
      { paper: ["#6a2fd0", "#6a2fd0", "#e2ba00", "#ffffff", "#f4e9c8"], foil: ["#e2ba00", "#f3d24a", "#d9dde6"] },
      170,
      false,
      { x: s.left - d.left + s.width * MOUTH.x, y: s.top - d.top + s.height * MOUTH.y }
    );
  }
  function reset() {
    gone = false;
    busy = false;
    run = null;
    note.className = "note";
    sprite.getAnimations().forEach((a) => a.cancel());
    frame(0);
    roles();
  }
  box.addEventListener("click", () => void press());
  me.addEventListener("change", roles);
  $("again").addEventListener("click", reset);
  var last = 0;
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1e3);
    last = now;
    const dpr = devicePixelRatio || 1;
    if (canvas.width !== innerWidth * dpr || canvas.height !== innerHeight * dpr) {
      canvas.width = innerWidth * dpr;
      canvas.height = innerHeight * dpr;
      canvas.style.width = `${innerWidth}px`;
      canvas.style.height = `${innerHeight}px`;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    if (run) {
      run.step(dt);
      const d = draft.getBoundingClientRect();
      if (!run.draw(g, d.left, d.top)) run = null;
    }
    requestAnimationFrame(tick);
  }
  frame(0);
  roles();
  if (q.get("me") === "1") {
    me.checked = true;
    roles();
  }
  requestAnimationFrame((t) => {
    last = t;
    tick(t);
  });
})();
