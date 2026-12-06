import Phaser from 'phaser';
import { TILE } from '../config/gameConfig';
import { GameState } from '../state/GameState';
import { Player } from '../player/Player';

export class Merchant {
  private sprite: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, private state: GameState, x: number, y: number) {
    this.sprite = scene.add.image(x, y, 'merchant').setOrigin(0.5, 1).setDepth(6);
    scene.add.text(x, y - 50, 'ТОРГОВЕЦ', { fontFamily: 'monospace', fontSize: '10px', color: '#ffd75a', fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(6).setResolution(2);
  }

  update(player: Player): void {
    const near = Math.abs(player.x - this.sprite.x) < 4.5 * TILE && Math.abs(player.y - this.sprite.y) < 4 * TILE;
    if (near !== this.state.nearMerchant) {
      this.state.nearMerchant = near;
      this.state.events.emit('changed');
    }
  }
}
