import { createOrbit, type HeadSpec } from '../../../../instances/divided-world/ui/heads-will-roll/orbit.ts';
import { createGravity, type Shown } from './gravity.ts';

const q = new URLSearchParams(location.search || (window as { MOCK_QUERY?: string }).MOCK_QUERY || '');
const W = Number(q.get('w') ?? 640), H = Number(q.get('h') ?? 250);
const tilt = q.get('tilt') === null ? undefined : Number(q.get('tilt')), fast = Number(q.get('fast') ?? 0), trailSeconds = Number(q.get('trail') ?? 14);
const seed = Number(q.get('seed') ?? 7);
const FACES: Record<string, string> = { laugh: '😂', skull: '💀', up: '👍', fire: '🔥', cry: '😭', clown: '🤡', eyes: '👀', react: '+' };
const few = q.get('few') === '1';
const heads: HeadSpec[] = few
  ? [{ id: 'laugh', count: 3 }, { id: 'skull', count: 1 }, { id: 'react', count: 0, react: true }]
  : [{ id: 'laugh', count: 9 }, { id: 'skull', count: 5 }, { id: 'up', count: 3 }, { id: 'fire', count: 2, local: true }, { id: 'cry', count: 1 }, { id: 'clown', count: 1 }, { id: 'eyes', count: 1 }, { id: 'react', count: 0, react: true }];
const WORDS = 'I have said it before and I will say it again: the board was better when nobody could find the search box. You all know I am right. Look at this thread. Look at what you have done to it.';

interface Stage { step(dt: number): void; shown(): Shown[] }
function stage(title: string, note: string, make: () => Stage): (dt: number, draw: boolean) => void {
  const wrap = document.createElement('section');
  wrap.innerHTML = `<h2>${title}</h2><p class="note">${note}</p><div class="post" style="width:${W}px;height:${H}px"><canvas width="${W * 2}" height="${H * 2}"></canvas><div class="words">${WORDS}</div><div class="heads"></div></div>`;
  document.body.append(wrap);
  const layer = wrap.querySelector('.heads') as HTMLElement, canvas = wrap.querySelector('canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const s = make();
  const nodes = new Map<string, HTMLElement>();
  const trails = new Map<string, { x: number; y: number; t: number }[]>();
  let clock = 0;
  return (dt, draw) => {
    s.step(dt); clock += dt;
    const all = s.shown();
    for (const p of all) {
      const tr = trails.get(p.id) ?? []; trails.set(p.id, tr);
      tr.push({ x: p.x, y: p.y, t: clock });
      while (tr.length > 0 && clock - tr[0]!.t > trailSeconds) tr.shift();
    }
    if (!draw) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (trailSeconds > 0) for (const p of all) {
      const tr = trails.get(p.id)!;
      for (let i = 1; i < tr.length; i++) {
        const a = 1 - (clock - tr[i]!.t) / trailSeconds;
        ctx.strokeStyle = p.sun ? `rgba(255,214,120,${a * 0.75})` : `rgba(150,200,255,${a * 0.6})`;
        ctx.lineWidth = p.sun ? 3 : 2;
        ctx.beginPath(); ctx.moveTo(tr[i - 1]!.x * 2, tr[i - 1]!.y * 2); ctx.lineTo(tr[i]!.x * 2, tr[i]!.y * 2); ctx.stroke();
      }
    }
    for (const p of all) {
      let el = nodes.get(p.id);
      if (!el) {
        el = document.createElement('div'); el.className = 'head' + (p.react ? ' react' : '') + (p.local ? ' local' : '');
        el.innerHTML = `<span>${FACES[p.id] ?? '?'}</span>`;
        el.style.width = el.style.height = `${p.size}px`; el.style.fontSize = `${Math.max(9, p.size * 0.82)}px`;
        layer.append(el); nodes.set(p.id, el);
      }
      el.style.transform = `translate(${p.x - p.size / 2}px, ${p.y - p.size / 2}px) scale(${p.scale})`;
      el.style.zIndex = String(p.rank);
      if (!p.react) (el.firstElementChild as HTMLElement).style.transform = `rotate(${p.angle}rad)`;
    }
  };
}

const box = { width: W, height: H };
if (q.get('sky') === '1') document.body.classList.add('sky');
const which = q.get('only');
const stages: ((dt: number, draw: boolean) => void)[] = [];
if (which !== 'gravity') stages.push(stage('Today', 'Suns drift in straight lines at one speed and turn at the walls; the rest go round them in circles at one speed.', () => {
  const o = createOrbit(box, { seed }); o.setHeads(heads);
  const sunIds = () => new Set(o.bodies().filter((b) => b.sun === null).map((b) => b.id));
  return { step: (dt) => o.step(dt), shown: () => { const ss = sunIds(); return o.project().map((p) => ({ ...p, sun: ss.has(p.id) })); } };
}));
const NAMES: Record<string, string> = { today: "Gravity, today's sizes", mid: 'Gravity, larger', jupiter: 'Gravity, a planet and its moons' };
if (which !== 'today') for (const sizing of (q.get('sizes') ?? 'today').split(',') as ('today' | 'mid' | 'jupiter')[]) stages.push(stage(NAMES[sizing] ?? sizing, q.get('note') ?? 'Every path is an ellipse: a head speeds up as it falls toward the middle and slows as it climbs away.', () => {
  const g = createGravity(box, heads, { seed, tiltDegrees: tilt, sizing, fill: q.get('fill') === '1', suns: Number(q.get('suns') ?? 2) });
  return { step: (dt) => g.step(dt), shown: () => g.project() };
}));
for (let t = 0; t < fast; t += 1 / 60) for (const s of stages) s(1 / 60, false);
let last: number | null = null;
const still = q.get('still') === '1';
function tick(t: number): void {
  const dt = last === null ? 0 : Math.min(0.05, (t - last) / 1000); last = t;
  for (const s of stages) s(still ? 0 : dt, true);
  if (!still) requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
