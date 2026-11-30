/** 工程数据模型（.bbsong v2）。 */

import type { EngineId } from '../../engine/types';
import type { CurvePoint } from '../pitch/curve';

export { DEFAULT_ENGINE } from '../../engine/types';

export const PPQ = 480 as const;
/** 当前写入的工程格式版本；读取时仍兼容 v1。 */
export const PROJECT_VERSION = 2 as const;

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
  /** 工程级合成引擎；新工程默认 beepblips-ext。 */
  engine: EngineId;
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
  /**
   * 音符内音高曲线：progress 0..1 相对本音符时值，semitones 相对 midi（±24），
   * 最多 32 点，按 progress 严格升序。仅 beepblips-ext 生效。
   */
  pitchCurve?: CurvePoint[];
  /** 从上一事件滑入的秒数（0 < x ≤ 0.5）；仅 beepblips-ext 生效。 */
  glideIn?: number;
}

export interface Project {
  format: 'bbsong';
  version: typeof PROJECT_VERSION;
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
