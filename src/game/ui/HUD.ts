import Phaser from 'phaser';
import { GameState } from '../state/GameState';
import { uiState } from '../input/InputState';
import { button, txt, COL } from './Widgets';

export type Tab = 'mine' | 'inventory' | 'upgrade' | 'shop';
export interface HudHandlers { onTab: (t: Tab) => void; onSound: () => void; onSurface: () => void; onAuto: () => void }

export class HUD {
  private root?: Phaser.GameObjects.Container;
  private coinText?: Phaser.GameObjects.Text;
  private depthText?: Phaser.GameObjects.Text;
  private bagText?: Phaser.GameObjects.Text;
  private toastText: Phaser.GameObjects.Text;
  private sig = '';
  private last = { w: 0, h: 0, s: 1, topH: 0, botH: 0, tab: 'mine' as Tab };

  constructor(private scene: Phaser.Scene, private state: GameState, private h: HudHandlers) {
    this.toastText = txt(scene, 0, 0, '', 14, COL.gold, 0.5, 0.5).setDepth(90).setAlpha(0)
      .setBackgroundColor('#00000099').setPadding(8, 4, 8, 4);
  }

  private signature(): string {
    const u = this.state.upgrades;
    const l = this.last;
    return `${l.w}x${l.h}|${l.tab}|${this.state.sound.enabled}|${u.autoMineUnlocked}|${u.autoMineOn}`;
  }

  build(w: number, h: number, s: number, topH: number, botH: number, tab: Tab): void {
    this.last = { w, h, s, topH, botH, tab };
    this.sig = this.signature();
    this.root?.destroy(true);
    const sc = this.scene, st = this.state;
    const root = sc.add.container(0, 0).setDepth(30);
    this.root = root;

    root.add(sc.add.rectangle(0, 0, w, topH, 0x2a1d12).setOrigin(0));
    root.add(sc.add.rectangle(0, topH - 2, w, 2, COL.border).setOrigin(0));
    const cs = Math.max(1, Math.round(1.5 * s));
    root.add(sc.add.image(8 * s, topH / 2, 'coin').setOrigin(0, 0.5).setScale(cs));
    this.coinText = txt(sc, 8 * s + 12 * cs + 6 * s, topH / 2, '', 14 * s, COL.gold, 0, 0.5);
    this.depthText = txt(sc, w / 2 + 14 * s, topH / 2, '', 13 * s, COL.text, 0.5, 0.5);
    this.bagText = txt(sc, w - 8 * s, topH / 2, '', 13 * s, COL.text, 1, 0.5);
    root.add([this.coinText, this.depthText, this.bagText]);

    const bw = Math.round(58 * s), bh = Math.round(22 * s), by = topH + 6 * s;
    let bx = w - bw - 6 * s;
    root.add(button(sc, bx, by, bw, bh, 'ВВЕРХ', 10 * s, () => this.h.onSurface()));
    bx -= bw + 4 * s;
    root.add(button(sc, bx, by, bw, bh, st.sound.enabled ? 'ЗВУК:ДА' : 'ЗВУК:НЕТ', 10 * s, () => this.h.onSound()));
    if (st.upgrades.autoMineUnlocked) {
      bx -= bw + 4 * s;
      root.add(button(sc, bx, by, bw, bh, st.upgrades.autoMineOn ? 'АВТО:ДА' : 'АВТО:НЕТ', 10 * s, () => this.h.onAuto(),
        true, st.upgrades.autoMineOn ? 0x3f7a3a : COL.btn));
    }

    uiState.hudButtons = { x: bx - 4 * s, y: topH, w: w - bx + 4 * s, h: bh + 12 * s };

    root.add(sc.add.rectangle(0, h - botH, w, botH, 0x2a1d12).setOrigin(0));
    root.add(sc.add.rectangle(0, h - botH, w, 2, COL.border).setOrigin(0));
    const tabs: [Tab, string][] = [['mine', 'ШАХТА'], ['inventory', 'РЮКЗАК'], ['upgrade', 'КИРКА'], ['shop', 'МАГАЗИН']];
    const gap = 6 * s, bwid = (w - gap * 5) / 4;
    tabs.forEach(([t, label], i) => {
      root.add(button(sc, gap + i * (bwid + gap), h - botH + 7 * s, bwid, botH - 14 * s, label, 12 * s,
        () => this.h.onTab(t), true, t === tab ? 0xa06a3a : 0x5a3a22));
    });

    this.toastText.setPosition(w / 2, topH + 50 * s).setFontSize(Math.round(13 * s));
    this.update();
  }

  toast(msg: string): void {
    this.toastText.setText(msg).setAlpha(1);
    this.scene.tweens.killTweensOf(this.toastText);
    this.scene.tweens.add({ targets: this.toastText, alpha: 0, delay: 1800, duration: 500 });
  }

  /** Возвращает true, если HUD нужно перестроить (изменились подписи кнопок). */
  needsRebuild(): boolean { return this.signature() !== this.sig; }

  rebuild(): void {
    const l = this.last;
    this.build(l.w, l.h, l.s, l.topH, l.botH, l.tab);
  }

  setTab(tab: Tab): void { this.last.tab = tab; }

  update(): void {
    const st = this.state, inv = st.inventory;
    this.coinText?.setText(String(st.economy.coins));
    this.depthText?.setText(`Глубина ${st.depth}м`);
    this.bagText?.setText(`Рюкзак ${inv.usedSlots}/${inv.capacity}`).setColor(inv.isFull() ? COL.bad : COL.text);
  }
}
