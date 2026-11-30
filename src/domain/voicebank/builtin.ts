import { BUILTIN_VOICEBANKS } from '../../voicebanks/builtin';
import type { Voicebank, VoicebankEntry } from './types';

/** 内置音色（静态打包、只读）。 */
export const BUILTIN_ENTRIES: VoicebankEntry[] = BUILTIN_VOICEBANKS.map((record) => ({
  record: record as unknown as Voicebank,
  origin: 'builtin' as const,
}));

export function findBuiltin(barcode: string): VoicebankEntry | undefined {
  return BUILTIN_ENTRIES.find((entry) => entry.record.barcode === barcode);
}

/** 缺失音色时用于试听的占位音色（reso 副本，不写入工程）。 */
export function placeholderEntry(): VoicebankEntry | undefined {
  return findBuiltin('reso');
}
