import Phaser from 'phaser';
import { TILE } from '../config/gameConfig';
import { MineWorld } from '../world/MineWorld';
import { Block } from '../world/Block';
import { Player } from '../player/Player';
import { GameState } from '../state/GameState';
import { PickaxeDef, canMine, minPickaxeFor } from '../upgrades/Pickaxe';
import { BLOCKS } from '../world/BlockRegistry';
import { aimY, inputState, wantsMine } from '../input/InputState';
import { Cell, IdleReason, REACH_PAD, evaluate, planAutoMine, PlanContext } from './AutoMinePlanner';
import { DropSystem } from './DropSystem';

const AUTO_SCAN_MS = 250;
const AUTO_NOTICE_MS = 8000;
const AUTO_TEXT: Record<Exclude<IdleReason, 'ok' | 'no_targets'>, string> = {
  storage_full: 'Авто-добыча остановлена: рюкзак полон',
  unsafe: 'Авто-добыча: безопасных блоков нет',
  trapped: 'Персонаж в замкнутом месте — нажмите ВВЕРХ',
};

export class MiningSystem {
  target: Cell | null = null;
  private cooldown = 0;
  private autoCell: Cell | null = null;
  private autoTimer = 0;
  private warnAt = 0;
  private autoNoticeAt = 0;
  private autoReason: IdleReason = 'ok';
  private cracks = new Map<number, Phaser.GameObjects.Image>();
  private pool: Phaser.GameObjects.Image[] = [];
  private marker: Phaser.GameObjects.Rectangle;
  private emitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private cam: Phaser.Cameras.Scene2D.Camera;

  constructor(
    private scene: Phaser.Scene,
    private world: MineWorld,
    private layer: Phaser.Tilemaps.TilemapLayer,
    private player: Player,
    private state: GameState,
    private drops: DropSystem,
  ) {
    this.cam = scene.cameras.main;
    this.marker = scene.add.rectangle(0, 0, TILE, TILE).setOrigin(0).setDepth(8).setVisible(false)
      .setStrokeStyle(2, 0xffffff, 0.9).setFillStyle(0xffffff, 0.08);
    this.emitter = scene.add.particles(0, 0, 'px', {
      lifespan: { min: 300, max: 650 },
      speed: { min: 40, max: 160 },
      angle: { min: 200, max: 340 },
      gravityY: 520,
      scale: { start: 2, end: 0 },
      emitting: false,
    }).setDepth(9);
  }

  update(delta: number): void {
    this.cooldown -= delta;
    const up = this.state.upgrades;
    const pick = up.pickaxe;
    let cell: Cell | null = null;

    if (inputState.mouse.down || wantsMine()) {
      cell = this.manualCell();
      this.autoCell = null;
    } else if (up.autoMineUnlocked && up.autoMineOn) {
      cell = this.autoTarget(delta, pick);
    } else {
      this.autoCell = null;
      this.setAutoReason('ok');
    }

    this.target = cell;
    this.player.mining = false;
    this.marker.setVisible(false);
    if (!cell) return;
    const block = this.world.get(cell.x, cell.y);
    if (!block) return;

    const cx = cell.x * TILE + TILE / 2, cy = cell.y * TILE + TILE / 2;
    const pb = this.player.body as Phaser.Physics.Arcade.Body;
    const dist = Phaser.Math.Distance.Between(pb.center.x, pb.center.y, cx, cy);
    const inReach = dist <= (pick.reach + REACH_PAD) * TILE;
    const canBreak = canMine(pick, block.def);
    this.marker.setPosition(cell.x * TILE, cell.y * TILE).setVisible(true)
      .setStrokeStyle(2, inReach && canBreak ? 0xffffff : 0xff5544, 0.9);
    if (!inReach) return;

    if (!canBreak) {
      if (this.scene.time.now > this.warnAt) {
        this.warnAt = this.scene.time.now + 2000;
        const need = minPickaxeFor(block.def);
        this.state.notify(need ? `${block.def.name}: нужна ${need.name}` : `${block.def.name}: не добывается`);
        this.state.sound.error();
      }
      return;
    }

    if (Math.abs(cx - pb.center.x) > 10) this.player.facing = cx > pb.center.x ? 1 : -1;
    this.player.mining = true;
    if (this.cooldown <= 0) this.swing(block, pick);
  }

  /** Цель ручной добычи: блок под курсором (мышь) или блок в направлении взгляда/джойстика. */
  private manualCell(): Cell {
    if (inputState.mouse.down) {
      const wp = this.cam.getWorldPoint(inputState.mouse.x, inputState.mouse.y);
      return { x: Math.floor(wp.x / TILE), y: Math.floor(wp.y / TILE) };
    }
    const b = this.player.body as Phaser.Physics.Arcade.Body;
    const cx = Math.floor(b.center.x / TILE);
    const ay = aimY();
    if (ay > 0) return { x: cx, y: Math.floor((b.bottom + 1) / TILE) };
    if (ay < 0) return { x: cx, y: Math.floor((b.top - 1) / TILE) };
    return { x: cx + this.player.facing, y: Math.floor((b.bottom - 1) / TILE) };
  }

  private planContext(pick: PickaxeDef): PlanContext {
    const b = this.player.body as Phaser.Physics.Arcade.Body;
    return {
      world: this.world,
      px: b.center.x, py: b.center.y,
      feet: { x: Math.floor(b.center.x / TILE), y: Math.floor((b.bottom - 1) / TILE) },
      pick,
      canCollect: (id) => this.state.canCollect(id),
    };
  }

  /**
   * Цель авто-добычи. Каждые AUTO_SCAN_MS текущая цель перепроверяется (доступность, радиус, место в рюкзаке,
   * безопасность) и при необходимости выбирается новая. Пока персонаж в воздухе, не бьём — безопасность считается для стоячего.
   */
  private autoTarget(delta: number, pick: PickaxeDef): Cell | null {
    const grounded = (this.player.body as Phaser.Physics.Arcade.Body).blocked.down;
    if (this.autoCell && !this.world.get(this.autoCell.x, this.autoCell.y)) this.autoCell = null;
    this.autoTimer -= delta;
    if (this.autoTimer <= 0 && grounded) {
      this.autoTimer = AUTO_SCAN_MS;
      const ctx = this.planContext(pick);
      if (this.autoCell && evaluate(ctx, this.autoCell) !== 'ok') this.autoCell = null;
      if (!this.autoCell) {
        const plan = planAutoMine(ctx);
        this.autoCell = plan.cell;
        this.setAutoReason(plan.reason);
      } else this.setAutoReason('ok');
    }
    return grounded ? this.autoCell : null;
  }

  private setAutoReason(r: IdleReason): void {
    this.state.autoStatus = r;
    if (r === this.autoReason) return;
    this.autoReason = r;
    if (r === 'ok' || r === 'no_targets') return;
    if (this.scene.time.now < this.autoNoticeAt) return;
    this.autoNoticeAt = this.scene.time.now + AUTO_NOTICE_MS;
    this.state.notify(AUTO_TEXT[r]);
  }

  private swing(b: Block, pick: PickaxeDef): void {
    this.cooldown = 1000 / pick.speed;
    this.player.swing();
    const hp = this.world.damage(b, pick.damage);
    this.state.sound.hit();
    this.burst(b, 3);
    if (hp <= 0) this.breakBlock(b); else this.showCrack(b, hp);
  }

  private breakBlock(b: Block): void {
    this.world.remove(b.x, b.y);
    this.layer.removeTileAt(b.x, b.y);
    this.clearCrack(b.id);
    this.burst(b, 12);
    this.state.sound.breakBlock();
    this.drops.spawn(BLOCKS[b.def.id], b.x * TILE + TILE / 2, b.y * TILE + TILE / 2);
  }

  private burst(b: Block, n: number): void {
    this.emitter.setParticleTint(b.def.color);
    this.emitter.explode(n, b.x * TILE + TILE / 2, b.y * TILE + TILE / 2);
  }

  private showCrack(b: Block, hp: number): void {
    const frame = 'c' + Math.min(3, Math.floor((1 - hp / b.def.durability) * 4));
    let img = this.cracks.get(b.id);
    if (!img) {
      img = this.pool.pop() ?? this.scene.add.image(0, 0, 'cracks', frame).setOrigin(0).setDepth(5);
      this.cracks.set(b.id, img);
    }
    img.setPosition(b.x * TILE, b.y * TILE).setFrame(frame).setVisible(true);
  }

  private clearCrack(id: number): void {
    const img = this.cracks.get(id);
    if (!img) return;
    img.setVisible(false);
    this.pool.push(img);
    this.cracks.delete(id);
  }
}
