import type Phaser from 'phaser';
import { Economy } from '../economy/Economy';
import { BASE_SLOTS, Inventory } from '../inventory/Inventory';
import { PICKAXES, PickaxeDef, getPickaxe } from './Pickaxe';

export const COST = { autoMine: 500, autoSell: 250 };
export const MAX_BACKPACK_LEVEL = 5;
export const SLOTS_PER_LEVEL = 10;

export interface UpgradeSave {
  pickaxe: string; backpackLevel: number;
  autoMineUnlocked: boolean; autoMineOn: boolean;
  autoSellUnlocked: boolean; autoSellItems: string[];
  offlineLevel?: number;   // уровень офлайн-добычи (в v0.1.1 только начальный, 0)
}

export class UpgradeSystem {
  pickaxeId = 'wooden';
  backpackLevel = 0;
  autoMineUnlocked = false;
  autoMineOn = false;
  autoSellUnlocked = false;
  autoSellItems = new Set<string>();
  offlineLevel = 0;

  constructor(private events: Phaser.Events.EventEmitter, private economy: Economy, private inventory: Inventory) {}

  get pickaxe(): PickaxeDef { return getPickaxe(this.pickaxeId); }

  nextPickaxe(): PickaxeDef | null {
    const i = PICKAXES.findIndex((p) => p.id === this.pickaxeId);
    return PICKAXES[i + 1] ?? null;
  }

  buyNextPickaxe(): string {
    const n = this.nextPickaxe();
    if (!n) return 'У вас лучшая кирка';
    if (!n.implemented) return 'Эта кирка появится в следующей версии';
    if (!this.economy.spend(n.price)) return 'Не хватает монет';
    this.pickaxeId = n.id;
    this.events.emit('changed');
    return `Куплено: ${n.name}`;
  }

  backpackCost(): number { return 150 * 2 ** this.backpackLevel; }

  applyBackpack(): void { this.inventory.capacity = BASE_SLOTS + SLOTS_PER_LEVEL * this.backpackLevel; }

  buyBackpack(): string {
    if (this.backpackLevel >= MAX_BACKPACK_LEVEL) return 'Рюкзак улучшен до максимума';
    if (!this.economy.spend(this.backpackCost())) return 'Не хватает монет';
    this.backpackLevel++;
    this.applyBackpack();
    this.events.emit('changed');
    return `Рюкзак: ${this.inventory.capacity} слотов`;
  }

  buyAutoMine(): string {
    if (this.autoMineUnlocked) return 'Уже куплено';
    if (!this.economy.spend(COST.autoMine)) return 'Не хватает монет';
    this.autoMineUnlocked = true; this.autoMineOn = true;
    this.events.emit('changed');
    return 'Авто-добыча открыта!';
  }

  toggleAutoMine(): void {
    if (!this.autoMineUnlocked) return;
    this.autoMineOn = !this.autoMineOn;
    this.events.emit('changed');
  }

  buyAutoSell(): string {
    if (this.autoSellUnlocked) return 'Уже куплено';
    if (!this.economy.spend(COST.autoSell)) return 'Не хватает монет';
    this.autoSellUnlocked = true;
    this.events.emit('changed');
    return 'Авто-продажа открыта! Выберите материалы в МАГАЗИНЕ';
  }

  toggleAutoSell(id: string): void {
    if (!this.autoSellUnlocked) return;
    if (this.autoSellItems.has(id)) this.autoSellItems.delete(id); else this.autoSellItems.add(id);
    this.events.emit('changed');
  }

  isAutoSell(id: string): boolean { return this.autoSellUnlocked && this.autoSellItems.has(id); }

  serialize(): UpgradeSave {
    return {
      pickaxe: this.pickaxeId, backpackLevel: this.backpackLevel,
      autoMineUnlocked: this.autoMineUnlocked, autoMineOn: this.autoMineOn,
      autoSellUnlocked: this.autoSellUnlocked, autoSellItems: Array.from(this.autoSellItems),
      offlineLevel: this.offlineLevel,
    };
  }

  /** Данные приходят уже проверенными (sanitizeSave), но на всякий случай защищаемся и здесь. */
  load(s: UpgradeSave | undefined): void {
    if (!s) { this.applyBackpack(); return; }
    this.pickaxeId = getPickaxe(s.pickaxe).id;
    const lvl = Number(s.backpackLevel);
    this.backpackLevel = Number.isFinite(lvl) ? Math.max(0, Math.min(MAX_BACKPACK_LEVEL, Math.floor(lvl))) : 0;
    this.autoMineUnlocked = !!s.autoMineUnlocked;
    this.autoMineOn = this.autoMineUnlocked && !!s.autoMineOn;
    this.autoSellUnlocked = !!s.autoSellUnlocked;
    this.autoSellItems = new Set(Array.isArray(s.autoSellItems) ? s.autoSellItems : []);
    this.offlineLevel = Math.max(0, Math.floor(Number(s.offlineLevel) || 0));
    this.applyBackpack();
  }
}
