import type Phaser from 'phaser';

export const MAX_STACK = 50;
export const BASE_SLOTS = 20;

// Одинаковые предметы объединяются в стопки по MAX_STACK; каждая стопка занимает слот.
export class Inventory {
  private counts = new Map<string, number>();
  capacity = BASE_SLOTS;

  constructor(private events: Phaser.Events.EventEmitter) {}

  get usedSlots(): number {
    let n = 0;
    this.counts.forEach((c) => { n += Math.ceil(c / MAX_STACK); });
    return n;
  }

  isFull(): boolean { return this.usedSlots >= this.capacity; }

  spaceFor(id: string): number {
    const c = this.counts.get(id) ?? 0;
    const partial = c > 0 ? Math.ceil(c / MAX_STACK) * MAX_STACK - c : 0;
    return partial + Math.max(0, this.capacity - this.usedSlots) * MAX_STACK;
  }

  /** Возвращает, сколько реально добавлено (остаток НЕ теряется — его обрабатывает вызывающий код). */
  add(id: string, n: number): number {
    const accepted = Math.min(n, this.spaceFor(id));
    if (accepted > 0) {
      this.counts.set(id, (this.counts.get(id) ?? 0) + accepted);
      this.events.emit('changed');
    }
    return accepted;
  }

  count(id: string): number { return this.counts.get(id) ?? 0; }

  remove(id: string, n: number): void {
    const c = this.counts.get(id) ?? 0;
    const left = c - n;
    if (left > 0) this.counts.set(id, left); else this.counts.delete(id);
    this.events.emit('changed');
  }

  /** Плоский список слотов для отображения. */
  stacks(): { id: string; count: number }[] {
    const out: { id: string; count: number }[] = [];
    this.counts.forEach((c, id) => {
      let rest = c;
      while (rest > 0) { out.push({ id, count: Math.min(MAX_STACK, rest) }); rest -= MAX_STACK; }
    });
    return out;
  }

  serialize(): [string, number][] { return Array.from(this.counts.entries()); }

  load(list: [string, number][]): void {
    this.counts.clear();
    for (const [id, n] of list) if (n > 0) this.counts.set(id, n);
  }
}
