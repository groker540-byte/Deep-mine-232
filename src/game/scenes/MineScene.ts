import Phaser from 'phaser';
import {
  AUTOSAVE_MS, MERCHANT_POS, SPAWN, SURFACE_Y, TILE, WORLD_H, WORLD_PX_H, WORLD_PX_W, WORLD_W,
} from '../config/gameConfig';
import { CameraController } from '../camera/CameraController';
import { Merchant } from '../economy/Merchant';
import { KeyboardInput } from '../input/KeyboardInput';
import { inputState, uiState } from '../input/InputState';
import { DropSystem } from '../mining/DropSystem';
import { MiningSystem } from '../mining/MiningSystem';
import { Player } from '../player/Player';
import { PlayerController } from '../player/PlayerController';
import { SaveManager } from '../save/SaveManager';
import { resolvePlayerStart } from '../save/SaveSchema';
import { validateBalance } from '../upgrades/Balance';
import { GameState } from '../state/GameState';
import { BLOCKS } from '../world/BlockRegistry';
import { MineWorld } from '../world/MineWorld';

export class MineScene extends Phaser.Scene {
  private state!: GameState;
  private world!: MineWorld;
  private layer!: Phaser.Tilemaps.TilemapLayer;
  private player!: Player;
  private controller!: PlayerController;
  private keyboard!: KeyboardInput;
  private mining!: MiningSystem;
  private drops!: DropSystem;
  private merchant!: Merchant;
  private saveTimer = 0;
  private dirtySince = 0;
  private lastSaveAt = 0;
  private saveFailedNotified = false;
  private hiddenAt: number | null = null;

  constructor() { super('Mine'); }

  create(): void {
    if (import.meta.env.DEV) {
      const problems = validateBalance();
      if (problems.length) console.warn('[DEEP MINE] Баланс кирок/блоков:', problems);
    }
    const loaded = SaveManager.load();
    const save = loaded.data;
    this.state = new GameState(save);
    this.registry.set('state', this.state);
    this.world = new MineWorld(this.state.seed, save?.mined ?? []);
    this.queueLoadNotices(loaded.status, loaded.repaired);

    this.buildBackground();
    this.buildTilemap();
    this.physics.world.setBounds(0, 0, WORLD_PX_W, WORLD_PX_H);

    // Позиция из сохранения проверяется: если тело оказалось бы внутри блоков — персонаж поднимается к свободному месту.
    const pos = resolvePlayerStart((x, y) => this.world.isSolid(x, y), save?.player ?? SPAWN);
    this.player = new Player(this, pos.x, Phaser.Math.Clamp(pos.y, 0, WORLD_PX_H - TILE * 2));
    this.physics.add.collider(this.player, this.layer);

    this.merchant = new Merchant(this, this.state, MERCHANT_POS.x, MERCHANT_POS.y);
    this.drops = new DropSystem(this, this.state, this.layer, this.player);
    if (save) this.drops.restore(save.pickups);
    this.mining = new MiningSystem(this, this.world, this.layer, this.player, this.state, this.drops);
    this.controller = new PlayerController(this.player);
    this.keyboard = new KeyboardInput(this, () => this.state.upgrades.toggleAutoMine());
    new CameraController(this, this.player);

    this.setupPointer();
    this.setupSaving();
    // Офлайн-добыча за время, пока игра была закрыта (клиентский прототип; в Telegram-версии — на сервере).
    if (save) {
      if (this.state.claimOffline(save.offline.leftAt, Date.now(), this.player.y)) this.saveGame();
    }
    this.state.events.on('changed', () => { if (!this.dirtySince) this.dirtySince = this.time.now; });
    this.state.events.on('teleport', () => {
      this.player.setPosition(SPAWN.x, SPAWN.y);
      (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    });

    this.scene.launch('UI');
  }

  private buildBackground(): void {
    this.add.rectangle(0, 0, WORLD_PX_W, SURFACE_Y * TILE, 0x5aa9e6).setOrigin(0).setDepth(-20);
    for (let i = 0; i < 14; i++) {
      const x = Math.random() * WORLD_PX_W, y = 20 + Math.random() * (SURFACE_Y * TILE - 120), w = 60 + Math.random() * 90;
      this.add.rectangle(x, y, w, 14, 0xffffff, 0.85).setOrigin(0).setDepth(-19);
      this.add.rectangle(x + 14, y - 10, w * 0.5, 12, 0xffffff, 0.85).setOrigin(0).setDepth(-19);
    }
    this.add.tileSprite(0, SURFACE_Y * TILE, WORLD_PX_W, (WORLD_H - SURFACE_Y) * TILE, 'bgwall').setOrigin(0).setDepth(-18);
  }

  private buildTilemap(): void {
    const map = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: WORLD_W, height: WORLD_H });
    const tileset = map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0)!;
    this.layer = map.createBlankLayer('mine', tileset, 0, 0, WORLD_W, WORLD_H)!;
    this.layer.setDepth(0);
    const types = this.world.types;
    for (let y = SURFACE_Y; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        const t = types[y * WORLD_W + x];
        if (t) this.layer.putTileAt(BLOCKS[t].tile, x, y, false);
      }
    }
    this.layer.setCollisionByExclusion([-1], true, true);
  }

  private uiBlocks(p: Phaser.Input.Pointer): boolean {
    const r = uiState.hudButtons;
    const onHudButtons = p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    return uiState.panelOpen || uiState.controlsVisible || onHudButtons || p.y < uiState.topH || p.y > this.scale.height - uiState.botH;
  }

  private setupPointer(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch || !p.leftButtonDown() || this.uiBlocks(p)) return;
      inputState.mouse.down = true;
      inputState.mouse.x = p.x; inputState.mouse.y = p.y;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { inputState.mouse.x = p.x; inputState.mouse.y = p.y; });
    this.input.on('pointerup', () => { inputState.mouse.down = false; });
    this.input.on('gameout', () => { inputState.mouse.down = false; });
  }

  private saveGame(): void {
    const now = Date.now();
    const ok = SaveManager.save({
      v: 2,
      seed: this.state.seed,
      player: { x: Math.round(this.player.x), y: Math.round(this.player.y) },
      coins: this.state.economy.coins,
      inventory: this.state.inventory.serialize(),
      upgrades: this.state.upgrades.serialize(),
      mined: Array.from(this.world.mined),
      pickups: this.drops.serialize(),
      soundOn: this.state.sound.enabled,
      savedAt: now,
      offline: { leftAt: now }, // время выхода: обновляется при каждом сохранении, в т.ч. при закрытии/сворачивании
    }, now);
    this.dirtySince = 0;
    this.lastSaveAt = this.time?.now ?? 0;
    if (!ok && !this.saveFailedNotified) {
      this.saveFailedNotified = true;
      this.state.notify('Не удалось сохранить игру (хранилище недоступно)');
    }
  }

  /** Сообщения о состоянии загрузки показываются игроку после создания UI. */
  private queueLoadNotices(status: string, repaired: string[]): void {
    const n = this.state.startupNotices;
    if (status === 'repaired') n.push(`Сохранение было повреждено и исправлено (${repaired.join(', ')})`);
    else if (status === 'restored_backup') n.push('Сохранение повреждено — загружена резервная копия');
    else if (status === 'corrupt_reset') n.push('Сохранение повреждено — начата новая игра');
    if (status !== 'none' && status !== 'ok') console.warn('[DEEP MINE] save status:', status, repaired);
  }

  private resetInput(): void {
    Object.assign(inputState.kb, { left: false, right: false, up: false, down: false, jump: false, mine: false });
    Object.assign(inputState.mobile, { moveX: 0, aimY: 0, jump: false, mine: false });
    inputState.mouse.down = false;
  }

  private setupSaving(): void {
    const save = () => this.saveGame();
    window.addEventListener('beforeunload', save);
    window.addEventListener('pagehide', save);
    window.addEventListener('blur', () => this.resetInput()); // не «залипают» клавиши/кнопки при потере фокуса
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.resetInput();
        this.hiddenAt = Date.now();
        save();
      } else if (this.hiddenAt !== null) {
        // Игра была свёрнута (в Telegram — закрыта/свёрнута мини-приложение): считаем как офлайн.
        const left = this.hiddenAt;
        this.hiddenAt = null;
        if (this.state.claimOffline(left, Date.now(), this.player.y)) this.saveGame();
      }
    });
  }

  update(time: number, delta: number): void {
    this.keyboard.update();
    this.controller.update(delta);
    this.mining.update(delta);
    this.player.tick(time);
    this.drops.update();
    this.merchant.update(this.player);

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    this.state.setDepth(Math.max(0, Math.floor(body.bottom / TILE) - SURFACE_Y));

    // Автосохранение: по таймеру + быстрое (≤1.5 с) после важных изменений — покупка, продажа, подбор.
    this.saveTimer += delta;
    const urgent = this.dirtySince > 0 && time - this.dirtySince > 1500 && time - this.lastSaveAt > 1500;
    if (this.saveTimer >= AUTOSAVE_MS || urgent) { this.saveTimer = 0; this.saveGame(); }
  }
}
