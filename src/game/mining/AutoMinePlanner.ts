import { SURFACE_Y, TILE, WORLD_H, WORLD_W } from '../config/constants';
import { PickaxeDef, canMine } from '../upgrades/Pickaxe';
import { UNBREAKABLE } from '../world/BlockRegistry';
import { Block } from '../world/Block';

// Планировщик безопасной авто-добычи. Не зависит от Phaser — полностью проверяется тестами.
//
// Блок подходит, только если:
//   1) он существует и добывается текущей киркой (requiredPower <= power, не коренная порода);
//   2) он в радиусе кирки (то же условие, что и в MiningSystem — выбранный блок всегда реально бьётся);
//   3) он доступен: между игроком и блоком нет других твёрдых блоков (прямая видимость) и есть свободная соседняя клетка;
//   4) добычу можно принять: в рюкзаке есть место под выпадающий предмет ИЛИ предмет авто-продаётся;
//   5) после удаления блока персонаж не окажется взаперти (см. escapeInfo).

export interface Cell { x: number; y: number }

export interface WorldView {
  isSolid(x: number, y: number): boolean;
  get(x: number, y: number): Block | null;
}

export interface PlanContext {
  world: WorldView;
  /** Центр тела игрока, пиксели. */
  px: number; py: number;
  /** Клетка, в которой стоят ноги игрока. */
  feet: Cell;
  pick: PickaxeDef;
  /** Можно ли принять предмет (есть место или авто-продажа). */
  canCollect: (itemId: string) => boolean;
}

export type IdleReason = 'ok' | 'no_targets' | 'storage_full' | 'unsafe' | 'trapped';
export type Reject = 'ok' | 'missing' | 'power' | 'reach' | 'hidden' | 'storage' | 'unsafe';

/** Запас радиуса: блок считается досягаемым, если центр блока ближе (reach + REACH_PAD) блоков. */
export const REACH_PAD = 0.5;
/** Штраф за копание вниз: при равном расстоянии сначала берём блоки сбоку и сверху. */
const DOWN_PENALTY = 0.6;

export const inReach = (pick: PickaxeDef, px: number, py: number, c: Cell): boolean =>
  Math.hypot(c.x * TILE + TILE / 2 - px, c.y * TILE + TILE / 2 - py) <= (pick.reach + REACH_PAD) * TILE;

/** Прямая видимость от игрока до центра блока: промежуточные клетки не должны быть твёрдыми. */
export function hasLineOfSight(world: WorldView, px: number, py: number, target: Cell): boolean {
  const tx = target.x * TILE + TILE / 2, ty = target.y * TILE + TILE / 2;
  const dist = Math.hypot(tx - px, ty - py);
  const steps = Math.max(1, Math.ceil(dist / 4));
  const sx = Math.floor(px / TILE), sy = Math.floor(py / TILE);
  for (let i = 1; i < steps; i++) {
    const x = Math.floor((px + ((tx - px) * i) / steps) / TILE);
    const y = Math.floor((py + ((ty - py) * i) / steps) / TILE);
    if ((x === target.x && y === target.y) || (x === sx && y === sy)) continue;
    if (world.isSolid(x, y)) return false;
  }
  return true;
}

// ----- Проверка «не запрёт ли это персонажа» -----------------------------------------------------------------
// Модель движения (по README: прыжок поднимает ровно на 1 блок, тело игрока 18x28 помещается в клетку 1x1):
//   • идти влево/вправо в свободную клетку; • падать вниз, пока нет опоры;
//   • запрыгнуть по диагонали на уступ высотой 1 (нужна свободная клетка над головой и над уступом).
// Выход = достижима клетка выше поверхности (небо). Если персонаж уже заперт (выхода нет и до удаления блока) —
// разрешаем только блоки, которые не делают положение хуже (не опускают самую высокую достижимую точку).

export interface EscapeInfo { surface: boolean; topY: number; size: number }

const stamp = new Uint32Array(WORLD_W * WORLD_H);
let stampId = 0;
const queue = new Int32Array(WORLD_W * WORLD_H);

export function escapeInfo(world: WorldView, start: Cell, removed: Cell | null): EscapeInfo {
  const solid = (x: number, y: number) => (removed && x === removed.x && y === removed.y ? false : world.isSolid(x, y));
  const settle = (x: number, y: number): number => { while (y + 1 < WORLD_H && !solid(x, y + 1)) y++; return y; };

  stampId++;
  const idx = (x: number, y: number) => y * WORLD_W + x;
  let head = 0, tail = 0, topY = Infinity, size = 0;
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) return;
    const k = idx(x, y);
    if (stamp[k] === stampId) return;
    stamp[k] = stampId;
    queue[tail++] = k;
  };

  if (start.y < SURFACE_Y) return { surface: true, topY: start.y, size: 1 };
  if (solid(start.x, start.y)) return { surface: false, topY: start.y, size: 0 };
  push(start.x, settle(start.x, start.y));

  while (head < tail) {
    const k = queue[head++];
    const x = k % WORLD_W, y = (k / WORLD_W) | 0;
    size++;
    if (y < topY) topY = y;
    if (y < SURFACE_Y) return { surface: true, topY, size };
    const supported = solid(x, y + 1);
    for (const dx of [-1, 1]) {
      const nx = x + dx;
      if (!solid(nx, y)) push(nx, settle(nx, y));                                   // шаг в сторону (+ падение)
      else if (supported && !solid(nx, y - 1) && !solid(x, y - 1)) push(nx, settle(nx, y - 1)); // запрыгнуть на уступ
    }
  }
  return { surface: false, topY, size };
}

// ----- Выбор цели ----------------------------------------------------------------------------------------------

function exposed(world: WorldView, c: Cell): boolean {
  return !world.isSolid(c.x - 1, c.y) || !world.isSolid(c.x + 1, c.y) || !world.isSolid(c.x, c.y - 1) || !world.isSolid(c.x, c.y + 1);
}

/** Дешёвые проверки (без поиска пути). */
function basicReject(ctx: PlanContext, c: Cell): Reject {
  const b = ctx.world.get(c.x, c.y);
  if (!b) return 'missing';
  if (b.def.requiredPower >= UNBREAKABLE || !canMine(ctx.pick, b.def)) return 'power';
  if (!inReach(ctx.pick, ctx.px, ctx.py, c)) return 'reach';
  if (!exposed(ctx.world, c) || !hasLineOfSight(ctx.world, ctx.px, ctx.py, c)) return 'hidden';
  if (b.def.drop && !ctx.canCollect(b.def.drop)) return 'storage';
  return 'ok';
}

interface Baseline { info: EscapeInfo | null }

function safetyReject(ctx: PlanContext, c: Cell, base: Baseline): Reject {
  const after = escapeInfo(ctx.world, ctx.feet, c);
  if (after.surface) return 'ok';
  // Выхода на поверхность нет. Если его не было и раньше — допускаем только «не хуже».
  base.info ??= escapeInfo(ctx.world, ctx.feet, null);
  if (!base.info.surface && after.topY <= base.info.topY) return 'ok';
  return 'unsafe';
}

/** Полная проверка одного блока (используется и для выбора, и для повторной проверки текущей цели). */
export function evaluate(ctx: PlanContext, c: Cell, base: Baseline = { info: null }): Reject {
  const r = basicReject(ctx, c);
  return r !== 'ok' ? r : safetyReject(ctx, c, base);
}

export interface PlanResult { cell: Cell | null; reason: IdleReason }

export function planAutoMine(ctx: PlanContext): PlanResult {
  const r = Math.ceil(ctx.pick.reach + REACH_PAD);
  const cands: { c: Cell; score: number }[] = [];
  let storage = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const c = { x: ctx.feet.x + dx, y: ctx.feet.y + dy };
      const rej = basicReject(ctx, c);
      if (rej === 'storage') storage++;
      if (rej !== 'ok') continue;
      const dist = Math.hypot(c.x * TILE + TILE / 2 - ctx.px, c.y * TILE + TILE / 2 - ctx.py) / TILE;
      cands.push({ c, score: dist + (c.y > ctx.feet.y ? DOWN_PENALTY : 0) });
    }
  }
  cands.sort((a, b) => a.score - b.score);

  const base: Baseline = { info: null };
  let unsafe = 0;
  for (const { c } of cands) {
    if (safetyReject(ctx, c, base) === 'ok') return { cell: c, reason: 'ok' };
    unsafe++;
  }
  if (unsafe > 0) {
    base.info ??= escapeInfo(ctx.world, ctx.feet, null);
    return { cell: null, reason: base.info.surface ? 'unsafe' : 'trapped' };
  }
  return { cell: null, reason: storage > 0 ? 'storage_full' : 'no_targets' };
}
