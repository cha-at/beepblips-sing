import { describe, expect, it } from 'vitest';
import { EditorStore, updateNotes } from '../../src/store/editorStore';
import { makeNote, makeProject } from '../fixtures/projects';

function storeWithNotes(): EditorStore {
  const notes = [
    makeNote({ id: 'a', start: 0, length: 480 }),
    makeNote({ id: 'b', start: 480, length: 480 }),
  ];
  return new EditorStore(makeProject({ notes }));
}

describe('Store 与撤销', () => {
  it('初始状态：无选中、播放头 0、无历史', () => {
    const store = storeWithNotes();
    const state = store.getState();
    expect(state.project.notes).toHaveLength(2);
    expect(state.selection).toEqual([]);
    expect(state.playheadTick).toBe(0);
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
  });

  it('工程变更进入历史，撤销/重做来回', () => {
    const store = storeWithNotes();
    store.dispatch({
      type: 'updateProject',
      label: '移动音符',
      recipe: (project) => updateNotes(project, ['a'], (note) => ({ ...note, midi: 72 })),
    });
    expect(store.getState().project.notes[0]?.midi).toBe(72);
    expect(store.canUndo()).toBe(true);

    store.dispatch({ type: 'undo' });
    expect(store.getState().project.notes[0]?.midi).toBe(60);
    expect(store.canRedo()).toBe(true);

    store.dispatch({ type: 'redo' });
    expect(store.getState().project.notes[0]?.midi).toBe(72);
  });

  it('UI 状态不进历史', () => {
    const store = storeWithNotes();
    store.dispatch({ type: 'setSelection', ids: ['a'] });
    store.dispatch({ type: 'setPlayhead', tick: 960 });
    store.dispatch({ type: 'toggleLoop' });
    store.dispatch({ type: 'setViewport', viewport: { pxPerBeat: 120 } });
    store.dispatch({ type: 'setSnap', snap: 240 });
    expect(store.canUndo()).toBe(false);
    expect(store.getState().selection).toEqual(['a']);
    expect(store.getState().playheadTick).toBe(960);
    expect(store.getState().viewport.pxPerBeat).toBe(120);
    expect(store.getState().snap).toBe(240);
  });

  it('吸附默认 1/4，缩放值被夹在允许范围', () => {
    const store = new EditorStore(makeProject());
    expect(store.getState().snap).toBe(480);
    store.dispatch({ type: 'setViewport', viewport: { pxPerBeat: 10, rowHeight: 100 } });
    expect(store.getState().viewport.pxPerBeat).toBe(20);
    expect(store.getState().viewport.rowHeight).toBe(32);
    store.dispatch({ type: 'setViewport', viewport: { pxPerBeat: 999 } });
    expect(store.getState().viewport.pxPerBeat).toBe(400);
  });

  it('100 步历史上限', () => {
    const store = new EditorStore(makeProject(), { historyLimit: 100 });
    for (let index = 0; index < 120; index += 1) {
      store.dispatch({
        type: 'updateProject',
        label: `edit ${index}`,
        recipe: (project) => ({ ...project, title: `t${index}` }),
      });
    }
    expect(store.getSnapshot().undoDepth).toBe(100);
    for (let index = 0; index < 100; index += 1) store.dispatch({ type: 'undo' });
    expect(store.getSnapshot().undoDepth).toBe(0);
    expect(store.getState().project.title).toBe('t19');
  });

  it('事务合并连续拖动为一步并可取消', () => {
    const store = storeWithNotes();
    store.beginTransaction('拖动音符');
    for (let step = 1; step <= 5; step += 1) {
      store.dispatch({
        type: 'updateProject',
        label: '拖动',
        recipe: (project) => updateNotes(project, ['a'], (note) => ({ ...note, start: step * 60 })),
      });
    }
    expect(store.getSnapshot().undoDepth).toBe(0);
    store.commitTransaction();
    expect(store.getSnapshot().undoDepth).toBe(1);
    store.dispatch({ type: 'undo' });
    expect(store.getState().project.notes[0]?.start).toBe(0);

    store.beginTransaction('取消的拖动');
    store.dispatch({
      type: 'updateProject',
      label: '拖动',
      recipe: (project) => updateNotes(project, ['a'], (note) => ({ ...note, midi: 100 })),
    });
    store.cancelTransaction();
    expect(store.getState().project.notes[0]?.midi).toBe(60);
    expect(store.getState().project.notes[0]?.start).toBe(0);
  });

  it('事务中无变更时提交不产生历史', () => {
    const store = storeWithNotes();
    store.beginTransaction('空拖动');
    store.commitTransaction();
    expect(store.canUndo()).toBe(false);
  });

  it('撤销后保留仍存在的选中项', () => {
    const store = storeWithNotes();
    store.dispatch({ type: 'setSelection', ids: ['a', 'b'] });
    store.dispatch({
      type: 'updateProject',
      label: '删除 b',
      recipe: (project) => ({ ...project, notes: project.notes.filter((note) => note.id !== 'b') }),
    });
    expect(store.getState().selection).toEqual(['a']);
    store.dispatch({ type: 'undo' });
    expect(store.getState().selection).toEqual(['a']);
    expect(store.getState().project.notes).toHaveLength(2);
  });

  it('新编辑清空重做栈', () => {
    const store = storeWithNotes();
    store.dispatch({ type: 'updateProject', label: 'a', recipe: (p) => ({ ...p, title: 'one' }) });
    store.dispatch({ type: 'undo' });
    expect(store.canRedo()).toBe(true);
    store.dispatch({ type: 'updateProject', label: 'b', recipe: (p) => ({ ...p, title: 'two' }) });
    expect(store.canRedo()).toBe(false);
    expect(store.getState().project.title).toBe('two');
  });

  it('订阅者在状态变化时收到通知', () => {
    const store = storeWithNotes();
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });
    store.dispatch({ type: 'setPlayhead', tick: 480 });
    expect(calls).toBe(1);
    unsubscribe();
    store.dispatch({ type: 'setPlayhead', tick: 960 });
    expect(calls).toBe(1);
  });

  it('选择只保留仍存在的音符', () => {
    const store = storeWithNotes();
    store.dispatch({ type: 'toggleSelection', id: 'a' });
    store.dispatch({ type: 'toggleSelection', id: 'b' });
    expect(store.getState().selection).toEqual(['a', 'b']);
    store.dispatch({ type: 'toggleSelection', id: 'a' });
    expect(store.getState().selection).toEqual(['b']);
    store.dispatch({ type: 'selectAll' });
    expect(store.getState().selection).toEqual(['a', 'b']);
    store.dispatch({ type: 'clearSelection' });
    expect(store.getState().selection).toEqual([]);
  });

  it('曲线模式：选择非空时保留（多选只读查看），清空/替换工程时自动关闭，且不进历史', () => {
    const store = storeWithNotes();
    store.dispatch({ type: 'setSelection', ids: ['a'] });
    store.dispatch({ type: 'setCurveMode', enabled: true });
    expect(store.getState().curveMode).toBe(true);
    expect(store.canUndo()).toBe(false);

    // 多选仍保留曲线模式（查看），但不会编辑
    store.dispatch({ type: 'selectAll' });
    expect(store.getState().selection).toEqual(['a', 'b']);
    expect(store.getState().curveMode).toBe(true);

    // 清空选择才关闭
    store.dispatch({ type: 'clearSelection' });
    expect(store.getState().curveMode).toBe(false);

    store.dispatch({ type: 'setSelection', ids: ['a'] });
    store.dispatch({ type: 'setCurveMode', enabled: true });
    store.dispatch({ type: 'replaceProject', project: makeProject(), label: '替换' });
    expect(store.getState().curveMode).toBe(false);
  });
});
