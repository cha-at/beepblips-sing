import type { AppWarning } from '../warnings';
import type { UstEncoding } from './types';

export interface UnsupportedLyricSample {
  /** UST 段落序号。 */
  order: number;
  section: string;
  token: string;
  reason: string;
}

export interface ImportReport {
  fileName: string;
  fileSize: number;
  encoding: Exclude<UstEncoding, 'auto'>;
  version: string | null;
  projectName: string | null;
  voiceDir: string | null;
  detectedLanguage: 'ja' | 'zh';
  resolvedLanguage: 'ja' | 'zh';
  voicebank: string;
  globalTempo: number;
  localTempos: number;
  tempoEvents: number;
  totalTicks: number;
  durationSeconds: number;
  noteSections: number;
  projectNotes: number;
  rests: number;
  mergedNotes: number;
  continuationNotes: number;
  silentNotes: number;
  soundingNotes: number;
  stats: {
    vcvPrefixesStripped: number;
    overlapsTrimmed: number;
    skippedNotes: number;
    unknownLines: number;
    unknownKeys: number;
    unknownSections: number;
    ignoredFields: Record<string, number>;
    unsupportedLyrics: number;
    unsupportedSamples: UnsupportedLyricSample[];
    ambiguousLyrics: number;
    emptyLyrics: number;
    sokuonNotes: number;
    longVowelNotes: number;
    /** 写入工程的音高曲线数量。 */
    pitchCurves: number;
    /** 曲线来源：Mode 1（PitchBend/Pitches/Piches）与 Mode 2（PBS/PBW/PBY）。 */
    pitchMode1: number;
    pitchMode2: number;
    /** 因超过 32 点上限被简化的曲线数量。 */
    pitchSimplified: number;
    /** 有控制点被钳制到 ±24 半音的曲线数量。 */
    pitchClamped: number;
    /** 有音高数据但无法使用的音符数量。 */
    pitchSkipped: number;
    /** 音高数据为平直 0、未写曲线的音符数量。 */
    pitchFlat: number;
    /** 被丢弃的非法/超限音高值个数。 */
    pitchMalformed: number;
  };
  warnings: AppWarning[];
  errors: AppWarning[];
}

export const MAX_UNSUPPORTED_SAMPLES = 20;
