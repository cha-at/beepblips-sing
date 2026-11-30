import { getEngine } from '../engine';
import { buildPlan } from '../domain/plan/buildPlan';
import { secondsAtTick } from '../domain/time/tempoMap';
import { validateProject } from '../domain/project/validate';
import { serializeError, type RenderRequest, type RenderResponse } from './protocol';

/** 循环区间导出时首尾的淡入淡出（5 ms）。 */
export const EDGE_FADE_SECONDS = 0.005;

/**
 * 在 Worker 内执行一次渲染（纯函数，可在 Node 里直接测试）。
 * 不信任主线程：先校验工程，再构建 Plan，最后渲染。
 */
export function executeRenderRequest(request: RenderRequest): {
  response: RenderResponse;
  transfer: ArrayBuffer[];
} {
  try {
    const validation = validateProject(request.project, { strict: true });
    if (!validation.ok) {
      const first = validation.errors[0];
      return {
        response: {
          id: request.id,
          ok: false,
          error: {
            code: 'PROJECT_INVALID',
            message: `工程数据不合法：${first?.path ?? ''} ${first?.message ?? ''}`.trim(),
          },
        },
        transfer: [],
      };
    }

    const engine = getEngine(validation.project.settings.engine);
    const plan = buildPlan(validation.project, request.voice);
    if (plan.events.length === 0) {
      return {
        response: {
          id: request.id,
          ok: false,
          error: { code: 'NO_AUDIO', message: '没有可发声音符，无法渲染' },
        },
        transfer: [],
      };
    }

    const rendered = engine.render(plan, {
      voice: request.voice,
      sampleRate: request.options.sampleRate,
      normalize: request.options.normalize,
      seed: request.options.seed,
    });

    if (request.type === 'render') {
      return {
        response: {
          id: request.id,
          ok: true,
          kind: 'samples',
          samples: rendered.samples,
          sampleRate: rendered.sampleRate,
          duration: rendered.samples.length / rendered.sampleRate,
          planDuration: plan.duration,
        },
        transfer: [rendered.samples.buffer as ArrayBuffer],
      };
    }

    const samples = sliceForWav(
      rendered.samples,
      request.options.sampleRate,
      request.options.range
        ? {
            startSeconds: secondsAtTick(
              request.options.range.startTick,
              validation.project.tempoMap,
            ),
            endSeconds: secondsAtTick(request.options.range.endTick, validation.project.tempoMap),
          }
        : null,
      request.options.masterGain,
    );
    const bytes = engine.toWav(samples, request.options.sampleRate);
    return {
      response: {
        id: request.id,
        ok: true,
        kind: 'wav',
        bytes,
        sampleRate: request.options.sampleRate,
        duration: samples.length / request.options.sampleRate,
      },
      transfer: [bytes.buffer as ArrayBuffer],
    };
  } catch (error) {
    return { response: { id: request.id, ok: false, error: serializeError(error) }, transfer: [] };
  }
}

/**
 * 导出前处理：主增益 → 可选区间切片（首尾 5 ms 淡化，避免爆音）。
 * 不修改入参。
 */
export function sliceForWav(
  samples: Float32Array,
  sampleRate: number,
  range: { startSeconds: number; endSeconds: number } | null,
  masterGain: number,
): Float32Array {
  const gain = Math.min(1, Math.max(0, masterGain));
  const startIndex = range ? Math.max(0, Math.round(range.startSeconds * sampleRate)) : 0;
  const endIndex = range
    ? Math.min(samples.length, Math.round(range.endSeconds * sampleRate))
    : samples.length;
  const length = Math.max(0, endIndex - startIndex);
  const output = new Float32Array(length);

  for (let index = 0; index < length; index += 1) {
    const value = (samples[startIndex + index] ?? 0) * gain;
    output[index] = Math.max(-1, Math.min(1, value));
  }

  if (range && length > 1) {
    const fade = Math.min(Math.round(EDGE_FADE_SECONDS * sampleRate), Math.floor(length / 2));
    for (let index = 0; index < fade; index += 1) {
      const ratio = index / fade;
      output[index] = (output[index] ?? 0) * ratio;
      const tailIndex = length - 1 - index;
      output[tailIndex] = (output[tailIndex] ?? 0) * ratio;
    }
  }

  return output;
}
