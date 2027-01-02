/**
 * The pictures Deplatformer's tower paints for itself (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): its one canvas helper,
 * and the sky, column, floor, emoji, ad and avatar faces drawn on it. Every draw is the bench's. A page that cannot draw (jsdom) gets
 * a blank canvas, never a throw.
 */
import { CanvasTexture, SRGBColorSpace } from 'three';
import { chance } from './tower.ts';
import type { Skin } from './skin.ts';

export type Pen = CanvasRenderingContext2D;

export function canvas(w: number, h: number, draw?: (x: Pen) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = draw && c.getContext('2d');
  if (draw && x) draw(x);
  return c;
}

/** A canvas as a texture in the page's color space. */
export function texture(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const FONTS = 'Verdana,"DejaVu Sans",sans-serif';
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

/** The sky behind it all: a fall from the top to the horizon, with clouds by day and stars by night. */
export function skyTexture(skin: Skin): CanvasTexture {
  return texture(canvas(1024, 512, (x) => {
    const [w, h] = [1024, 512];
    const g = x.createLinearGradient(0, 0, 0, h * 0.72);
    g.addColorStop(0, skin.sky[0]);
    g.addColorStop(1, skin.sky[1]);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    const r = chance(skin.dark ? 8 : 5);
    if (skin.dark) {
      for (let i = 0; i < 260; i++) {
        x.fillStyle = `rgb(190 215 255/${0.3 + r() * 0.7})`;
        x.fillRect(r() * w, r() * h * 0.7, 2, 2);
      }
      return;
    }
    x.fillStyle = 'rgb(255 255 255/.75)';
    for (let i = 0; i < 16; i++) {
      const cx = r() * w, cy = h * (0.2 + r() * 0.42), k = 14 + r() * 22;
      for (let j = 0; j < 5; j++) {
        x.beginPath();
        x.ellipse(cx + (j - 2) * k * 0.8, cy + Math.abs(j - 2) * k * 0.14, k, k * 0.55, 0, 0, 7);
        x.fill();
      }
    }
  }));
}

/** The column: four panels round it, each wearing the author's avatar once it is in. */
export function columnCanvas(skin: Skin, avatar: CanvasImageSource | null, into = canvas(1024, 512)): HTMLCanvasElement {
  const x = into.getContext('2d');
  if (!x) return into;
  x.fillStyle = skin.deep;
  x.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 4; i++) {
    x.fillStyle = skin.trim;
    x.fillRect(i * 256, 0, 10, 512);
    if (!avatar) continue;
    x.drawImage(avatar, i * 256 + 58, 90, 150, 150);
    x.strokeStyle = skin.ink;
    x.lineWidth = 6;
    x.strokeRect(i * 256 + 58, 90, 150, 150);
  }
  x.fillStyle = skin.trim;
  x.fillRect(0, 0, 1024, 26);
  x.fillRect(0, 330, 1024, 12);
  return into;
}

/** The floor's top: rings and ticks, a clock's face. */
export function floorCanvas(skin: Skin, into = canvas(512, 512)): HTMLCanvasElement {
  const x = into.getContext('2d');
  if (!x) return into;
  x.fillStyle = skin.floor;
  x.fillRect(0, 0, 512, 512);
  x.strokeStyle = skin.trim;
  x.lineWidth = 6;
  for (const k of [90, 170, 250]) {
    x.beginPath();
    x.arc(256, 256, k, 0, 7);
    x.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    x.beginPath();
    x.moveTo(256 + Math.cos(a) * 205, 256 + Math.sin(a) * 205);
    x.lineTo(256 + Math.cos(a) * 240, 256 + Math.sin(a) * 240);
    x.stroke();
  }
  return into;
}

export const emojiTexture = (emoji: string): CanvasTexture => texture(canvas(128, 128, (x) => {
  x.font = `96px ${EMOJI}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(emoji, 64, 70);
}));

export const dotTexture = (): CanvasTexture => texture(canvas(32, 32, (x) => {
  x.fillStyle = '#fff';
  x.beginPath();
  x.arc(16, 16, 15, 0, 7);
  x.fill();
}));

/** The head's face: the avatar over the whole side that faces the camera, or a plain one. */
export function faceCanvas(avatar: CanvasImageSource | null, into = canvas(512, 512)): HTMLCanvasElement {
  const x = into.getContext('2d');
  if (!x) return into;
  x.clearRect(0, 0, 512, 512);
  if (avatar) {
    x.drawImage(avatar, 0, 0, 512, 512);
    return into;
  }
  x.fillStyle = '#c9a26b';
  x.fillRect(0, 0, 512, 512);
  x.fillStyle = '#3a2a16';
  for (const at of [188, 324]) {
    x.beginPath();
    x.ellipse(at, 216, 26, 40, 0, 0, 7);
    x.fill();
  }
  x.strokeStyle = '#3a2a16';
  x.lineWidth = 18;
  x.lineCap = 'round';
  x.beginPath();
  x.arc(256, 292, 80, 0.5, Math.PI - 0.5);
  x.stroke();
  return into;
}

/** The five windows AdFlock puts up, in the card's own looks, with the bench's words. */
export const ADS = [
  { look: ['#c0c0c0', '#000080', '#fff', '#000', '#404040'], title: 'WARNING', art: '\u26a0\ufe0f', text: 'Your platform may be running SLOW', cta: 'Speed it up', mono: false },
  { look: ['#ffff00', '#ff00ff', '#000', '#c00000', '#ff00ff'], title: '!!! WINNER !!!', art: '\u{1f389}', text: 'You are climber number 1,000,000', cta: 'CLAIM', mono: false },
  { look: ['#ffffff', '#1f6f4a', '#fff', '#222', '#cccccc'], title: 'new message', art: '\u{1f4ac}', text: 'hey. nice jumping. is there a husband', cta: 'Reply', mono: false },
  { look: ['#05050c', '#3a0a6a', '#ff66ff', '#ccffee', '#6b6bff'], title: 'STAR KEYGEN 1.0', art: '\u2b50', text: 'why climb. generate the star', cta: 'GENERATE', mono: true },
  { look: ['#ffffff', '#f2f2f2', '#595959', '#222', '#dddddd'], title: 'Sponsored', art: '\u{1f45f}', text: 'Doctors hate these double jump shoes', cta: 'Shop now', mono: false },
] as const;

export function adTexture(n: number): CanvasTexture {
  const a = ADS[n % ADS.length]!;
  return texture(canvas(560, 520, (x) => {
    const [w, h] = [560, 520];
    const [bg, bar, on, ink, edge] = a.look;
    const font = a.mono ? '"Courier New",monospace' : FONTS;
    x.fillStyle = edge;
    x.fillRect(0, 0, w, h);
    x.fillStyle = bg;
    x.fillRect(8, 8, w - 16, h - 16);
    x.fillStyle = bar;
    x.fillRect(12, 12, w - 24, 84);
    x.fillStyle = on;
    x.font = `bold 40px ${font}`;
    x.textBaseline = 'middle';
    x.fillText(a.title, 28, 56, w - 150);
    x.fillStyle = '#c0c0c0';
    x.fillRect(w - 98, 20, 76, 68);
    x.strokeStyle = '#404040';
    x.lineWidth = 5;
    x.strokeRect(w - 98, 20, 76, 68);
    x.strokeStyle = '#000';
    x.lineWidth = 11;
    x.beginPath();
    x.moveTo(w - 80, 36);
    x.lineTo(w - 40, 72);
    x.moveTo(w - 40, 36);
    x.lineTo(w - 80, 72);
    x.stroke();
    x.textAlign = 'center';
    x.font = `112px ${EMOJI}`;
    x.fillText(a.art, w / 2, 178);
    x.fillStyle = ink;
    x.font = `bold 40px ${font}`;
    const lines = [''];
    for (const word of a.text.split(' ')) {
      const line = `${lines.at(-1)} ${word}`.trim();
      if (x.measureText(line).width > w - 70) lines.push(word);
      else lines[lines.length - 1] = line;
    }
    lines.forEach((l, i) => x.fillText(l, w / 2, 278 + i * 48));
    x.fillStyle = '#1a55c4';
    x.fillRect(w / 2 - 160, 424, 320, 70);
    x.fillStyle = '#fff';
    x.fillText(a.cta, w / 2, 461, 300);
  }));
}
