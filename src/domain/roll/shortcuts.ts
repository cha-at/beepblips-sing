/** 全局快捷键映射。纯函数，便于测试与复用。 */

export type ShortcutCommand =
  | { type: 'move'; ticks: number; midi: number }
  | { type: 'resize'; ticks: number }
  | { type: 'delete' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'selectAll' }
  | { type: 'escape' }
  | { type: 'zoom'; direction: 1 | -1 }
  | { type: 'copy' }
  | { type: 'paste' }
  | { type: 'duplicate' }
  | { type: 'play' }
  | { type: 'home' }
  | { type: 'loop' }
  | { type: 'newNote' };

export interface ShortcutKeyEvent {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  /** 事件目标（用于排除输入框）。 */
  target?: { tagName?: string; isContentEditable?: boolean } | null;
  /** IME 组合中不得触发全局快捷键。 */
  isComposing?: boolean;
}

export interface ShortcutOptions {
  /** 移动/缩放的吸附步长（tick）。 */
  snap?: number;
}

/** 目标是否是文本输入控件（含 contenteditable）。 */
export function isEditableTarget(target: ShortcutKeyEvent['target']): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable === true;
}

/**
 * 把键盘事件解析成命令；返回 null 表示不处理（例如焦点在输入框、IME 组合中、或无映射）。
 * 注意：输入框内的快捷键一律不劫持。
 */
export function resolveShortcut(
  event: ShortcutKeyEvent,
  options: ShortcutOptions = {},
): ShortcutCommand | null {
  if (event.isComposing) return null;
  if (isEditableTarget(event.target)) return null;

  const snap = options.snap ?? 480;
  const mod = Boolean(event.ctrlKey || event.metaKey);
  const key = event.key;

  if (mod) {
    const lower = key.toLowerCase();
    if (lower === 'z') return event.shiftKey ? { type: 'redo' } : { type: 'undo' };
    if (lower === 'y') return { type: 'redo' };
    if (lower === 'a') return { type: 'selectAll' };
    if (lower === 'c') return { type: 'copy' };
    if (lower === 'v') return { type: 'paste' };
    if (lower === 'd') return { type: 'duplicate' };
    return null;
  }

  switch (key) {
    case 'ArrowLeft':
      return event.shiftKey
        ? { type: 'resize', ticks: -snap }
        : { type: 'move', ticks: -snap, midi: 0 };
    case 'ArrowRight':
      return event.shiftKey
        ? { type: 'resize', ticks: snap }
        : { type: 'move', ticks: snap, midi: 0 };
    case 'ArrowUp':
      return event.shiftKey ? null : { type: 'move', ticks: 0, midi: 1 };
    case 'ArrowDown':
      return event.shiftKey ? null : { type: 'move', ticks: 0, midi: -1 };
    case 'Delete':
    case 'Backspace':
      return { type: 'delete' };
    case 'Escape':
      return { type: 'escape' };
    case 'Home':
      return { type: 'home' };
    case ' ':
    case 'Spacebar':
      return { type: 'play' };
    case '+':
    case '=':
      return { type: 'zoom', direction: 1 };
    case '-':
    case '_':
      return { type: 'zoom', direction: -1 };
    case 'l':
    case 'L':
      return { type: 'loop' };
    case 'n':
    case 'N':
      return { type: 'newNote' };
    default:
      return null;
  }
}
