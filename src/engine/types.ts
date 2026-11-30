/**
 * 合成引擎适配层类型。
 *
 * 应用只依赖这里的公共形状；具体包（@monoiar/beepblips 与
 * @monoiar/beepblips-ext）的差异收敛在 adapters 内。
 */
import type {
  OnsetType as ExtOnsetType,
  Phonemes,
  PitchPoint,
  Place,
  SyllableKind,
  Voice,
  VowelName,
} from '@monoiar/beepblips-ext';

export type {
  Phonemes,
  PitchPoint,
  Place,
  SyllableKind,
  VowelName,
  Voice,
} from '@monoiar/beepblips-ext';

/** classic 引擎的 v1 onset 还有 'liquid'；ext 已拆成 tap/glide。 */
export type AppOnsetType = ExtOnsetType | 'liquid';

/** 两代引擎的 onset 字段并集。 */
export interface AppOnset {
  type: AppOnsetType;
  freq?: number;
  q?: number;
  closure?: number;
  burst?: number;
  burstFreq?: number;
  aspiration?: number;
  lead?: number;
  place?: Place;
  voiced?: boolean;
  palatalized?: boolean;
  locus?: [number, number];
  nasal?: [number, number, number];
  symbol?: string | null;
}

export const ENGINE_IDS = ['beepblips-ext', 'beepblips'] as const;
export type EngineId = (typeof ENGINE_IDS)[number];
export const DEFAULT_ENGINE: EngineId = 'beepblips-ext';

export function isEngineId(value: unknown): value is EngineId {
  return typeof value === 'string' && (ENGINE_IDS as readonly string[]).includes(value);
}

export type AnalyzeMode = 'auto' | 'text' | 'pinyin';

export interface EngineAnalyzeOptions {
  mode?: AnalyzeMode;
}

/** 解析后的音素事件；classic 没有 phonemes，且 onset 可能是 liquid。 */
export interface AnalyzedSyllable {
  kind: 'syl';
  t0: number;
  t1: number;
  text: string;
  vowels: VowelName[];
  onset: AppOnset;
  phonemes?: Phonemes;
  coda: 'n' | 'ng' | null;
  pitch: number[];
  pitchCurve?: PitchPoint[];
  glide?: number;
  tie?: boolean;
  amp: number;
  stress: 0 | 1;
  tone: number | null;
  jitter: number;
  kindOf: SyllableKind;
  phraseId: number;
  terminal: boolean;
  finalSyl: boolean;
  moras?: number;
  nasalOnly?: boolean;
}

export interface AnalyzedPause {
  kind: 'pause';
  t0: number;
  t1: number;
  reason: string;
  after: 'mora' | 'clause' | 'terminal';
  absorbed?: boolean;
}

export interface AnalyzedRest {
  kind: 'rest';
  t0: number;
  t1: number;
  beats: number;
}

export type AnalyzedEvent = AnalyzedSyllable | AnalyzedPause | AnalyzedRest;

export interface EngineAnalyzedPlan {
  events: AnalyzedEvent[];
  warnings: string[];
}

/** buildPlan 产出的、可直接交给当前引擎渲染的 Plan。 */
export interface PlannedSyllableEvent {
  kind: 'syl';
  t0: number;
  t1: number;
  text: string;
  wordId: number;
  vowels: VowelName[];
  onset: AppOnset;
  phonemes?: Phonemes;
  coda: 'n' | 'ng' | null;
  pitch: number[];
  pitchCurve?: PitchPoint[];
  glide?: number;
  tie?: boolean;
  amp: number;
  stress: 0 | 1;
  tone: number | null;
  jitter: number;
  kindOf: SyllableKind;
  phraseId: number;
  terminal: boolean;
  finalSyl: boolean;
  moras?: number;
  nasalOnly?: boolean;
}

export interface PlannedPauseEvent {
  kind: 'pause';
  t0: number;
  t1: number;
  reason: string;
  after: 'mora' | 'clause' | 'terminal';
  absorbed?: boolean;
}

export interface PlannedRestEvent {
  kind: 'rest';
  t0: number;
  t1: number;
  beats: number;
}

export type PlannedEvent = PlannedSyllableEvent | PlannedPauseEvent | PlannedRestEvent;

export interface EnginePlan {
  version: 1 | 2;
  /** Plan v2 必填；v1 不写。 */
  tempo?: number;
  duration: number;
  text: string;
  events: PlannedEvent[];
}

export interface EngineRenderOptions {
  voice: Voice;
  sampleRate: number;
  normalize: boolean;
  seed: number;
}

export interface EngineRenderResult {
  samples: Float32Array;
  sampleRate: number;
  duration: number;
}

export interface EngineCapabilities {
  planVersion: 1 | 2;
  /** Plan v2 的 pitchCurve。 */
  pitchCurve: boolean;
  /** Plan v2 的 glide（滑入）。 */
  glide: boolean;
  /** Plan v2 的 tie（连音）。 */
  tie: boolean;
  /** 解析结果带 phonemes（音素细节）。 */
  phonemes: boolean;
}

export interface EngineAdapter {
  readonly id: EngineId;
  readonly capabilities: EngineCapabilities;
  analyze(text: string, options?: EngineAnalyzeOptions): EngineAnalyzedPlan;
  render(plan: EnginePlan, options: EngineRenderOptions): EngineRenderResult;
  toWav(samples: Float32Array, sampleRate: number): Uint8Array;
}

/** 引擎元信息（版本、包名、能力），供关于页、音色校验与契约测试使用。 */
export interface EngineMeta {
  id: EngineId;
  packageName: string;
  version: string;
  capabilities: EngineCapabilities;
}
