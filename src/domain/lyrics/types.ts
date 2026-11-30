import type { AppOnset, Phonemes, SyllableKind, VowelName } from '../../engine/types';
import type { AppWarning } from '../warnings';

/** 歌词解析来源。 */
export type LyricSource = 'kana' | 'pinyin' | 'romaji' | 'fallback' | 'placeholder';

/** 引擎 Plan 事件需要的音节字段，全部来自公开 `analyze()` 输出。 */
export interface SyllableFields {
  vowels: VowelName[];
  onset: AppOnset;
  /** ext 引擎的音素细节；classic 没有。 */
  phonemes?: Phonemes;
  coda: 'n' | 'ng' | null;
  jitter: number;
  tone: number | null;
  kindOf: SyllableKind;
  moras?: number;
  nasalOnly?: boolean;
}

export interface SyllableResolution extends SyllableFields {
  kind: 'syllable';
  source: LyricSource;
  /** 规范化后的演唱 token（VCV 已剥离前缀）。 */
  text: string;
  /** 该歌词产生的全部警告（空数组表示无问题）。 */
  warnings: AppWarning[];
}

export type SilentReason = 'sokuon' | 'rest' | 'vcv-rest' | 'unresolved';

export interface SilentResolution {
  kind: 'silent';
  reason: SilentReason;
  text: string;
  /** 该歌词产生的全部警告（空数组表示无问题）。 */
  warnings: AppWarning[];
}

export type ContinuationReason = 'hyphen' | 'plus' | 'long-vowel';

export interface ContinuationResolution {
  kind: 'continuation';
  reason: ContinuationReason;
  text: string;
  /** 该歌词产生的全部警告（空数组表示无问题）。 */
  warnings: AppWarning[];
}

export type LyricResolution = SyllableResolution | SilentResolution | ContinuationResolution;

export function isSyllable(resolution: LyricResolution): resolution is SyllableResolution {
  return resolution.kind === 'syllable';
}

/** 解析结果的第一条警告（没有则 null），用于单值展示。 */
export function primaryWarning(resolution: LyricResolution): AppWarning | null {
  return resolution.warnings[0] ?? null;
}

export function isSilent(resolution: LyricResolution): resolution is SilentResolution {
  return resolution.kind === 'silent';
}

export function isContinuation(resolution: LyricResolution): resolution is ContinuationResolution {
  return resolution.kind === 'continuation';
}
