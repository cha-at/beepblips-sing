/** 工程数据模型（.bbsong v1）。 */

export const PPQ = 480 as const;

export type LyricLanguage = 'auto' | 'ja' | 'zh';
export type SampleRate = 44100 | 48000;

export interface TempoEvent {
  /** 整数 tick，>= 0，升序；tick 0 必须存在。 */
  tick: number;
  /** 20..400 的有限数。 */
  bpm: number;
}

export interface TimeSignature {
  numerator: number;
  denominator: 2 | 4 | 8 | 16;
}

export interface ProjectSettings {
  sampleRate: SampleRate;
  normalize: boolean;
  masterGain: number;
  lyricLanguage: LyricLanguage;
}

export interface Note {
  /** 1..64 字符，工程内唯一。 */
  id: string;
  /** 整数 tick >= 0。 */
  start: number;
  /** 整数 tick >= 1。 */
  length: number;
  /** 0..127 绝对 MIDI 音高。 */
  midi: number;
  /** 0..32 Unicode 码点；允许空字符串。 */
  lyric: string;
  /** 0..2；0 为静音。 */
  velocity: number;
}

export interface Project {
  format: 'bbsong';
  version: 1;
  title: string;
  voicebank: string;
  ppq: typeof PPQ;
  timeSignature: TimeSignature;
  tempoMap: TempoEvent[];
  endTick: number;
  notes: Note[];
  settings: ProjectSettings;
  app?: { name: string; version: string };
  createdAt?: string;
  updatedAt?: string;
}
