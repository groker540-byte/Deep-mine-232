import { SURFACE_Y, TILE } from '../config/constants';
import { ITEMS } from '../inventory/ItemRegistry';
import { PickaxeDef, canMine } from '../upgrades/Pickaxe';
import { BLOCKS, BT } from '../world/BlockRegistry';

// ВНИМАНИЕ: это клиентский прототип офлайн-добычи. Время берётся из часов устройства (Date.now()), которые
// игрок может перевести, а ресурсы начисляются прямо в локальное сохранение — читерство возможно.
// В Telegram-версии этот расчёт ОБЯЗАН выполняться на сервере: сервер сам хранит время выхода (по серверным часам),
// сам считает прошедшее время, лимиты, заполнение рюкзака и начисляет ресурсы. Клиент лишь показывает отчёт.
// Входы и выходы этого модуля сделаны так, чтобы функции можно было перенести на сервер без изменений.

export interface OfflineLevel { itemsPerHour: number; maxHours: number }

export const OFFLINE = {
  /** Уровни офлайн-добычи. Сейчас только начальный: 40 предметов/час, максимум 4 часа (≤160 предметов за сессию). */
  levels: [{ itemsPerHour: 40, maxHours: 4 }] as OfflineLevel[],
  /** Отсутствие короче этого порога не засчитывается (защита от фарма перезагрузками). */
  minSeconds: 60,
  /** Времена раньше этой даты считаются мусором (2020-01-01). */
  minValidTimestamp: 1577836800000,
};

export const offlineLevel = (lvl: number): OfflineLevel => OFFLINE.levels[Math.max(0, Math.min(OFFLINE.levels.length - 1, Math.floor(lvl) || 0))];

// ----- Расчёт прошедшего времени -----------------------------------------------------------------------------

export interface ElapsedResult {
  /** Засчитываемые секунды (0…maxSeconds). */
  seconds: number;
  /** Реально прошло секунд (для отчёта; не больше разумного). */
  rawSeconds: number;
  capped: boolean;
  /** 'invalid' — некорректное время выхода; 'clock' — время выхода в будущем (часы переведены назад). */
  problem: 'none' | 'invalid' | 'clock' | 'too_short';
}

export function computeElapsed(leftAt: unknown, now: number, maxHours: number): ElapsedResult {
  const none = (problem: ElapsedResult['problem'], raw = 0): ElapsedResult => ({ seconds: 0, rawSeconds: raw, capped: false, problem });
  if (typeof leftAt !== 'number' || !Number.isFinite(leftAt) || leftAt < OFFLINE.minValidTimestamp) return none('invalid');
  if (typeof now !== 'number' || !Number.isFinite(now) || now < OFFLINE.minValidTimestamp) return none('invalid');
  const diff = now - leftAt;
  if (diff < 0) return none('clock');
  const raw = Math.floor(diff / 1000);
  const max = Math.max(0, maxHours) * 3600;
  const seconds = Math.min(raw, max);
  if (seconds < OFFLINE.minSeconds) return none('too_short', raw);
  return { seconds, rawSeconds: raw, capped: raw > max, problem: 'none' };
}

// ----- Что добывается офлайн ---------------------------------------------------------------------------------

// [тип блока, вес, минимальная глубина]. Редкие руды — с маленьким весом; требования к кирке берутся из BLOCKS.
const TABLE: [number, number, number][] = [
  [BT.Dirt, 40, 0], [BT.Stone, 34, 5], [BT.Coal, 14, 3], [BT.Copper, 7, 12],
  [BT.Iron, 5, 28], [BT.Gold, 2, 55], [BT.Diamond, 1, 90],
];

export function offlineTable(depth: number, pick: PickaxeDef): { id: string; weight: number }[] {
  const out: { id: string; weight: number }[] = [];
  for (const [type, weight, minDepth] of TABLE) {
    const def = BLOCKS[type];
    if (depth >= minDepth && canMine(pick, def) && def.drop && ITEMS[def.drop]) out.push({ id: def.drop, weight });
  }
  return out;
}

export const depthAtY = (y: number): number => (Number.isFinite(y) ? Math.max(0, Math.floor(y / TILE) - SURFACE_Y) : 0);

/** Детерминированный «гладкий» взвешенный перебор: без случайностей, поэтому перезагрузка не даёт другой результат. */
function* sequence(table: { id: string; weight: number }[]): Generator<string> {
  const total = table.reduce((a, t) => a + t.weight, 0);
  const cur = table.map(() => 0);
  while (table.length > 0) {
    let best = 0;
    for (let i = 0; i < table.length; i++) { cur[i] += table[i].weight; if (cur[i] > cur[best]) best = i; }
    cur[best] -= total;
    yield table[best].id;
  }
}

// ----- Начисление ----------------------------------------------------------------------------------------------

/** Куда начислять. Реализуется GameState (клиент) или сервером. */
export interface OfflineSink {
  isAutoSell(id: string): boolean;
  /** Положить 1 предмет в рюкзак. false — места нет. */
  tryAdd(id: string): boolean;
  /** Начислить монеты (авто-продажа). */
  addCoins(n: number): void;
}

export interface OfflineReport {
  /** Сколько реально прошло времени (секунд, до ограничения). */
  elapsedSeconds: number;
  /** Сколько секунд добычи засчитано (без простоя из-за полного рюкзака). */
  creditedSeconds: number;
  capped: boolean;
  maxHours: number;
  /** Рюкзак заполнился — остаток времени не засчитан. */
  stoppedFull: boolean;
  items: Record<string, number>;
  coins: number;
  totalItems: number;
}

export interface OfflineInput { seconds: number; rawSeconds: number; capped: boolean; depth: number; pick: PickaxeDef; level: number }

export function applyOffline(input: OfflineInput, sink: OfflineSink): OfflineReport {
  const lvl = offlineLevel(input.level);
  const seconds = Number.isFinite(input.seconds) ? Math.max(0, Math.min(input.seconds, lvl.maxHours * 3600)) : 0;
  const report: OfflineReport = {
    elapsedSeconds: input.rawSeconds, creditedSeconds: 0, capped: input.capped, maxHours: lvl.maxHours,
    stoppedFull: false, items: {}, coins: 0, totalItems: 0,
  };
  const table = offlineTable(Math.max(0, input.depth), input.pick);
  if (seconds <= 0 || table.length === 0 || lvl.itemsPerHour <= 0) return report;

  const secPerItem = 3600 / lvl.itemsPerHour;
  const maxItems = Math.floor(seconds / secPerItem);
  const blocked = new Set<string>();
  const seq = sequence(table);
  let attempts = 0;
  for (; attempts < maxItems; attempts++) {
    const id = seq.next().value as string;
    let ok = false;
    if (sink.isAutoSell(id)) {
      const v = ITEMS[id].value;
      sink.addCoins(v);
      report.coins += v;
      ok = true;
    } else if (sink.tryAdd(id)) {
      report.items[id] = (report.items[id] ?? 0) + 1;
      ok = true;
    }
    if (ok) { report.totalItems++; blocked.delete(id); continue; }
    // Предмет не поместился: шахтёр «переключается» на другие материалы; если не помещается ничего — стоп.
    blocked.add(id);
    if (table.every((t) => blocked.has(t.id))) { report.stoppedFull = true; break; }
  }
  // Время засчитывается только до момента, когда рюкзак заполнился.
  report.creditedSeconds = Math.round(Math.min(seconds, attempts * secPerItem));
  return report;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} ч ${m} мин`;
  if (m > 0) return `${m} мин`;
  return `${s} с`;
}
