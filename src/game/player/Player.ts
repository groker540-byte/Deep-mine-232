import Phaser from 'phaser';
import { PLAYER } from '../config/gameConfig';

export class Player extends Phaser.Physics.Arcade.Sprite {
  facing: 1 | -1 = 1;
  mining = false;
  private swingUntil = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'miner', 'idle0');
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(18, 28);
    body.setOffset(7, 4);
    body.setMaxVelocityY(PLAYER.maxFall);
    this.setCollideWorldBounds(true);
    this.setDepth(10);
  }

  swing(): void { this.swingUntil = this.scene.time.now + 280; }

  tick(time: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    let key: string;
    if (this.mining || time < this.swingUntil) key = 'mine';
    else if (!body.blocked.down) key = body.velocity.y < 0 ? 'jump' : 'fall';
    else if (Math.abs(body.velocity.x) > 10) key = 'walk';
    else key = 'idle';
    this.setFlipX(this.facing < 0);
    this.anims.play(key, true);
  }
}
