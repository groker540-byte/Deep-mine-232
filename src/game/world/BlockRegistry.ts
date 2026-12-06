export const BT = { Air: 0, Dirt: 1, Stone: 2, Coal: 3, Copper: 4, Iron: 5, Gold: 6, Diamond: 7, Grass: 8, Bedrock: 9 } as const;

// Ступени силы кирки. Кирка с power N может добывать любой блок с requiredPower <= N.
//   Деревянная (1): земля, камень, уголь   Железная (2): + медь, железо   Золотая (3): + золото
//   Алмазная (4): + алмазы                 Легендарная (5): все материалы
export const POWER = { Wood: 1, Iron: 2, Gold: 3, Diamond: 4, Legendary: 5 } as const;
/** Недобываемый блок (коренная порода — граница мира; не ломается даже легендарной киркой). */
export const UNBREAKABLE = 99;

export interface BlockDef {
  id: number;
  key: string;
  name: string;
  durability: number;     // прочность
  value: number;          // стоимость
  requiredPower: number;  // требуемая сила кирки
  dropChance: number;     // шанс выпадения ресурса
  drop: string | null;    // id предмета
  tile: number;           // индекс в tileset
  color: number;          // цвет частиц
}

export const BLOCKS: Record<number, BlockDef> = {
  [BT.Dirt]:    { id: BT.Dirt,    key: 'dirt',    name: 'Земля',   durability: 5,   value: 1,   requiredPower: POWER.Wood, dropChance: 0.8,  drop: 'dirt',    tile: 0, color: 0x7a5230 },
  [BT.Stone]:   { id: BT.Stone,   key: 'stone',   name: 'Камень',  durability: 15,  value: 2,   requiredPower: POWER.Wood, dropChance: 0.85, drop: 'stone',   tile: 1, color: 0x8a8c93 },
  [BT.Coal]:    { id: BT.Coal,    key: 'coal',    name: 'Уголь',   durability: 25,  value: 5,   requiredPower: POWER.Wood, dropChance: 1,    drop: 'coal',    tile: 2, color: 0x26262c },
  [BT.Copper]:  { id: BT.Copper,  key: 'copper',  name: 'Медь',    durability: 50,  value: 12,  requiredPower: POWER.Iron, dropChance: 1,    drop: 'copper',  tile: 3, color: 0xd8793a },
  [BT.Iron]:    { id: BT.Iron,    key: 'iron',    name: 'Железо',  durability: 90,  value: 25,  requiredPower: POWER.Iron, dropChance: 1,    drop: 'iron',    tile: 4, color: 0xc9b3a2 },
  [BT.Gold]:    { id: BT.Gold,    key: 'gold',    name: 'Золото',  durability: 180, value: 70,  requiredPower: POWER.Gold, dropChance: 1,    drop: 'gold',    tile: 5, color: 0xf5c832 },
  [BT.Diamond]: { id: BT.Diamond, key: 'diamond', name: 'Алмаз',   durability: 500, value: 250, requiredPower: POWER.Diamond, dropChance: 1,    drop: 'diamond', tile: 6, color: 0x5be3f0 },
  [BT.Grass]:   { id: BT.Grass,   key: 'grass',   name: 'Дёрн',    durability: 5,   value: 1,   requiredPower: POWER.Wood, dropChance: 0.8,  drop: 'dirt',    tile: 7, color: 0x4f9a3a },
  [BT.Bedrock]: { id: BT.Bedrock, key: 'bedrock', name: 'Коренная порода', durability: 99999, value: 0, requiredPower: UNBREAKABLE, dropChance: 0, drop: null, tile: 8, color: 0x2b2b33 },
};
