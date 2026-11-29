import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EditorStore } from '../../src/store/editorStore';
import { useEditorSelector, useEditorState, useStoreSnapshot } from '../../src/store/hooks';
import { makeProject, sequenceNotes } from '../fixtures/projects';

function makeStore(): EditorStore {
  return new EditorStore(makeProject({ notes: sequenceNotes([{ id: 'a' }, { id: 'b' }]) }));
}

describe('store hooks（useSyncExternalStore）', () => {
  it('useEditorState 在 dispatch 后更新', () => {
    const store = makeStore();
    const { result } = renderHook(() => useEditorState(store));
    expect(result.current.playheadTick).toBe(0);

    act(() => {
      store.dispatch({ type: 'setPlayhead', tick: 960 });
    });
    expect(result.current.playheadTick).toBe(960);
  });

  it('useEditorSelector 只返回切片并保持稳定引用', () => {
    const store = makeStore();
    const { result } = renderHook(() => useEditorSelector(store, (state) => state.selection));
    const initial = result.current;
    expect(initial).toEqual([]);

    act(() => {
      store.dispatch({ type: 'setPlayhead', tick: 480 });
    });
    expect(result.current).toBe(initial);

    act(() => {
      store.dispatch({ type: 'setSelection', ids: ['a'] });
    });
    expect(result.current).toEqual(['a']);
  });

  it('useStoreSnapshot 暴露撤销/重做能力', () => {
    const store = makeStore();
    const { result } = renderHook(() => useStoreSnapshot(store));
    expect(result.current.canUndo).toBe(false);

    act(() => {
      store.dispatch({
        type: 'updateProject',
        label: '改标题',
        recipe: (p) => ({ ...p, title: '新标题' }),
      });
    });
    expect(result.current.canUndo).toBe(true);
    expect(result.current.undoDepth).toBe(1);
  });
});
