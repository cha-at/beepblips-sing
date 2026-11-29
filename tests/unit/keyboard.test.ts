import { describe, expect, it, vi } from 'vitest';
import { executeShortcut, type ClipboardBuffer } from '../../src/app/keyboard';
import { EditorStore } from '../../src/store/editorStore';
import { makeNote, makeProject } from '../fixtures/projects';

function setup(
  notes = [
    makeNote({ id: 'a', start: 0, length: 480, midi: 60 }),
    makeNote({ id: 'b', start: 960, length: 480, midi: 62 }),
  ],
) {
  const store = new EditorStore(makeProject({ notes }));
  const clipboard: ClipboardBuffer = { notes: [] };
  return { store, clipboard };
}

describe('快捷键执行', () => {
  it('方向键移动选中音符，并作为一步撤销', () => {
    const { store, clipboard } = setup();
    store.dispatch({ type: 'setSelection', ids: ['a'] });

    executeShortcut(store, { type: 'move', ticks: 480, midi: 0 }, clipboard);
    expect(store.getState().project.notes[0]?.start).toBe(480);
    expect(store.getSnapshot().undoDepth).toBe(1);

    store.dispatch({ type: 'undo' });
    expect(store.getState().project.notes[0]?.start).toBe(0);
  });

  it('移动会被邻居与音域钳制', () => {
    const { store, clipboard } = setup();
    store.dispatch({ type: 'setSelection', ids: ['a'] });
    executeShortcut(store, { type: 'move', ticks: 1920, midi: 0 }, clipboard);
    // b 在 960，a 长度 480 → 最多移动到 480
    expect(store.getState().project.notes[0]?.start).toBe(480);

    executeShortcut(store, { type: 'move', ticks: 0, midi: 100 }, clipboard);
    expect(store.getState().project.notes[0]?.midi).toBe(127);
  });

  it('Shift+左右缩放长度，不越过邻居且最短 1 tick', () => {
    const { store, clipboard } = setup();
    store.dispatch({ type: 'setSelection', ids: ['a'] });
    executeShortcut(store, { type: 'resize', ticks: 1920 }, clipboard);
    // b 从 960 开始 → a 最长到 960（长度 960）
    expect(store.getState().project.notes[0]?.length).toBe(960);

    executeShortcut(store, { type: 'resize', ticks: -5000 }, clipboard);
    expect(store.getState().project.notes[0]?.length).toBe(1);
  });

  it('新建音符的默认长度跟随吸附值', () => {
    const { store, clipboard } = setup([]);
    store.dispatch({ type: 'setSnap', snap: 240 });
    executeShortcut(store, { type: 'newNote' }, clipboard);
    expect(store.getState().project.notes[0]?.length).toBe(240);
    expect(store.getState().selection).toEqual([store.getState().project.notes[0]?.id]);
  });

  it('删除清空选择', () => {
    const { store, clipboard } = setup();
    store.dispatch({ type: 'setSelection', ids: ['a'] });
    executeShortcut(store, { type: 'delete' }, clipboard);
    expect(store.getState().project.notes.map((note) => note.id)).toEqual(['b']);
    expect(store.getState().selection).toEqual([]);
  });

  it('全选/撤销/重做/Esc', () => {
    const { store, clipboard } = setup();
    const onEscape = vi.fn();

    executeShortcut(store, { type: 'selectAll' }, clipboard);
    expect(store.getState().selection).toEqual(['a', 'b']);

    executeShortcut(store, { type: 'delete' }, clipboard);
    executeShortcut(store, { type: 'undo' }, clipboard);
    expect(store.getState().project.notes).toHaveLength(2);
    executeShortcut(store, { type: 'redo' }, clipboard);
    expect(store.getState().project.notes).toHaveLength(0);

    executeShortcut(store, { type: 'escape' }, clipboard, { onEscape });
    expect(onEscape).toHaveBeenCalled();
    expect(store.getState().selection).toEqual([]);
  });

  it('复制与粘贴到播放头，重叠的音符被跳过并计数', () => {
    const { store, clipboard } = setup();
    const onPaste = vi.fn();
    store.dispatch({ type: 'setSelection', ids: ['a'] });
    executeShortcut(store, { type: 'copy' }, clipboard);
    expect(clipboard.notes).toHaveLength(1);

    store.dispatch({ type: 'setPlayhead', tick: 480 });
    executeShortcut(store, { type: 'paste' }, clipboard, { onPaste });
    expect(onPaste).toHaveBeenCalledWith({ pasted: 1, skipped: 0 });
    expect(store.getState().project.notes).toHaveLength(3);

    // 再粘到同一位置 → 全部冲突
    executeShortcut(store, { type: 'paste' }, clipboard, { onPaste });
    expect(onPaste).toHaveBeenLastCalledWith({ pasted: 0, skipped: 1 });
  });

  it('复制副本紧跟选区末尾', () => {
    const { store, clipboard } = setup();
    store.dispatch({ type: 'setSelection', ids: ['b'] });
    executeShortcut(store, { type: 'duplicate' }, clipboard);
    const starts = store
      .getState()
      .project.notes.map((note) => note.start)
      .sort((x, y) => x - y);
    expect(starts).toEqual([0, 960, 1440]);
  });

  it('缩放视口与回到开头', () => {
    const { store, clipboard } = setup();
    const before = store.getState().viewport.pxPerBeat;
    executeShortcut(store, { type: 'zoom', direction: 1 }, clipboard);
    expect(store.getState().viewport.pxPerBeat).toBeGreaterThan(before);

    store.dispatch({ type: 'setPlayhead', tick: 960 });
    executeShortcut(store, { type: 'home' }, clipboard);
    expect(store.getState().playheadTick).toBe(0);
  });

  it('没有选择时移动/缩放/删除都不产生编辑', () => {
    const { store, clipboard } = setup();
    executeShortcut(store, { type: 'move', ticks: 480, midi: 0 }, clipboard);
    executeShortcut(store, { type: 'resize', ticks: 480 }, clipboard);
    executeShortcut(store, { type: 'delete' }, clipboard);
    expect(store.canUndo()).toBe(false);
  });

  it('N 在播放头添加音符并选中（键盘建音符入口）', () => {
    const { store, clipboard } = setup();
    store.dispatch({ type: 'setPlayhead', tick: 1440 });
    executeShortcut(store, { type: 'newNote' }, clipboard);
    const notes = store.getState().project.notes;
    expect(notes).toHaveLength(3);
    const created = notes.find((note) => note.start === 1440);
    expect(created).toMatchObject({ midi: 60, lyric: 'a', length: 480 });
    expect(store.getState().selection).toEqual([created?.id]);
  });

  it('播放头被占用时 N 接在末尾，可连续建音符', () => {
    const store = new EditorStore(makeProject());
    const clipboard: ClipboardBuffer = { notes: [] };
    for (let index = 0; index < 4; index += 1) {
      executeShortcut(store, { type: 'newNote' }, clipboard);
    }
    const notes = store.getState().project.notes;
    expect(notes.map((note) => note.start)).toEqual([0, 480, 960, 1440]);
    expect(store.getState().selection).toEqual([notes[3]?.id]);
  });

  it('空剪贴板粘贴无副作用', () => {
    const { store, clipboard } = setup();
    executeShortcut(store, { type: 'paste' }, clipboard);
    expect(store.getState().project.notes).toHaveLength(2);
    expect(store.canUndo()).toBe(false);
  });
});
