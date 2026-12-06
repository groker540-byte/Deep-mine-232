import { ITEMS, ITEM_ORDER } from '../inventory/ItemRegistry';
import { COL, PanelBase, txt } from './Widgets';

export class InventoryPanel extends PanelBase {
  protected build(): void {
    const { w, s } = this.L;
    const inv = this.state.inventory;
    const pad = 10 * s;
    this.root.add(txt(this.scene, pad, pad, `РЮКЗАК  ${inv.usedSlots}/${inv.capacity}`, 16 * s, inv.isFull() ? COL.bad : COL.gold));

    const stacks = inv.stacks();
    const cell = 38 * s, gap = 4 * s;
    const cols = Math.max(1, Math.floor((w - 2 * pad + gap) / (cell + gap)));
    const top = pad + 32 * s;
    const ic = Math.max(1, Math.round(2 * s));
    for (let i = 0; i < inv.capacity; i++) {
      const cx = pad + (i % cols) * (cell + gap), cy = top + Math.floor(i / cols) * (cell + gap);
      const st = stacks[i];
      this.root.add(this.scene.add.rectangle(cx, cy, cell, cell, st ? 0x4a3424 : 0x2a1d12).setOrigin(0).setStrokeStyle(2, 0x6a4a2a));
      if (st) {
        this.root.add(this.scene.add.image(cx + cell / 2, cy + cell / 2 - 2 * s, 'item_' + st.id).setScale(ic));
        this.root.add(txt(this.scene, cx + cell - 3 * s, cy + cell - 2 * s, String(st.count), 11 * s, COL.text, 1, 1));
      }
    }
    const rows = Math.ceil(inv.capacity / cols);
    let y = top + rows * (cell + gap) + 6 * s;
    const total = ITEM_ORDER.reduce((a, id) => a + inv.count(id) * ITEMS[id].value, 0);
    this.root.add(txt(this.scene, pad, y, `Стоимость содержимого: ${total}¢`, 13 * s, COL.gold));
    y += 20 * s;
    this.root.add(txt(this.scene, pad, y, 'Продажа — у торговца на поверхности (вкладка МАГАЗИН).', 11 * s, COL.dim, 0, 0, w - 2 * pad));
  }
}
