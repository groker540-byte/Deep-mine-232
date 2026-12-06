import { SaveManager } from '../save/SaveManager';
import { COST, MAX_BACKPACK_LEVEL, SLOTS_PER_LEVEL } from '../upgrades/UpgradeSystem';
import { PickaxeDef, newlyMinable } from '../upgrades/Pickaxe';
import { COL, PanelBase, button, txt } from './Widgets';

const stats = (p: PickaxeDef) => `урон ${p.damage}, ${p.speed}/с, радиус ${p.reach}, сила ${p.power}`;

export class UpgradePanel extends PanelBase {
  private confirm = false;

  protected onHide(): void { this.confirm = false; }

  protected build(): void {
    const { w, s } = this.L;
    const sc = this.scene, st = this.state, up = st.upgrades;
    const pad = 10 * s;
    const coins = st.economy.coins;
    let y = pad;

    const line = (str: string, color: string = COL.text, size = 12) => {
      const t = txt(sc, pad, y, str, size * s, color, 0, 0, w - 2 * pad);
      this.root.add(t);
      y += t.height + 4 * s;
    };
    const head = (str: string) => { y += 4 * s; this.root.add(txt(sc, pad, y, str, 14 * s, COL.gold)); y += 20 * s; };
    const btn = (label: string, enabled: boolean, cb: () => void) => {
      this.root.add(button(sc, pad, y, w - 2 * pad, 30 * s, label, 12 * s, cb, enabled));
      y += 36 * s;
    };

    this.root.add(txt(sc, pad, y, 'УЛУЧШЕНИЯ', 16 * s, COL.gold));
    this.root.add(txt(sc, w - pad, y, `${coins}¢`, 16 * s, COL.gold, 1, 0));
    y += 26 * s;

    head('КИРКА');
    const cur = up.pickaxe;
    line(`${cur.name}: ${stats(cur)}`);
    const nx = up.nextPickaxe();
    if (!nx) line('Максимальная кирка', COL.good);
    else {
      line(`Далее: ${nx.name}: ${stats(nx)}`, COL.dim, 11);
      const unlocks = newlyMinable(nx);
      if (unlocks.length) line(`Открывает: ${unlocks.join(', ')}`, COL.good, 11);
      if (nx.implemented) btn(`Купить за ${nx.price}¢`, coins >= nx.price, () => st.notify(up.buyNextPickaxe()));
      else line('Эта кирка будет в следующей версии', COL.dim, 11);
    }

    head('РЮКЗАК');
    line(`Уровень ${up.backpackLevel}/${MAX_BACKPACK_LEVEL}, слотов: ${st.inventory.capacity}`);
    if (up.backpackLevel < MAX_BACKPACK_LEVEL) {
      btn(`+${SLOTS_PER_LEVEL} слотов за ${up.backpackCost()}¢`, coins >= up.backpackCost(), () => st.notify(up.buyBackpack()));
    } else line('Максимум', COL.good);

    head('АВТО-ДОБЫЧА');
    if (up.autoMineUnlocked) line('Копает только доступные и безопасные блоки. Клавиша T — вкл/выкл. Выключенная авто-добыча отключает и офлайн-добычу.', COL.dim, 10);
    if (!up.autoMineUnlocked) btn(`Купить за ${COST.autoMine}¢`, coins >= COST.autoMine, () => st.notify(up.buyAutoMine()));
    else btn(up.autoMineOn ? 'Включена (нажми: выключить)' : 'Выключена (нажми: включить)', true, () => up.toggleAutoMine());

    head('АВТО-ПРОДАЖА');
    if (!up.autoSellUnlocked) btn(`Купить за ${COST.autoSell}¢`, coins >= COST.autoSell, () => st.notify(up.buyAutoSell()));
    else line('Куплено. Материалы выбираются во вкладке МАГАЗИН.', COL.good, 11);

    y += 4 * s;
    btn(this.confirm ? 'Точно сбросить? Нажми ещё раз' : 'Сбросить прогресс', true, () => {
      if (this.confirm) { SaveManager.clear(); window.location.reload(); }
      else { this.confirm = true; sc.time.delayedCall(0, () => this.refresh()); }
    });
  }
}
