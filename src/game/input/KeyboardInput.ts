import Phaser from 'phaser';
import { inputState } from './InputState';

// A/D, стрелки — движение; Space — прыжок; S/W (↓/↑) — направление копания; E/F — копать; ЛКМ — копать выбранный блок;
// T — включить/выключить авто-добычу (если куплена).
export class KeyboardInput {
  private k: Record<string, Phaser.Input.Keyboard.Key>;

  constructor(scene: Phaser.Scene, private onToggleAuto?: () => void) {
    this.k = scene.input.keyboard!.addKeys('A,D,W,S,LEFT,RIGHT,UP,DOWN,SPACE,E,F,T') as Record<string, Phaser.Input.Keyboard.Key>;
  }

  update(): void {
    const k = this.k, s = inputState.kb;
    s.left = k.A.isDown || k.LEFT.isDown;
    s.right = k.D.isDown || k.RIGHT.isDown;
    s.up = k.W.isDown || k.UP.isDown;
    s.down = k.S.isDown || k.DOWN.isDown;
    s.jump = k.SPACE.isDown;
    s.mine = k.E.isDown || k.F.isDown;
    if (Phaser.Input.Keyboard.JustDown(k.T)) this.onToggleAuto?.();
  }
}
