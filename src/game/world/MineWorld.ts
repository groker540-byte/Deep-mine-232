import { WORLD_H, WORLD_W } from '../config/constants';
import { Block } from './Block';
import { BiomeManager } from './BiomeManager';
import { BLOCKS } from './BlockRegistry';
import { MineGenerator } from './MineGenerator';

// Логическая модель шахты: типы блоков + урон + список изменённых (добытых) блоков для сохранения.
export class MineWorld {
  readonly types: Uint8Array;
  readonly mined = new Set<number>();
  private hp = new Map<number, number>();

  constructor(readonly seed: number, minedList: number[]) {
    this.types = new MineGenerator(seed, new BiomeManager()).generate();
    for (const id of minedList) { this.types[id] = 0; this.mined.add(id); }
  }

  inBounds(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < WORLD_W && y < WORLD_H; }

  /** Твёрдая ли клетка. За границами мира — твёрдая (стены/потолок/дно), чтобы поиск пути не «утекал» наружу. */
  isSolid(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return true;
    return this.types[y * WORLD_W + x] !== 0;
  }

  get(x: number, y: number): Block | null {
    if (!this.inBounds(x, y)) return null;
    const id = y * WORLD_W + x;
    const t = this.types[id];
    if (!t) return null;
    const def = BLOCKS[t];
    return { id, x, y, def, hp: this.hp.get(id) ?? def.durability };
  }

  damage(b: Block, amount: number): number {
    const left = Math.max(0, b.hp - amount);
    this.hp.set(b.id, left);
    return left;
  }

  remove(x: number, y: number): void {
    const id = y * WORLD_W + x;
    this.types[id] = 0;
    this.hp.delete(id);
    this.mined.add(id);
  }
}
