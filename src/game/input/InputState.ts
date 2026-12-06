// Общее состояние ввода: клавиатура, мобильные кнопки и мышь пишут сюда, игра читает отсюда.
export const inputState = {
  kb: { left: false, right: false, up: false, down: false, jump: false, mine: false },
  mobile: { moveX: 0, aimY: 0, jump: false, mine: false },
  mouse: { down: false, x: 0, y: 0 },
};

// Состояние UI, нужное игровой сцене (чтобы клики по интерфейсу не копали блоки).
export const uiState = {
  topH: 0, botH: 0, panelOpen: false, controlsVisible: false,
  /** Прямоугольник кнопок HUD под верхней панелью (ВВЕРХ/ЗВУК/АВТО): клики по ним не должны копать блоки. */
  hudButtons: { x: 0, y: 0, w: 0, h: 0 },
};

export function moveX(): number {
  const k = (inputState.kb.right ? 1 : 0) - (inputState.kb.left ? 1 : 0);
  return k !== 0 ? k : inputState.mobile.moveX;
}
export function aimY(): number {
  const k = (inputState.kb.down ? 1 : 0) - (inputState.kb.up ? 1 : 0);
  return k !== 0 ? k : inputState.mobile.aimY;
}
export const wantsJump = (): boolean => inputState.kb.jump || inputState.mobile.jump;
export const wantsMine = (): boolean => inputState.kb.mine || inputState.mobile.mine;
