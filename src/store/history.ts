import type { Project } from '../domain/project/types';

export interface HistoryEntry {
  project: Project;
  label: string;
  timestamp: number;
}

export const HISTORY_LIMIT = 100;

/**
 * 撤销/重做栈。
 * 只保存工程快照；UI 状态（选择/播放头/视口）不进入历史。
 */
export class History {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private readonly limit: number;

  constructor(limit: number = HISTORY_LIMIT) {
    this.limit = limit;
  }

  get undoDepth(): number {
    return this.undoStack.length;
  }

  get redoDepth(): number {
    return this.redoStack.length;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** 记录一次新的编辑：清空重做栈。 */
  push(entry: HistoryEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > this.limit) {
      this.undoStack.splice(0, this.undoStack.length - this.limit);
    }
    this.redoStack = [];
  }

  /** 撤销：返回上一个快照，并把当前快照压入重做栈。 */
  undo(current: HistoryEntry): HistoryEntry | null {
    const previous = this.undoStack.pop();
    if (!previous) return null;
    this.redoStack.push(current);
    if (this.redoStack.length > this.limit) {
      this.redoStack.splice(0, this.redoStack.length - this.limit);
    }
    return previous;
  }

  /** 重做：返回下一个快照，并把当前快照压回撤销栈。 */
  redo(current: HistoryEntry): HistoryEntry | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(current);
    return next;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
