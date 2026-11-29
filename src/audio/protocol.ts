import type { Project } from '../domain/project/types';
import type { Voice } from '@monoiar/beepblips';

export type SampleRate = 44100 | 48000;

export interface RenderOptions {
  sampleRate: SampleRate;
  normalize: boolean;
  /** 固定 0，保证渲染确定性。 */
  seed: 0;
}

export interface WavOptions extends RenderOptions {
  /** 导出时应用的主增益（播放走 GainNode，不重新渲染）。 */
  masterGain: number;
  /** 只导出某个 tick 区间（循环区间导出）。 */
  range?: { startTick: number; endTick: number };
}

export type RenderRequest =
  | { id: number; type: 'render'; project: Project; voice: Voice; options: RenderOptions }
  | { id: number; type: 'wav'; project: Project; voice: Voice; options: WavOptions };

export interface SerializedError {
  code: string;
  message: string;
  stack?: string;
}

export type RenderResponse =
  | {
      id: number;
      ok: true;
      kind: 'samples';
      samples: Float32Array;
      sampleRate: number;
      /** 实际采样时长（秒）。 */
      duration: number;
      /** Plan 的时长（秒），用于 UI 显示。 */
      planDuration: number;
    }
  | {
      id: number;
      ok: true;
      kind: 'wav';
      bytes: Uint8Array;
      sampleRate: number;
      duration: number;
    }
  | { id: number; ok: false; error: SerializedError };

/** 把任意异常转成可跨线程传输的结构。 */
export function serializeError(error: unknown): SerializedError {
  if (error instanceof Error) {
    const code = (error as { code?: string }).code;
    return {
      code: typeof code === 'string' ? code : 'RENDER_ERROR',
      message: error.message,
      ...(error.stack ? { stack: error.stack.split('\n').slice(0, 4).join('\n') } : {}),
    };
  }
  return { code: 'RENDER_ERROR', message: String(error) };
}

/** 从响应里判断是否为错误（类型守卫）。 */
export function isErrorResponse(
  response: RenderResponse,
): response is Extract<RenderResponse, { ok: false }> {
  return response.ok === false;
}
