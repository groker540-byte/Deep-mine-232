import Phaser from 'phaser';
import { WORLD_PX_H, WORLD_PX_W } from '../config/gameConfig';

// Плавное следование, границы мира и целочисленный zoom (pixel-perfect).
export class CameraController {
  private cam: Phaser.Cameras.Scene2D.Camera;

  constructor(private scene: Phaser.Scene, target: Phaser.GameObjects.GameObject) {
    this.cam = scene.cameras.main;
    this.cam.setBounds(0, 0, WORLD_PX_W, WORLD_PX_H);
    this.cam.setBackgroundColor('#120d09');
    this.cam.roundPixels = true;
    this.cam.startFollow(target, true, 0.12, 0.12);
    this.applyZoom();
    scene.scale.on('resize', () => this.applyZoom());
  }

  private applyZoom(): void {
    const { width, height } = this.scene.scale;
    // ~10 блоков по ширине и ~8 по высоте как минимум
    const zoom = Math.max(1, Math.floor(Math.min(width / 320, height / 256)));
    this.cam.setZoom(zoom);
  }
}
