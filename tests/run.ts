import assert from 'node:assert/strict';
import { SPAWN, SURFACE_Y, TILE, WORLD_H, WORLD_W } from '../src/game/config/constants';
import { Economy } from '../src/game/economy/Economy';
import { Inventory, MAX_STACK } from '../src/game/inventory/Inventory';
import { ITEMS, ITEM_ORDER } from '../src/game/inventory/ItemRegistry';
import { Cell, PlanContext, escapeInfo, evaluate, hasLineOfSight, inReach, planAutoMine } from '../src/game/mining/AutoMinePlanner';
import { OFFLINE, applyOffline, computeElapsed, depthAtY, offlineTable } from '../src/game/offline/OfflineProgress';
import { BACKUP_KEY, CORRUPT_KEY, KeyValueStore, SaveManager } from '../src/game/save/SaveManager';
import { SaveData, resolvePlayerStart, sanitizeSave } from '../src/game/save/SaveSchema';
import { GameState } from '../src/game/state/GameState';
import { validateBalance } from '../src/game/upgrades/Balance';
import { PICKAXES, canMine, getPickaxe, minPickaxeFor, newlyMinable } from '../src/game/upgrades/Pickaxe';
import { BLOCKS, BT, UNBREAKABLE } from '../src/game/world/BlockRegistry';
import { MineWorld } from '../src/game/world/MineWorld';
import { SAVE_KEY } from '../src/game/config/constants';

let passed = 0, failed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void): void {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; failures.push(name); console.log('  FAIL ' + name + '\n       ' + (e as Error).message.split('\n').join('\n       ')); }
}
const section = (s: string) => console.log('\n' + s);

class MemStore implements KeyValueStore {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
const quietState = (save: SaveData | null = null): GameState => { const s = new GameState(save); s.sound.enabled = false; return s; };
const byKey = (k: string) => Object.values(BLOCKS).find((b) => b.key === k)!;

/** Плоская пустая шахта: небо выше SURFACE_Y, сплошной камень ниже. */
function flatWorld(): MineWorld {
  const w = new MineWorld(1, []);
  for (let y = 0; y < WORLD_H; y++) for (let x = 0; x < WORLD_W; x++) w.types[y * WORLD_W + x] = y < SURFACE_Y ? 0 : BT.Stone;
  return w;
}
const carve = (w: MineWorld, ...cells: [number, number][]) => cells.forEach(([x, y]) => { w.types[y * WORLD_W + x] = 0; });
const settleY = (w: MineWorld, x: number, y: number) => { while (y + 1 < WORLD_H && !w.isSolid(x, y + 1)) y++; return y; };
const ctxAt = (w: MineWorld, x: number, feetY: number, pickId = 'wooden', canCollect: (id: string) => boolean = () => true): PlanContext => ({
  world: w, px: x * TILE + TILE / 2, py: feetY * TILE + TILE / 2 + 2, feet: { x, y: feetY }, pick: getPickaxe(pickId), canCollect,
});

// =====================================================================================================================
section('ЗАДАЧА 1. Баланс кирок');
test('validateBalance() не находит проблем', () => assert.deepEqual(validateBalance(), []));
test('Таблица требований: кто что добывает', () => {
  const mines = (pick: string) => Object.values(BLOCKS).filter((b) => canMine(getPickaxe(pick), b)).map((b) => b.key).sort();
  assert.deepEqual(mines('wooden'), ['coal', 'dirt', 'grass', 'stone']);
  assert.deepEqual(mines('iron'), ['coal', 'copper', 'dirt', 'grass', 'iron', 'stone']);
  assert.deepEqual(mines('golden'), ['coal', 'copper', 'dirt', 'gold', 'grass', 'iron', 'stone']);
  assert.deepEqual(mines('diamond'), ['coal', 'copper', 'diamond', 'dirt', 'gold', 'grass', 'iron', 'stone']);
  assert.deepEqual(mines('legendary'), ['coal', 'copper', 'diamond', 'dirt', 'gold', 'grass', 'iron', 'stone']);
});
test('Минимальная кирка для каждого материала', () => {
  const want: Record<string, string> = { dirt: 'wooden', stone: 'wooden', coal: 'wooden', copper: 'iron', iron: 'iron', gold: 'golden', diamond: 'diamond' };
  for (const [k, p] of Object.entries(want)) assert.equal(minPickaxeFor(byKey(k))?.id, p, k);
});
test('Коренная порода не добывается никем (граница мира)', () => {
  assert.equal(BLOCKS[BT.Bedrock].requiredPower, UNBREAKABLE);
  assert.equal(minPickaxeFor(BLOCKS[BT.Bedrock]), null);
  assert.ok(PICKAXES.every((p) => !canMine(p, BLOCKS[BT.Bedrock])));
});
test('power строго растёт, все кирки доступны для покупки', () => {
  for (let i = 1; i < PICKAXES.length; i++) assert.ok(PICKAXES[i].power > PICKAXES[i - 1].power);
  assert.ok(PICKAXES.every((p) => p.implemented));
});
test('newlyMinable: что открывает каждая кирка', () => {
  assert.deepEqual(newlyMinable(getPickaxe('iron')).sort(), ['Железо', 'Медь']);
  assert.deepEqual(newlyMinable(getPickaxe('golden')), ['Золото']);
  assert.deepEqual(newlyMinable(getPickaxe('diamond')), ['Алмаз']);
  assert.deepEqual(newlyMinable(getPickaxe('legendary')), []);
});
test('Покупка кирок по цепочке (UpgradeSystem)', () => {
  const st = quietState();
  st.economy.coins = 100000;
  const got: string[] = [];
  for (let i = 0; i < 4; i++) { st.upgrades.buyNextPickaxe(); got.push(st.upgrades.pickaxeId); }
  assert.deepEqual(got, ['iron', 'golden', 'diamond', 'legendary']);
  assert.equal(st.economy.coins, 100000 - 300 - 2000 - 10000 - 50000);
});

// =====================================================================================================================
section('ЗАДАЧА 5 (часть). Добыча всех материалов и продажа');
test('Каждый материал добывается своей минимальной киркой: урон → разрушение → предмет в рюкзаке', () => {
  const rows: string[] = [];
  for (const def of Object.values(BLOCKS)) {
    if (def.requiredPower === UNBREAKABLE) continue;
    const pick = minPickaxeFor(def)!;
    const w = new MineWorld(5, []);
    // найдём/создадим блок этого типа
    const x = 10, y = 30;
    w.types[y * WORLD_W + x] = def.id;
    let b = w.get(x, y)!;
    let hits = 0;
    while (b.hp > 0 && hits < 1000) { w.damage(b, pick.damage); b = w.get(x, y)!; hits++; if (w.damage === undefined) break; b = { ...b, hp: (w as any).hp.get(b.id) ?? b.hp }; }
    assert.ok(hits < 1000, def.key + ' не ломается');
    w.remove(x, y);
    assert.equal(w.get(x, y), null);
    assert.ok(w.mined.has(y * WORLD_W + x));
    const st = quietState();
    assert.equal(st.collect(def.drop!, 1), 1);
    assert.equal(st.inventory.count(def.drop!), 1);
    rows.push(`${def.name.padEnd(8)} ${pick.id.padEnd(9)} ударов ${String(hits).padStart(3)}  ≈${(hits / pick.speed).toFixed(1)} с`);
  }
  console.log('       ' + rows.join('\n       '));
});
test('Слабая кирка не ломает блок (canMine=false) — урон не применяется логикой MiningSystem', () => {
  assert.equal(canMine(getPickaxe('wooden'), byKey('copper')), false);
  assert.equal(canMine(getPickaxe('iron'), byKey('gold')), false);
  assert.equal(canMine(getPickaxe('golden'), byKey('diamond')), false);
});
test('Все материалы присутствуют в сгенерированных шахтах (5 seed)', () => {
  for (const seed of [1, 7, 42, 1234, 99999]) {
    const w = new MineWorld(seed, []);
    const found = new Set<number>();
    for (const t of w.types) if (t) found.add(t);
    for (const t of [BT.Dirt, BT.Stone, BT.Coal, BT.Copper, BT.Iron, BT.Gold, BT.Diamond]) assert.ok(found.has(t), `seed ${seed}: нет блока ${BLOCKS[t].key}`);
  }
});
test('Продажа: по предмету / «обычное» / «всё», деньги и остатки верны', () => {
  const ev = { emit() {} } as never;
  const inv = new Inventory(ev), eco = new Economy(ev);
  inv.add('dirt', 10); inv.add('coal', 3); inv.add('gold', 2); inv.add('diamond', 1);
  assert.deepEqual(eco.sell(inv, ['coal']), { earned: 15, count: 3 });
  assert.equal(inv.count('coal'), 0);
  assert.deepEqual(eco.sellCommon(inv), { earned: 10, count: 10 });    // только обычные: земля
  assert.equal(inv.count('gold'), 2); assert.equal(inv.count('diamond'), 1);
  assert.deepEqual(eco.sellAll(inv), { earned: 2 * 70 + 250, count: 3 });
  assert.equal(eco.coins, 15 + 10 + 390);
  assert.equal(inv.usedSlots, 0);
  assert.deepEqual(eco.sell(inv, ['dirt']), { earned: 0, count: 0 }); // продажа пустого — не падает
});
test('Авто-продажа: ресурс сразу превращается в монеты, даже при полном рюкзаке', () => {
  const st = quietState();
  st.economy.coins = 1000;
  st.upgrades.buyAutoSell();
  st.upgrades.toggleAutoSell('dirt');
  for (let i = 0; i < 20; i++) st.inventory.add(['stone', 'coal', 'copper', 'iron', 'gold', 'diamond'][i % 6], MAX_STACK);
  assert.ok(st.inventory.isFull());
  assert.equal(st.canCollect('dirt'), true);
  assert.equal(st.canCollect('gold'), false);
  const before = st.economy.coins;
  assert.equal(st.collect('dirt', 3), 3);
  assert.equal(st.economy.coins, before + 3);
});

// =====================================================================================================================
section('ЗАДАЧА 2. Безопасная автоматическая добыча');
test('Блок под ногами на поверхности: яма глубиной 1 безопасна', () => {
  const w = flatWorld();
  assert.equal(evaluate(ctxAt(w, 40, 9), { x: 40, y: 10 }), 'ok');
});
test('Яма глубиной 2 запрещена (не выбраться прыжком на 1 блок)', () => {
  const w = flatWorld();
  carve(w, [40, 10]);
  const ctx = ctxAt(w, 40, 10);
  assert.equal(evaluate(ctx, { x: 40, y: 11 }), 'unsafe');
  assert.equal(evaluate(ctx, { x: 41, y: 10 }), 'ok');   // боковой блок — можно
});
test('Недоступный (закрытый другими блоками) блок не выбирается', () => {
  const w = flatWorld();
  assert.equal(evaluate(ctxAt(w, 40, 9), { x: 40, y: 12 }), 'hidden');
  assert.equal(hasLineOfSight(w, 40 * TILE + 16, 9 * TILE + 18, { x: 40, y: 12 }), false);
});
test('Блок вне радиуса кирки не выбирается', () => {
  const w = flatWorld();
  carve(w, [40, 10], [40, 11], [40, 12], [40, 13], [40, 14], [40, 15], [40, 16]); // открытая шахта вниз
  const ctx = ctxAt(w, 40, 9);
  assert.equal(evaluate(ctx, { x: 40, y: 17 }), 'reach');
});
test('Коренная порода и недоступная по силе руда не выбираются', () => {
  const w = flatWorld();
  carve(w, [40, 10]);
  w.types[10 * WORLD_W + 41] = BT.Bedrock;
  w.types[11 * WORLD_W + 40] = BT.Gold;
  const ctx = ctxAt(w, 40, 10);
  assert.equal(evaluate(ctx, { x: 41, y: 10 }), 'power');
  assert.equal(evaluate(ctx, { x: 40, y: 11 }), 'power');                                   // золото деревянной киркой
  assert.equal(evaluate(ctxAt(w, 40, 10, 'golden'), { x: 40, y: 11 }) === 'power', false);  // золотой — по силе уже можно
});
test('Рюкзак полон и ресурс не продаётся автоматически: добыча не продолжается', () => {
  const w = flatWorld();
  const none = planAutoMine(ctxAt(w, 40, 9, 'wooden', () => false));
  assert.equal(none.cell, null);
  assert.equal(none.reason, 'storage_full');
  // место есть только под землю → выбираются только блоки с дропом «земля»
  w.types[10 * WORLD_W + 39] = BT.Dirt; w.types[10 * WORLD_W + 41] = BT.Dirt;
  const only = planAutoMine(ctxAt(w, 40, 9, 'wooden', (id) => id === 'dirt'));
  assert.ok(only.cell);
  assert.equal(BLOCKS[w.get(only.cell!.x, only.cell!.y)!.def.id].drop, 'dirt');
});
test('Уже запертый персонаж: пол под ним не копается, боковые блоки — можно', () => {
  const w = flatWorld();
  carve(w, [40, 10], [40, 11], [40, 12], [40, 13]); // вертикальная шахта без ступеней (не выбраться)
  const ctx = ctxAt(w, 40, 13);
  assert.equal(escapeInfo(w, ctx.feet, null).surface, false);
  assert.equal(evaluate(ctx, { x: 40, y: 14 }), 'unsafe');
  assert.equal(evaluate(ctx, { x: 41, y: 13 }), 'ok');
  assert.equal(planAutoMine(ctx).cell?.y === 14, false);
});
test('Лестница вверх (ступени по 1 блоку) считается выходом', () => {
  const w = flatWorld();
  carve(w, [40, 10], [41, 11], [41, 10], [42, 12], [42, 11], [43, 13], [43, 12]);
  assert.equal(escapeInfo(w, { x: 43, y: 13 }, null).surface, true);
});
test('ИНВАРИАНТ: авто-добыча на реальной шахте (5 seed × 400 шагов) никогда не запирает персонажа', () => {
  let totalMined = 0;
  for (const seed of [1, 7, 42, 1234, 99999]) {
    for (const pickId of ['wooden', 'iron', 'legendary']) {
      const w = new MineWorld(seed, []);
      const pick = getPickaxe(pickId);
      const x = 40;
      let feetY = settleY(w, x, SURFACE_Y - 1);
      for (let step = 0; step < 400; step++) {
        assert.equal(escapeInfo(w, { x, y: feetY }, null).surface, true, `seed ${seed} ${pickId} шаг ${step}: персонаж заперт`);
        const ctx: PlanContext = { world: w, px: x * TILE + 16, py: feetY * TILE + TILE / 2 + 2, feet: { x, y: feetY }, pick, canCollect: () => true };
        const plan = planAutoMine(ctx);
        if (!plan.cell) break;
        const b = w.get(plan.cell.x, plan.cell.y)!;
        assert.ok(canMine(pick, b.def), 'выбран недобываемый блок');
        assert.ok(inReach(pick, ctx.px, ctx.py, plan.cell), 'выбран блок вне радиуса');
        assert.ok(hasLineOfSight(w, ctx.px, ctx.py, plan.cell), 'выбран недоступный блок');
        w.remove(plan.cell.x, plan.cell.y); totalMined++;
        feetY = settleY(w, x, feetY);   // персонаж падает, если убрали опору
      }
    }
  }
  assert.ok(totalMined > 100, 'авто-добыча вообще ничего не добыла: ' + totalMined);
  console.log(`       добыто блоков в симуляциях: ${totalMined}`);
});
test('FUZZ: на случайных позициях выбранный блок всегда в радиусе, виден и добываем (1000 проверок)', () => {
  const w = new MineWorld(2024, []);
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  let picked = 0;
  for (let i = 0; i < 1000; i++) {
    const x = 2 + Math.floor(rnd() * (WORLD_W - 4)), y = 12 + Math.floor(rnd() * 120);
    if (w.isSolid(x, y)) continue;
    const pick = PICKAXES[Math.floor(rnd() * PICKAXES.length)];
    const ctx: PlanContext = { world: w, px: x * TILE + 16, py: y * TILE + 18, feet: { x, y }, pick, canCollect: () => true };
    const r = planAutoMine(ctx);
    if (!r.cell) continue;
    picked++;
    const b = w.get(r.cell.x, r.cell.y)!;
    assert.ok(b && canMine(pick, b.def) && inReach(pick, ctx.px, ctx.py, r.cell) && hasLineOfSight(w, ctx.px, ctx.py, r.cell));
  }
  assert.ok(picked > 50, 'слишком мало выборов: ' + picked);
});
test('Автоматизацию можно отключить: переключатель и сохранение состояния', () => {
  const st = quietState();
  st.economy.coins = 1000;
  st.upgrades.buyAutoMine();
  assert.equal(st.upgrades.autoMineOn, true);
  st.upgrades.toggleAutoMine();
  assert.equal(st.upgrades.autoMineOn, false);
  assert.equal(st.upgrades.serialize().autoMineOn, false);
  assert.equal(st.offlineEnabled(), false); // выключено — офлайн-добыча тоже не работает
});

// =====================================================================================================================
section('ЗАДАЧА 3. Офлайн-прогресс');
const NOW = Date.now() - 86_400_000; // «сейчас» для тестов — вчера, чтобы все времена сохранений были в прошлом относительно реальных часов
test('computeElapsed: некорректные значения → 0', () => {
  for (const bad of [undefined, null, NaN, Infinity, -Infinity, -5, 0, 1, '1700000000000', {}, [], true]) {
    const r = computeElapsed(bad, NOW, 4);
    assert.equal(r.seconds, 0, String(bad)); assert.equal(r.problem, 'invalid', String(bad));
  }
  assert.equal(computeElapsed(NOW - 1000, NaN, 4).seconds, 0);
});
test('computeElapsed: время из будущего / часы назад → 0', () => {
  assert.equal(computeElapsed(NOW + 3_600_000, NOW, 4).problem, 'clock');
  assert.equal(computeElapsed(NOW + 1, NOW, 4).seconds, 0);
});
test('computeElapsed: короткое отсутствие (<60 с) не засчитывается', () => {
  assert.equal(computeElapsed(NOW - 59_000, NOW, 4).problem, 'too_short');
  assert.equal(computeElapsed(NOW - 60_000, NOW, 4).seconds, 60);
});
test('computeElapsed: максимум 4 часа', () => {
  const r = computeElapsed(NOW - 3600_000 * 30, NOW, 4);
  assert.equal(r.seconds, 4 * 3600); assert.equal(r.capped, true);
  assert.equal(computeElapsed(NOW - 3600_000, NOW, 4).seconds, 3600);
  assert.equal(computeElapsed(NOW - 4 * 3600_000, NOW, 4).capped, false);
});
test('Начальная скорость ограничена: ≤ 40 предметов/час, ≤ 160 за максимум', () => {
  assert.equal(OFFLINE.levels[0].itemsPerHour, 40); assert.equal(OFFLINE.levels[0].maxHours, 4);
  const st = quietState();
  const r = applyOffline({ seconds: 4 * 3600, rawSeconds: 4 * 3600, capped: false, depth: 20, pick: getPickaxe('wooden'), level: 0 }, {
    isAutoSell: () => false, tryAdd: (id) => st.inventory.add(id, 1) > 0, addCoins: () => {},
  });
  assert.equal(r.totalItems, 160);
  assert.equal(st.inventory.usedSlots <= st.inventory.capacity, true);
});
test('Добыча офлайн учитывает силу кирки и глубину', () => {
  const ids = (d: number, p: string) => offlineTable(d, getPickaxe(p)).map((t) => t.id).sort().join(',');
  assert.equal(ids(0, 'wooden'), 'dirt');
  assert.equal(ids(20, 'wooden'), 'coal,dirt,stone');
  assert.ok(!ids(100, 'wooden').includes('copper'));
  assert.ok(ids(100, 'iron').includes('iron') && !ids(100, 'iron').includes('gold'));
  assert.ok(ids(100, 'golden').includes('gold') && !ids(100, 'golden').includes('diamond'));
  assert.ok(ids(100, 'diamond').includes('diamond'));
  assert.equal(depthAtY(-100), 0); assert.equal(depthAtY(NaN), 0); assert.equal(depthAtY((SURFACE_Y + 30) * TILE), 30);
});
test('Детерминированность: одинаковый вход → одинаковый результат', () => {
  const run = () => { const st = quietState(); return applyOffline({ seconds: 7200, rawSeconds: 7200, capped: false, depth: 60, pick: getPickaxe('iron'), level: 0 }, { isAutoSell: () => false, tryAdd: (id) => st.inventory.add(id, 1) > 0, addCoins: () => {} }); };
  assert.deepEqual(run(), run());
});
test('Полный рюкзак: ресурсы за время простоя НЕ начисляются', () => {
  const st = quietState();
  // забиваем все 20 слотов тремя доступными офлайн предметами
  for (let i = 0; i < 7; i++) st.inventory.add('dirt', MAX_STACK);
  for (let i = 0; i < 7; i++) st.inventory.add('stone', MAX_STACK);
  for (let i = 0; i < 6; i++) st.inventory.add('coal', MAX_STACK);
  assert.ok(st.inventory.isFull());
  const before = JSON.stringify(st.inventory.serialize());
  const r = st.claimOffline(NOW - 4 * 3600_000, NOW, (SURFACE_Y + 20) * TILE);
  assert.equal(r, null);   // ничего не начислено → отчёта нет
  assert.equal(JSON.stringify(st.inventory.serialize()), before);
});
test('Рюкзак заполняется посреди офлайна: начисление останавливается, время считается до заполнения', () => {
  const st = quietState();
  for (let i = 0; i < 7; i++) st.inventory.add('dirt', MAX_STACK);
  for (let i = 0; i < 7; i++) st.inventory.add('stone', MAX_STACK);
  for (let i = 0; i < 5; i++) st.inventory.add('coal', MAX_STACK);   // остался 1 свободный слот
  st.inventory.add('coal', 49);                                      // и 1 «хвост» в неполной стопке угля
  const free = st.inventory.spaceFor('coal');
  const r = st.claimOffline(NOW - 4 * 3600_000, NOW, (SURFACE_Y + 20) * TILE)!;
  assert.ok(r.stoppedFull);
  assert.ok(r.totalItems > 0 && r.totalItems <= free + MAX_STACK * 2, 'принято: ' + r.totalItems);
  assert.ok(r.creditedSeconds < 4 * 3600);
  assert.ok(st.inventory.usedSlots <= st.inventory.capacity);
});
test('Авто-продажа работает офлайн и при полном рюкзаке', () => {
  const st = quietState();
  st.economy.coins = 1000; st.upgrades.buyAutoSell(); st.economy.coins = 0;
  ['dirt', 'stone', 'coal'].forEach((id) => st.upgrades.toggleAutoSell(id));
  for (let i = 0; i < 20; i++) st.inventory.add(['copper', 'iron', 'gold', 'diamond'][i % 4], MAX_STACK);
  const r = st.claimOffline(NOW - 4 * 3600_000, NOW, (SURFACE_Y + 20) * TILE)!;
  assert.equal(r.stoppedFull, false);
  assert.equal(r.totalItems, 160);
  assert.ok(r.coins > 0 && st.economy.coins === r.coins);
});
test('Отключённая автоматизация: офлайн-добычи нет', () => {
  const st = quietState();
  st.economy.coins = 1000; st.upgrades.buyAutoMine(); st.upgrades.toggleAutoMine();
  assert.equal(st.claimOffline(NOW - 3600_000, NOW, 0), null);
  assert.equal(st.inventory.usedSlots, 0);
});
test('Некорректное/отрицательное время не даёт ресурсов и не ломает состояние', () => {
  const st = quietState();
  for (const bad of [NOW + 10_000_000, -1, NaN, 'abc', undefined, null, 1e300]) assert.equal(st.claimOffline(bad, NOW, 0), null);
  assert.equal(st.inventory.usedSlots, 0); assert.equal(st.economy.coins, 0);
});
test('Корректное начисление через GameState + повторный вход сразу не платит дважды', () => {
  const st = quietState();
  const r = st.claimOffline(NOW - 2 * 3600_000, NOW, (SURFACE_Y + 20) * TILE)!;
  assert.ok(r && r.totalItems === 80 && r.elapsedSeconds === 7200);
  assert.equal(st.claimOffline(NOW, NOW + 5000, (SURFACE_Y + 20) * TILE), null); // новое «время выхода» = now
});

// =====================================================================================================================
section('ЗАДАЧА 4. Сохранение / загрузка / повреждения');
function makeSave(over: Partial<SaveData> = {}): SaveData {
  return {
    v: 2, seed: 777, player: { x: 1280, y: 700 }, coins: 1234, inventory: [['dirt', 12], ['gold', 3]],
    upgrades: { pickaxe: 'iron', backpackLevel: 2, autoMineUnlocked: true, autoMineOn: false, autoSellUnlocked: true, autoSellItems: ['dirt'], offlineLevel: 0 },
    mined: [11 * WORLD_W + 40, 12 * WORLD_W + 40], pickups: [{ id: 'coal', x: 1300, y: 400 }], soundOn: false, savedAt: NOW - 5000, offline: { leftAt: NOW - 5000 },
    ...over,
  };
}
test('Круговой тест: позиция, монеты, инвентарь, улучшения, блоки, предметы на земле, время — сохраняются без потерь', () => {
  SaveManager._reset(new MemStore());
  const s = makeSave();
  assert.equal(SaveManager.save(s, NOW), true);
  const r = SaveManager.load();
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.data, s);
});
test('GameState из сохранения: монеты, инвентарь, кирка, рюкзак, авто-настройки, звук', () => {
  const st = quietState(makeSave());
  assert.equal(st.economy.coins, 1234);
  assert.equal(st.inventory.count('dirt'), 12); assert.equal(st.inventory.count('gold'), 3);
  assert.equal(st.upgrades.pickaxeId, 'iron');
  assert.equal(st.inventory.capacity, 40);
  assert.equal(st.upgrades.autoMineUnlocked, true); assert.equal(st.upgrades.autoMineOn, false);
  assert.ok(st.upgrades.isAutoSell('dirt') && !st.upgrades.isAutoSell('stone'));
  assert.equal(st.sound.enabled, false);
});
test('Перезагрузка игры: состояние → сохранение → новая игра = то же состояние', () => {
  SaveManager._reset(new MemStore());
  const a = quietState();
  a.economy.coins = 50000;
  for (let i = 0; i < 4; i++) a.upgrades.buyNextPickaxe();
  a.upgrades.buyBackpack(); a.upgrades.buyAutoMine(); a.upgrades.buyAutoSell(); a.upgrades.toggleAutoSell('stone');
  a.inventory.add('copper', 77);
  const w = new MineWorld(a.seed, []);
  w.remove(40, 11); w.remove(40, 12);
  SaveManager.save({ v: 2, seed: a.seed, player: { x: 1300, y: 500 }, coins: a.economy.coins, inventory: a.inventory.serialize(), upgrades: a.upgrades.serialize(),
    mined: Array.from(w.mined), pickups: [{ id: 'iron', x: 100, y: 400 }], soundOn: true, savedAt: NOW, offline: { leftAt: NOW } }, NOW);
  const loaded = SaveManager.load();
  assert.equal(loaded.status, 'ok');
  const b = quietState(loaded.data);
  assert.equal(b.seed, a.seed);
  assert.equal(b.economy.coins, a.economy.coins);
  assert.deepEqual(b.inventory.serialize(), a.inventory.serialize());
  assert.deepEqual(b.upgrades.serialize(), a.upgrades.serialize());
  const w2 = new MineWorld(b.seed, loaded.data!.mined);
  assert.equal(w2.get(40, 11), null); assert.equal(w2.get(40, 12), null);
  assert.deepEqual(Array.from(w2.types), Array.from(w.types));   // мир идентичен
  assert.deepEqual(loaded.data!.pickups, [{ id: 'iron', x: 100, y: 400 }]);
});
test('Миграция сохранения v0.1.0 (v:1, без offline): загружается, leftAt = savedAt', () => {
  const v1 = { v: 1, seed: 5, player: { x: 1280, y: 256 }, coins: 10, inventory: [['dirt', 4]], upgrades: { pickaxe: 'wooden', backpackLevel: 0, autoMineUnlocked: false, autoMineOn: false, autoSellUnlocked: false, autoSellItems: [] }, mined: [], pickups: [], soundOn: true, savedAt: NOW - 9000 };
  const r = sanitizeSave(v1, NOW);
  assert.ok(r.data); assert.equal(r.data!.v, 2); assert.equal(r.data!.offline.leftAt, NOW - 9000); assert.equal(r.repaired.length, 0);
});
const garbage: [string, unknown][] = [
  ['null', null], ['массив', []], ['строка', 'abc'], ['число', 42], ['пустой объект', {}], ['v новее', { v: 99, seed: 1 }],
  ['нет seed', { v: 2 }], ['seed строка', { v: 2, seed: 'x' }], ['seed NaN', { v: 2, seed: NaN }],
];
for (const [name, g] of garbage) test(`Повреждённое сохранение (${name}) → безопасный отказ, без исключения`, () => {
  const r = sanitizeSave(g, NOW);
  assert.equal(r.data, null); assert.ok(r.fatal);
});
test('Частичные повреждения: каждое поле чинится отдельно, остальное сохраняется', () => {
  const bad = {
    v: 2, seed: 321.7, coins: 'много', player: { x: 'a', y: null },
    inventory: [['dirt', -5], ['unobtainium', 3], ['stone', 'x'], 'мусор', ['coal', 100], ['gold', 2.9], ['gold', 1], ['stone', 1e12]],
    upgrades: { pickaxe: 'unobtainium', backpackLevel: 99, autoMineUnlocked: false, autoMineOn: true, autoSellItems: ['dirt', 'fake', 7], autoSellUnlocked: 'yes' },
    mined: [0, -1, 1.5, 'x', 10 * WORLD_W + 0, 199 * WORLD_W + 5, 5 * WORLD_W + 9, 11 * WORLD_W + 40, 11 * WORLD_W + 40, 1e12],
    pickups: [{ id: 'coal', x: 99999, y: -50 }, { id: 'nope', x: 1, y: 1 }, null, { id: 'dirt', x: 'q', y: 1 }],
    soundOn: 'maybe', savedAt: 'вчера', offline: { leftAt: NOW + 1e9 },
  };
  const r = sanitizeSave(bad, NOW);
  const d = r.data!;
  assert.ok(d, r.fatal);
  assert.equal(d.seed, 321); assert.equal(d.coins, 0);
  assert.deepEqual(d.player, { x: SPAWN.x, y: SPAWN.y });
  assert.equal(d.upgrades.pickaxe, 'wooden'); assert.equal(d.upgrades.backpackLevel, 5);
  assert.equal(d.upgrades.autoMineOn, false); assert.equal(d.upgrades.autoSellUnlocked, false);
  assert.deepEqual(d.upgrades.autoSellItems, ['dirt']);
  assert.deepEqual(d.mined, [11 * WORLD_W + 40]);                       // границы, небо, дубли, мусор отброшены
  assert.equal(d.pickups.length, 1); assert.equal(d.pickups[0].id, 'coal');
  assert.ok(d.pickups[0].x <= WORLD_W * TILE && d.pickups[0].y >= 0);
  const inv = Object.fromEntries(d.inventory);
  assert.equal(inv.gold, 3); assert.equal(inv.coal, 100); assert.equal(inv.stone, undefined);  // абсурдный счётчик отброшен, остальное цело assert.equal(inv.dirt, undefined); assert.equal(inv.unobtainium, undefined);
  assert.ok(d.inventory.reduce((a, [, n]) => a + Math.ceil(n / MAX_STACK), 0) <= 20 + 10 * 5);
  assert.equal(d.soundOn, true); assert.equal(d.savedAt, NOW); assert.equal(d.offline.leftAt, NOW);
  assert.ok(r.repaired.length >= 6, r.repaired.join());
  quietState(d);   // GameState принимает починенные данные без исключений
});
test('Лимит предметов на земле (300) и позиций в мире', () => {
  const many = Array.from({ length: 1000 }, (_, i) => ({ id: 'dirt', x: i, y: 400 }));
  assert.equal(sanitizeSave({ v: 2, seed: 1, pickups: many }, NOW).data!.pickups.length, 300);
});
test('SaveManager: битый JSON в основном → откат на резервную копию', () => {
  const store = new MemStore(); SaveManager._reset(store);
  SaveManager.save(makeSave({ coins: 100 }), NOW);
  SaveManager.save(makeSave({ coins: 200 }), NOW + 31_000);   // предыдущая версия уходит в резерв
  assert.ok(store.getItem(BACKUP_KEY));
  store.setItem(SAVE_KEY, '{"v":2,"seed":777,"coins":');       // обрезанный JSON
  const r = SaveManager.load();
  assert.equal(r.status, 'restored_backup'); assert.equal(r.data!.coins, 100);
  assert.equal(store.getItem(CORRUPT_KEY), '{"v":2,"seed":777,"coins":');   // копия повреждённого — на разбор
});
test('SaveManager: повреждены и основное, и резервное → новая игра, без исключения', () => {
  const store = new MemStore(); SaveManager._reset(store);
  store.setItem(SAVE_KEY, 'не json'); store.setItem(BACKUP_KEY, '[1,2,3]');
  const r = SaveManager.load();
  assert.equal(r.status, 'corrupt_reset'); assert.equal(r.data, null);
});
test('SaveManager: частично повреждённое сохранение → status repaired, прогресс не потерян', () => {
  const store = new MemStore(); SaveManager._reset(store);
  const s: any = makeSave(); s.inventory = 'сломано'; s.pickups = 5;
  store.setItem(SAVE_KEY, JSON.stringify(s));
  const r = SaveManager.load();
  assert.equal(r.status, 'repaired'); assert.equal(r.data!.coins, 1234); assert.equal(r.data!.upgrades.pickaxe, 'iron');
  assert.deepEqual(r.data!.inventory, []);
});
test('SaveManager: нет сохранения → none; хранилище недоступно/квота → без исключений', () => {
  SaveManager._reset(new MemStore()); assert.equal(SaveManager.load().status, 'none');
  SaveManager._reset(null); assert.equal(SaveManager.load().status, 'none'); assert.equal(SaveManager.save(makeSave()), false);
  const boom: KeyValueStore = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); }, removeItem() { throw new Error('denied'); } };
  SaveManager._reset(boom);
  assert.equal(SaveManager.load().status, 'none'); assert.equal(SaveManager.save(makeSave()), false); SaveManager.clear();
});
test('Сброс прогресса удаляет и резервные копии и блокирует перезапись при выгрузке страницы', () => {
  const store = new MemStore(); SaveManager._reset(store);
  SaveManager.save(makeSave(), NOW); SaveManager.save(makeSave(), NOW + 40_000);
  store.setItem(CORRUPT_KEY, 'x');
  SaveManager.clear();
  assert.equal(store.m.size, 0);
  assert.equal(SaveManager.save(makeSave(), NOW + 80_000), false);
  assert.equal(store.m.size, 0);
  assert.equal(SaveManager.load().status, 'none');
});
test('Стартовая позиция: свободная — без изменений; внутри блоков — поднимается; мусор — спавн', () => {
  const w = flatWorld();
  const solid = (x: number, y: number) => w.isSolid(x, y);
  assert.deepEqual(resolvePlayerStart(solid, { x: 1280, y: 8 * TILE }), { x: 1280, y: 8 * TILE });
  const stand = { x: 1296, y: SURFACE_Y * TILE - 16 };          // ровно на земле
  assert.deepEqual(resolvePlayerStart(solid, stand), stand);
  const inside = resolvePlayerStart(solid, { x: 1296, y: 20 * TILE });  // замурован в камне
  assert.ok(inside.y < SURFACE_Y * TILE);
  assert.deepEqual(resolvePlayerStart(solid, { x: NaN, y: 5 }), { x: SPAWN.x, y: SPAWN.y });
});
test('Не теряются изменённые блоки при совпадении seed; сохранение блоков не позволяет «выкопать» границу мира', () => {
  const r = sanitizeSave({ v: 2, seed: 3, mined: [WORLD_H * WORLD_W - 1, 20 * WORLD_W, 20 * WORLD_W + WORLD_W - 1, 30 * WORLD_W + 5] }, NOW).data!;
  assert.deepEqual(r.mined, [30 * WORLD_W + 5]);
});

// =====================================================================================================================
console.log(`\nИтого: ${passed} успешно, ${failed} с ошибками`);
if (failed) { console.log('Провалены:\n - ' + failures.join('\n - ')); process.exit(1); }
