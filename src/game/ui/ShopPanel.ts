import { ITEMS, ITEM_ORDER } from '../inventory/ItemRegistry';
import { COL, PanelBase, button, txt } from './Widgets';

export class ShopPanel extends PanelBase {
  protected build(): void {
    const { w, s } = this.L;
    const sc = this.scene, st = this.state, inv = st.inventory, au = st.upgrades;
    const pad = 10 * s;
    const near = st.nearMerchant;
    let y = pad;

    this.root.add(txt(sc, pad, y, 'ТОРГОВЕЦ', 16 * s, COL.gold));
    this.root.add(txt(sc, w - pad, y, `${st.economy.coins}¢`, 16 * s, COL.gold, 1, 0));
    y += 24 * s;
    const status = txt(sc, pad, y, near ? 'Торговец рядом — можно продавать' : 'Подойдите к торговцу на поверхности (кнопка ВВЕРХ)', 11 * s, near ? COL.good : COL.bad, 0, 0, w - 2 * pad);
    this.root.add(status);
    y += Math.max(18 * s, status.height + 4 * s);

    const sell = (ids: string[]) => {
      if (!st.nearMerchant) return;
      const r = st.economy.sell(inv, ids);
      if (r.count > 0) { st.sound.coin(); st.notify(`Продано ${r.count} шт. за ${r.earned}¢`); }
    };

    const rowH = 32 * s;
    for (const id of ITEM_ORDER) {
      const it = ITEMS[id], c = inv.count(id);
      this.root.add(sc.add.image(pad + 8, y + rowH / 2, 'item_' + id));
      this.root.add(txt(sc, pad + 24, y + 2 * s, it.name, 13 * s, COL.text));
      this.root.add(txt(sc, pad + 24, y + 17 * s, `x${c}  ${it.value}¢/шт  =${c * it.value}¢`, 10 * s, COL.dim));
      const bw = 60 * s, bh = 26 * s;
      this.root.add(button(sc, w - pad - bw, y + 3 * s, bw, bh, 'Продать', 11 * s, () => sell([id]), near && c > 0));
      if (au.autoSellUnlocked) {
        const aw = 64 * s, on = au.autoSellItems.has(id);
        this.root.add(button(sc, w - pad - bw - aw - 4 * s, y + 3 * s, aw, bh, on ? 'АВТО:ДА' : 'АВТО:НЕТ', 9 * s,
          () => au.toggleAutoSell(id), true, on ? 0x3f7a3a : COL.btn));
      }
      y += rowH;
    }

    y += 6 * s;
    const common = inv.stacks().length === 0 ? 0 : st.economy.commonIds().reduce((a, id) => a + inv.count(id) * ITEMS[id].value, 0);
    const all = ITEM_ORDER.reduce((a, id) => a + inv.count(id) * ITEMS[id].value, 0);
    const bw2 = (w - 2 * pad - 6 * s) / 2, bh2 = 32 * s;
    this.root.add(button(sc, pad, y, bw2, bh2, `Обычное +${common}¢`, 11 * s, () => sell(st.economy.commonIds()), near && common > 0));
    this.root.add(button(sc, pad + bw2 + 6 * s, y, bw2, bh2, `Всё +${all}¢`, 11 * s, () => sell(ITEM_ORDER), near && all > 0));
    y += bh2 + 8 * s;
    if (!au.autoSellUnlocked) this.root.add(txt(sc, pad, y, 'Авто-продажа открывается во вкладке КИРКА.', 10 * s, COL.dim, 0, 0, w - 2 * pad));
  }
}
