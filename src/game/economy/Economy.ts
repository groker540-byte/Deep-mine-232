import type Phaser from 'phaser';
import { Inventory } from '../inventory/Inventory';
import { ITEMS, ITEM_ORDER } from '../inventory/ItemRegistry';

export class Economy {
  coins = 0;
  constructor(private events: Phaser.Events.EventEmitter) {}

  add(n: number): void { this.coins += n; this.events.emit('changed'); }

  spend(n: number): boolean {
    if (this.coins < n) return false;
    this.coins -= n;
    this.events.emit('changed');
    return true;
  }

  sell(inv: Inventory, ids: string[]): { earned: number; count: number } {
    let earned = 0, count = 0;
    for (const id of ids) {
      const c = inv.count(id);
      if (c <= 0) continue;
      inv.remove(id, c);
      earned += c * ITEMS[id].value;
      count += c;
    }
    if (earned > 0) this.add(earned);
    return { earned, count };
  }

  commonIds(): string[] { return ITEM_ORDER.filter((id) => ITEMS[id].rarity === 'common'); }
  sellCommon(inv: Inventory) { return this.sell(inv, this.commonIds()); }
  sellAll(inv: Inventory) { return this.sell(inv, ITEM_ORDER); }
}
