import {
  analyze as analyzeClassic,
  render as renderClassic,
  toWav as toWavClassic,
  type Plan as ClassicPlan,
  type RenderablePlan as ClassicRenderablePlan,
} from '@monoiar/beepblips';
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

function toSyllable(
  event: Extract<ClassicPlan['events'][number], { kind: 'syl' }>,
): AnalyzedSyllable {
  const syllable: AnalyzedSyllable = {
    kind: 'syl',
    t0: event.t0,
    t1: event.t1,
    text: event.text,
    vowels: [...event.vowels],
    onset: { ...event.onset },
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
  if (event.moras !== undefined) syllable.moras = event.moras;
  if (event.nasalOnly !== undefined) syllable.nasalOnly = event.nasalOnly;
  return syllable;
}

function toAnalyzed(plan: ClassicPlan): EngineAnalyzedPlan {
  const events: AnalyzedEvent[] = plan.events.map((event) => {
    if (event.kind === 'syl') return toSyllable(event);
    return {
      kind: 'pause',
      t0: event.t0,
      t1: event.t1,
      reason: event.reason,
      after: event.after,
    };
  });
  return { events, warnings: [...plan.warnings] };
}

/** @monoiar/beepblips@1.0.0 适配器：Plan v1，无音素/曲线/滑入/连音。 */
export const classicEngine: EngineAdapter = {
  id: 'beepblips',
  capabilities: ENGINE_META.beepblips.capabilities,
  analyze(text: string, options: EngineAnalyzeOptions = {}): EngineAnalyzedPlan {
    return toAnalyzed(analyzeClassic(text, { mode: options.mode ?? 'auto' }));
  },
  render(plan: EnginePlan, options: EngineRenderOptions): EngineRenderResult {
    // buildPlan 已按 classic 能力裁剪成 v1 字段；这里只需要去掉 v2 专属的 tempo。
    const renderable = {
      version: 1,
      duration: plan.duration,
      text: plan.text,
      events: plan.events,
    } as unknown as ClassicRenderablePlan;
    return renderClassic(renderable, {
      voice: options.voice,
      sampleRate: options.sampleRate,
      normalize: options.normalize,
      seed: options.seed,
    });
  },
  toWav(samples: Float32Array, sampleRate: number): Uint8Array {
    return toWavClassic(samples, sampleRate);
  },
};
