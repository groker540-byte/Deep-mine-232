import Phaser from 'phaser';
import { PLAYER } from '../config/gameConfig';
import { moveX, wantsJump } from '../input/InputState';
import { Player } from './Player';

export class PlayerController {
  private coyote = 0;
  private buffer = 0;
  private wasJump = false;

  constructor(private player: Player) {}

  update(delta: number): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const mx = moveX();
    body.setVelocityX(mx * PLAYER.speed);
    if (mx !== 0) this.player.facing = mx > 0 ? 1 : -1;

    if (body.blocked.down) this.coyote = 110; else this.coyote -= delta;
    const jump = wantsJump();
    if (jump && !this.wasJump) this.buffer = 120; else this.buffer -= delta;
    if (this.buffer > 0 && this.coyote > 0) {
      body.setVelocityY(-PLAYER.jump);
      this.buffer = 0;
      this.coyote = 0;
    }
    if (!jump && body.velocity.y < -140) body.setVelocityY(-140); // короткий прыжок при раннем отпускании
    this.wasJump = jump;
  }
}
