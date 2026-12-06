import Phaser from 'phaser';
import { TILE } from '../config/gameConfig';
import { GameState } from '../state/GameState';
import { Player } from '../player/Player';
import { BlockDef } from '../world/BlockRegistry';

const MAX_DROPS = 300;
const MAGNET_R = 56;
const PICK_R = 14;

// Предметы добычи лежат в мире физическими объектами. Если рюкзак полон — предмет остаётся на земле
// (и сохраняется), его можно подобрать позже. Ничего не пропадает бесследно.
export class DropSystem {
  private group: Phaser.Physics.Arcade.Group;
  private warnAt = 0;

  constructor(private scene: Phaser.Scene, private state: GameState, layer: Phaser.Tilemaps.TilemapLayer, private player: Player) {
    this.group = scene.physics.add.group({ allowGravity: true, collideWorldBounds: true, bounceY: 0.25, dragX: 260 });
    scene.physics.add.collider(this.group, layer);
  }

  spawn(def: BlockDef, x: number, y: number): void {
    if (!def.drop || Math.random() > def.dropChance) return;
    this.create(def.drop, x, y, true);
  }

  private create(id: string, x: number, y: number, pop: boolean): void {
    if (this.group.countActive(true) >= MAX_DROPS) {
      // Крайний случай: слишком много предметов в мире — отдаём напрямую
      this.state.collect(id, 1);
      return;
    }
    const s = this.group.create(x, y, 'item_' + id) as Phaser.Physics.Arcade.Image;
    s.setDepth(7).setData('id', id);
    (s.body as Phaser.Physics.Arcade.Body).setSize(12, 12, true);
    if (pop) s.setVelocity((Math.random() - 0.5) * 120, -120 - Math.random() * 60);
  }

  update(): void {
    const px = this.player.x, py = this.player.y;
    for (const o of this.group.getChildren() as Phaser.Physics.Arcade.Image[]) {
      if (!o.active) continue;
      const id = o.getData('id') as string;
      const b = o.body as Phaser.Physics.Arcade.Body;
      const dx = px - o.x, dy = py - o.y;
      const d2 = dx * dx + dy * dy;
      let magnet = false;
      if (d2 < MAGNET_R * MAGNET_R) {
        if (this.state.canCollect(id)) {
          if (d2 < PICK_R * PICK_R) {
            if (this.state.collect(id, 1) > 0) { o.destroy(); continue; }
          } else {
            magnet = true;
            this.scene.physics.moveToObject(o, this.player, 240);
          }
        } else if (this.scene.time.now > this.warnAt) {
          this.warnAt = this.scene.time.now + 2500;
          this.state.notify('Рюкзак полон — добыча осталась на земле');
        }
      }
      b.setAllowGravity(!magnet);
      if (!magnet && o.getData('mag')) b.setVelocity(0, 0);
      o.setData('mag', magnet);
    }
  }

  serialize(): { id: string; x: number; y: number }[] {
    return (this.group.getChildren() as Phaser.Physics.Arcade.Image[])
      .filter((o) => o.active)
      .map((o) => ({ id: o.getData('id') as string, x: Math.round(o.x), y: Math.round(o.y) }));
  }

  restore(list: { id: string; x: number; y: number }[]): void {
    for (const p of list ?? []) if (p && p.id) this.create(p.id, p.x, p.y, false);
  }

  get tile(): number { return TILE; }
}
