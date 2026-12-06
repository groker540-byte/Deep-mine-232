import { SAVE_KEY } from '../config/constants';
import { SaveData, sanitizeSave } from './SaveSchema';

export type { SaveData } from './SaveSchema';

export const BACKUP_KEY = SAVE_KEY + '-backup';
export const CORRUPT_KEY = SAVE_KEY + '-corrupt';
const BACKUP_EVERY_MS = 30_000;

export type LoadStatus =
  | 'none'              // сохранения нет — новая игра
  | 'ok'                // загружено без проблем
  | 'repaired'          // часть полей была повреждена и исправлена
  | 'restored_backup'   // основное сохранение повреждено — загружена резервная копия
  | 'corrupt_reset';    // повреждены и основное, и резервное — начата новая игра

export interface LoadResult { data: SaveData | null; status: LoadStatus; repaired: string[] }

/** Минимальный интерфейс хранилища (localStorage в браузере; в тестах — подмена). */
export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

function defaultStore(): KeyValueStore | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

// Сейчас LocalStorage. Для сервера достаточно заменить load/save на запросы к API (валидацию sanitizeSave
// нужно повторить на сервере — клиентскому сохранению доверять нельзя).
export class SaveManager {
  private static blocked = false;
  private static lastBackupAt = 0;
  static store: KeyValueStore | null = defaultStore();

  private static parse(raw: string | null): ReturnType<typeof sanitizeSave> | null {
    if (raw === null) return null;
    try { return sanitizeSave(JSON.parse(raw)); } catch { return { data: null, repaired: [], fatal: 'JSON повреждён' }; }
  }

  static load(): LoadResult {
    const st = this.store;
    if (!st) return { data: null, status: 'none', repaired: [] };
    let main: string | null = null, backup: string | null = null;
    try { main = st.getItem(SAVE_KEY); backup = st.getItem(BACKUP_KEY); } catch { return { data: null, status: 'none', repaired: [] }; }
    if (main === null && backup === null) return { data: null, status: 'none', repaired: [] };

    const m = this.parse(main);
    if (m?.data) {
      if (m.repaired.length === 0) return { data: m.data, status: 'ok', repaired: [] };
      this.quarantine(main);
      return { data: m.data, status: 'repaired', repaired: m.repaired };
    }

    // Основное сохранение непригодно: сохраняем его копию «на разбор» и пробуем резервную.
    if (main !== null) this.quarantine(main);
    const b = this.parse(backup);
    if (b?.data) return { data: b.data, status: 'restored_backup', repaired: b.repaired };
    return { data: null, status: 'corrupt_reset', repaired: [] };
  }

  /** Возвращает false, если сохранить не удалось (квота, приватный режим). */
  static save(d: SaveData, now: number = Date.now()): boolean {
    const st = this.store;
    if (this.blocked || !st) return false;
    try {
      const json = JSON.stringify(d);
      // Раз в 30 с предыдущая (проверенная) версия уходит в резерв: если основное сохранение потом повредится — откат.
      if (now - this.lastBackupAt >= BACKUP_EVERY_MS) {
        const prev = st.getItem(SAVE_KEY);
        if (prev && this.parse(prev)?.data) { st.setItem(BACKUP_KEY, prev); this.lastBackupAt = now; }
      }
      st.setItem(SAVE_KEY, json);
      return true;
    } catch { return false; }
  }

  /** Полный сброс: удаляет и резервные копии (иначе игра «воскресила» бы сброшенный прогресс из резерва). */
  static clear(): void {
    this.blocked = true;
    const st = this.store;
    if (!st) return;
    for (const k of [SAVE_KEY, BACKUP_KEY, CORRUPT_KEY]) { try { st.removeItem(k); } catch { /* ignore */ } }
  }

  private static quarantine(raw: string | null): void {
    if (raw === null) return;
    try { this.store?.setItem(CORRUPT_KEY, raw); } catch { /* ignore */ }
  }

  /** Только для тестов. */
  static _reset(store: KeyValueStore | null): void { this.store = store; this.blocked = false; this.lastBackupAt = 0; }
}
