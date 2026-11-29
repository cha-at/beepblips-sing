import { AutosaveController } from '../persistence/autosave';
import { describeStorageError, ProjectPersistence } from '../persistence/db';
import type { Project } from '../domain/project/types';
import { createDefaultProject } from '../domain/project/defaults';
import type { ImportUstResult } from '../domain/ust/importUst';
import { LyricCache } from '../domain/lyrics/cache';
import { EditorStore } from '../store/editorStore';
import { deriveWarnings } from '../store/warnings';

export interface AppSessionOptions {
  project?: Project;
  /** 传入 null 关闭本地持久化（测试/隐私模式）。默认创建 IndexedDB 封装。 */
  persistence?: ProjectPersistence | null;
  now?: () => Date;
}

export interface SessionSnapshot {
  saveState: 'saved' | 'saving' | 'error' | 'unsaved';
  saveError: string | null;
  storageAvailable: boolean;
  restored: boolean;
}

/**
 * 应用会话：把 store、警告派生、自动保存与工程生命周期串起来。
 * UI 只依赖 store 与这里暴露的命令方法。
 */
export class AppSession {
  readonly store: EditorStore;
  private readonly lyricCache = new LyricCache();
  private readonly persistence: ProjectPersistence | null;
  private autosave: AutosaveController | null = null;
  private lastProject: Project;
  private disposeStoreListener: (() => void) | null = null;
  private storageError: string | null = null;
  private pendingImport: ImportUstResult | null = null;
  private lastImportResult: ImportUstResult | null = null;

  constructor(options: AppSessionOptions = {}) {
    const project = options.project ?? createDefaultProject();
    this.store = new EditorStore(project);
    this.lastProject = project;
    this.persistence =
      options.persistence === undefined
        ? typeof indexedDB === 'undefined'
          ? null
          : new ProjectPersistence()
        : options.persistence;
    if (this.persistence) {
      this.autosave = new AutosaveController({
        persistence: this.persistence,
        onStateChange: (saveState, saveError) => {
          this.store.dispatch({ type: 'setSaveState', saveState, saveError });
        },
      });
    }
    this.disposeStoreListener = this.store.subscribe(() => this.onStoreChange());
    this.refreshWarnings();
  }

  /** 启动时恢复自动保存；损坏时返回问题列表供 UI 提示。 */
  async restore(): Promise<{
    status: 'restored' | 'empty' | 'corrupt' | 'unavailable';
    issues?: { path: string; message: string }[];
  }> {
    if (!this.persistence) return { status: 'unavailable' };
    try {
      const loaded = await this.persistence.load('autosave');
      if (loaded.status === 'ok') {
        this.replaceProject(loaded.record.project, '恢复自动保存');
        this.store.dispatch({ type: 'setSaveState', saveState: 'saved' });
        return { status: 'restored' };
      }
      if (loaded.status === 'corrupt') {
        this.store.dispatch({
          type: 'setSaveState',
          saveState: 'error',
          saveError: '自动保存已损坏',
        });
        return {
          status: 'corrupt',
          issues: loaded.issues.map((issue) => ({ path: issue.path, message: issue.message })),
        };
      }
      return { status: 'empty' };
    } catch (error) {
      this.storageError = describeStorageError(error);
      this.store.dispatch({
        type: 'setSaveState',
        saveState: 'error',
        saveError: this.storageError,
      });
      return { status: 'unavailable' };
    }
  }

  get storageAvailable(): boolean {
    return this.persistence !== null && this.storageError === null;
  }

  /** 导入前备份当前工程，然后替换；返回是否成功备份。 */
  async applyImport(result: ImportUstResult): Promise<{ backupOk: boolean }> {
    let backupOk = true;
    if (this.autosave) {
      backupOk = await this.autosave.backup(this.store.getState().project);
    }
    this.pendingImport = result;
    this.lastImportResult = result;
    this.replaceProject(result.project, '导入 UST');
    const firstNote = result.project.notes[0];
    this.store.dispatch({ type: 'setSelection', ids: firstNote ? [firstNote.id] : [] });
    this.store.dispatch({ type: 'setPlayhead', tick: 0 });
    this.pendingImport = null;
    return { backupOk };
  }

  /** 把当前工程写入备份槽（新建/打开/导入前调用）。 */
  async backupCurrent(): Promise<boolean> {
    if (!this.autosave) return true;
    return this.autosave.backup(this.store.getState().project);
  }

  /** 恢复上一个工程（备份槽）。 */
  async restoreBackup(): Promise<boolean> {
    if (!this.persistence) return false;
    const loaded = await this.persistence.load('backup');
    if (loaded.status !== 'ok') return false;
    this.replaceProject(loaded.record.project, '恢复上一个工程');
    return true;
  }

  async hasBackup(): Promise<boolean> {
    if (!this.persistence) return false;
    return this.persistence.has('backup');
  }

  /** 立即写入自动保存（pagehide/visibilitychange 或测试）。 */
  async flush(): Promise<boolean> {
    return this.autosave ? this.autosave.flush() : true;
  }

  dispose(): void {
    this.disposeStoreListener?.();
    this.disposeStoreListener = null;
    this.autosave?.dispose();
    this.autosave = null;
    void this.persistence?.close();
  }

  private replaceProject(project: Project, label: string): void {
    this.store.dispatch({ type: 'replaceProject', project, label });
    this.store.dispatch({ type: 'setSaveState', saveState: 'unsaved' });
  }

  private onStoreChange(): void {
    const state = this.store.getState();
    if (state.project !== this.lastProject) {
      this.lastProject = state.project;
      this.refreshWarnings();
      this.autosave?.schedule(state.project);
      return;
    }
    if (state.missingVoice !== this.lastVoice) {
      this.lastVoice = state.missingVoice;
      this.refreshWarnings();
    }
  }

  private lastVoice: string | null = null;

  private refreshWarnings(): void {
    const state = this.store.getState();
    const warnings = deriveWarnings({
      project: state.project,
      missingVoice: state.missingVoice,
      cache: this.lyricCache,
    });
    const current = state.warnings;
    const same =
      current.length === warnings.length &&
      current.every((entry, index) => entry === warnings[index]);
    if (!same) this.store.dispatch({ type: 'setWarnings', warnings });
  }

  /** 最近一次成功导入的结果（导入报告可再次查看）。 */
  get lastImport(): ImportUstResult | null {
    return this.lastImportResult;
  }

  /** 当前是否有未完成的导入（供调试/测试使用）。 */
  get pending(): ImportUstResult | null {
    return this.pendingImport;
  }
}
