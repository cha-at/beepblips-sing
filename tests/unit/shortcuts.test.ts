import { describe, expect, it } from 'vitest';
import { isEditableTarget, resolveShortcut } from '../../src/domain/roll/shortcuts';

const body = { tagName: 'DIV' };
const key = (value: string, extra: Partial<Parameters<typeof resolveShortcut>[0]> = {}) =>
  resolveShortcut({ key: value, target: body, ...extra });

describe('全局快捷键映射', () => {
  it('方向键移动、Shift+左右改长度', () => {
    expect(key('ArrowLeft')).toEqual({ type: 'move', ticks: -480, midi: 0 });
    expect(key('ArrowRight', { shiftKey: true })).toEqual({ type: 'resize', ticks: 480 });
    expect(key('ArrowUp')).toEqual({ type: 'move', ticks: 0, midi: 1 });
    expect(key('ArrowDown')).toEqual({ type: 'move', ticks: 0, midi: -1 });
    expect(key('ArrowUp', { shiftKey: true })).toBeNull();
  });

  it('Delete/Backspace、Esc、Home、空格、缩放、L', () => {
    expect(key('Delete')).toEqual({ type: 'delete' });
    expect(key('Backspace')).toEqual({ type: 'delete' });
    expect(key('Escape')).toEqual({ type: 'escape' });
    expect(key('Home')).toEqual({ type: 'home' });
    expect(key(' ')).toEqual({ type: 'play' });
    expect(key('+')).toEqual({ type: 'zoom', direction: 1 });
    expect(key('-')).toEqual({ type: 'zoom', direction: -1 });
    expect(key('l')).toEqual({ type: 'loop' });
    expect(key('n')).toEqual({ type: 'newNote' });
  });

  it('Ctrl/Cmd 组合：撤销/重做/全选/复制/粘贴/复制副本', () => {
    expect(key('z', { ctrlKey: true })).toEqual({ type: 'undo' });
    expect(key('z', { metaKey: true })).toEqual({ type: 'undo' });
    expect(key('z', { ctrlKey: true, shiftKey: true })).toEqual({ type: 'redo' });
    expect(key('y', { ctrlKey: true })).toEqual({ type: 'redo' });
    expect(key('a', { ctrlKey: true })).toEqual({ type: 'selectAll' });
    expect(key('c', { ctrlKey: true })).toEqual({ type: 'copy' });
    expect(key('v', { ctrlKey: true })).toEqual({ type: 'paste' });
    expect(key('d', { ctrlKey: true })).toEqual({ type: 'duplicate' });
    expect(key('s', { ctrlKey: true })).toBeNull();
  });

  it('输入框内与 IME 组合中不劫持', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
      expect(resolveShortcut({ key: ' ', target: { tagName } })).toBeNull();
      expect(resolveShortcut({ key: 'Delete', target: { tagName } })).toBeNull();
      expect(resolveShortcut({ key: 'a', ctrlKey: true, target: { tagName } })).toBeNull();
    }
    expect(
      resolveShortcut({ key: ' ', target: { tagName: 'DIV', isContentEditable: true } }),
    ).toBeNull();
    expect(resolveShortcut({ key: ' ', target: body, isComposing: true })).toBeNull();
    expect(isEditableTarget({ tagName: 'div' })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});
