import type { Note, Project } from '../domain/project/types';
import type { AppWarning } from '../domain/warnings';
import {
  DEFAULT_PX_PER_BEAT,
  DEFAULT_ROW_HEIGHT,
  DEFAULT_SNAP_TICKS,
  clampPxPerBeat,
  clampRowHeight,
} from '../domain/roll/geometry';
import { History, type HistoryEntry } from './history';

export type SaveState = 'saved' | 'saving' | 'error' | 'unsaved';
export type AudioState = 'idle' | 'rendering' | 'ready' | 'stale' | 'playing' | 'error';

export interface Viewport {
  scrollTick: number;
  topMidi: number;
  pxPerBeat: number;
  rowHeight: number;
}

export interface LoopRange {
  startTick: number;
  endTick: number;
}

export interface EditorState {
  project: Project;
  /** 选中音符 id（不进入撤销历史）。 */
  selection: string[];
  playheadTick: number;
  loop: LoopRange | null;
  loopEnabled: boolean;
  followPlayhead: boolean;
  viewport: Viewport;
  /** 吸附步长（tick）；仅界面状态，不写入工程。 */
  snap: number;
  /** 音高曲线编辑模式；仅界面状态，不写入工程。 */
  curveMode: boolean;
  /** 已解析的音色名称；null 表示缺失（用 reso 占位）。 */
  voiceName: string | null;
  missingVoice: string | null;
  warnings: AppWarning[];
  saveState: SaveState;
  saveError: string | null;
  audioState: AudioState;
  audioError: string | null;
  bufferStale: boolean;
}

export type ProjectRecipe = (project: Project) => Project;

export type EditorAction =
  | { type: 'replaceProject'; project: Project; label: string }
  | { type: 'updateProject'; label: string; recipe: ProjectRecipe }
  | { type: 'setSelection'; ids: string[] }
  | { type: 'toggleSelection'; id: string }
  | { type: 'selectAll' }
  | { type: 'clearSelection' }
  | { type: 'setPlayhead'; tick: number }
  | { type: 'setLoop'; loop: LoopRange | null; enabled?: boolean }
  | { type: 'toggleLoop' }
  | { type: 'setFollowPlayhead'; enabled: boolean }
  | { type: 'setViewport'; viewport: Partial<Viewport> }
  | { type: 'setSnap'; snap: number }
  | { type: 'setCurveMode'; enabled: boolean }
  | { type: 'setVoice'; voiceName: string | null; missingVoice: string | null }
  | { type: 'setWarnings'; warnings: AppWarning[] }
  | { type: 'setSaveState'; saveState: SaveState; saveError?: string | null }
  | { type: 'setAudioState'; audioState: AudioState; audioError?: string | null }
  | { type: 'markBufferStale'; stale: boolean }
  | { type: 'undo' }
  | { type: 'redo' };

export interface Transaction {
  label: string;
  before: Project;
}

export interface StoreSnapshot {
  state: EditorState;
  canUndo: boolean;
  canRedo: boolean;
  undoDepth: number;
  redoDepth: number;
}

const DEFAULT_VIEWPORT: Viewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: DEFAULT_PX_PER_BEAT,
  rowHeight: DEFAULT_ROW_HEIGHT,
};

function now(): number {
  return Date.now();
}

/**
 * 外部 store：`useSyncExternalStore` 订阅，项目变更走历史，
 * UI 变更不进历史。拖拽等连续操作通过事务合并为一步撤销。
 */
export class EditorStore {
  private state: EditorState;
  private readonly listeners = new Set<() => void>();
  private readonly history = new History();
  private transaction: Transaction | null = null;
  private snapshot: StoreSnapshot;

  constructor(project: Project, options: { historyLimit?: number } = {}) {
    this.state = {
      project,
      selection: [],
      playheadTick: 0,
      loop: null,
      loopEnabled: false,
      followPlayhead: true,
      viewport: { ...DEFAULT_VIEWPORT },
      snap: DEFAULT_SNAP_TICKS,
      curveMode: false,
      voiceName: null,
      missingVoice: null,
      warnings: [],
      saveState: 'saved',
      saveError: null,
      audioState: 'idle',
      audioError: null,
      bufferStale: false,
    };
    this.history = new History(options.historyLimit ?? 100);
    this.snapshot = this.buildSnapshot();
  }

  getState = (): EditorState => this.state;

  getSnapshot = (): StoreSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  dispatch(action: EditorAction): void {
    switch (action.type) {
      case 'replaceProject':
        if (this.state.curveMode) this.patch({ curveMode: false });
        this.commitProject(action.project, action.label);
        return;
      case 'updateProject': {
        const next = action.recipe(this.state.project);
        if (next === this.state.project) return;
        this.commitProject(next, action.label);
        return;
      }
      case 'undo': {
        const previous = this.history.undo(this.currentEntry('撤销'));
        if (!previous) return;
        this.applyHistoryEntry(previous);
        return;
      }
      case 'redo': {
        const next = this.history.redo(this.currentEntry('重做'));
        if (!next) return;
        this.applyHistoryEntry(next);
        return;
      }
      case 'setSelection':
        this.setSelection(action.ids);
        return;
      case 'toggleSelection':
        this.setSelection(
          this.state.selection.includes(action.id)
            ? this.state.selection.filter((id) => id !== action.id)
            : [...this.state.selection, action.id],
        );
        return;
      case 'selectAll':
        this.setSelection(this.state.project.notes.map((note) => note.id));
        return;
      case 'clearSelection':
        this.setSelection([]);
        return;
      case 'setPlayhead':
        this.patch({ playheadTick: Math.max(0, Math.round(action.tick)) });
        return;
      case 'setLoop':
        this.patch({
          loop: action.loop,
          loopEnabled: action.enabled ?? this.state.loopEnabled,
        });
        return;
      case 'toggleLoop':
        this.patch({ loopEnabled: !this.state.loopEnabled });
        return;
      case 'setFollowPlayhead':
        this.patch({ followPlayhead: action.enabled });
        return;
      case 'setViewport':
        this.patch({
          viewport: {
            ...this.state.viewport,
            ...action.viewport,
            ...(action.viewport.pxPerBeat === undefined
              ? {}
              : { pxPerBeat: clampPxPerBeat(action.viewport.pxPerBeat) }),
            ...(action.viewport.rowHeight === undefined
              ? {}
              : { rowHeight: clampRowHeight(action.viewport.rowHeight) }),
          },
        });
        return;
      case 'setSnap':
        this.patch({ snap: Math.max(1, Math.round(action.snap)) });
        return;
      case 'setCurveMode':
        this.patch({ curveMode: action.enabled });
        return;
      case 'setVoice':
        this.patch({ voiceName: action.voiceName, missingVoice: action.missingVoice });
        return;
      case 'setWarnings':
        this.patch({ warnings: action.warnings });
        return;
      case 'setSaveState':
        this.patch({ saveState: action.saveState, saveError: action.saveError ?? null });
        return;
      case 'setAudioState':
        this.patch({ audioState: action.audioState, audioError: action.audioError ?? null });
        return;
      case 'markBufferStale':
        this.patch({ bufferStale: action.stale });
        return;
      default: {
        const exhaustive: never = action;
        throw new Error(`未知 action: ${JSON.stringify(exhaustive)}`);
      }
    }
  }

  /** 开始一个事务：期间的工程变更不进入历史。 */
  beginTransaction(label: string): void {
    if (this.transaction) return;
    this.transaction = { label, before: this.state.project };
  }

  /** 提交事务：与开始前不同则作为一步撤销。 */
  commitTransaction(): void {
    const transaction = this.transaction;
    if (!transaction) return;
    this.transaction = null;
    if (transaction.before === this.state.project) return;
    this.history.push({ project: transaction.before, label: transaction.label, timestamp: now() });
    this.bump();
  }

  /** 取消事务：恢复开始前的工程，不写入历史。 */
  cancelTransaction(): void {
    const transaction = this.transaction;
    if (!transaction) return;
    this.transaction = null;
    if (transaction.before !== this.state.project) {
      this.patch({ project: transaction.before });
      this.pruneSelection();
    }
  }

  get inTransaction(): boolean {
    return this.transaction !== null;
  }

  canUndo(): boolean {
    return this.history.canUndo();
  }

  canRedo(): boolean {
    return this.history.canRedo();
  }

  /** 事务外才写历史；事务内只更新当前工程。 */
  private commitProject(project: Project, label: string): void {
    const before = this.state.project;
    if (project === before) return;
    if (!this.transaction) {
      this.history.push({ project: before, label, timestamp: now() });
    }
    this.patch({ project });
    this.pruneSelection();
  }

  private applyHistoryEntry(entry: HistoryEntry): void {
    this.patch({ project: entry.project });
    this.pruneSelection();
  }

  private currentEntry(label: string): HistoryEntry {
    return { project: this.state.project, label, timestamp: now() };
  }

  private setSelection(ids: string[]): void {
    const existing = new Set(this.state.project.notes.map((note) => note.id));
    const filtered = ids.filter((id) => existing.has(id));
    if (
      filtered.length === this.state.selection.length &&
      filtered.every((id, index) => id === this.state.selection[index])
    ) {
      return;
    }
    this.patch({
      selection: filtered,
      // 多选时保留曲线模式（只读查看），清空选择才关闭。
      curveMode: filtered.length > 0 ? this.state.curveMode : false,
    });
  }

  /** 撤销/删除后保留仍然存在的选中项。 */
  private pruneSelection(): void {
    if (this.state.selection.length === 0) {
      if (this.state.curveMode) this.patch({ curveMode: false });
      return;
    }
    const existing = new Set(this.state.project.notes.map((note) => note.id));
    const filtered = this.state.selection.filter((id) => existing.has(id));
    if (
      filtered.length !== this.state.selection.length ||
      (filtered.length === 0 && this.state.curveMode)
    ) {
      this.patch({
        selection: filtered,
        curveMode: filtered.length > 0 ? this.state.curveMode : false,
      });
    }
  }

  private patch(partial: Partial<EditorState>): void {
    this.state = { ...this.state, ...partial };
    this.bump();
  }

  private buildSnapshot(): StoreSnapshot {
    return {
      state: this.state,
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      undoDepth: this.history.undoDepth,
      redoDepth: this.history.redoDepth,
    };
  }

  private bump(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) listener();
  }
}

/** 便捷 helper：把选中音符集合应用到工程。 */
export function updateNotes(
  project: Project,
  ids: readonly string[],
  recipe: (note: Note) => Note,
): Project {
  const target = new Set(ids);
  let changed = false;
  const notes = project.notes.map((note) => {
    if (!target.has(note.id)) return note;
    const next = recipe(note);
    if (next === note) return note;
    changed = true;
    return next;
  });
  if (!changed) return project;
  return { ...project, notes };
}
