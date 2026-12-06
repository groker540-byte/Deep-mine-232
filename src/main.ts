import Phaser from 'phaser';
import { createGameConfig } from './game/config/gameConfig';
import { BootScene } from './game/scenes/BootScene';
import { PreloadScene } from './game/scenes/PreloadScene';
import { MineScene } from './game/scenes/MineScene';
import { UIScene } from './game/scenes/UIScene';

// Точка подключения Telegram Web Apps API (на сервере здесь же появится initData для авторизации).
function initTelegram(): void {
  const tg = (window as unknown as { Telegram?: { WebApp?: { ready(): void; expand(): void } } }).Telegram?.WebApp;
  if (!tg) return;
  try { tg.ready(); tg.expand(); } catch { /* ignore */ }
}

initTelegram();
new Phaser.Game(createGameConfig([BootScene, PreloadScene, MineScene, UIScene]));
