import { SURFACE_Y, WORLD_H, WORLD_W } from '../config/constants';
import { BiomeManager, Biome } from './BiomeManager';
import { BT } from './BlockRegistry';

// Детерминированная генерация по seed: одинаковый seed => одинаковая шахта.
export class MineGenerator {
  constructor(private seed: number, private biomes: BiomeManager) {}

  private hash(x: number, y: number, s: number): number {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041) ^ Math.imul(this.seed | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  private noise(x: number, y: number, s: number): number {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = this.hash(x0, y0, s), b = this.hash(x0 + 1, y0, s);
    const c = this.hash(x0, y0 + 1, s), d = this.hash(x0 + 1, y0 + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  generate(): Uint8Array {
    const types = new Uint8Array(WORLD_W * WORLD_H); // 0 = воздух
    for (let y = SURFACE_Y; y < WORLD_H; y++) {
      const depth = y - SURFACE_Y;
      const biome = this.biomes.getBiome(depth);
      for (let x = 0; x < WORLD_W; x++) {
        const i = y * WORLD_W + x;
        if (y === WORLD_H - 1 || x === 0 || x === WORLD_W - 1) { types[i] = BT.Bedrock; continue; }
        if (depth === 0) { types[i] = BT.Grass; continue; }
        if (depth > 8 && this.noise(x * 0.09, y * 0.12, 50) > biome.caveThreshold) continue; // пещера
        types[i] = this.pickBlock(x, y, depth, biome);
      }
    }
    return types;
  }

  private pickBlock(x: number, y: number, depth: number, biome: Biome): number {
    for (const ore of biome.ores) {
      if (depth < ore.minDepth || depth > ore.maxDepth) continue;
      if (this.noise(x * 0.34, y * 0.34, ore.salt) > ore.threshold && this.hash(x, y, ore.salt + 100) < 0.85) return ore.type;
    }
    const stoneP = depth < 5 ? 0 : depth >= 22 ? 1 : (depth - 5) / 17;
    return this.hash(x, y, 1) < stoneP ? BT.Stone : BT.Dirt;
  }
}
