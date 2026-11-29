import type { Note } from '../domain/project/types';
import { PPQ } from '../domain/project/types';
import { applyNoteChanges, deleteNotes, insertNote } from '../domain/project/mutations';
import { duplicateNotes, pasteNotes } from '../domain/project/clipboard';
import { clampMove, clampPxPerBeat } from '../domain/roll/geometry';
import type { ShortcutCommand } from '../domain/roll/shortcuts';
import type { EditorStore } from '../store/editorStore';

export interface ClipboardBuffer {
  notes: Note[];
}

export interface KeyboardHooks {
  /** 播放/停止。 */
  onPlay?: () => void;
  onCopy?: (count: number) => void;
  onPaste?: (result: { pasted: number; skipped: number }) => void;
  onEscape?: () => void;
  onLoopToggle?: () => void;
}

/**
 * 执行快捷键命令。
 * 所有编辑都经过 store，因此天然进入撤销历史。
 */
export function executeShortcut(
  store: EditorStore,
  command: ShortcutCommand,
  clipboard: ClipboardBuffer,
  hooks: KeyboardHooks = {},
): void {
  const state = store.getState();
  const project = state.project;
  const selected = project.notes.filter((note) => state.selection.includes(note.id));

  const requireSelection = (): boolean => selected.length > 0;

  switch (command.type) {
    case 'move': {
      if (!requireSelection()) return;
      const ids = new Set(selected.map((note) => note.id));
      const clamped = clampMove(project.notes, ids, command.ticks, command.midi);
      if (clamped.deltaTicks === 0 && clamped.deltaMidi === 0) return;
      store.dispatch({
        type: 'updateProject',
        label: '移动音符',
        recipe: (current) =>
          applyNoteChanges(
            current,
            selected.map((note) => ({
              id: note.id,
              start: Math.max(0, note.start + clamped.deltaTicks),
              midi: Math.max(0, Math.min(127, note.midi + clamped.deltaMidi)),
            })),
          ),
      });
      return;
    }
    case 'resize': {
      if (!requireSelection()) return;
      const changes = selected.map((note) => {
        const nextStart = project.notes.reduce((min, other) => {
          if (other.id === note.id) return min;
          return other.start >= note.start + note.length ? Math.min(min, other.start) : min;
        }, Number.POSITIVE_INFINITY);
        const desired = Math.max(note.start + 1, note.start + note.length + command.ticks);
        const end = Math.min(desired, nextStart === Number.POSITIVE_INFINITY ? desired : nextStart);
        return { id: note.id, length: Math.max(1, end - note.start) };
      });
      const changed = changes.some((change) => {
        const note = project.notes.find((candidate) => candidate.id === change.id);
        return note ? note.length !== change.length : false;
      });
      if (!changed) return;
      store.dispatch({
        type: 'updateProject',
        label: '缩放音符',
        recipe: (current) => applyNoteChanges(current, changes),
      });
      return;
    }
    case 'delete': {
      if (!requireSelection()) return;
      const ids = new Set(selected.map((note) => note.id));
      store.dispatch({
        type: 'updateProject',
        label: '删除音符',
        recipe: (current) => deleteNotes(current, ids),
      });
      store.dispatch({ type: 'setSelection', ids: [] });
      return;
    }
    case 'undo':
      store.dispatch({ type: 'undo' });
      return;
    case 'redo':
      store.dispatch({ type: 'redo' });
      return;
    case 'selectAll':
      store.dispatch({ type: 'selectAll' });
      return;
    case 'escape':
      store.dispatch({ type: 'clearSelection' });
      hooks.onEscape?.();
      return;
    case 'copy': {
      if (!requireSelection()) return;
      clipboard.notes = selected.map((note) => ({ ...note }));
      hooks.onCopy?.(clipboard.notes.length);
      return;
    }
    case 'paste': {
      if (clipboard.notes.length === 0) return;
      const result = pasteNotes(project, clipboard.notes, state.playheadTick);
      hooks.onPaste?.({ pasted: result.pasted.length, skipped: result.skipped });
      if (result.pasted.length === 0) return;
      store.dispatch({
        type: 'replaceProject',
        project: result.project,
        label: '粘贴音符',
      });
      store.dispatch({ type: 'setSelection', ids: result.pasted.map((note) => note.id) });
      return;
    }
    case 'duplicate': {
      if (!requireSelection()) return;
      const result = duplicateNotes(project, selected);
      hooks.onPaste?.({ pasted: result.pasted.length, skipped: result.skipped });
      if (result.pasted.length === 0) return;
      store.dispatch({
        type: 'replaceProject',
        project: result.project,
        label: '复制副本',
      });
      store.dispatch({ type: 'setSelection', ids: result.pasted.map((note) => note.id) });
      return;
    }
    case 'zoom': {
      const next = clampPxPerBeat(state.viewport.pxPerBeat * (command.direction > 0 ? 1.25 : 0.8));
      if (next === state.viewport.pxPerBeat) return;
      store.dispatch({ type: 'setViewport', viewport: { pxPerBeat: next } });
      return;
    }
    case 'play':
      hooks.onPlay?.();
      return;
    case 'home':
      store.dispatch({ type: 'setPlayhead', tick: 0 });
      return;
    case 'loop':
      hooks.onLoopToggle?.();
      return;
    case 'newNote': {
      // 优先放在播放头；该位置被占用时接在最后一个音符之后（连续按 N 可以依次建音符）。
      const length = Math.max(1, Math.round(state.snap));
      const occupied = project.notes.some(
        (note) =>
          state.playheadTick < note.start + note.length && state.playheadTick + length > note.start,
      );
      const start = occupied
        ? project.notes.reduce((max, note) => Math.max(max, note.start + note.length), 0)
        : state.playheadTick;
      const id = `n-${Date.now().toString(36)}`;
      const note: Note = { id, start, length, midi: 60, lyric: 'a', velocity: 1 };
      let inserted = false;
      store.dispatch({
        type: 'updateProject',
        label: '添加音符',
        recipe: (current) => {
          const next = insertNote(current, note);
          inserted = next !== null;
          return next ?? current;
        },
      });
      if (inserted) store.dispatch({ type: 'setSelection', ids: [id] });
      return;
    }
    default:
      return;
  }
}

/** 默认吸附（1/4 音符）。 */
export const DEFAULT_SNAP = PPQ;
