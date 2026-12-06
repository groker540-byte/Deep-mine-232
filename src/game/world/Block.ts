import { WORLD_W } from '../config/constants';
import { BlockDef } from './BlockRegistry';

export interface Block {
  id: number;       // уникальный ID = y * WORLD_W + x
  x: number;
  y: number;
  def: BlockDef;    // материал: прочность, стоимость, сила кирки, шанс выпадения
  hp: number;       // текущая прочность
}

export const blockId = (x: number, y: number): number => y * WORLD_W + x;
