import type { VoicebankStore } from '../../persistence/voicebanks';
import { BUILTIN_ENTRIES } from './builtin';
import { isBuiltinBarcode, suggestSlug, validateCustomSlug } from './slug';
import type { Voicebank, VoicebankEntry } from './types';
import { voicebanksEqual } from './validate';

export type ImportStatus = 'added' | 'installed' | 'conflict' | 'invalid-slug';

export interface ImportOutcome {
  status: ImportStatus;
  entry?: VoicebankEntry;
  /** 冲突时建议的可用 barcode。 */
  suggestion?: string;
  message?: string;
}

export interface LibraryOptions {
  store?: VoicebankStore | null;
}

/**
 * 音色库：内置静态加载 + 自定义 IndexedDB；
 * barcode 全局唯一、内置优先；导入/删除失败不写库。
 */
export class VoicebankLibrary {
  private customs: VoicebankEntry[] = [];
  private loaded = false;

  constructor(private readonly options: LibraryOptions = {}) {}

  get entries(): VoicebankEntry[] {
    return [...BUILTIN_ENTRIES, ...this.customs];
  }

  get builtins(): VoicebankEntry[] {
    return BUILTIN_ENTRIES;
  }

  get customEntries(): VoicebankEntry[] {
    return [...this.customs];
  }

  get(barcode: string): VoicebankEntry | undefined {
    return (
      BUILTIN_ENTRIES.find((entry) => entry.record.barcode === barcode) ??
      this.customs.find((entry) => entry.record.barcode === barcode)
    );
  }

  /** 工程解析：返回音色条目；缺失时 missing 为原 barcode。 */
  resolve(barcode: string): { entry: VoicebankEntry | null; missing: string | null } {
    const entry = this.get(barcode);
    return entry ? { entry, missing: null } : { entry: null, missing: barcode };
  }

  async loadCustoms(): Promise<void> {
    if (!this.options.store) {
      this.loaded = true;
      return;
    }
    const stored = await this.options.store.list();
    this.customs = stored
      .filter((item) => !isBuiltinBarcode(item.record.barcode))
      .map((item) => ({
        record: item.record,
        origin: 'custom' as const,
        importedAt: item.importedAt,
      }));
    this.loaded = true;
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  /** 可用 barcode 检查（含内置保留值）。 */
  isAvailable(barcode: string): boolean {
    return validateCustomSlug(barcode) === null && this.get(barcode) === undefined;
  }

  /**
   * 导入：同 barcode 内容相同 → 视为已安装；内容不同 → 冲突并建议新 barcode；非法 slug 拒绝。
   * 成功后才写 IndexedDB（失败不写库）。
   */
  async importRecord(record: Voicebank): Promise<ImportOutcome> {
    const slugIssue = validateCustomSlug(record.barcode);
    if (slugIssue) {
      return {
        status: 'invalid-slug',
        message: slugIssue.message,
        suggestion: slugIssue.code === 'SLUG_RESERVED' ? this.suggest(record.barcode) : undefined,
      };
    }

    const existing = this.get(record.barcode);
    if (existing) {
      if (
        voicebanksEqual(existing.record.voice, record.voice) &&
        existing.record.name === record.name
      ) {
        return { status: 'installed', entry: existing };
      }
      return {
        status: 'conflict',
        message: `barcode ${record.barcode} 已被占用且内容不同`,
        suggestion: this.suggest(record.barcode),
      };
    }

    if (this.options.store) {
      await this.options.store.put(record);
    }
    const entry: VoicebankEntry = {
      record,
      origin: 'custom',
      importedAt: new Date().toISOString(),
    };
    this.customs = [...this.customs, entry];
    return { status: 'added', entry };
  }

  /** 删除自定义音色；内置不可删除。 */
  async deleteCustom(barcode: string): Promise<boolean> {
    if (isBuiltinBarcode(barcode)) return false;
    const index = this.customs.findIndex((entry) => entry.record.barcode === barcode);
    if (index < 0) return false;
    if (this.options.store) await this.options.store.delete(barcode);
    this.customs = this.customs.filter((entry) => entry.record.barcode !== barcode);
    return true;
  }

  /** 冲突时建议的可用 barcode（`my-voice-2`…）。 */
  suggest(barcode: string): string {
    return suggestSlug(barcode, (candidate) => !this.isAvailable(candidate));
  }

  /** 复制内置音色为新的自定义音色（新 barcode + 新 name）。 */
  async copyBuiltin(barcode: string, newBarcode: string, newName: string): Promise<ImportOutcome> {
    const source = this.get(barcode);
    if (!source) return { status: 'invalid-slug', message: '找不到来源音色' };
    const record: Voicebank = {
      ...source.record,
      barcode: newBarcode,
      name: newName,
      engine: { ...source.record.engine },
      voice: structuredClone(source.record.voice),
      createdAt: new Date().toISOString(),
    };
    delete record.license;
    return this.importRecord(record);
  }
}
