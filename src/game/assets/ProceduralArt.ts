import Phaser from 'phaser';
import { TILE } from '../config/gameConfig';
import { ITEMS, ITEM_ORDER } from '../inventory/ItemRegistry';

type Ctx = CanvasRenderingContext2D;

function shade(c: number, f: number): string {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * f));
  const b = Math.min(255, Math.round((c & 255) * f));
  return `rgb(${r},${g},${b})`;
}

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx) => void): Phaser.Textures.CanvasTexture {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const t = scene.textures.createCanvas(key, w, h)!;
  draw(t.getContext());
  t.refresh();
  return t;
}

const rect = (ctx: Ctx, c: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

// ---------- Тайлы ----------
function drawBase(ctx: Ctx, r: () => number, base: number) {
  for (let gx = 0; gx < 16; gx++) for (let gy = 0; gy < 16; gy++) rect(ctx, shade(base, 0.86 + r() * 0.28), gx * 2, gy * 2, 2, 2);
  rect(ctx, shade(base, 1.2), 0, 0, 32, 2); rect(ctx, shade(base, 1.2), 0, 0, 2, 32);
  rect(ctx, shade(base, 0.7), 0, 30, 32, 2); rect(ctx, shade(base, 0.7), 30, 0, 2, 32);
}

function nuggets(ctx: Ctx, r: () => number, color: number, n: number) {
  for (let i = 0; i < n; i++) {
    const x = (1 + Math.floor(r() * 12)) * 2, y = (1 + Math.floor(r() * 12)) * 2, s = (2 + Math.floor(r() * 2)) * 2;
    rect(ctx, shade(color, 0.55), x, y, s, s);
    rect(ctx, shade(color, 1), x, y, s - 2, s - 2);
    rect(ctx, shade(color, 1.5), x, y, 2, 2);
  }
}

function makeTiles(scene: Phaser.Scene) {
  const stone = 0x7d7f86, dirt = 0x7a5230;
  const defs: { base: number; ore?: number; n?: number; grass?: boolean }[] = [
    { base: dirt }, { base: stone },
    { base: stone, ore: 0x1e1e24, n: 7 }, { base: stone, ore: 0xd8793a, n: 6 }, { base: stone, ore: 0xcdb4a0, n: 6 },
    { base: stone, ore: 0xf5c832, n: 5 }, { base: stone, ore: 0x5be3f0, n: 4 },
    { base: dirt, grass: true }, { base: 0x2b2b33 },
  ];
  canvas(scene, 'tiles', TILE * defs.length, TILE, (ctx) => {
    defs.forEach((d, i) => {
      const r = rng(i * 977 + 13);
      ctx.save();
      ctx.translate(i * TILE, 0);
      drawBase(ctx, r, d.base);
      if (d.ore) nuggets(ctx, r, d.ore, d.n ?? 5);
      if (d.grass) {
        for (let gx = 0; gx < 16; gx++) {
          const h = 2 + Math.floor(r() * 2);
          rect(ctx, shade(0x4f9a3a, 0.85 + r() * 0.3), gx * 2, 0, 2, h * 2);
        }
        rect(ctx, shade(0x3a7a2a, 1), 0, 6, 32, 2);
      }
      if (i === 8) for (let k = 0; k < 6; k++) rect(ctx, '#18181d', Math.floor(r() * 14) * 2, Math.floor(r() * 14) * 2, 4, 2);
      ctx.restore();
    });
  });
}

// ---------- Трещины ----------
function makeCracks(scene: Phaser.Scene) {
  const segs: number[][] = [
    [16, 16, 10, 8], [16, 16, 24, 12], [16, 16, 12, 26], [16, 16, 26, 24],
    [10, 8, 4, 6], [24, 12, 30, 8], [12, 26, 6, 30], [26, 24, 30, 30],
    [10, 8, 12, 2], [24, 12, 28, 18], [12, 26, 18, 31], [26, 24, 20, 28],
  ];
  const counts = [3, 5, 8, 12];
  const tex = canvas(scene, 'cracks', TILE * 4, TILE, (ctx) => {
    counts.forEach((n, f) => {
      for (let s = 0; s < n; s++) {
        const [x0, y0, x1, y1] = segs[s];
        const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (let t = 0; t <= steps; t++) {
          const x = Math.round(x0 + ((x1 - x0) * t) / steps), y = Math.round(y0 + ((y1 - y0) * t) / steps);
          rect(ctx, 'rgba(0,0,0,0.7)', f * TILE + x, y, 2, 2);
        }
      }
    });
  });
  for (let f = 0; f < 4; f++) tex.add('c' + f, 0, f * TILE, 0, TILE, TILE);
}

// ---------- Шахтёр ----------
interface Pose { by: number; lx: number; rx: number; ll: number; rl: number; arm: number; pick: number }

function drawMiner(ctx: Ctx, ox: number, p: Pose) {
  ctx.save();
  ctx.beginPath(); ctx.rect(ox, 0, 32, 32); ctx.clip();
  const R = (x: number, y: number, w: number, h: number, c: string) => rect(ctx, c, ox + x, y, w, h);
  const skin = '#f0b890', shirt = '#d0652f', pants = '#3a6ea5', boot = '#5a3a1e', helm = '#f2c230', by = p.by;
  R(12 + p.lx, 24, 4, 8 - p.ll, pants); R(11 + p.lx, 30 - p.ll, 6, 2, boot);
  R(17 + p.rx, 24, 4, 8 - p.rl, pants); R(16 + p.rx, 30 - p.rl, 6, 2, boot);
  R(12, 14 + by, 9, 5, shirt); R(12, 19 + by, 9, 5, pants); R(12, 19 + by, 9, 1, '#2a2a2a');
  R(13, 9 + by, 7, 5, skin); R(18, 11 + by, 1, 2, '#1b1b1b');
  R(12, 4 + by, 9, 5, helm); R(11, 8 + by, 11, 1, '#c9981a'); R(14, 4 + by, 4, 1, '#ffe27a');
  R(21, 5 + by, 3, 3, '#ececec'); R(24, 6 + by, 1, 1, '#fff6a0');
  const sx = 17, sy = 16 + by;
  const ax = Math.cos(p.arm), ay = Math.sin(p.arm);
  for (let t = 0; t <= 4; t++) R(Math.round(sx + ax * t) - 1, Math.round(sy + ay * t) - 1, 3, 3, shirt);
  const hx = sx + ax * 4, hy = sy + ay * 4;
  R(Math.round(hx) - 1, Math.round(hy) - 1, 3, 3, skin);
  const px = Math.cos(p.pick), py = Math.sin(p.pick);
  for (let t = 0; t <= 9; t++) R(Math.round(hx + px * t) - 1, Math.round(hy + py * t) - 1, 2, 2, '#8b5a2b');
  const ex = hx + px * 9, ey = hy + py * 9, nx = -py, ny = px;
  for (let t = -4; t <= 4; t++) R(Math.round(ex + nx * t) - 1, Math.round(ey + ny * t) - 1, 2, 2, Math.abs(t) >= 3 ? '#e8ecf2' : '#aab0ba');
  ctx.restore();
}

function makeMiner(scene: Phaser.Scene) {
  const base = { lx: 0, rx: 0, ll: 0, rl: 0, arm: 0.9, pick: -1.0, by: 0 };
  const frames: [string, Pose][] = [
    ['idle0', { ...base }], ['idle1', { ...base, by: 1 }],
    ['walk0', { ...base, lx: -2, rx: 2, rl: 1 }], ['walk1', { ...base, by: 1 }],
    ['walk2', { ...base, lx: 2, rx: -2, ll: 1 }], ['walk3', { ...base, by: 1 }],
    ['jump', { ...base, lx: -2, rx: 2, ll: 2, rl: 1, arm: -0.6, pick: -1.3 }],
    ['fall', { ...base, lx: -1, rx: 1, arm: 0.2, pick: -0.4 }],
    ['mine0', { ...base, lx: -1, rx: 1, arm: -1.0, pick: -1.9 }],
    ['mine1', { ...base, lx: -1, rx: 1, arm: 0.1, pick: -0.1 }],
    ['mine2', { ...base, lx: -1, rx: 1, by: 1, arm: 0.9, pick: 0.8 }],
  ];
  const tex = canvas(scene, 'miner', 32 * frames.length, 32, (ctx) => frames.forEach(([, p], i) => drawMiner(ctx, i * 32, p)));
  frames.forEach(([name], i) => tex.add(name, 0, i * 32, 0, 32, 32));

  const mk = (key: string, names: string[], frameRate: number) => {
    if (scene.anims.exists(key)) return;
    scene.anims.create({ key, frames: names.map((f) => ({ key: 'miner', frame: f })), frameRate, repeat: -1 });
  };
  mk('idle', ['idle0', 'idle1'], 2);
  mk('walk', ['walk0', 'walk1', 'walk2', 'walk3'], 10);
  mk('jump', ['jump'], 1);
  mk('fall', ['fall'], 1);
  mk('mine', ['mine0', 'mine1', 'mine2'], 14);
}

// ---------- Предметы, интерфейс, окружение ----------
function makeItems(scene: Phaser.Scene) {
  for (const id of ITEM_ORDER) {
    const c = ITEMS[id].color;
    canvas(scene, 'item_' + id, 16, 16, (ctx) => {
      const d = shade(c, 0.5), m = shade(c, 1), l = shade(c, 1.45);
      if (id === 'diamond') {
        const rows: number[][] = [[3, 5, 6], [4, 3, 10], [5, 2, 12], [6, 2, 12], [7, 3, 10], [8, 4, 8], [9, 5, 6], [10, 6, 4], [11, 7, 2]];
        rows.forEach(([y, x, w]) => rect(ctx, m, x, y, w, 1));
        rect(ctx, l, 4, 4, 3, 1); rect(ctx, l, 3, 5, 3, 2);
        rect(ctx, d, 8, 8, 4, 1); rect(ctx, d, 6, 10, 4, 1); rect(ctx, d, 7, 11, 2, 1);
      } else {
        rect(ctx, d, 3, 4, 10, 10); rect(ctx, d, 4, 3, 8, 12);
        rect(ctx, m, 4, 4, 8, 9);
        rect(ctx, l, 5, 5, 3, 2); rect(ctx, d, 10, 10, 2, 2);
      }
    });
  }
}

function makeMisc(scene: Phaser.Scene) {
  canvas(scene, 'px', 2, 2, (ctx) => rect(ctx, '#ffffff', 0, 0, 2, 2));
  canvas(scene, 'coin', 12, 12, (ctx) => {
    rect(ctx, '#a07410', 3, 0, 6, 12); rect(ctx, '#a07410', 0, 3, 12, 6); rect(ctx, '#a07410', 1, 1, 10, 10);
    rect(ctx, '#ffd75a', 2, 2, 8, 8); rect(ctx, '#fff2a8', 3, 3, 3, 2); rect(ctx, '#c9981a', 5, 4, 2, 5);
  });
  canvas(scene, 'bgwall', 64, 64, (ctx) => {
    const r = rng(4242);
    for (let gx = 0; gx < 16; gx++) for (let gy = 0; gy < 16; gy++) rect(ctx, shade(0x2c2018, 0.8 + r() * 0.35), gx * 4, gy * 4, 4, 4);
    for (let k = 0; k < 10; k++) rect(ctx, '#3a2c20', Math.floor(r() * 14) * 4, Math.floor(r() * 14) * 4, 8, 4);
  });
  canvas(scene, 'merchant', 48, 40, (ctx) => {
    rect(ctx, '#6b4423', 2, 12, 3, 20); rect(ctx, '#6b4423', 43, 12, 3, 20);
    rect(ctx, '#f0b890', 17, 14, 14, 10); rect(ctx, '#2f7d4a', 15, 10, 18, 5); rect(ctx, '#1f5a34', 13, 14, 22, 1);
    rect(ctx, '#1b1b1b', 21, 17, 2, 2); rect(ctx, '#1b1b1b', 27, 17, 2, 2); rect(ctx, '#a05a3a', 20, 21, 8, 1);
    rect(ctx, '#8a3b2a', 15, 24, 18, 8);
    rect(ctx, '#8b5a2b', 0, 28, 48, 12); rect(ctx, '#b07a3c', 0, 28, 48, 2); rect(ctx, '#5a3a1e', 0, 38, 48, 2);
    for (let i = 0; i < 6; i++) rect(ctx, i % 2 ? '#f2f2f2' : '#c0392b', i * 8, 2, 8, 10);
    rect(ctx, '#7a2a20', 0, 12, 48, 2);
    rect(ctx, '#ffd75a', 6, 25, 4, 3); rect(ctx, '#ffd75a', 38, 25, 4, 3);
  });
}

export function generateTextures(scene: Phaser.Scene): void {
  makeTiles(scene);
  makeCracks(scene);
  makeMiner(scene);
  makeItems(scene);
  makeMisc(scene);
}
