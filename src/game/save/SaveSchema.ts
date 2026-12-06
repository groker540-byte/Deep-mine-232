import { PLAYER_BODY, SPAWN, SURFACE_Y, TILE, WORLD_H, WORLD_PX_H, WORLD_PX_W, WORLD_W } from '../config/constants';
import { BASE_SLOTS, MAX_STACK } from '../inventory/Inventory';
import { ITEMS, ITEM_ORDER } from '../inventory/ItemRegistry';
import { OFFLINE } from '../offline/OfflineProgress';
import { MAX_BACKPACK_LEVEL, SLOTS_PER_LEVEL, UpgradeSave } from '../upgrades/UpgradeSystem';
import { PICKAXES } from '../upgrades/Pickaxe';

export const SAVE_VERSION = 2;
export const MAX_PICKUPS = 300;
const MAX_COINS = 1e12;

export interface SaveData {
  v: 2;
  seed: number;
  player: { x: number; y: number };
  coins: number;
  inventory: [string, number][];
  upgrades: UpgradeSave;       // кирка, рюкзак, авто-добыча, авто-продажа, уровень офлайн-добычи
  mined: number[];             // добытые блоки шахты (id = y * WORLD_W + x)
  pickups: { id: string; x: number; y: number }[];
  soundOn: boolean;
  savedAt: number;
  offline: { leftAt: number }; // время последнего выхода/сохранения — для офлайн-добычи
}

export interface SanitizeResult {
  data: SaveData | null;
  /** Какие поля были повреждены и заменены значениями по умолчанию / отфильтрованы. */
  repaired: string[];
  /** Причина, по которой сохранение непригодно целиком (data === null). */
  fatal?: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const hasItem = (id: unknown): id is string => typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEMS, id);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Проверка и починка сохранения. Любое поле, которому нельзя доверять, заменяется безопасным значением. */
export function sanitizeSave(raw: unknown, now: number = Date.now()): SanitizeResult {
  const repaired: string[] = [];
  if (!isObj(raw)) return { data: null, repaired, fatal: 'сохранение не является объектом' };

  // Версия: 1 (v0.1.0) мигрирует в 2. Более новая версия — не трогаем и не затираем.
  if (raw.v !== 1 && raw.v !== 2) {
    return { data: null, repaired, fatal: isNum(raw.v) && raw.v > SAVE_VERSION ? `сохранение новее игры (v${raw.v})` : 'неизвестная версия сохранения' };
  }
  // Без seed невозможно восстановить шахту — это фатально.
  if (!isNum(raw.seed)) return { data: null, repaired, fatal: 'нет seed шахты' };
  const seed = Math.floor(raw.seed);

  // Монеты
  let coins = 0;
  if (isNum(raw.coins) && raw.coins >= 0) coins = Math.floor(Math.min(raw.coins, MAX_COINS)); else if (raw.coins !== undefined) repaired.push('coins');

  // Улучшения
  const up = isObj(raw.upgrades) ? raw.upgrades : (repaired.push('upgrades'), {} as Record<string, unknown>);
  const pickaxe = typeof up.pickaxe === 'string' && PICKAXES.some((p) => p.id === up.pickaxe) ? up.pickaxe : (up.pickaxe !== undefined && repaired.push('upgrades.pickaxe'), PICKAXES[0].id);
  const backpackLevel = isNum(up.backpackLevel) ? clamp(Math.floor(up.backpackLevel), 0, MAX_BACKPACK_LEVEL) : (up.backpackLevel !== undefined && repaired.push('upgrades.backpackLevel'), 0);
  const autoMineUnlocked = up.autoMineUnlocked === true;
  const autoSellUnlocked = up.autoSellUnlocked === true;
  let autoSellItems: string[] = [];
  if (Array.isArray(up.autoSellItems)) {
    autoSellItems = Array.from(new Set(up.autoSellItems.filter(hasItem)));
    if (autoSellItems.length !== up.autoSellItems.length) repaired.push('upgrades.autoSellItems');
  } else if (up.autoSellItems !== undefined) repaired.push('upgrades.autoSellItems');
  const offlineLevel = isNum(up.offlineLevel) ? clamp(Math.floor(up.offlineLevel), 0, OFFLINE.levels.length - 1) : 0;
  const upgrades: UpgradeSave = {
    pickaxe, backpackLevel, autoMineUnlocked, autoMineOn: autoMineUnlocked && up.autoMineOn === true,
    autoSellUnlocked, autoSellItems, offlineLevel,
  };

  // Инвентарь: только известные предметы, целые положительные количества, не больше вместимости рюкзака.
  const inventory: [string, number][] = [];
  if (Array.isArray(raw.inventory)) {
    const sums = new Map<string, number>();
    let bad = 0;
    for (const e of raw.inventory) {
      if (Array.isArray(e) && hasItem(e[0]) && isNum(e[1]) && e[1] >= 1) sums.set(e[0], (sums.get(e[0]) ?? 0) + Math.floor(e[1])); else bad++;
    }
    const capacity = BASE_SLOTS + SLOTS_PER_LEVEL * backpackLevel;
    let slotsLeft = capacity;
    for (const id of ITEM_ORDER) {
      const n = sums.get(id) ?? 0;
      if (n <= 0) continue;
      // Количество больше вместимости всего рюкзака невозможно — запись повреждена, отбрасываем её целиком,
      // чтобы один мусорный счётчик не вытеснил остальные предметы.
      if (n > capacity * MAX_STACK) { bad++; continue; }
      const slots = Math.ceil(n / MAX_STACK);
      if (slots > slotsLeft) { bad++; continue; }
      slotsLeft -= slots;
      inventory.push([id, n]);
    }
    if (bad > 0) repaired.push('inventory');
  } else if (raw.inventory !== undefined) repaired.push('inventory');

  // Разрушенные блоки: только реально добываемые клетки (под поверхностью, не граница мира).
  const mined: number[] = [];
  if (Array.isArray(raw.mined)) {
    const seen = new Set<number>();
    for (const id of raw.mined) {
      if (!isNum(id) || !Number.isInteger(id) || id < 0 || id >= WORLD_W * WORLD_H) continue;
      const x = id % WORLD_W, y = Math.floor(id / WORLD_W);
      if (y < SURFACE_Y || y === WORLD_H - 1 || x === 0 || x === WORLD_W - 1) continue;
      seen.add(id);
    }
    mined.push(...seen);
    if (mined.length !== raw.mined.length) repaired.push('mined');
  } else if (raw.mined !== undefined) repaired.push('mined');

  // Предметы на земле
  const pickups: SaveData['pickups'] = [];
  if (Array.isArray(raw.pickups)) {
    for (const p of raw.pickups) {
      if (pickups.length >= MAX_PICKUPS) break;
      if (isObj(p) && hasItem(p.id) && isNum(p.x) && isNum(p.y)) {
        pickups.push({ id: p.id, x: Math.round(clamp(p.x, TILE, WORLD_PX_W - TILE)), y: Math.round(clamp(p.y, 0, WORLD_PX_H - TILE * 2)) });
      }
    }
    if (pickups.length !== raw.pickups.length) repaired.push('pickups');
  } else if (raw.pickups !== undefined) repaired.push('pickups');

  // Позиция игрока
  let player = { x: SPAWN.x, y: SPAWN.y };
  if (isObj(raw.player) && isNum(raw.player.x) && isNum(raw.player.y)) {
    player = { x: Math.round(clamp(raw.player.x, TILE, WORLD_PX_W - TILE)), y: Math.round(clamp(raw.player.y, 0, WORLD_PX_H - TILE * 2)) };
  } else repaired.push('player');

  const savedAt = isNum(raw.savedAt) && raw.savedAt > 0 ? raw.savedAt : now;
  if (savedAt === now && raw.savedAt !== undefined && raw.savedAt !== now) repaired.push('savedAt');

  // Время выхода. В v1 его не было — берём savedAt. Время из будущего (часы переведены) подрезаем до «сейчас».
  const rawLeft = isObj(raw.offline) ? raw.offline.leftAt : undefined;
  let leftAt = isNum(rawLeft) && rawLeft >= OFFLINE.minValidTimestamp ? rawLeft : savedAt;
  if (leftAt > now) { leftAt = now; repaired.push('offline.leftAt'); }

  return {
    data: { v: 2, seed, player, coins, inventory, upgrades, mined, pickups, soundOn: raw.soundOn !== false, savedAt, offline: { leftAt } },
    repaired,
  };
}

/** Стартовая позиция: если тело игрока оказалось внутри блоков — поднимаем вверх до свободного места, иначе спавн. */
export function resolvePlayerStart(isSolid: (x: number, y: number) => boolean, pos: { x: number; y: number }): { x: number; y: number } {
  const fits = (x: number, y: number): boolean => {
    const left = x - PLAYER_BODY.sprite / 2 + PLAYER_BODY.offX, right = left + PLAYER_BODY.w - 1;
    const top = y - PLAYER_BODY.sprite / 2 + PLAYER_BODY.offY, bottom = top + PLAYER_BODY.h - 1;
    for (let ty = Math.floor(top / TILE); ty <= Math.floor(bottom / TILE); ty++)
      for (let tx = Math.floor(left / TILE); tx <= Math.floor(right / TILE); tx++)
        if (isSolid(tx, ty)) return false;
    return true;
  };
  if (Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
    for (let y = pos.y; y >= TILE; y -= TILE / 2) if (fits(pos.x, y)) return { x: pos.x, y };
  }
  return { x: SPAWN.x, y: SPAWN.y };
}
