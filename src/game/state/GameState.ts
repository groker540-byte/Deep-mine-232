import Phaser from 'phaser';
import { OfflineReport, OfflineSink, applyOffline, computeElapsed, depthAtY, offlineLevel } from '../offline/OfflineProgress';
import { Economy } from '../economy/Economy';
import { Inventory } from '../inventory/Inventory';
import { ITEMS } from '../inventory/ItemRegistry';
import { SaveData } from '../save/SaveManager';
import { SoundFX } from '../audio/SoundFX';
import { UpgradeSystem } from '../upgrades/UpgradeSystem';
import { BiomeManager } from '../world/BiomeManager';

// Единый источник правды об игровом состоянии. Событие 'changed' — обновить UI.
export class GameState {
  readonly events = new Phaser.Events.EventEmitter();
  readonly seed: number;
  readonly inventory: Inventory;
  readonly economy: Economy;
  readonly upgrades: UpgradeSystem;
  readonly sound = new SoundFX();
  readonly biomes = new BiomeManager();
  nearMerchant = false;
  depth = 0;
  layerName = '';
  private wasFull = false;
  /** Сообщения при старте (о повреждённом сохранении и т.п.) — UIScene показывает их после создания. */
  startupNotices: string[] = [];
  /** Отчёт об офлайн-добыче, ожидающий показа игроку. */
  pendingOfflineReport: OfflineReport | null = null;
  /** Причина простоя авто-добычи (для подсказок игроку). */
  autoStatus = 'ok';

  constructor(save: SaveData | null) {
    this.seed = save?.seed ?? Math.floor(Math.random() * 2147483647);
    this.economy = new Economy(this.events);
    this.inventory = new Inventory(this.events);
    this.upgrades = new UpgradeSystem(this.events, this.economy, this.inventory);
    if (save) {
      this.economy.coins = save.coins;
      this.upgrades.load(save.upgrades);
      this.inventory.load(save.inventory);
      this.sound.enabled = save.soundOn;
    }
    this.layerName = this.biomes.getLayerName(0);
  }

  notify(msg: string): void { this.events.emit('notify', msg); }

  setDepth(d: number): void {
    if (d === this.depth) return;
    this.depth = d;
    const name = this.biomes.getLayerName(d);
    if (name !== this.layerName) { this.layerName = name; this.notify(`Слой: ${name}`); }
  }

  /** Офлайн-добыча включена, если игрок не отключил автоматизацию (кнопка АВТО). */
  offlineEnabled(): boolean {
    const u = this.upgrades;
    return !u.autoMineUnlocked || u.autoMineOn;
  }

  /**
   * Начислить офлайн-добычу за время с leftAt до now. Возвращает отчёт или null (ничего не начислено).
   * Прототип: расчёт на клиенте. В Telegram-версии это делает сервер (см. OfflineProgress.ts).
   */
  claimOffline(leftAt: unknown, now: number, playerY: number): OfflineReport | null {
    if (!this.offlineEnabled()) return null;
    const level = this.upgrades.offlineLevel;
    const el = computeElapsed(leftAt, now, offlineLevel(level).maxHours);
    if (el.problem !== 'none') return null;
    const sink: OfflineSink = {
      isAutoSell: (id) => this.upgrades.isAutoSell(id),
      tryAdd: (id) => this.inventory.add(id, 1) > 0,
      addCoins: (n) => this.economy.add(n),
    };
    const report = applyOffline(
      { seconds: el.seconds, rawSeconds: el.rawSeconds, capped: el.capped, depth: depthAtY(playerY), pick: this.upgrades.pickaxe, level },
      sink,
    );
    if (report.totalItems === 0 && report.coins === 0) return null;
    this.pendingOfflineReport = report;
    this.events.emit('offlineReport', report);
    this.events.emit('changed');
    return report;
  }

  canCollect(id: string): boolean {
    return this.upgrades.isAutoSell(id) || this.inventory.spaceFor(id) > 0;
  }

  /** Принять добычу. Возвращает принятое количество; остаток остаётся у вызывающего (предмет лежит на земле). */
  collect(id: string, n: number): number {
    if (this.upgrades.isAutoSell(id)) {
      this.economy.add(ITEMS[id].value * n);
      this.sound.coin();
      return n;
    }
    const accepted = this.inventory.add(id, n);
    if (accepted > 0) this.sound.pickup();
    const full = this.inventory.isFull();
    if (full && !this.wasFull) this.notify('Рюкзак полон! Продайте ресурсы');
    this.wasFull = full;
    return accepted;
  }
}
