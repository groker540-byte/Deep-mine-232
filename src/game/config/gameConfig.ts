import Phaser from 'phaser';
import { PLAYER } from './constants';

// Все константы вынесены в constants.ts (без Phaser); здесь они реэкспортируются для совместимости.
export * from './constants';

export function createGameConfig(scenes: Phaser.Types.Scenes.SceneType[]): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#120d09',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    physics: { default: 'arcade', arcade: { gravity: { x: 0, y: PLAYER.gravity }, debug: false } },
    input: { activePointers: 3 },
    fps: { target: 60 },
    scene: scenes,
  };
}
