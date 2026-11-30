import { sanitizeFileName } from '../project/projectFile';
import type { VoicebankLibrary, ImportOutcome } from './library';
import type { Voicebank } from './types';
import { parseVoicebankBytes } from './validate';

/** 导出 .bbvb：2 空格缩进，只含规格字段（不含 origin/importedAt）。 */
export function serializeVoicebank(record: Voicebank): string {
  const payload: Voicebank = {
    format: 'bbvb',
    version: 1,
    barcode: record.barcode,
    name: record.name,
    engine: { name: record.engine.name, version: record.engine.version },
    voice: record.voice,
  };
  if (record.description !== undefined) payload.description = record.description;
  if (record.author !== undefined) payload.author = record.author;
  if (record.license !== undefined) payload.license = record.license;
  if (record.createdAt !== undefined) payload.createdAt = record.createdAt;
  return JSON.stringify(payload, null, 2) + '\n';
}

export function voicebankFileName(record: Voicebank): string {
  return `${sanitizeFileName(record.barcode, 'voicebank')}.bbvb`;
}

export interface ImportBytesOutcome {
  outcome: ImportOutcome;
  /** 原始解析错误（文件本身不合法时）。 */
  issues?: { code: string; path: string; message: string }[];
  warnings?: { code: string; path: string; message: string }[];
}

/** 把上传的 .bbvb 字节校验后写入音色库（原子：校验失败不写）。 */
export async function importVoicebankBytes(
  library: VoicebankLibrary,
  bytes: Uint8Array,
): Promise<ImportBytesOutcome> {
  const parsed = parseVoicebankBytes(bytes);
  if (!parsed.ok) {
    return {
      outcome: { status: 'invalid-slug', message: parsed.errors[0]?.message ?? '音色文件不合法' },
      issues: parsed.errors.map((issue) => ({
        code: issue.code,
        path: issue.path,
        message: issue.message,
      })),
      warnings: parsed.warnings.map((issue) => ({
        code: issue.code,
        path: issue.path,
        message: issue.message,
      })),
    };
  }
  const outcome = await library.importRecord(parsed.voicebank);
  return {
    outcome,
    warnings: [...parsed.warnings, ...(outcome.entry ? [] : [])].map((issue) => ({
      code: issue.code,
      path: issue.path,
      message: issue.message,
    })),
  };
}
