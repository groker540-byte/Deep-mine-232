import Phaser from 'phaser';
import { generateTextures } from '../assets/ProceduralArt';

// Внешних ассетов нет: вся пиксель-арт графика рисуется процедурно.
// Когда появятся файлы — загружайте их здесь через this.load.*
export class PreloadScene extends Phaser.Scene {
  constructor() { super('Preload'); }
  create(): void {
    this.add.text(this.scale.width / 2, this.scale.height / 2, 'DEEP MINE', { fontFamily: 'monospace', fontSize: '28px', color: '#ffd75a', fontStyle: 'bold' }).setOrigin(0.5);
    generateTextures(this);
    this.scene.start('Mine');
  }
}
