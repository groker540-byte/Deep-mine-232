import Phaser from 'phaser';
import { MobileControls } from '../input/MobileControls';
import { uiState } from '../input/InputState';
import { GameState } from '../state/GameState';
import { HUD, Tab } from '../ui/HUD';
import { InventoryPanel } from '../ui/InventoryPanel';
import { OfflineReportModal } from '../ui/OfflineReportModal';
import { OfflineReport } from '../offline/OfflineProgress';
import { ShopPanel } from '../ui/ShopPanel';
import { UpgradePanel } from '../ui/UpgradePanel';
import { PanelBase } from '../ui/Widgets';

export class UIScene extends Phaser.Scene {
  private state!: GameState;
  private hud!: HUD;
  private mobile!: MobileControls;
  private panels!: Record<Exclude<Tab, 'mine'>, PanelBase>;
  private tab: Tab = 'mine';
  private dirty = false;
  private showControls = false;
  private modal!: OfflineReportModal;
  private lastReport: OfflineReport | null = null;

  constructor() { super('UI'); }

  create(): void {
    this.state = this.registry.get('state') as GameState;
    this.input.addPointer(2);

    this.hud = new HUD(this, this.state, {
      onTab: (t) => this.setTab(t),
      onSound: () => { this.state.sound.enabled = !this.state.sound.enabled; },
      onSurface: () => this.state.events.emit('teleport'),
      onAuto: () => this.state.upgrades.toggleAutoMine(),
    });
    this.panels = {
      inventory: new InventoryPanel(this, this.state),
      shop: new ShopPanel(this, this.state),
      upgrade: new UpgradePanel(this, this.state),
    };
    this.mobile = new MobileControls(this);
    this.modal = new OfflineReportModal(this, () => { this.lastReport = null; this.syncControls(); });

    this.state.events.on('changed', () => { this.dirty = true; });
    this.state.events.on('notify', (m: string) => this.hud.toast(m));
    this.state.events.on('offlineReport', (r: OfflineReport) => this.showReport(r));
    this.scale.on('resize', () => this.layout());
    this.layout();

    // Сообщения о загрузке (повреждённое сохранение и т.п.) показываются по очереди.
    this.state.startupNotices.splice(0).forEach((m, i) => this.time.delayedCall(400 + i * 2600, () => this.hud.toast(m)));
    if (this.state.pendingOfflineReport) this.showReport(this.state.pendingOfflineReport);
  }

  private showReport(r: OfflineReport): void {
    this.state.pendingOfflineReport = null;
    this.lastReport = r;
    this.modal.show(r, this.scale.width, this.scale.height, this.uiScale());
    this.syncControls();
  }

  private uiScale(): number { return Math.max(1, Math.min(1.5, Math.min(this.scale.width, this.scale.height) / 480)); }

  private layout(): void {
    const w = this.scale.width, h = this.scale.height;
    const s = this.uiScale();
    const topH = Math.round(34 * s), botH = Math.round(54 * s);
    uiState.topH = topH;
    uiState.botH = botH;

    this.hud.build(w, h, s, topH, botH, this.tab);
    const pw = Math.min(w - 16 * s, 480 * s), ph = h - topH - botH - 16 * s;
    for (const p of Object.values(this.panels)) p.layout((w - pw) / 2, topH + 8 * s, pw, ph, s);

    this.showControls = this.sys.game.device.input.touch || w < 720;
    this.mobile.build(w, h, s, botH);
    this.syncControls();
    if (this.lastReport) this.modal.show(this.lastReport, w, h, s); // перерисовать окно при повороте экрана
  }

  private syncControls(): void {
    const modal = this.modal?.open ?? false;
    const vis = this.showControls && this.tab === 'mine' && !modal;
    this.mobile.setVisible(vis);
    uiState.controlsVisible = vis;
    uiState.panelOpen = this.tab !== 'mine' || modal;
  }

  private setTab(t: Tab): void {
    this.tab = t === this.tab ? 'mine' : t;
    for (const p of Object.values(this.panels)) p.hide();
    if (this.tab !== 'mine') this.panels[this.tab].show();
    this.hud.setTab(this.tab);
    this.syncControls();
  }

  update(): void {
    if (this.dirty) {
      this.dirty = false;
      if (this.tab !== 'mine') this.panels[this.tab].refresh();
    }
    if (this.hud.needsRebuild()) this.hud.rebuild();
    this.hud.update();
  }
}
