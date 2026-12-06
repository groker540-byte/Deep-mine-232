import { BLOCKS, BlockDef, POWER } from '../world/BlockRegistry';

export interface PickaxeDef {
  id: string;
  name: string;
  damage: number;     // урон за удар
  speed: number;      // ударов в секунду
  reach: number;      // радиус добычи в блоках
  power: number;      // сила: можно добывать блоки с requiredPower <= power
  price: number;
  implemented: boolean;
}

// power каждой кирки равна ступени POWER из BlockRegistry — так требования и сила не расходятся.
export const PICKAXES: PickaxeDef[] = [
  { id: 'wooden',    name: 'Деревянная кирка',  damage: 3,   speed: 3, reach: 3, power: POWER.Wood,      price: 0,     implemented: true },
  { id: 'iron',      name: 'Железная кирка',    damage: 8,   speed: 4, reach: 4, power: POWER.Iron,      price: 300,   implemented: true },
  { id: 'golden',    name: 'Золотая кирка',     damage: 18,  speed: 5, reach: 4, power: POWER.Gold,      price: 2000,  implemented: true },
  { id: 'diamond',   name: 'Алмазная кирка',    damage: 40,  speed: 6, reach: 5, power: POWER.Diamond,   price: 10000, implemented: true },
  { id: 'legendary', name: 'Легендарная кирка', damage: 100, speed: 8, reach: 6, power: POWER.Legendary, price: 50000, implemented: true },
];

export const getPickaxe = (id: string): PickaxeDef => PICKAXES.find((p) => p.id === id) ?? PICKAXES[0];

/** Единственное место, где решается «может ли кирка добыть блок». */
export const canMine = (pick: PickaxeDef, def: BlockDef): boolean => pick.power >= def.requiredPower;

/** Самая слабая кирка, способная добыть блок (null — блок не добывается вообще). */
export function minPickaxeFor(def: BlockDef): PickaxeDef | null {
  return PICKAXES.find((p) => canMine(p, def)) ?? null;
}

/** Материалы, которые кирка открывает впервые (по сравнению с предыдущей кирокой). */
export function newlyMinable(pick: PickaxeDef): string[] {
  const i = PICKAXES.findIndex((p) => p.id === pick.id);
  const prev = i > 0 ? PICKAXES[i - 1] : null;
  const names: string[] = [];
  const seen = new Set<string>();
  for (const def of Object.values(BLOCKS)) {
    if (!canMine(pick, def) || (prev && canMine(prev, def))) continue;
    if (seen.has(def.name)) continue;
    seen.add(def.name);
    if (def.key !== 'grass') names.push(def.name);
  }
  return names;
}
