"use strict";
(() => {
  // engine/rules/types.ts
  var isPost = (kind) => kind === "post" || kind === "spin";

  // engine/bbcode/video.ts
  var MAX_START = 24 * 60 * 60 * 7;

  // engine/rules/name-limit.ts
  var NAME_MAX_LENGTH = 40;

  // engine/bbcode/parse.ts
  var MAX_URL_LENGTH = 2048;
  var MAX_TAG = MAX_URL_LENGTH + 16;
  var MENTION_REST = `\\[([^\\]\\n\\r]{1,${NAME_MAX_LENGTH}})\\]\\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\\)`;
  var MENTION_AT = new RegExp(MENTION_REST, "uy");
  var MENTION_SCAN = new RegExp(`(?<![A-Za-z0-9])@${MENTION_REST}`, "gu");
  var BBCODE_TAGS = ["b", "i", "u", "s", "color", "size", "url", "img", "code", "quote", "list", "spoiler", "ispoiler", "video", "youtube", "center", "left", "right", "hr", "sub", "sup", "font", "marquee", "glow", "shadow", "rainbow", "highlight", "noparse"];
  var OPENERS = new Set(BBCODE_TAGS);

  // engine/rules/surface.ts
  var GRID = 100;
  var BYTES = GRID * GRID / 8;
  var POP = Uint8Array.from({ length: 256 }, (_, n) => {
    let c = 0;
    for (let v = n; v; v >>= 1) c += v & 1;
    return c;
  });

  // engine/rules/cards.ts
  var REACHES = Object.freeze(["post", "character", "thread", "board"]);
  var BEYOND_POST = Object.freeze(["character", "thread", "board"]);
  var GIMMICK_KINDS = Object.freeze(["ward", "earn", "price", "ride", "noQuote", "cushion", "pierce"]);
  var DISCIPLINE_KINDS = Object.freeze(["relief", "unban", "fall", "watch"]);
  var instant = (rules) => rules.discipline?.kind === "relief" || rules.discipline?.kind === "unban" || rules.cuts !== void 0;
  var RARITIES = Object.freeze(["common", "uncommon", "rare", "legendary"]);
  var PLAYS = Object.freeze(["cast", "use", "set", "keep"]);
  var TRIGGERS = Object.freeze(["cast", "visit"]);
  var isLive = (effect, now = /* @__PURE__ */ new Date()) => {
    if (effect.ends === void 0) return true;
    const ends = Date.parse(effect.ends);
    return Number.isNaN(ends) || ends > now.getTime();
  };
  var ok = (value) => ({ ok: true, value });
  var refuse = (why) => ({ ok: false, why });
  var reachesOf = (rules) => rules.reaches ?? ["post"];
  var refusalTime = (iso) => {
    const at = Date.parse(iso);
    return Number.isNaN(at) ? "it ends" : `${new Date(at).toISOString().slice(0, 16).replace("T", " ")} UTC`;
  };
  var ARTICLE = { post: "a post", character: "a character", thread: "a thread", board: "a board" };
  var listed = (reaches) => {
    const said = reaches.map((r) => ARTICLE[r] ?? String(r));
    return said.length < 2 ? said.join("") : `${said.slice(0, -1).join(", ")} or ${said.at(-1)}`;
  };
  function landsOn(rules, target, effects, now = /* @__PURE__ */ new Date()) {
    const reaches = reachesOf(rules);
    if (!reaches.includes(target.reach)) return refuse(`this card lands on ${listed(reaches)}`);
    if (target.reach === "post" && !isPost(target.kind)) return refuse("a card lands on a post");
    if (instant(rules)) return ok(void 0);
    const here = effects.filter((e) => (e.reach ?? "post") === target.reach && isLive(e, now));
    if (target.reach === "board") {
      const held = here[0];
      if (held) return refuse(`this board already carries a board card until ${held.ends ? refusalTime(held.ends) : "it ends"}`);
    }
    const stack = rules.stack ?? 1;
    const final = rules.drawsEffect?.final === true;
    if (here.filter((e) => e.card === rules.key && !(final && e.cleared === true)).length >= stack) {
      if (rules.surface !== void 0 && target.reach === "post") return refuse("This post is already a wall. Draw on it instead.");
      const where = target.reach === "post" ? "this post" : `this ${target.reach}`;
      return refuse(stack === 1 ? `${where} already carries that card` : `${where} already carries ${stack} of that card, the most it takes`);
    }
    return ok(void 0);
  }

  // instances/divided-world/cards/graffiti/stencils.ts
  var arc = (cx, cy, r, from, to, n) => Array.from({ length: n + 1 }, (_, i) => {
    const t = (from + (to - from) * i / n) * 2 * Math.PI;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
  var GLYPHS = {
    K: [[[0, 0], [0, 1]], [[1, 0], [0, 0.55], [1, 1]]],
    I: [[[0.2, 0], [0.8, 0], [0.5, 0], [0.5, 1], [0.2, 1], [0.8, 1]]],
    L: [[[0, 0], [0, 1], [1, 1]]],
    R: [[[0, 1], [0, 0], [0.8, 0], [1, 0.25], [0.8, 0.5], [0, 0.5]], [[0.5, 0.5], [1, 1]]],
    O: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
    Y: [[[0, 0], [0.5, 0.5], [1, 0]], [[0.5, 0.5], [0.5, 1]]],
    W: [[[0, 0], [0.25, 1], [0.5, 0.4], [0.75, 1], [1, 0]]],
    A: [[[0, 1], [0.5, 0], [1, 1]], [[0.2, 0.65], [0.8, 0.65]]],
    S: [[[1, 0], [0, 0], [0, 0.5], [1, 0.5], [1, 1], [0, 1]]],
    H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]],
    E: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [0.8, 0.5]]]
  };
  function line(text, top, w, h) {
    const step = w * 1.5;
    const left = 0.5 - (text.length * step - w / 2) / 2;
    const out = [];
    [...text].forEach((ch, i) => {
      for (const g of GLYPHS[ch] ?? []) out.push({ cap: "skinny", points: g.map(([x, y]) => [left + i * step + x * w, top + y * h]) });
    });
    return out;
  }
  var STENCILS = {
    mustache: { strokes: [
      { cap: "fat", points: [[0.08, 0.4], [0.12, 0.3], [0.2, 0.28], [0.3, 0.4], [0.42, 0.5], [0.5, 0.45], [0.58, 0.5], [0.7, 0.4], [0.8, 0.28], [0.88, 0.3], [0.92, 0.4]] },
      { cap: "fat", points: [[0.2, 0.4], [0.35, 0.58], [0.5, 0.55], [0.65, 0.58], [0.8, 0.4]] }
    ] },
    horns: { strokes: [
      { cap: "fat", points: [[0.28, 0.9], [0.16, 0.65], [0.2, 0.35], [0.36, 0.1]] },
      { cap: "fat", points: [[0.72, 0.9], [0.84, 0.65], [0.8, 0.35], [0.64, 0.1]] },
      { cap: "stock", points: [[0.28, 0.9], [0.72, 0.9]] }
    ] },
    crown: { strokes: [
      { cap: "stock", points: [[0.1, 0.85], [0.1, 0.3], [0.3, 0.55], [0.5, 0.2], [0.7, 0.55], [0.9, 0.3], [0.9, 0.85], [0.1, 0.85]] },
      { cap: "fat", points: [[0.5, 0.68]] },
      { cap: "fat", points: [[0.28, 0.72]] },
      { cap: "fat", points: [[0.72, 0.72]] }
    ] },
    // The nose over a wall, and the words under it, in two lines.
    kilroy: { strokes: [
      { cap: "stock", points: [[0.02, 0.3], [0.98, 0.3]] },
      { cap: "stock", points: [[0.3, 0.3], [0.32, 0.18], [0.4, 0.08], [0.5, 0.06], [0.6, 0.08], [0.68, 0.18], [0.7, 0.3]] },
      { cap: "fat", points: [[0.4, 0.16]] },
      { cap: "fat", points: [[0.6, 0.16]] },
      { cap: "stock", points: [[0.5, 0.16], [0.5, 0.3]] },
      ...line("KILROY", 0.4, 0.08, 0.2),
      ...line("WAS HERE", 0.7, 0.08, 0.2)
    ] },
    x: { strokes: [
      { cap: "fat", points: [[0.1, 0.1], [0.9, 0.9]] },
      { cap: "fat", points: [[0.9, 0.1], [0.1, 0.9]] }
    ] },
    smiley: { strokes: [
      { cap: "stock", points: arc(0.5, 0.5, 0.4, 0, 1, 24) },
      { cap: "fat", points: [[0.36, 0.38]] },
      { cap: "fat", points: [[0.64, 0.38]] },
      { cap: "stock", points: arc(0.5, 0.5, 0.24, 0.1, 0.4, 10) }
    ] }
  };
  var STENCIL_KEYS = Object.keys(STENCILS);

  // instances/divided-world/cards/seen-words.ts
  var who = (p) => typeof p.by === "string" && p.by.trim() !== "" ? p.by : "Someone";
  var field = (from, key) => typeof from === "object" && from !== null && !Array.isArray(from) ? from[key] : void 0;
  var capital = (s) => s === "" ? s : s[0].toUpperCase() + s.slice(1);

  // instances/divided-world/cards/graffiti.ts
  var CANS = {
    black: "#111111",
    white: "#fafafa",
    red: "#e8202a",
    orange: "#ff7a1a",
    yellow: "#ffd200",
    lime: "#7ed321",
    green: "#16a34a",
    teal: "#14b8a6",
    cyan: "#22c7f0",
    blue: "#2457e6",
    purple: "#7c3aed",
    pink: "#ff3d9a",
    brown: "#8b5a2b",
    silver: "#b8bcc4"
  };
  var CAPS_EM = { skinny: 0.4, stock: 1.07, fat: 2.67 };
  var CAPS = { skinny: 6e-3, stock: 0.016, fat: 0.04 };
  var SPONGE_EM = 4;
  var SPONGE = 0.06;
  var STENCIL_EM = 12;
  var COATS = { line: 20, most: 40 };
  var BOUNDS = { strokes: 120, points: 300, totalPoints: 3e3, groups: 120, presses: 3e3, mostLive: 48 };
  var STENCIL_BOX = { w: 65.9, h: 46.7 };
  var BOX = { w: [5, 200], h: [1, 4e3] };
  var EM_UNIT = { least: 0.5, most: 400 };
  var REACH = { em: 200, image: 10 };
  var PAYLOAD_BYTES = 65536;
  var round = (digits) => (n) => Math.round(n * 10 ** digits) / 10 ** digits;
  var tenThousandth = round(4);
  var isCan = (v) => typeof v === "string" && Object.hasOwn(CANS, v);
  var isCap = (v) => typeof v === "string" && Object.hasOwn(CAPS_EM, v);
  var isStencil = (v) => typeof v === "string" && Object.hasOwn(STENCILS, v);
  var isSpot = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 8;
  var finite = (v) => typeof v === "number" && Number.isFinite(v);
  var within = (v, least, most) => finite(v) && v >= least && v <= most;
  var whole = (v, most) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most;
  var record = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  var STENCIL_NOUNS = { mustache: "a mustache", horns: "a pair of horns", crown: "a crown", kilroy: "Kilroy was here", x: "a big X", smiley: "a smiley face" };
  var CAN_WORDS = `the cans are ${Object.keys(CANS).join(", ")}`;
  var scaleOf = (box, g) => {
    const em = g.unit === "image" ? g.em ?? 1 : 1;
    return [em / box.w, em / box.h];
  };
  var CAPS_WIDEST = (g) => g.strokes.reduce((m, s) => Math.max(m, typeof s.cap === "string" && Object.hasOwn(CAPS_EM, s.cap) ? CAPS_EM[s.cap] : 0), 0);
  function placementOf(box, g) {
    const [sx, sy] = scaleOf(box, g);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of g.strokes) if (Array.isArray(s.points)) for (const p of s.points) {
      if (!Array.isArray(p) || !finite(p[0]) || !finite(p[1])) continue;
      x0 = Math.min(x0, p[0] * sx);
      x1 = Math.max(x1, p[0] * sx);
      y0 = Math.min(y0, p[1] * sy);
      y1 = Math.max(y1, p[1] * sy);
    }
    if (x0 === Infinity) return { k: 1, dx: 0, dy: 0 };
    const hx = CAPS_WIDEST(g) / 2 / box.w, hy = CAPS_WIDEST(g) / 2 / box.h;
    const [lx, hix, ly, hiy] = [x0 - hx, x1 + hx, y0 - hy, y1 + hy];
    const k = Math.min(1, 1 / (hix - lx), 1 / (hiy - ly));
    const pull = (at, lo, hi) => {
      const [a, b] = [at + lo * k, at + hi * k];
      return a < 0 ? -a : b > 1 ? 1 - b : 0;
    };
    return { k, dx: pull(g.at[0], lx, hix), dy: pull(g.at[1], ly, hiy) };
  }
  var framed = (box, g, t, points) => {
    const [sx, sy] = scaleOf(box, g);
    return points.map(([x, y]) => [g.at[0] + x * sx * t.k + t.dx, g.at[1] + y * sy * t.k + t.dy]);
  };
  var engine = (d) => d.groups.flatMap((g) => {
    const t = placementOf(d.box, g);
    return g.strokes.map((s) => ({ width: CAPS_EM[s.cap] / d.box.w * t.k, aspect: d.box.w / d.box.h, points: framed(d.box, g, t, s.points) }));
  });
  var jsonb = (v) => {
    if (Array.isArray(v)) return `[${v.map(jsonb).join(", ")}]`;
    if (typeof v === "object" && v !== null) return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${jsonb(x)}`).join(", ")}}`;
    return JSON.stringify(v);
  };
  var utf8 = new TextEncoder();
  var bytesOf = (payload) => utf8.encode(jsonb(payload)).length;
  var plain = (s) => !/[\u0000-\u001f\u007f]/.test(s) && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
  function attachmentOf(a, unit) {
    if (!record(a)) return refuse("the anchor is an attachment: a text, an image or a box");
    if (a.kind === "box") return unit === "em" ? ok({ kind: "box" }) : refuse("a text or box attachment needs unit 'em'");
    if (a.kind === "text") {
      if (unit !== "em") return refuse("a text or box attachment needs unit 'em'");
      if (typeof a.version !== "string" || a.version.length < 1 || a.version.length > 64 || !plain(a.version)) return refuse("a text attachment names its version, a string of 1 to 64 characters, with no control characters");
      if (!whole(a.at, 1e6) || !whole(a.len, 1e6)) return refuse("a text attachment has at and len, whole numbers of characters");
      if (!within(a.dx, -5e3, 5e3) || !within(a.dy, -5e3, 5e3)) return refuse("a text attachment has dx and dy, in ems, from -5000 to 5000");
      return ok({ kind: "text", version: a.version, at: a.at, len: a.len, dx: round(2)(a.dx), dy: round(2)(a.dy) });
    }
    if (a.kind === "image") {
      if (unit !== "image") return refuse("an image attachment needs unit 'image'");
      if (typeof a.version !== "string" || a.version.length < 1 || a.version.length > 64 || !plain(a.version)) return refuse("an image attachment names its version, a string of 1 to 64 characters, with no control characters");
      if (!whole(a.n, 1e4) || !whole(a.nth, 1e4)) return refuse("an image attachment has n and nth, whole numbers");
      if (typeof a.src !== "string" || a.src.length < 1 || a.src.length > 2048 || !plain(a.src)) return refuse("an image attachment names its src, a string of 1 to 2048 characters, with no control characters");
      if (!within(a.x, -100, 100) || !within(a.y, -100, 100)) return refuse("an image attachment has x and y, in image shares, from -100 to 100");
      return ok({ kind: "image", version: a.version, n: a.n, src: a.src, nth: a.nth, x: tenThousandth(a.x), y: tenThousandth(a.y) });
    }
    return refuse("the anchor is an attachment: a text, an image or a box");
  }
  function pointsOf(at, list, unit, noun = "point") {
    const most = REACH[unit];
    const keep = unit === "em" ? round(2) : tenThousandth;
    const out = [];
    for (const [j, p] of list.entries()) {
      if (!Array.isArray(p) || p.length !== 2 || !p.every(finite)) return refuse(`${at}, ${noun} ${j + 1}: a ${noun} is two numbers, across then down`);
      if (!(within(p[0], -most, most) && within(p[1], -most, most))) return refuse(`${at}, ${noun} ${j + 1}: a ${noun} is across and down from -${most} to ${most}, in ${unit === "em" ? "ems" : "image widths"} from the group's center`);
      out.push([keep(p[0]), keep(p[1])]);
    }
    return ok(out);
  }
  function drawingOf(input) {
    const b = input.box;
    if (!record(b)) return refuse("send the box, { w, h }, the drawer's box in ems");
    if (!within(b.w, BOX.w[0], BOX.w[1])) return refuse(`the box's w is from ${BOX.w[0]} to ${BOX.w[1]} ems`);
    if (!within(b.h, BOX.h[0], BOX.h[1])) return refuse(`the box's h is from ${BOX.h[0]} to ${BOX.h[1]} ems`);
    const list = input.groups;
    if (!Array.isArray(list) || list.length < 1) return refuse("send the groups, a list of at least one");
    if (list.length > BOUNDS.groups) return refuse(`at most ${BOUNDS.groups} groups`);
    const groups = [];
    let strokes = 0, total = 0;
    for (const [g, one] of list.entries()) {
      const gat = `group ${g + 1}`;
      if (!record(one)) return refuse(`${gat}: a group is an object with at, anchor, unit and strokes`);
      const { at, unit, em } = one;
      if (!Array.isArray(at) || at.length !== 2 || !within(at[0], 0, 1) || !within(at[1], 0, 1)) return refuse(`${gat}: at is the group's center, across and down from 0 to 1, in shares of the box`);
      if (unit !== "em" && unit !== "image") return refuse(`${gat}: the unit is em or image`);
      const anchor = attachmentOf(one.anchor, unit);
      if (!anchor.ok) return refuse(`${gat}: ${anchor.why}`);
      if (unit === "image" && !within(em, EM_UNIT.least, EM_UNIT.most)) return refuse(`${gat}: em is how many ems one image width was, from ${EM_UNIT.least} to ${EM_UNIT.most}`);
      const list2 = one.strokes;
      if (!Array.isArray(list2) || list2.length < 1) return refuse(`${gat}: send the strokes, a list of at least one`);
      strokes += list2.length;
      if (strokes > BOUNDS.strokes) return refuse(`at most ${BOUNDS.strokes} strokes`);
      const kept = [];
      for (const [i, s] of list2.entries()) {
        const sat = `${gat}, stroke ${i + 1}`;
        if (!record(s)) return refuse(`${sat}: a stroke is an object with a can, a cap and points`);
        if (!isCan(s.can)) return refuse(`${sat}: the can is one of the cans: ${CAN_WORDS}`);
        if (!isCap(s.cap)) return refuse(`${sat}: the cap is ${Object.keys(CAPS_EM).join(", ")}`);
        if (!Array.isArray(s.points) || s.points.length < 1 || s.points.length > BOUNDS.points) return refuse(`${sat}: a stroke has 1 to ${BOUNDS.points} points`);
        total += s.points.length;
        if (total > BOUNDS.totalPoints) return refuse(`${sat}: at most ${BOUNDS.totalPoints} points in all`);
        const points = pointsOf(sat, s.points, unit);
        if (!points.ok) return points;
        kept.push({ can: s.can, cap: s.cap, points: points.value });
      }
      groups.push({ at: [tenThousandth(at[0]), tenThousandth(at[1])], anchor: anchor.value, unit, ...unit === "image" ? { em: round(2)(em) } : {}, strokes: kept });
    }
    return ok({ box: { w: round(2)(b.w), h: round(2)(b.h) }, groups });
  }
  function place(key, can2, spot) {
    const [col, row2] = [spot % 3, Math.floor(spot / 3)];
    const em = round(2);
    return {
      box: { ...STENCIL_BOX },
      groups: [{
        at: [tenThousandth((col + 0.5) / 3), tenThousandth((row2 + 0.5) / 3)],
        anchor: { kind: "box" },
        unit: "em",
        strokes: STENCILS[key].strokes.map((s) => ({ can: can2, cap: s.cap, points: s.points.map(([x, y]) => [em((x - 0.5) * STENCIL_EM), em((y - 0.5) * STENCIL_EM)]) }))
      }]
    };
  }
  function named(input) {
    const { stencil, can: can2, spot } = typeof input === "object" && input !== null ? input : {};
    if (!isStencil(stencil)) return refuse(`choose a stencil: ${STENCIL_KEYS.join(", ")}`);
    if (!isCan(can2)) return refuse(`choose a can: ${CAN_WORDS}`);
    if (!isSpot(spot)) return refuse("choose a spot, 0 to 8: the nine cells of a 3 by 3 grid over the post, left to right, top to bottom");
    return ok({ stencil, can: can2, spot });
  }
  function validateDraw(input) {
    const body = record(input) ? input : {};
    if (body.stencil !== void 0) {
      if (body.groups !== void 0 || body.box !== void 0 || body.strokes !== void 0) return refuse("a draw is groups or a stencil, not both");
      const n = named(input);
      if (!n.ok) return n;
      const drawing2 = place(n.value.stencil, n.value.can, n.value.spot);
      return ok({ strokes: engine(drawing2), payload: { stencil: n.value.stencil, can: n.value.can, spot: n.value.spot, ...drawing2 } });
    }
    if (body.strokes !== void 0 || body.groups === void 0) return refuse("send the box and the groups: a draw of strokes alone is the old shape, which is no longer drawn");
    const drawing = drawingOf(body);
    if (!drawing.ok) return drawing;
    const payload = { ...drawing.value };
    if (bytesOf(payload) > PAYLOAD_BYTES) return refuse("a draw is at most 64 KiB as it is stored");
    return ok({ strokes: engine(drawing.value), payload });
  }
  function declaredFrame(payload) {
    if (payload.stencil !== void 0 || !record(payload.box) || !Array.isArray(payload.groups)) return null;
    const { w, h } = payload.box;
    return {
      box: { w: Number(w), h: Number(h) },
      imageEms: payload.groups.flatMap((g) => record(g) && g.unit === "image" ? [Number(g.em)] : [])
    };
  }
  function frameOf(draw) {
    if (!record(draw)) return null;
    if (Array.isArray(draw.groups) && record(draw.box) && finite(draw.box.w) && finite(draw.box.h) && draw.box.w > 0 && draw.box.h > 0) {
      const box = { w: draw.box.w, h: draw.box.h };
      const groups = draw.groups.map((g) => {
        const r = record(g) ? g : {};
        const at = Array.isArray(r.at) ? r.at : [0.5, 0.5];
        const frame = { at: [Number(at[0]), Number(at[1])], unit: r.unit === "image" ? "image" : "em", ...finite(r.em) ? { em: r.em } : {} };
        return { ...frame, place: placementOf(box, { ...frame, strokes: Array.isArray(r.strokes) ? r.strokes.filter(record) : [] }) };
      });
      return { box, radius: SPONGE_EM / 2 / box.w, aspect: box.w / box.h, groups, old: false };
    }
    if (Array.isArray(draw.strokes)) {
      const first = record(draw.strokes[0]) ? draw.strokes[0].aspect : void 0;
      const aspect = finite(first) && first > 0 ? first : 1;
      return { box: { w: 1, h: 1 }, radius: SPONGE / 2, aspect, groups: [{ at: [0, 0], unit: "em", place: { k: 1, dx: 0, dy: 0 } }], old: true };
    }
    return null;
  }
  function validateWash(input, draws) {
    const list = record(input) ? input.cuts : void 0;
    if (!Array.isArray(list) || list.length < 1) return refuse("send the cuts, a list of at least one");
    const cuts = [];
    const kept = [];
    let total = 0;
    for (const [i, c] of list.entries()) {
      const at = `cut ${i + 1}`;
      if (!record(c) || typeof c.draw !== "string") return refuse(`${at}: a cut is an object with a draw, a group and presses`);
      const frame = draws.has(c.draw) ? frameOf(draws.get(c.draw)) : null;
      if (frame === null) return refuse(`${at}: draw ${c.draw} is not one of the draws given`);
      if (!whole(c.group, frame.groups.length - 1) || frame.groups[c.group] === void 0) return refuse(`${at}: draw ${c.draw} has no group ${String(c.group)}`);
      const group = c.group, g = frame.groups[group];
      if (!Array.isArray(c.presses) || c.presses.length < 1) return refuse(`${at}: a cut has at least one press`);
      total += c.presses.length;
      if (total > BOUNDS.presses) return refuse(`${at}: at most ${BOUNDS.presses} presses in all`);
      const presses = frame.old ? shares(at, c.presses) : pointsOf(at, c.presses, g.unit, "press");
      if (!presses.ok) return presses;
      kept.push({ draw: c.draw, group, presses: presses.value });
      cuts.push({ draw: c.draw, presses: framed(frame.box, g, g.place, presses.value), radius: frame.radius, aspect: frame.aspect });
    }
    return ok({ cuts, payload: { cuts: kept } });
  }
  function shares(at, list) {
    const out = [];
    for (const [j, p] of list.entries()) {
      if (!Array.isArray(p) || p.length !== 2 || !within(p[0], 0, 1) || !within(p[1], 0, 1)) return refuse(`${at}, press ${j + 1}: a press on a draw of the old shape is across and down from 0 to 1, in shares of the box`);
      out.push([tenThousandth(p[0]), tenThousandth(p[1])]);
    }
    return ok(out);
  }
  var graffiti = {
    key: "graffiti",
    /** Its effect is drawn on the post, so each play counts toward the post's limit of drawn effects (`postEffects`). */
    drawsEffect: {},
    name: "Graffiti",
    alignment: "pepperoni",
    rarity: "rare",
    stack: 1,
    screenReads: [{ key: "graffiti.limit", whole: true, min: 1, max: 100 }],
    surface: { limitKey: "graffiti.limit", mostLive: BOUNDS.mostLive, coats: COATS, validateDraw, frameOf: declaredFrame, validateWash },
    seen: (p) => {
      const stencil = field(p.config, "stencil"), can2 = field(p.config, "can");
      const mark = typeof stencil === "string" && typeof can2 === "string" ? `${STENCIL_NOUNS[stencil] ?? "a drawing"} in ${can2} spray paint` : null;
      const first = mark === null ? `${who(p)} turned this post into a wall, ${p.ago}: any character can spray it, and its own character can scrub it.` : `${who(p)} sprayed ${mark} across this post, ${p.ago}; any character can add to the wall, and its own character can scrub it.`;
      const covered = p.covered;
      const share = typeof covered === "number" && Number.isFinite(covered) ? Math.min(1, Math.max(0, covered)) : null;
      return share === null || p.amountWords(share) === "none" ? first : `${first} ${capital(p.amountWords(share))} of the wall is covered in paint.`;
    },
    playPrice: () => 0,
    canApply: (target, effects, _config, now) => landsOn(graffiti, target, effects, now),
    // A player's play names nothing (the draw is the first draw); a Mod Bot's names a stencil, a can and a spot, all or none.
    validateConfig: (config) => {
      if (typeof config !== "object" || config === null || !("stencil" in config || "can" in config || "spot" in config)) return ok({});
      return named(config);
    },
    /** One for each stencil, each a valid draw as well as a configuration. */
    staffConfigs: STENCIL_KEYS.map((stencil, i) => ({ stencil, can: ["red", "teal", "orange", "purple", "lime", "pink"][i % 6], spot: [4, 1, 0, 7, 4, 2][i % 6] })),
    staffOptions: {
      prompt: `Choose a stencil to spray on the post: ${STENCIL_KEYS.join(", ")}. Choose a can for it: ${Object.keys(CANS).join(", ")}. Choose a spot, 0 to 8: the nine cells of a 3 by 3 grid over the post, left to right and top to bottom, so 4 is the middle.`,
      schema: {
        type: "object",
        properties: { stencil: { enum: [...STENCIL_KEYS] }, can: { enum: Object.keys(CANS) }, spot: { enum: [0, 1, 2, 3, 4, 5, 6, 7, 8] } },
        required: ["stencil", "can", "spot"],
        additionalProperties: false
      }
    }
  };

  // docs/research/2026-12-13-graffiti-paint/mock/paint2.ts
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 1831565813 >>> 0;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  var seedOf = (pts) => pts.reduce((s, [x, y]) => Math.imul(s, 31) + Math.round(x * 100) * 7 + Math.round(y * 100) | 0, 17) >>> 0;
  function paint2(ctx, w, h, q, emPx, strokes, o) {
    const W2 = Math.ceil(w * q), H2 = Math.ceil(h * q);
    const out = ctx.createImageData(W2, H2);
    const px = out.data;
    const R = new Float32Array(W2 * H2), G = new Float32Array(W2 * H2), B = new Float32Array(W2 * H2), A = new Float32Array(W2 * H2), Hh = new Float32Array(W2 * H2);
    const lay = (i, c, a, coats) => {
      if (a <= 0) return;
      const na = a + A[i] * (1 - a);
      R[i] = (c[0] * a + R[i] * A[i] * (1 - a)) / na;
      G[i] = (c[1] * a + G[i] * A[i] * (1 - a)) / na;
      B[i] = (c[2] * a + B[i] * A[i] * (1 - a)) / na;
      A[i] = na;
      Hh[i] = Math.min(4, Hh[i] * (1 - a * 0.6) + coats);
    };
    for (const s of strokes) {
      const rand = rng(seedOf(s.points));
      const color2 = hex(CANS[s.can]);
      const r = CAPS_EM[s.cap] * emPx / 2 * q;
      const pts = s.points.map(([x, y]) => [x * q, y * q]);
      const caps = [];
      for (let i = 0; i < Math.max(1, pts.length - 1); i++) caps.push({ a: pts[i], b: pts[Math.min(pts.length - 1, i + 1)], ra: r, rb: r, drip: false });
      if (o.drips && s.cap !== "skinny") {
        let len = 0;
        for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const count = Math.min(5, Math.round(len / (emPx * q) / 9 + rand() * 1.4));
        for (let k = 0; k < count; k++) {
          const at = pts[Math.floor(rand() * pts.length)];
          const dr = r * (0.16 + rand() * 0.12), L = emPx * q * (0.8 + rand() * rand() * 3.2);
          const x = at[0] + (rand() - 0.5) * r * 0.8, y02 = at[1] + r * 0.55;
          caps.push({ a: [x, y02], b: [x + (rand() - 0.5) * 1.5 * q, y02 + L * 0.82], ra: dr * 1.15, rb: dr * 0.8, drip: true });
          caps.push({ a: [x, y02 + L * 0.9], b: [x, y02 + L], ra: dr * 1.25, rb: dr * 1.35, drip: true });
        }
      }
      const cov = new Float32Array(W2 * H2), thick = new Float32Array(W2 * H2);
      let x0 = W2, y0 = H2, x1 = 0, y1 = 0;
      for (const c of caps) {
        const m = Math.max(c.ra, c.rb) + 2;
        const bx0 = Math.max(0, Math.floor(Math.min(c.a[0], c.b[0]) - m)), bx1 = Math.min(W2 - 1, Math.ceil(Math.max(c.a[0], c.b[0]) + m));
        const by0 = Math.max(0, Math.floor(Math.min(c.a[1], c.b[1]) - m)), by1 = Math.min(H2 - 1, Math.ceil(Math.max(c.a[1], c.b[1]) + m));
        x0 = Math.min(x0, bx0);
        y0 = Math.min(y0, by0);
        x1 = Math.max(x1, bx1);
        y1 = Math.max(y1, by1);
        const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], ll = dx * dx + dy * dy || 1;
        for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
          const t = Math.max(0, Math.min(1, ((x - c.a[0]) * dx + (y - c.a[1]) * dy) / ll));
          const d = Math.hypot(x - c.a[0] - dx * t, y - c.a[1] - dy * t), rr = c.ra + (c.rb - c.ra) * t;
          const edge = Math.max(0, Math.min(1, (rr - d) / 1.6 + 0.5));
          if (edge <= 0) continue;
          const i = y * W2 + x;
          cov[i] = Math.max(cov[i], edge);
          const dome = Math.sqrt(Math.max(0, 1 - (d / rr) ** 2));
          thick[i] = Math.max(thick[i], (c.drip ? 1.25 : 0.75) + 0.5 * dome);
        }
      }
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * W2 + x;
        if (cov[i] > 0) lay(i, color2, cov[i] * 0.96, thick[i] * cov[i]);
      }
      const dots = Math.min(900, Math.round((pts.length * 14 + 40) * (s.cap === "skinny" ? 0.3 : 1)));
      for (let k = 0; k < dots; k++) {
        const at = pts[Math.floor(rand() * pts.length)];
        const far = o.mist ? 1 + rand() ** 2.2 * 2.4 : 1.9 + rand() * 1.2;
        const ang = rand() * Math.PI * 2;
        const cx = at[0] + Math.cos(ang) * r * far, cy = at[1] + Math.sin(ang) * r * far;
        const dr = (o.mist ? 0.35 + rand() ** 3 * 1.5 : 1) * q, alpha = o.mist ? 0.25 + rand() * 0.5 : 0.5;
        for (let y = Math.max(0, Math.floor(cy - dr - 1)); y <= Math.min(H2 - 1, Math.ceil(cy + dr + 1)); y++) for (let x = Math.max(0, Math.floor(cx - dr - 1)); x <= Math.min(W2 - 1, Math.ceil(cx + dr + 1)); x++) {
          const e = Math.max(0, Math.min(1, dr - Math.hypot(x - cx, y - cy) + 0.5));
          const i = y * W2 + x;
          if (e > 0 && A[i] < 0.5) lay(i, color2, e * alpha, 0);
        }
      }
    }
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      const i = y * W2 + x;
      if (A[i] <= 0) continue;
      let r = R[i], g = G[i], b = B[i];
      if (o.light) {
        const s = Math.max(1, Math.round(q));
        const hx = Hh[y * W2 + Math.min(W2 - 1, x + s)] - Hh[y * W2 + Math.max(0, x - s)], hy = Hh[Math.min(H2 - 1, y + s) * W2 + x] - Hh[Math.max(0, y - s) * W2 + x];
        const slope = Math.max(-1, Math.min(1, (hx + hy) * 0.9));
        const k = slope > 0 ? slope * 0.34 : slope * 0.3;
        const sheen = Math.max(0, Math.min(1, (Hh[i] - 1.12) * 5)) * 0.07;
        const up = Math.max(0, k) + sheen, down = Math.max(0, -k);
        r = r + (255 - r) * up;
        g = g + (255 - g) * up;
        b = b + (255 - b) * up;
        r *= 1 - down;
        g *= 1 - down;
        b *= 1 - down;
      }
      px[i * 4] = r;
      px[i * 4 + 1] = g;
      px[i * 4 + 2] = b;
      px[i * 4 + 3] = A[i] * 255;
    }
    ctx.putImageData(out, 0, 0);
  }

  // instances/divided-world/cards/graffiti/can.svg.ts
  var CAN_VIEWBOX = "0 0 24 60";
  var INK = "#111";
  var METAL = "#d9dde3";
  var SHADE = "#9aa0a8";
  var NOZZLE = "#222";
  function canShapes(fill) {
    return [
      { tag: "rect", attrs: { x: 9, y: 1, width: 6, height: 5, rx: 1, fill: NOZZLE } },
      { tag: "path", attrs: { d: "M4 14 Q4 7 12 6 Q20 7 20 14 Z", fill, stroke: INK, "stroke-width": 0.8 } },
      { tag: "rect", attrs: { x: 3, y: 13, width: 18, height: 44, rx: 2.5, fill: METAL, stroke: INK, "stroke-width": 0.8 } },
      { tag: "rect", attrs: { x: 3, y: 20, width: 18, height: 26, fill, stroke: INK, "stroke-width": 0.6 } },
      { tag: "rect", attrs: { x: 5, y: 14, width: 3, height: 41, rx: 1.5, fill: "#fff", opacity: 0.55 } },
      { tag: "rect", attrs: { x: 3, y: 52, width: 18, height: 5, rx: 1.5, fill: SHADE, stroke: INK, "stroke-width": 0.6 } }
    ];
  }
  function canMarkup(fill) {
    return canShapes(fill).map(({ tag, attrs }) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
  }

  // engine/ui/cards/place.ts
  var NUDGE_STEPS = 400;
  var IMAGE_SLACK = 5;
  function reach(g) {
    let [x0, y0, x1, y1, r] = [Infinity, Infinity, -Infinity, -Infinity, 0];
    for (const s of g.strokes) {
      r = Math.max(r, s.r);
      for (const [x, y] of s.points) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
    return x0 === Infinity ? { x0: 0, y0: 0, x1: 0, y1: 0 } : { x0: x0 - r, y0: y0 - r, x1: x1 + r, y1: y1 + r };
  }
  var overlapOf = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  var positive = (n) => Number.isFinite(n) && n > 0;
  var finite2 = (...n) => n.every(Number.isFinite);
  function imageCap(g, b, unit, boxW) {
    const em = g.em ?? 1, [ew, eh] = [b.x1 - b.x0, b.y1 - b.y0];
    if (g.unit !== "image" || !positive(em) || !positive(unit) || !positive(boxW) || !positive(g.frame.w) || !positive(g.frame.h) || !positive(ew)) return 1;
    const k = Math.min(1, g.frame.w / (ew * em), eh > 0 ? g.frame.h / (eh * em) : 1);
    return Math.min(1, IMAGE_SLACK * em * k * boxW / g.frame.w / unit);
  }
  function placeGroups(groups, measured, box, emPx) {
    const out = [];
    const earlier = /* @__PURE__ */ new Map();
    const nudging = positive(box.w) && positive(box.h) && positive(emPx);
    const frames = groups.map((g) => {
      const b = reach(g), u = g.unit === "em" ? 1 : g.em ?? 1;
      const [cx, cy] = [g.at[0] * g.frame.w, g.at[1] * g.frame.h];
      return { x0: cx + b.x0 * u, y0: cy + b.y0 * u, x1: cx + b.x1 * u, y1: cy + b.y1 * u };
    });
    groups.forEach((g, k) => {
      const m = measured[k] ?? null;
      const a = g.anchor;
      let [x, y, unit] = [g.at[0] * box.w, g.at[1] * box.h, g.unit === "em" ? emPx : (g.em ?? 1) * emPx];
      if (m !== null && a.kind === "text" && m.kind === "point" && finite2(m.x, m.y)) [x, y] = [m.x + a.dx * emPx, m.y + a.dy * emPx];
      else if (m !== null && a.kind === "image" && m.kind === "rect" && finite2(m.x, m.y, m.w, m.h)) [x, y, unit] = [m.x + a.x * m.w, m.y + a.y * m.h, m.w];
      const b = reach(g);
      const wide = (b.x1 - b.x0) * unit;
      const scale = Math.min(wide > box.w ? box.w / wide : 1, imageCap(g, b, unit, box.w));
      const px = unit * scale;
      const rect = (ox, oy) => ({ x0: ox + b.x0 * px, y0: oy + b.y0 * px, x1: ox + b.x1 * px, y1: oy + b.y1 * px });
      let r = rect(x, y);
      if (r.x1 > box.w) x -= r.x1 - box.w;
      r = rect(x, y);
      if (r.x0 < 0) x -= r.x0;
      r = rect(x, y);
      if (r.y1 > box.h) y -= r.y1 - box.h;
      r = rect(x, y);
      if (r.y0 < 0) y -= r.y0;
      const mine = earlier.get(g.drawing) ?? [];
      if (nudging) {
        const clear = mine.filter((e) => overlapOf(e.frame, frames[k]) === 0).map((e) => e.rect);
        const cost = (oy) => {
          const c = rect(x, oy);
          let n = 0;
          for (const e of clear) n += overlapOf(c, e);
          return n;
        };
        const fits = (oy) => {
          const c = rect(x, oy);
          return c.y0 >= -1e-9 && c.y1 <= box.h + 1e-9;
        };
        let [best, least] = [y, cost(y)];
        for (const dir of [1, -1]) {
          for (let d = 1; least > 0 && d <= NUDGE_STEPS; d++) {
            const oy = y + dir * d * emPx;
            if (!fits(oy)) break;
            const c = cost(oy);
            if (c < least) {
              best = oy;
              least = c;
            }
          }
          if (least === 0) break;
        }
        y = best;
      }
      out.push({ x, y, scale });
      mine.push({ frame: frames[k], rect: rect(x, y) });
      earlier.set(g.drawing, mine);
    });
    return out;
  }

  // instances/divided-world/cards/whoops/splat.ts
  function mulberry32(seed) {
    let a = seed | 0;
    return () => {
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // instances/divided-world/cards/whoops/points.ts
  var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  var INDEX = new Map([...ALPHABET].map((c, i) => [c, i]));

  // instances/divided-world/cards/whoops/field.ts
  var THIN_FLOOR = 0.35;
  var THIN_SPAN = 1.2;
  var READ_THROUGH = 0.75;
  var COVER_OVER = THIN_SPAN * (READ_THROUGH - THIN_FLOOR) / (1 - THIN_FLOOR);
  var PASS_INTEGRAL = 32 / 35;

  // instances/divided-world/cards/whoops/scrub.ts
  var ROW_PX = 22.5;

  // instances/divided-world/cards/whoops/paint.ts
  var MAX_DPR = 2;
  var MAX_CANVAS_PX = 4e6;
  var LIGHT = (() => {
    const n = Math.hypot(-0.45, -0.65, 0.62);
    return [-0.45 / n, -0.65 / n, 0.62 / n];
  })();
  var HALF = (() => {
    const n = Math.hypot(LIGHT[0], LIGHT[1], LIGHT[2] + 1);
    return [LIGHT[0] / n, LIGHT[1] / n, (LIGHT[2] + 1) / n];
  })();

  // instances/divided-world/cards/graffiti/spray.ts
  var OVERSPRAY = { reach: 1.9, alpha: 0.35 };
  var CORE_ALPHA = 0.92;
  var SPECKLE_ALPHA = 0.5;
  var SPECKLE_FAR = { from: OVERSPRAY.reach, span: 1.2, tilt: Math.PI / 4 };
  var SPECKLE_DENSITY = 4e3;
  var MOST_SPECKLES = 400;
  var DENSITY_EMS = 65.9;
  var CELL = 2;
  var CLEAN = 1.2;
  var REACHES2 = (SPECKLE_FAR.from + SPECKLE_FAR.span) / Math.cos(SPECKLE_FAR.tilt);
  var PRESS_TENTHS = 10 * 35 / (6 * 32);
  var PRESSES_PER_RADIUS = 3;
  var OLD_SPONGE = 0.06;
  var finite3 = (n) => typeof n === "number" && Number.isFinite(n);
  var validBox = (box) => box.w > 0 && box.h > 0 && finite3(box.w) && finite3(box.h);
  var record2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  var round2 = (digits) => (n) => Math.round(n * 10 ** digits) / 10 ** digits;
  function wallDensity(box, density) {
    const area = box.w * box.h;
    let q = Math.min(MAX_DPR, density, area > 0 ? Math.sqrt(MAX_CANVAS_PX / area) : MAX_DPR);
    while (q > 0 && Math.ceil(box.w * q) * Math.ceil(box.h * q) > MAX_CANVAS_PX) q *= 0.9999;
    return q;
  }
  var isCan2 = (v) => typeof v === "string" && Object.hasOwn(CANS, v);
  var isCap2 = (v) => typeof v === "string" && Object.hasOwn(CAPS_EM, v);
  var pointsOf2 = (list) => {
    if (!Array.isArray(list) || list.length < 1) return null;
    const out = [];
    for (const p of list) {
      if (!Array.isArray(p) || p.length !== 2 || !finite3(p[0]) || !finite3(p[1])) return null;
      out.push([p[0], p[1]]);
    }
    return out;
  };
  function groupsOf(acts) {
    const out = [];
    acts.forEach((a, act) => {
      if (a.kind !== "draw" || !record2(a.payload)) return;
      const p = a.payload;
      const draw = a.id ?? "";
      if (Array.isArray(p.groups) && record2(p.box) && finite3(p.box.w) && finite3(p.box.h) && p.box.w > 0 && p.box.h > 0) {
        const frame = { w: p.box.w, h: p.box.h };
        p.groups.forEach((raw, index) => {
          if (!record2(raw) || !Array.isArray(raw.at) || raw.at.length !== 2 || !finite3(raw.at[0]) || !finite3(raw.at[1]) || !record2(raw.anchor) || typeof raw.anchor.kind !== "string") return;
          const unit = raw.unit === "image" ? "image" : "em";
          const strokes = [];
          for (const s of Array.isArray(raw.strokes) ? raw.strokes : []) {
            if (!record2(s) || !isCan2(s.can) || !isCap2(s.cap)) continue;
            const points = pointsOf2(s.points);
            if (points) strokes.push({ can: s.can, cap: s.cap, points });
          }
          if (strokes.length === 0) return;
          let anchor = raw.anchor;
          if (a.places) anchor = a.places.find((e) => e.grp === index)?.place ?? { kind: "box" };
          out.push({ draw, act, index, legacy: false, at: [raw.at[0], raw.at[1]], anchor, unit, ...unit === "image" && finite3(raw.em) ? { em: raw.em } : {}, strokes, frame });
        });
      } else if (Array.isArray(p.strokes)) {
        const strokes = [];
        for (const s of p.strokes) {
          if (!record2(s) || !isCan2(s.can) || !isCap2(s.cap) || !finite3(s.aspect) || !(s.aspect > 0)) continue;
          const points = pointsOf2(s.points);
          if (points) strokes.push({ can: s.can, cap: s.cap, aspect: s.aspect, points });
        }
        if (strokes.length > 0) out.push({ draw, act, index: 0, legacy: true, at: [0, 0], anchor: { kind: "box" }, unit: "em", strokes, frame: { w: 1, h: 1 } });
      }
    });
    return out;
  }
  function seedOf2(points, scale) {
    let h = 2166136261;
    for (const [x, y] of points) for (const n of [Math.round(x * scale), Math.round(y * scale)]) {
      h = Math.imul(h ^ n & 65535, 16777619);
      h = Math.imul(h ^ n >> 16 & 65535, 16777619);
    }
    return h >>> 0;
  }
  var rgbOf2 = (hex2) => [1, 3, 5].map((i) => parseInt(hex2.slice(i, i + 2), 16));
  var Field = class _Field {
    constructor(src, spot, layout) {
      this.layout = layout;
      const { box } = layout;
      this.draw = src.draw;
      this.group = src.index;
      this.act = src.act;
      this.legacy = src.legacy;
      this.scale = spot.scale;
      ({ ox: this.ox, oy: this.oy, sx: this.sx, sy: this.sy } = _Field.frameOf(src, spot, box));
      this.keep = src.legacy || src.unit !== "em" ? round2(4) : round2(2);
      const em = src.unit === "image" ? src.em ?? 1 : 1;
      const strokes = [];
      for (const s of src.strokes) {
        if (!isCan2(s.can) || !isCap2(s.cap)) continue;
        const rgb = rgbOf2(CANS[s.can]);
        let ci = this.palette.findIndex((c) => c[0] === rgb[0] && c[1] === rgb[1] && c[2] === rgb[2]);
        if (ci < 0) {
          this.palette.push(rgb);
          ci = this.palette.length - 1;
        }
        if (src.legacy) {
          const k = s.aspect * box.h / box.w;
          const pts = s.points.map(([x, y]) => [x * box.w, y * box.h]);
          strokes.push({ pts, r: CAPS[s.cap] * box.w / 2, k, ci, seed: seedOf2(s.points, 1e4), lengthEms: 0, widthEms: 0, shares: true });
        } else {
          const pts = s.points.map(([x, y]) => [this.ox + x * this.sx, this.oy + y * this.sy]);
          let length = 0;
          for (let i = 1; i < s.points.length; i++) length += Math.hypot(s.points[i][0] - s.points[i - 1][0], s.points[i][1] - s.points[i - 1][1]);
          strokes.push({ pts, r: CAPS_EM[s.cap] / 2 / em * this.sx, k: 1, ci, seed: seedOf2(s.points, 100), lengthEms: length * em, widthEms: CAPS_EM[s.cap], shares: false });
        }
      }
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const s of strokes) {
        const reach2 = s.r * REACHES2 + 1;
        for (const [x, y] of s.pts) {
          x0 = Math.min(x0, x - reach2);
          x1 = Math.max(x1, x + reach2);
          y0 = Math.min(y0, y - reach2 * s.k);
          y1 = Math.max(y1, y + reach2 * s.k);
        }
      }
      if (x0 === Infinity) [x0, y0, x1, y1] = [0, 0, -1, -1];
      this.cx0 = Math.max(0, Math.floor(x0 / CELL));
      this.cy0 = Math.max(0, Math.floor(y0 / CELL));
      const cx1 = Math.min(Math.ceil(box.w / CELL) - 1, Math.ceil(x1 / CELL)), cy1 = Math.min(Math.ceil(box.h / CELL) - 1, Math.ceil(y1 / CELL));
      this.gw = Math.max(0, cx1 - this.cx0 + 1);
      this.gh = Math.max(0, cy1 - this.cy0 + 1);
      const n = this.gw * this.gh;
      this.core = new Float32Array(n);
      this.halo = new Float32Array(n);
      this.dot = new Float32Array(n);
      this.coreColor = new Uint8Array(n);
      this.haloColor = new Uint8Array(n);
      this.touched = new Uint8Array(n);
      if (n > 0) for (const s of strokes) this.lay(s);
    }
    layout;
    /** Where the group's origin is on this screen, and how many px a unit of its is across and down. */
    ox;
    oy;
    sx;
    sy;
    /** How much placement shrank it (1 for a group that fits). */
    scale;
    draw;
    group;
    act;
    legacy;
    /** The decimals a press in its units is kept to. */
    keep;
    /** The cells' grid: the first cell's index across and down (a cell is `CELL` px), and its size. */
    cx0;
    cy0;
    gw;
    gh;
    core;
    halo;
    dot;
    coreColor;
    haloColor;
    touched;
    palette = [];
    /** How many times a pass of this field was drawn into its bitmap: a repaint with nothing pressed adds none. */
    rasters = 0;
    /** What was done to the field since it was laid, as `Wall.of` would replay it: a press is `[0, x, y, radius]`, a legacy cut `[1, k, rw, margin, n, ...x, y]`. */
    log = [];
    sprites = [null, null];
    stale = [true, true];
    drawn = [false, false];
    /** Where a group's origin is on this screen, and how many px a unit of it is across and down. */
    static frameOf(src, spot, box) {
      return src.legacy ? { ox: 0, oy: 0, sx: box.w, sy: box.h } : { ox: spot.x, oy: spot.y, sx: spot.unitPx * spot.scale, sy: spot.unitPx * spot.scale };
    }
    /** How many cells the field holds. */
    get cells() {
      return this.gw * this.gh;
    }
    /** The index of the cell holding the px point, or -1 outside the field. */
    at(x, y) {
      const cx = Math.floor(x / CELL) - this.cx0, cy = Math.floor(y / CELL) - this.cy0;
      return cx < 0 || cy < 0 || cx >= this.gw || cy >= this.gh ? -1 : cy * this.gw + cx;
    }
    /** The tenths of a coat the core holds at a px point (0 where clean or outside). */
    coatsAt(x, y) {
      const i = this.at(x, y);
      return i < 0 ? 0 : Math.round(this.core[i] * 100) / 100;
    }
    /** Whether the point is inked: the core holds `CLEAN` tenths or more there. */
    inked(x, y) {
      const i = this.at(x, y);
      return i >= 0 && this.core[i] >= CLEAN;
    }
    /** Whether any cell is inked. */
    inkedAny() {
      for (const v of this.core) if (v >= CLEAN) return true;
      return false;
    }
    /** Whether an inked cell lies within `r` px of the point. */
    inkedNear(x, y, r) {
      const x0 = Math.max(this.cx0, Math.floor((x - r) / CELL)), x1 = Math.min(this.cx0 + this.gw - 1, Math.floor((x + r) / CELL));
      const y0 = Math.max(this.cy0, Math.floor((y - r) / CELL)), y1 = Math.min(this.cy0 + this.gh - 1, Math.floor((y + r) / CELL));
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        if (this.core[(cy - this.cy0) * this.gw + cx - this.cx0] < CLEAN) continue;
        if (Math.hypot((cx + 0.5) * CELL - x, (cy + 0.5) * CELL - y) <= r) return true;
      }
      return false;
    }
    /** The px extent across of the inked cells in a band of rows (px, top to bottom), or null. */
    spanOf(top, bottom) {
      const y0 = Math.max(this.cy0, Math.floor(top / CELL)), y1 = Math.min(this.cy0 + this.gh - 1, Math.floor(bottom / CELL));
      let lo = Infinity, hi = -Infinity;
      for (let cy = y0; cy <= y1; cy++) for (let cx = 0; cx < this.gw; cx++) {
        if (this.core[(cy - this.cy0) * this.gw + cx] < CLEAN) continue;
        lo = Math.min(lo, (cx + this.cx0) * CELL);
        hi = Math.max(hi, (cx + this.cx0 + 1) * CELL);
      }
      return lo <= hi ? [lo, hi] : null;
    }
    /** Lays one stroke: the cells its core covers take `COATS.line` tenths once, the overspray and the speckle go beside them. */
    lay(s) {
      const { pts, r, k, ci } = s;
      const reach2 = r * OVERSPRAY.reach;
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const sx0 = Math.max(this.cx0, Math.floor((Math.min(...xs) - reach2) / CELL)), sx1 = Math.min(this.cx0 + this.gw - 1, Math.ceil((Math.max(...xs) + reach2) / CELL));
      const sy0 = Math.max(this.cy0, Math.floor((Math.min(...ys) - reach2 * k) / CELL)), sy1 = Math.min(this.cy0 + this.gh - 1, Math.ceil((Math.max(...ys) + reach2 * k) / CELL));
      if (sx1 >= sx0 && sy1 >= sy0) {
        const w = sx1 - sx0 + 1, mask = new Uint8Array(w * (sy1 - sy0 + 1)), over = new Float32Array(mask.length);
        for (let i = 0; i < pts.length; i++) {
          const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[i];
          const x0 = Math.max(sx0, Math.floor((Math.min(ax, bx) - reach2) / CELL)), x1 = Math.min(sx1, Math.ceil((Math.max(ax, bx) + reach2) / CELL));
          const y0 = Math.max(sy0, Math.floor((Math.min(ay, by) - reach2 * k) / CELL)), y1 = Math.min(sy1, Math.ceil((Math.max(ay, by) + reach2 * k) / CELL));
          const dx = bx - ax, dy = (by - ay) / k, l2 = dx * dx + dy * dy;
          for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
            const px = (cx + 0.5) * CELL, py = (cy + 0.5) * CELL / k;
            let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay / k) * dy) / l2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const d = Math.hypot(ax + t * dx - px, ay / k + t * dy - py), j = (cy - sy0) * w + cx - sx0;
            if (d <= r) mask[j] = 1;
            else if (d < reach2) {
              const f = 1 - (d - r) / (reach2 - r);
              over[j] = Math.max(over[j], COATS.line * f * f);
            }
          }
        }
        for (let j = 0; j < mask.length; j++) {
          const i = (Math.floor(j / w) + sy0 - this.cy0) * this.gw + j % w + sx0 - this.cx0;
          if (mask[j]) {
            this.core[i] = Math.min(COATS.most, this.core[i] + COATS.line);
            this.coreColor[i] = ci;
          } else if (over[j] > this.halo[i]) {
            this.halo[i] = over[j];
            this.haloColor[i] = ci;
          }
        }
      }
      this.speckle(s);
    }
    /** The speckle: dots past the overspray, from the stroke's own seed, so every screen has the same ones. */
    speckle(s) {
      const { pts, r, k } = s;
      const along = [0];
      for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], (pts[i][1] - pts[i - 1][1]) / k));
      const length = along.at(-1);
      const { w } = this.layout.box;
      const count = s.shares ? Math.min(MOST_SPECKLES, Math.round((length / w + 2 * r / w) * (2 * r / w) * SPECKLE_DENSITY)) : Math.min(MOST_SPECKLES, Math.round((s.lengthEms / DENSITY_EMS + s.widthEms / DENSITY_EMS) * (s.widthEms / DENSITY_EMS) * SPECKLE_DENSITY));
      const rng2 = mulberry32(s.seed);
      for (let n = 0; n < count; n++) {
        const t = rng2() * length, side = rng2() < 0.5 ? 0 : Math.PI, jitter = (rng2() - 0.5) * SPECKLE_FAR.tilt * 2, far = SPECKLE_FAR.from + rng2() * SPECKLE_FAR.span;
        rng2();
        const free = rng2() * Math.PI * 2;
        let lo = 1, hi = pts.length - 1;
        while (lo < hi) {
          const mid = lo + hi >> 1;
          if (along[mid] < t) lo = mid + 1;
          else hi = mid;
        }
        const i = Math.min(lo, pts.length - 1);
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i];
        const span = i > 0 ? along[i] - along[i - 1] : 0;
        const f = span > 0 ? Math.min(1, Math.max(0, (t - along[i - 1]) / span)) : 0;
        const cx = p0[0] + (p1[0] - p0[0]) * f, cy = (p0[1] + (p1[1] - p0[1]) * f) / k;
        const flat2 = length === 0 || p0[0] === p1[0] && p0[1] === p1[1];
        const angle = flat2 ? free : Math.atan2((p1[1] - p0[1]) / k, p1[0] - p0[0]) + Math.PI / 2 + side + jitter;
        const dist = r * far / (flat2 ? 1 : Math.cos(jitter));
        const at = this.at(cx + Math.cos(angle) * dist, (cy + Math.sin(angle) * dist) * k);
        if (at >= 0 && COATS.line > this.dot[at]) {
          this.dot[at] = COATS.line;
          this.haloColor[at] = s.ci;
        }
      }
    }
    /** One press: a disc of the sponge over the field, at a px point. */
    disc(x, y, radius) {
      this.log.push(0, x, y, radius);
      const R = 2 * radius;
      let changed = false;
      const x0 = Math.max(this.cx0, Math.floor((x - R) / CELL)), x1 = Math.min(this.cx0 + this.gw - 1, Math.floor((x + R) / CELL));
      const y0 = Math.max(this.cy0, Math.floor((y - R) / CELL)), y1 = Math.min(this.cy0 + this.gh - 1, Math.floor((y + R) / CELL));
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const dx = (cx + 0.5) * CELL - x, dy = (cy + 0.5) * CELL - y, q = 1 - (dx * dx + dy * dy) / (R * R);
        if (q <= 0) continue;
        const i = (cy - this.cy0) * this.gw + cx - this.cx0, amount = PRESS_TENTHS * q * q * q;
        if (this.halo[i] > 0) {
          this.halo[i] = Math.max(0, this.halo[i] - amount);
          changed = true;
        }
        if (this.dot[i] > 0) {
          this.dot[i] = Math.max(0, this.dot[i] - amount);
          changed = true;
        }
        const v = this.core[i];
        if (v <= 0) continue;
        this.core[i] = v - amount < CLEAN ? 0 : v - amount;
        this.touched[i] = 1;
        changed = true;
      }
      if (changed) this.stale[0] = this.stale[1] = true;
    }
    /** Replays what `log` holds, in order: the presses and cuts a wall is built from. */
    apply(ops) {
      for (let i = 0; i < ops.length; ) {
        if (ops[i] === 0) {
          this.disc(ops[i + 1], ops[i + 2], ops[i + 3]);
          i += 4;
          continue;
        }
        const n = ops[i + 4], pts = [];
        for (let j = 0; j < n; j++) pts.push([ops[i + 5 + 2 * j], ops[i + 6 + 2 * j]]);
        this.cut(pts, ops[i + 1], ops[i + 2], ops[i + 3]);
        i += 5 + 2 * n;
      }
    }
    /** An instant cut (a legacy wash), along a polyline in real px whose y is divided by `k` in the brush's space: the core within `rw`, the halo and speckle within `rw + margin`. */
    cut(pts, k, rw, margin) {
      this.log.push(1, k, rw, margin, pts.length);
      for (const [x, y] of pts) this.log.push(x, y);
      this.stale[0] = this.stale[1] = true;
      const reach2 = rw + margin;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[i];
        const x0 = Math.max(this.cx0, Math.floor((Math.min(ax, bx) - reach2) / CELL)), x1 = Math.min(this.cx0 + this.gw - 1, Math.ceil((Math.max(ax, bx) + reach2) / CELL));
        const y0 = Math.max(this.cy0, Math.floor((Math.min(ay, by) - reach2 * k) / CELL)), y1 = Math.min(this.cy0 + this.gh - 1, Math.ceil((Math.max(ay, by) + reach2 * k) / CELL));
        const dx = bx - ax, dy = (by - ay) / k, l2 = dx * dx + dy * dy;
        for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
          const px = (cx + 0.5) * CELL, py = (cy + 0.5) * CELL / k;
          let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay / k) * dy) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(ax + t * dx - px, ay / k + t * dy - py), j = (cy - this.cy0) * this.gw + cx - this.cx0;
          if (d <= rw) {
            this.core[j] = 0;
            this.halo[j] = 0;
            this.dot[j] = 0;
          } else if (d <= reach2 && this.core[j] < CLEAN) {
            this.halo[j] = 0;
            this.dot[j] = 0;
          }
        }
      }
    }
    /** The core's alpha at a cell: the can's coat, thinned once a press has touched it. */
    coreAlpha(i) {
      const v = this.core[i];
      if (v < CLEAN) return 0;
      return this.touched[i] ? CORE_ALPHA * Math.min(1, 0.35 + 0.65 * (v - CLEAN) / 10) : CORE_ALPHA;
    }
    /** The overspray's and speckle's alpha at a cell: seen only where the core is clean. */
    haloAlpha(i) {
      if (this.core[i] >= CLEAN) return 0;
      const a = OVERSPRAY.alpha * Math.min(1, this.halo[i] / COATS.line), b = SPECKLE_ALPHA * Math.min(1, this.dot[i] / COATS.line);
      return 1 - (1 - a) * (1 - b);
    }
    /** Draws a pass of the field (its halos, or its cores) onto `ctx` at the field's own bounds, a cell `CELL` px: from its bitmap, which is drawn again only if the field changed since. */
    drawTo(ctx, halos) {
      const p = halos ? 0 : 1;
      if (this.stale[p]) {
        this.drawn[p] = this.raster(halos, p);
        this.stale[p] = false;
      }
      const sprite = this.sprites[p];
      if (this.drawn[p] && sprite) ctx.drawImage(sprite, this.cx0 * CELL, this.cy0 * CELL, this.gw * CELL, this.gh * CELL);
    }
    /** Gives back the bitmap of pass `p`, if it holds one: its canvas is zero-sized, so the browser can free the pixels. */
    free(p) {
      const cv = this.sprites[p];
      if (cv) {
        cv.width = 0;
        cv.height = 0;
      }
      this.sprites[p] = null;
      this.stale[p] = true;
      this.drawn[p] = false;
    }
    /** Gives back both bitmaps, for a field that is dropped (a later paint would draw it again). */
    release() {
      this.free(0);
      this.free(1);
    }
    /** Draws pass `p` into its bitmap, a cell to a pixel; whether it holds any paint. */
    raster(halos, p) {
      this.rasters += 1;
      if (this.gw === 0 || this.gh === 0) return false;
      let some = false;
      for (let i = 0; i < this.gw * this.gh && !some; i++) some = (halos ? this.haloAlpha(i) : this.coreAlpha(i)) > 4e-3;
      if (!some) {
        this.free(p);
        return false;
      }
      const cv = this.sprites[p] ??= document.createElement("canvas");
      if (cv.width !== this.gw) cv.width = this.gw;
      if (cv.height !== this.gh) cv.height = this.gh;
      const g = cv.getContext("2d");
      if (!g) return false;
      const img = g.createImageData(this.gw, this.gh);
      let any = false;
      for (let i = 0; i < this.gw * this.gh; i++) {
        const a = halos ? this.haloAlpha(i) : this.coreAlpha(i);
        if (a <= 4e-3) continue;
        const [r, gr, b] = this.palette[halos ? this.haloColor[i] : this.coreColor[i]] ?? [0, 0, 0];
        img.data[i * 4] = r;
        img.data[i * 4 + 1] = gr;
        img.data[i * 4 + 2] = b;
        img.data[i * 4 + 3] = Math.round(a * 255);
        any = true;
      }
      if (any) g.putImageData(img, 0, 0);
      return any;
    }
  };
  var unitPx2 = (src, m, emPx) => src.unit === "image" && src.anchor.kind === "image" && m?.kind === "rect" && finite3(m.w) ? m.w : src.unit === "em" ? emPx : (src.em ?? 1) * emPx;
  var rOf = (src, cap) => isCap2(cap) ? CAPS_EM[cap] / 2 / (src.unit === "image" ? src.em ?? 1 : 1) : 0;
  function placements(srcs, layout) {
    const real = srcs.filter((s) => !s.legacy);
    const ms = real.map((s) => layout.measured?.(s) ?? null);
    const groups = real.map((s) => ({
      drawing: `${s.act}`,
      at: s.at,
      anchor: s.anchor,
      unit: s.unit,
      ...s.em !== void 0 ? { em: s.em } : {},
      strokes: s.strokes.map((st) => ({ points: st.points, r: rOf(s, st.cap) })),
      frame: s.frame
    }));
    const put = layout.emPx > 0 && validBox(layout.box) ? placeGroups(groups, ms, layout.box, layout.emPx) : real.map(() => ({ x: 0, y: 0, scale: 1 }));
    let at = 0;
    return srcs.map((s) => {
      if (s.legacy) return { x: 0, y: 0, scale: 1, unitPx: 1 };
      const p = put[at], m = ms[at];
      at++;
      return { ...p, unitPx: unitPx2(s, m, layout.emPx) };
    });
  }
  function fingerprint(src) {
    let h1 = 2166136261, h2 = 16777619;
    const mix = (n) => {
      h1 = Math.imul(h1 ^ n & 65535, 16777619);
      h1 = Math.imul(h1 ^ n >> 16 & 65535, 16777619);
      h2 = Math.imul(h2 + n | 0, 2246822507) ^ h2 >>> 13;
    };
    for (const s of src.strokes) {
      for (const ch of `${s.can}/${s.cap}`) mix(ch.charCodeAt(0));
      mix(s.aspect === void 0 ? -1 : Math.round(s.aspect * 1e4));
      for (const [x, y] of s.points) {
        mix(Math.round(x * 1e4));
        mix(Math.round(y * 1e4));
      }
      mix(-2);
    }
    for (const n of [src.at[0], src.at[1], src.em ?? 0, src.frame.w, src.frame.h]) mix(Math.round(n * 1e4));
    return `${h1 >>> 0}.${h2 >>> 0}`;
  }
  function keyOf(src, spot, layout) {
    if (src.draw === "") return null;
    return [src.draw, src.index, src.act, src.legacy ? 1 : 0, spot.x, spot.y, spot.scale, spot.unitPx, src.unit, layout.box.w, layout.box.h, layout.emPx, fingerprint(src)].join("|");
  }
  var BAND_REACH = ROW_PX / 2 + 2 * CELL;
  var sameLog = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  var Wall = class _Wall {
    constructor(layout, groups, keys) {
      this.layout = layout;
      this.groups = groups;
      keys.forEach((k, i) => {
        if (k !== null && !this.at.has(k)) this.at.set(k, i);
      });
      this.spongePx = SPONGE_EM / 2 * layout.emPx;
      for (const f of groups) this.byKey.set(`${f.draw}/${f.group}`, f);
    }
    layout;
    groups;
    /** The sponge's radius, px: `SPONGE_EM / 2` ems of this screen's text. */
    spongePx;
    /** A group's sponge radius, px: the screen's, or for a legacy group `SPONGE / 2` of the box's width, as the server takes it. */
    radiusOf(f) {
      return f.legacy ? SPONGE / 2 * this.layout.box.w : this.spongePx;
    }
    /** How far from its center a press looks for paint to take from when there is none under it, px: the sponge's radius, or a little more where that is less than a sweep's band is deep (a legacy group on a narrow box), so every band the sweep reports has a press that reaches it. */
    reachOf(f) {
      const r = this.radiusOf(f);
      return Math.max(r, Math.min(BAND_REACH, 1.5 * r), Math.hypot(1.5 * CELL, r / (2 * PRESSES_PER_RADIUS) + CELL / 2));
    }
    /** Half the depth of a sweep's band, px: `ROW_PX / 2`, or less where a press cannot reach the farthest cell `spanOf` reports in a band that deep. */
    bandHalf() {
      let half = ROW_PX / 2;
      for (const f of this.groups) {
        const r = this.radiusOf(f), reach2 = this.reachOf(f);
        const along = r / (2 * PRESSES_PER_RADIUS) + CELL / 2;
        half = Math.min(half, Math.sqrt(Math.max(0, reach2 * reach2 - along * along)) - CELL / 2);
      }
      return Math.max(CELL, half);
    }
    /** The sweep's bands for a box `h` px tall: their centers, in shares of its height, top to bottom. Each is `2 * bandHalf()` deep or less (`ROW_PX` at most), and together they tile the box, so no paint lies between two. */
    bands(h) {
      if (!(h > 0)) return [0.5];
      const step = Math.min(ROW_PX, 2 * this.bandHalf());
      if (h <= step) return [0.5];
      const n = Math.ceil(h / step);
      return Array.from({ length: n }, (_, k) => Math.min((k + 0.5) * step, h - step / 2) / h);
    }
    byKey = /* @__PURE__ */ new Map();
    draft = null;
    at = /* @__PURE__ */ new Map();
    /**
     * The fields of `acts` against a layout, with the saved washes among them and then `chunks` replayed. Built over `prev` (the wall of the same post before), each of
     * its fields whose group, placement, box, text size and washes are the same is kept as it is, with its bitmaps; the others are laid again.
     */
    static of(acts, layout, chunks = [], prev = null) {
      const srcs = groupsOf(acts);
      const spots = placements(srcs, layout);
      const frames = srcs.map((s, i) => Field.frameOf(s, spots[i], layout.box));
      const radius = (i) => srcs[i].legacy ? SPONGE / 2 * layout.box.w : SPONGE_EM / 2 * layout.emPx;
      const index = /* @__PURE__ */ new Map();
      srcs.forEach((s, i) => index.set(`${s.draw}/${s.index}`, i));
      const logs = srcs.map(() => []);
      const presses = (draw, group, list) => {
        const i = index.get(`${draw}/${group}`);
        if (i === void 0) return;
        const f = frames[i], r = radius(i);
        for (const [u, v] of list) logs[i].push(0, f.ox + u * f.sx, f.oy + v * f.sy, r);
      };
      acts.forEach((a, at) => {
        if (a.kind !== "wash" || !record2(a.payload)) return;
        const p = a.payload;
        if (Array.isArray(p.cuts)) {
          for (const c of p.cuts) {
            if (!record2(c) || typeof c.draw !== "string" || !finite3(c.group)) continue;
            const list = pointsOf2(c.presses);
            if (list) presses(c.draw, c.group, list);
          }
        } else if (Array.isArray(p.strokes)) {
          const { box } = layout;
          for (const s of p.strokes) {
            if (!record2(s) || !finite3(s.aspect) || !(s.aspect > 0)) continue;
            const points = pointsOf2(s.points);
            if (!points) continue;
            const k = s.aspect * box.h / box.w, rw = OLD_SPONGE * box.w / 2;
            const margin = CAPS.fat * box.w / 2 * REACHES2 + 1;
            srcs.forEach((g, i) => {
              if (!g.legacy || g.act >= at) return;
              logs[i].push(1, k, rw, margin, points.length);
              for (const [x, y] of points) logs[i].push(x * box.w, y * box.h);
            });
          }
        }
      });
      for (const c of chunks) presses(c.draw, c.group, c.presses);
      const keys = srcs.map((s, i) => keyOf(s, spots[i], layout));
      const fields = srcs.map((s, i) => {
        const was = keys[i] === null ? void 0 : prev?.fieldOf(keys[i]);
        if (was && sameLog(was.log, logs[i])) return was;
        const f = new Field(s, spots[i], layout);
        f.apply(logs[i]);
        return f;
      });
      if (prev) {
        const kept = new Set(fields);
        for (const f of prev.groups) if (!kept.has(f)) f.release();
        prev.dropDraft();
      }
      return new _Wall(layout, fields, keys);
    }
    /** Gives back the bitmaps of the draft's fields, and forgets the draft. */
    dropDraft() {
      if (this.draft) for (const f of this.draft.fields) f.release();
      this.draft = null;
    }
    /** The field laid from a key, if this wall has one. */
    fieldOf(key) {
      const at = this.at.get(key);
      return at === void 0 ? void 0 : this.groups[at];
    }
    /** The fields of a drawing painted but not part of the wall (a draft): placed like any, never hit and never pressed. */
    fieldsOf(acts) {
      const srcs = groupsOf(acts);
      const spots = placements(srcs, this.layout);
      return srcs.map((s, i) => new Field(s, spots[i], this.layout));
    }
    /** Whether the wall has paint under the point: some group's core holds `CLEAN` tenths there. */
    hitAt(x, y) {
      for (let i = this.groups.length - 1; i >= 0; i--) if (this.groups[i].inked(x, y)) return true;
      return false;
    }
    /** Whether any group still has paint. */
    anyPaint() {
      return this.groups.some((f) => f.inkedAny());
    }
    /** Where, across, the wall still has paint in a band of rows (px): the union of the groups', or null. */
    spanOf(top, bottom) {
      let lo = Infinity, hi = -Infinity;
      for (const f of this.groups) {
        const s = f.spanOf(top, bottom);
        if (s) {
          lo = Math.min(lo, s[0]);
          hi = Math.max(hi, s[1]);
        }
      }
      return lo <= hi ? [lo, hi] : null;
    }
    /** The top group a press at a px point goes to: the topmost with paint under the point, else the topmost with paint within the press's reach (`reachOf`). */
    topAt(x, y) {
      for (let i = this.groups.length - 1; i >= 0; i--) if (this.groups[i].inked(x, y)) return this.groups[i];
      for (let i = this.groups.length - 1; i >= 0; i--) if (this.groups[i].inkedNear(x, y, this.reachOf(this.groups[i]))) return this.groups[i];
      return null;
    }
    /** One press of the sponge at a px point: it thins the top group with paint there, and says what it took in that group's units; null when there was none. */
    press(x, y) {
      return this.pressed(x, y)?.press ?? null;
    }
    pressed(x, y) {
      const f = this.topAt(x, y);
      if (!f) return null;
      const r = this.radiusOf(f);
      f.disc(x, y, r);
      return { press: { draw: f.draw, group: f.group, u: f.keep((x - f.ox) / f.sx), v: f.keep((y - f.oy) / f.sy) }, r };
    }
    /** A sponge pass: presses every third of the radius along the way from the last point to `to` (the first press at the first point); a press on a legacy group is spaced by that group's radius. */
    walk(w, to) {
      const out = [];
      let step = this.spongePx / PRESSES_PER_RADIUS;
      const take = (p) => {
        const made2 = this.pressed(p[0], p[1]);
        if (made2) {
          out.push(made2.press);
          step = made2.r / PRESSES_PER_RADIUS;
        }
        return step;
      };
      if (!w.last) {
        w.left = take(to);
        w.last = to;
        return out;
      }
      const [ax, ay] = w.last, len = Math.hypot(to[0] - ax, to[1] - ay);
      let d = w.left;
      while (d <= len) {
        const t = d / len;
        d += take([ax + t * (to[0] - ax), ay + t * (to[1] - ay)]);
      }
      w.left = d - len;
      w.last = to;
      return out;
    }
    /** Paints the wall's fields, and a draft's after them, onto `ctx` (density `q`, set by the caller): the halos of all, then the cores in wall order. Each field is drawn from its bitmap, laid again only if it changed. */
    paint(ctx, q, draft = null) {
      const { box } = this.layout;
      if (this.draft && this.draft.act !== draft) this.dropDraft();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      if (!validBox(box) || !(ctx.canvas.width > 0 && ctx.canvas.height > 0) || !(q > 0)) return;
      if (draft && !this.draft) this.draft = { act: draft, fields: this.fieldsOf([draft]) };
      const fields = draft ? [...this.groups, ...this.draft.fields] : this.groups;
      ctx.setTransform(q, 0, 0, q, 0, 0);
      ctx.imageSmoothingEnabled = true;
      for (const halos of [true, false]) for (const f of fields) f.drawTo(ctx, halos);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  };
  var made = /* @__PURE__ */ new WeakMap();
  function wallFor(acts, box, emPx) {
    const key = `${box.w}x${box.h}@${emPx}`, had = made.get(acts);
    if (had && had.key === key) return had.wall;
    const wall = Wall.of(acts, { box, emPx });
    made.set(acts, { key, wall });
    return wall;
  }
  var DEFAULT_EM_PX = 15;
  function paintWall(ctx, box, density, wall, draft = null) {
    const w = wall instanceof Wall ? wall : validBox(box) ? wallFor(wall, box, DEFAULT_EM_PX) : null;
    if (!w || !validBox(box)) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      return;
    }
    w.paint(ctx, wallDensity(box, density), draft);
  }

  // docs/research/2026-12-13-graffiti-paint/mock/mock.ts
  var W = 640;
  var H = 300;
  var EM = 15;
  var BOX2 = { w: W / EM, h: H / EM };
  var ems = (pts) => pts.map(([x, y]) => [Math.round((x - 0.5) * BOX2.w * 100) / 100, Math.round((y - 0.5) * BOX2.h * 100) / 100]);
  var wave = (y, x0, x1, amp, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [x0 + (x1 - x0) * t, y + amp * Math.sin(t * Math.PI * 2)];
  });
  var loop = (cx, cy, rx, ry, n = 28) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n * Math.PI * 2.15;
    return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
  });
  var ACTS = [{ kind: "draw", id: "a", payload: { box: BOX2, groups: [{ at: [0.5, 0.5], anchor: { kind: "box" }, unit: "em", strokes: [
    { can: "red", cap: "fat", points: ems(wave(0.3, 0.05, 0.6, 0.12)) },
    { can: "cyan", cap: "fat", points: ems(wave(0.68, 0.25, 0.93, 0.1)) },
    { can: "yellow", cap: "stock", points: ems(loop(0.78, 0.3, 0.1, 0.18)) },
    { can: "black", cap: "skinny", points: ems(wave(0.5, 0.08, 0.5, 0.05, 40)) },
    { can: "silver", cap: "fat", points: ems([[0.1, 0.8], [0.2, 0.62], [0.3, 0.86]]) },
    { can: "pink", cap: "stock", points: ems([[0.62, 0.86], [0.63, 0.86]]) }
  ] }] } }];
  var q0 = new URLSearchParams(location.search);
  var flat = ACTS[0].payload.groups[0].strokes.map((s) => ({ ...s, points: s.points.map(([x, y]) => [x * EM + W / 2, y * EM + H / 2]) }));
  for (const post of document.querySelectorAll(".post")) {
    const canvas = post.querySelector("canvas");
    const q = wallDensity({ w: W, h: H }, 2);
    canvas.width = Math.ceil(W * q);
    canvas.height = Math.ceil(H * q);
    const ctx = canvas.getContext("2d");
    if (post.dataset.paint === "wet") paint2(ctx, W, H, q, EM, flat, { drips: q0.get("drips") !== "0", light: q0.get("light") !== "0", mist: q0.get("mist") !== "0" });
    else paintWall(ctx, { w: W, h: H }, 2, ACTS);
  }
  var N = 5;
  var TIP = { x: 0.5, y: 0.14 };
  function can(color2, col, row2, cls = "") {
    const el = document.createElement("span");
    el.className = `can ${cls}`;
    el.style.setProperty("--c", color2);
    el.style.setProperty("--px", `${col / (N - 1) * 100}%`);
    el.style.setProperty("--py", `${row2 / (N - 1) * 100}%`);
    el.append(document.createElement("i"), document.createElement("b"));
    return el;
  }
  var row = document.getElementById("cans");
  var colors = Object.values(CANS);
  for (const c of colors.slice(0, 5)) {
    const s = document.createElement("span");
    s.className = "old";
    s.innerHTML = `<svg viewBox="${CAN_VIEWBOX}">${canMarkup(c)}</svg>`;
    row.append(s);
  }
  for (const c of colors) row.append(can(c, 2, 4));
  var pose = (post, x, y) => {
    const r = post.getBoundingClientRect();
    const at = (s) => Math.round(Math.min(1, Math.max(0, s)) * (N - 1));
    return { col: at((x - r.left) / r.width), row: at((y - r.top) / r.height) };
  };
  var cursor = can("#22c7f0", 2, 2, "cursor");
  cursor.hidden = true;
  document.body.append(cursor);
  for (const post of document.querySelectorAll('.post[data-paint="wet"]')) {
    post.addEventListener("pointermove", (e) => {
      const p = pose(post, e.clientX, e.clientY);
      cursor.hidden = false;
      cursor.style.setProperty("--px", `${p.col / (N - 1) * 100}%`);
      cursor.style.setProperty("--py", `${p.row / (N - 1) * 100}%`);
      cursor.style.transform = `translate(${e.clientX - 72 * TIP.x}px, ${e.clientY - 72 * TIP.y}px)`;
    });
    post.addEventListener("pointerleave", () => {
      cursor.hidden = true;
    });
    if (q0.get("pins") === "1") for (const [u, v, c] of [[0.08, 0.15, "#e8202a"], [0.5, 0.12, "#ffd200"], [0.93, 0.15, "#7ed321"], [0.07, 0.75, "#ff3d9a"], [0.5, 0.7, "#22c7f0"], [0.93, 0.72, "#7c3aed"]]) {
      const el = can(c, Math.round(u * (N - 1)), Math.round(v * (N - 1)), "pinned");
      el.style.left = `${u * W - 72 * TIP.x}px`;
      el.style.top = `${v * H - 72 * TIP.y}px`;
      post.append(el);
    }
  }
})();
