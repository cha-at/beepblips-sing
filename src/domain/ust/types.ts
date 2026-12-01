import type { AppWarning } from '../warnings';
import type { UstPitchData } from './pitch';

/** UST 导入的编码选项。 */
export type UstEncoding = 'auto' | 'utf-8' | 'shift_jis' | 'utf-16le' | 'utf-16be';

export interface UstSettings {
  /** 全局 BPM（已钳制到 20–400）。 */
  tempo: number;
  projectName: string | null;
  voiceDir: string | null;
  tracks: number;
  version: string | null;
}

export interface UstNote {
  /** 文档顺序（0 基），用于报告定位。 */
  order: number;
  /** 段落名，例如 "0000"。 */
  section: string;
  length: number;
  lyric: string;
  noteNum: number;
  intensity: number;
  /** 该音符起点生效的局部 BPM，null 表示继承。 */
  tempo: number | null;
  /** 解析出的音高数据（Mode 1 / Mode 2）；未出现音高字段时为 null。 */
  pitch: UstPitchData | null;
}

export interface ParsedUst {
  settings: UstSettings;
  notes: UstNote[];
  /** 表情/引擎字段计数（PBS/PBY/... 等）。 */
  ignoredFields: Record<string, number>;
  /** 未知键计数（键名 → 次数）。 */
  unknownKeys: Record<string, number>;
  unknownSections: string[];
  unknownLines: number;
  duplicateKeys: number;
  /** 重复的段落编号。 */
  duplicateSections: string[];
  /** 因 Length 非法被跳过的音符段数量。 */
  skippedNotes: number;
  hasTrackEnd: boolean;
  warnings: AppWarning[];
  errors: AppWarning[];
}

export interface UstDecodeResult {
  text: string;
  encoding: Exclude<UstEncoding, 'auto'>;
  fromBom: boolean;
  warnings: AppWarning[];
  charsetHint: 'utf-8' | null;
}
