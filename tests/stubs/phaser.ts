// Заглушка Phaser только для headless-тестов логики (в самой игре используется настоящий Phaser).
namespace Phaser {
  export namespace Events {
    export class EventEmitter {
      private h = new Map<string, ((...a: unknown[]) => void)[]>();
      on(e: string, f: (...a: unknown[]) => void): this { (this.h.get(e) ?? this.h.set(e, []).get(e)!).push(f); return this; }
      emit(e: string, ...a: unknown[]): boolean { (this.h.get(e) ?? []).forEach((f) => f(...a)); return true; }
    }
  }
}
export default Phaser;
