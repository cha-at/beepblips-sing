import { useRef, useSyncExternalStore } from 'react';
import type { EditorState, EditorStore, StoreSnapshot } from './editorStore';

/** 订阅整个编辑器状态。 */
export function useEditorState(store: EditorStore): EditorState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

/** 订阅撤销/重做能力等派生快照。 */
export function useStoreSnapshot(store: EditorStore): StoreSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/** 按选择器订阅状态切片；状态未变时保持引用稳定，避免整树重渲染。 */
export function useEditorSelector<T>(store: EditorStore, selector: (state: EditorState) => T): T {
  const cache = useRef<{ state: EditorState; value: T } | null>(null);
  const getSnapshot = (): T => {
    const state = store.getState();
    if (!cache.current || cache.current.state !== state) {
      cache.current = { state, value: selector(state) };
    }
    return cache.current.value;
  };
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
