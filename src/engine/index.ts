import { classicEngine } from './classic';
import { extEngine } from './ext';
import type { EngineAdapter, EngineCapabilities, EngineId } from './types';

export { ENGINE_META, ENGINE_ORDER } from './meta';
export { DEFAULT_ENGINE, ENGINE_IDS, isEngineId } from './types';
export type {
  AnalyzedEvent,
  AnalyzedSyllable,
  AppOnset,
  AppOnsetType,
  EngineAdapter,
  EngineAnalyzeOptions,
  EngineAnalyzedPlan,
  EngineCapabilities,
  EngineId,
  EngineMeta,
  EnginePlan,
  EngineRenderOptions,
  EngineRenderResult,
  Phonemes,
  PitchPoint,
  Place,
  PlannedEvent,
  PlannedSyllableEvent,
  SyllableKind,
  VowelName,
} from './types';
export type { Voice } from '@monoiar/beepblips-ext';

const ADAPTERS: Readonly<Record<EngineId, EngineAdapter>> = {
  'beepblips-ext': extEngine,
  beepblips: classicEngine,
};

/** 取得引擎适配器；id 来自已校验的工程设置。 */
export function getEngine(id: EngineId): EngineAdapter {
  return ADAPTERS[id];
}

export function engineCapabilities(id: EngineId): EngineCapabilities {
  return ADAPTERS[id].capabilities;
}
