import Phaser from 'phaser';
import { GameState } from '../state/GameState';

export const COL = {
  btn: 0x7a5230, btnOff: 0x4a4038, border: 0xc99a4a,
  text: '#f4e4c1', dim: '#b89a74', good: '#9be37a', bad: '#ff7a6a', gold: '#ffd75a',
};

export function txt(
  scene: Phaser.Scene, x: number, y: number, str: string, size: number,
  color: string = COL.text, ox = 0, oy = 0, wrap?: number,
): Phaser.GameObjects.Text {
  return scene.add.text(Math.round(x), Math.round(y), str, {
    fontFamily: '"Courier New", monospace',
    fontSize: `${Math.round(size)}px`,
    color,
    fontStyle: 'bold',
    wordWrap: wrap ? { width: wrap } : undefined,
  }).setOrigin(ox, oy);
}

export function button(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, size: number,
  onClick: () => void, enabled = true, color: number = COL.btn,
): Phaser.GameObjects.Container {
  const c = scene.add.container(Math.round(x), Math.round(y));
  const bg = scene.add.rectangle(0, 0, Math.round(w), Math.round(h), enabled ? color : COL.btnOff)
    .setOrigin(0).setStrokeStyle(2, enabled ? COL.border : 0x6a5a48);
  const t = txt(scene, w / 2, h / 2, label, size, enabled ? COL.text : COL.dim, 0.5, 0.5);
  c.add([bg, t]);
  bg.setInteractive({ useHandCursor: enabled });
  bg.on('pointerdown', () => { if (enabled) onClick(); });
  return c;
}

export abstract class PanelBase {
  protected root: Phaser.GameObjects.Container;
  protected L = { x: 0, y: 0, w: 0, h: 0, s: 1 };
  open = false;

  constructor(protected scene: Phaser.Scene, protected state: GameState) {
    this.root = scene.add.container(0, 0).setDepth(50).setVisible(false);
  }

  layout(x: number, y: number, w: number, h: number, s: number): void {
    this.L = { x, y, w, h, s };
    this.refresh();
  }

  show(): void { this.open = true; this.root.setVisible(true); this.refresh(); }
  hide(): void { this.open = false; this.root.setVisible(false); this.onHide(); }
  protected onHide(): void { /* override */ }

  refresh(): void {
    this.root.removeAll(true);
    if (!this.open) return;
    const { x, y, w, h } = this.L;
    this.root.setPosition(Math.round(x), Math.round(y));
    this.root.add(this.scene.add.rectangle(0, 0, w, h, 0x24180f, 0.97).setOrigin(0).setStrokeStyle(3, COL.border).setInteractive());
    this.build();
  }

  protected abstract build(): void;
}
