export interface ItemDef { id: string; name: string; value: number; rarity: 'common' | 'rare'; color: number }

export const ITEM_ORDER = ['dirt', 'stone', 'coal', 'copper', 'iron', 'gold', 'diamond'];

export const ITEMS: Record<string, ItemDef> = {
  dirt:    { id: 'dirt',    name: 'Земля',  value: 1,   rarity: 'common', color: 0x7a5230 },
  stone:   { id: 'stone',   name: 'Камень', value: 2,   rarity: 'common', color: 0x8a8c93 },
  coal:    { id: 'coal',    name: 'Уголь',  value: 5,   rarity: 'common', color: 0x3a3a44 },
  copper:  { id: 'copper',  name: 'Медь',   value: 12,  rarity: 'common', color: 0xd8793a },
  iron:    { id: 'iron',    name: 'Железо', value: 25,  rarity: 'common', color: 0xc9b3a2 },
  gold:    { id: 'gold',    name: 'Золото', value: 70,  rarity: 'rare',   color: 0xf5c832 },
  diamond: { id: 'diamond', name: 'Алмаз',  value: 250, rarity: 'rare',   color: 0x5be3f0 },
};
