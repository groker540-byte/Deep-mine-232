import Phaser from 'phaser';
import { inputState } from './InputState';

// Виртуальный джойстик слева + кнопки прыжка/добычи справа. Поддерживает мультитач и удержание.
export class MobileControls {
  private root?: Phaser.GameObjects.Container;
  private thumb?: Phaser.GameObjects.Arc;
  private joyId = -1;
  private cx = 0;
  private cy = 0;
  private R = 50;
  private active = false;

  constructor(private scene: Phaser.Scene) {
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => { if (this.active && p.id === this.joyId) this.drag(p); });
    scene.input.on('pointerup', (p: Phaser.Input.Pointer) => { if (p.id === this.joyId) this.release(); });
  }

  build(w: number, h: number, s: number, botH: number): void {
    this.root?.destroy(true);
    this.release();
    inputState.mobile.jump = false;
    inputState.mobile.mine = false;
    const sc = this.scene;
    const R = Math.round(48 * s);
    this.R = R;
    this.cx = Math.round(R * 1.5);
    this.cy = Math.round(h - botH - R * 1.7);
    const root = sc.add.container(0, 0).setDepth(40);
    this.root = root;

    const base = sc.add.circle(this.cx, this.cy, R, 0x000000, 0.35).setStrokeStyle(3, 0xf4e4c1, 0.5);
    this.thumb = sc.add.circle(this.cx, this.cy, R * 0.45, 0xf4e4c1, 0.55);
    const zone = sc.add.zone(this.cx, this.cy, R * 3, R * 3).setInteractive();
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => { if (!this.active) return; this.joyId = p.id; this.drag(p); });
    root.add([base, this.thumb, zone]);

    const r = Math.round(34 * s);
    const mk = (x: number, y: number, label: string, key: 'jump' | 'mine') => {
      const c = sc.add.circle(x, y, r, 0x000000, 0.35).setStrokeStyle(3, 0xf4e4c1, 0.5).setInteractive();
      const t = sc.add.text(x, y, label, { fontFamily: 'monospace', fontSize: `${Math.round(11 * s)}px`, color: '#f4e4c1', fontStyle: 'bold' }).setOrigin(0.5);
      const set = (v: boolean) => {
        if (v && !this.active) return;
        inputState.mobile[key] = v;
        c.setFillStyle(v ? 0xffd75a : 0x000000, v ? 0.5 : 0.35);
      };
      c.on('pointerdown', () => set(true));
      c.on('pointerup', () => set(false));
      c.on('pointerout', () => set(false));
      root.add([c, t]);
    };
    mk(w - r * 1.4, this.cy + r * 0.3, 'ПРЫЖОК', 'jump');
    mk(w - r * 3.7, this.cy + r * 0.3, 'КОПАТЬ', 'mine');
    this.setVisible(this.active);
  }

  setVisible(v: boolean): void {
    this.active = v;
    this.root?.setVisible(v);
    if (!v) { this.release(); inputState.mobile.jump = false; inputState.mobile.mine = false; }
  }

  private drag(p: Phaser.Input.Pointer): void {
    let dx = p.x - this.cx, dy = p.y - this.cy;
    const d = Math.hypot(dx, dy);
    if (d > this.R) { dx = (dx / d) * this.R; dy = (dy / d) * this.R; }
    this.thumb?.setPosition(this.cx + dx, this.cy + dy);
    const nx = dx / this.R, ny = dy / this.R;
    inputState.mobile.moveX = Math.abs(nx) > 0.3 ? Math.sign(nx) : 0;
    inputState.mobile.aimY = ny > 0.55 ? 1 : ny < -0.55 ? -1 : 0;
  }

  private release(): void {
    this.joyId = -1;
    inputState.mobile.moveX = 0;
    inputState.mobile.aimY = 0;
    this.thumb?.setPosition(this.cx, this.cy);
  }
}
