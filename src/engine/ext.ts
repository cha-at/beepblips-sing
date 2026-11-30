import {
  analyze as analyzeExt,
  render as renderExt,
  toWav as toWavExt,
  type PauseEvent as ExtPauseEvent,
  type Plan as ExtPlan,
  type RenderablePlan as ExtRenderablePlan,
  type RestEvent as ExtRestEvent,
  type SyllableEvent as ExtSyllableEvent,
} from '@monoiar/beepblips-ext';
import { ENGINE_META } from './meta';
import type {
  AnalyzedEvent,
  AnalyzedSyllable,
  EngineAdapter,
  EngineAnalyzeOptions,
  EngineAnalyzedPlan,
  EnginePlan,
  EngineRenderOptions,
  EngineRenderResult,
} from './types';

function toSyllable(event: ExtSyllableEvent): AnalyzedSyllable {
  const syllable: AnalyzedSyllable = {
    kind: 'syl',
    t0: event.t0,
    t1: event.t1,
    text: event.text,
    vowels: [...event.vowels],
    onset: { ...event.onset },
    phonemes: event.phonemes,
    coda: event.coda,
    pitch: [...event.pitch],
    amp: event.amp,
    stress: event.stress,
    tone: event.tone,
    jitter: event.jitter,
    kindOf: event.kindOf,
    phraseId: event.phraseId,
    terminal: event.terminal,
    finalSyl: event.finalSyl,
  };
  if (event.pitchCurve) syllable.pitchCurve = event.pitchCurve.map(([p, semis]) => [p, semis]);
  if (event.glide !== undefined) syllable.glide = event.glide;
  if (event.tie) syllable.tie = true;
  if (event.moras !== undefined) syllable.moras = event.moras;
  if (event.nasalOnly !== undefined) syllable.nasalOnly = event.nasalOnly;
  return syllable;
}

function toPause(event: ExtPauseEvent): AnalyzedEvent {
  return {
    kind: 'pause',
    t0: event.t0,
    t1: event.t1,
    reason: event.reason,
    after: event.after,
    ...(event.absorbed ? { absorbed: true } : {}),
  };
}

function toRest(event: ExtRestEvent): AnalyzedEvent {
  return { kind: 'rest', t0: event.t0, t1: event.t1, beats: event.beats };
}

function toAnalyzed(plan: ExtPlan): EngineAnalyzedPlan {
  const events: AnalyzedEvent[] = plan.events.map((event) => {
    if (event.kind === 'syl') return toSyllable(event);
    if (event.kind === 'rest') return toRest(event);
    return toPause(event);
  });
  return { events, warnings: [...plan.warnings] };
}

/** @monoiar/beepblips-ext@0.1.0 适配器：Plan v2 + 音素/曲线/滑入/连音。 */
export const extEngine: EngineAdapter = {
  id: 'beepblips-ext',
  capabilities: ENGINE_META['beepblips-ext'].capabilities,
  analyze(text: string, options: EngineAnalyzeOptions = {}): EngineAnalyzedPlan {
    return toAnalyzed(analyzeExt(text, { mode: options.mode ?? 'auto' }));
  },
  render(plan: EnginePlan, options: EngineRenderOptions): EngineRenderResult {
    return renderExt(plan as unknown as ExtRenderablePlan, {
      voice: options.voice,
      sampleRate: options.sampleRate,
      normalize: options.normalize,
      seed: options.seed,
    });
  },
  toWav(samples: Float32Array, sampleRate: number): Uint8Array {
    return toWavExt(samples, sampleRate);
  },
};
