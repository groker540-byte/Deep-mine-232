import { BT } from './BlockRegistry';

export interface OreRule { type: number; minDepth: number; maxDepth: number; threshold: number; salt: number }
export interface LayerDef { name: string; from: number; to: number }
export interface Biome { id: string; name: string; layers: LayerDef[]; ores: OreRule[]; caveThreshold: number }

// Единственный полноценный биом первого прототипа. Новые биомы добавляются в массив biomes.
const CLASSIC_MINE: Biome = {
  id: 'classic_mine',
  name: 'Старая шахта',
  caveThreshold: 0.72,
  layers: [
    { name: 'Поверхность', from: -999, to: 0 },
    { name: 'Обычная земля', from: 1, to: 19 },
    { name: 'Каменные слои', from: 20, to: 59 },
    { name: 'Рудные залежи', from: 60, to: 119 },
    { name: 'Глубокие территории', from: 120, to: 9999 },
  ],
  ores: [
    { type: BT.Diamond, minDepth: 90, maxDepth: 999, threshold: 0.87, salt: 7 },
    { type: BT.Gold,    minDepth: 55, maxDepth: 999, threshold: 0.83, salt: 6 },
    { type: BT.Iron,    minDepth: 28, maxDepth: 999, threshold: 0.79, salt: 5 },
    { type: BT.Copper,  minDepth: 12, maxDepth: 150, threshold: 0.77, salt: 4 },
    { type: BT.Coal,    minDepth: 3,  maxDepth: 120, threshold: 0.75, salt: 3 },
  ],
};

export class BiomeManager {
  private biomes: Biome[] = [CLASSIC_MINE];

  // Позже: выбор биома по глубине/координате (грибные пещеры, кристаллы и т.д.)
  getBiome(_depth: number): Biome { return this.biomes[0]; }

  getLayerName(depth: number): string {
    const b = this.getBiome(depth);
    return (b.layers.find((l) => depth >= l.from && depth <= l.to) ?? b.layers[b.layers.length - 1]).name;
  }
}
