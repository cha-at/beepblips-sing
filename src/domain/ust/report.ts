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
  };
  warnings: AppWarning[];
  errors: AppWarning[];
}

export const MAX_UNSUPPORTED_SAMPLES = 20;
