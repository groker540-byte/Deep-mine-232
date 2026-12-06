// Минимальные типы Node для тестов (чтобы не требовать @types/node только ради assert/process).
declare module 'node:assert/strict' {
  const assert: ((v: unknown, msg?: string) => void) & {
    equal(a: unknown, b: unknown, msg?: string): void;
    deepEqual(a: unknown, b: unknown, msg?: string): void;
    ok(v: unknown, msg?: string): void;
  };
  export default assert;
}
declare const process: { exit(code?: number): never };
