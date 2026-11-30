import type { Voice } from '../../engine/types';
import { placeholderEntry } from './builtin';
import type { VoicebankLibrary } from './library';

export interface ResolvedVoice {
  /** 永远可渲染的音色对象；缺失时是内置 reso 占位。 */
  voice: Voice;
  /** 缺失的 barcode；null 表示命中。 */
  missing: string | null;
}

/**
 * 工程 barcode → 实际 Voice。
 * 先查音色库（内置 + 自定义）；找不到时回退内置 reso 占位，并由调用方显示缺失状态。
 */
export function resolveVoice(library: VoicebankLibrary, barcode: string): ResolvedVoice {
  const entry = library.get(barcode);
  if (entry) return { voice: entry.record.voice, missing: null };

  const fallback = placeholderEntry() ?? library.builtins[0];
  if (!fallback) throw new Error('内置音色缺失，无法试听/渲染');
  return { voice: fallback.record.voice, missing: barcode };
}
