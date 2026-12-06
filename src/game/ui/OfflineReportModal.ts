import Phaser from 'phaser';
import { ITEMS, ITEM_ORDER } from '../inventory/ItemRegistry';
import { OfflineReport, formatDuration } from '../offline/OfflineProgress';
import { COL, button, txt } from './Widgets';

/** Окно «Пока вас не было…». Перекрывает экран, закрывается кнопкой. */
export class OfflineReportModal {
  private root?: Phaser.GameObjects.Container;
  open = false;

  constructor(private scene: Phaser.Scene, private onClose: () => void) {}

  show(r: OfflineReport, w: number, h: number, s: number): void {
    this.hide(false);
    const sc = this.scene;
    const root = sc.add.container(0, 0).setDepth(95);
    this.root = root;
    this.open = true;
    root.add(sc.add.rectangle(0, 0, w, h, 0x000000, 0.6).setOrigin(0).setInteractive());

    const pw = Math.min(w - 24 * s, 360 * s), pad = 12 * s;
    const lines: string[] = [`Вас не было: ${formatDuration(r.elapsedSeconds)}`];
    if (r.capped) lines.push(`Засчитано не более ${r.maxHours} ч`);
    for (const id of ITEM_ORDER) if (r.items[id]) lines.push(`${ITEMS[id].name}: +${r.items[id]}`);
    if (r.coins > 0) lines.push(`Авто-продажа: +${r.coins}¢`);
    if (r.stoppedFull) lines.push(`Рюкзак заполнился — добыча остановилась через ${formatDuration(r.creditedSeconds)}`);

    const title = txt(sc, pw / 2, pad, 'ПОКА ВАС НЕ БЫЛО', 16 * s, COL.gold, 0.5, 0);
    const body = txt(sc, pad, pad + 30 * s, lines.join('\n'), 12 * s, COL.text, 0, 0, pw - 2 * pad);
    body.setLineSpacing(4 * s);
    const ph = pad + 30 * s + body.height + 18 * s + 34 * s + pad;
    const px = Math.round((w - pw) / 2), py = Math.round((h - ph) / 2);
    const panel = sc.add.container(px, py);
    panel.add(sc.add.rectangle(0, 0, pw, ph, 0x24180f, 0.98).setOrigin(0).setStrokeStyle(3, COL.border));
    panel.add([title, body]);
    panel.add(button(sc, pad, ph - pad - 34 * s, pw - 2 * pad, 34 * s, 'ОК', 14 * s, () => this.hide(true)));
    root.add(panel);
  }

  hide(notify: boolean): void {
    if (!this.root) return;
    this.root.destroy(true);
    this.root = undefined;
    this.open = false;
    if (notify) this.onClose();
  }
}
