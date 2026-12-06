// Чистые константы игры (без зависимости от Phaser) — их можно импортировать и в тестах.
export const TILE = 32;
export const WORLD_W = 80;
export const WORLD_H = 200;
export const SURFACE_Y = 10; // строка, где лежит дёрн; выше — небо
export const WORLD_PX_W = WORLD_W * TILE;
export const WORLD_PX_H = WORLD_H * TILE;

export const SPAWN = { x: (WORLD_W / 2) * TILE, y: (SURFACE_Y - 2) * TILE };
export const MERCHANT_POS = { x: SPAWN.x + 3 * TILE, y: SURFACE_Y * TILE };

export const PLAYER = { speed: 150, jump: 330, gravity: 900, maxFall: 600 };
// Размер физического тела игрока (спрайт 32x32, смещение 7,4) — нужен для проверки стартовой позиции.
export const PLAYER_BODY = { w: 18, h: 28, offX: 7, offY: 4, sprite: 32 };

// Ключ оставлен прежним, чтобы существующие сохранения v0.1.0 продолжали работать (миграция в SaveSchema).
export const SAVE_KEY = 'deep-mine-save-v1';
export const AUTOSAVE_MS = 4000;
