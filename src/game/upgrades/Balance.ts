import { ITEMS } from '../inventory/ItemRegistry';
import { BLOCKS, BT, UNBREAKABLE } from '../world/BlockRegistry';
import { PICKAXES, canMine, getPickaxe } from './Pickaxe';

// Эталонная таблица: какая самая слабая кирка должна добывать материал.
export const EXPECTED_MIN_PICKAXE: Record<number, string> = {
  [BT.Dirt]: 'wooden', [BT.Grass]: 'wooden', [BT.Stone]: 'wooden', [BT.Coal]: 'wooden',
  [BT.Copper]: 'iron', [BT.Iron]: 'iron',
  [BT.Gold]: 'golden',
  [BT.Diamond]: 'diamond',
};

/** Проверка согласованности requiredPower ↔ power и данных блоков/предметов. Возвращает список проблем (пусто = ОК). */
export function validateBalance(): string[] {
  const errors: string[] = [];

  // 1. Эталон: минимальная кирка каждого материала.
  for (const [type, pickId] of Object.entries(EXPECTED_MIN_PICKAXE)) {
    const def = BLOCKS[Number(type)];
    const first = PICKAXES.find((p) => canMine(p, def));
    if (first?.id !== pickId) errors.push(`${def.name}: минимальная кирка ${first?.id ?? 'нет'}, ожидалась ${pickId}`);
  }

  // 2. Сила кирок строго растёт; характеристики растут вместе с ней.
  for (let i = 1; i < PICKAXES.length; i++) {
    const a = PICKAXES[i - 1], b = PICKAXES[i];
    if (b.power <= a.power) errors.push(`${b.id}: power ${b.power} не больше, чем у ${a.id}`);
    if (b.damage <= a.damage) errors.push(`${b.id}: damage не больше, чем у ${a.id}`);
    if (b.price <= a.price) errors.push(`${b.id}: цена не больше, чем у ${a.id}`);
  }

  // 3. Легендарная добывает всё, кроме коренной породы (граница мира).
  const legendary = getPickaxe('legendary');
  for (const def of Object.values(BLOCKS)) {
    const ok = canMine(legendary, def);
    if (def.requiredPower === UNBREAKABLE ? ok : !ok) errors.push(`${def.name}: неверная доступность для легендарной кирки`);
  }

  // 4. Блоки: у каждого есть предмет, цена совпадает, у добываемых есть шанс выпадения.
  for (const def of Object.values(BLOCKS)) {
    if (def.requiredPower === UNBREAKABLE) continue;
    if (!def.drop || !ITEMS[def.drop]) { errors.push(`${def.name}: нет предмета drop`); continue; }
    if (ITEMS[def.drop].value !== def.value && def.key !== 'grass') errors.push(`${def.name}: цена блока ${def.value} ≠ цена предмета ${ITEMS[def.drop].value}`);
    if (def.dropChance <= 0 || def.dropChance > 1) errors.push(`${def.name}: dropChance вне (0,1]`);
    if (def.requiredPower > legendary.power) errors.push(`${def.name}: requiredPower выше силы лучшей кирки`);
  }
  return errors;
}
