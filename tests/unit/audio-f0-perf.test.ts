import { describe, expect, it } from 'vitest';
import { VOICES } from '@monoiar/beepblips';
import { executeRenderRequest } from '../../src/audio/renderJobs';
import type { RenderRequest } from '../../src/audio/protocol';
import { makeNote, makeProject } from '../fixtures/projects';
import { PPQ } from '../../src/domain/project/types';

const bibi = VOICES.bibi;
if (!bibi) throw new Error('缺少 bibi');

/** 自相关基频估计（对稳态窗口去均值后取归一化相关峰值）。 */
function estimateF0(
  samples: Float32Array,
  sampleRate: number,
  startSec: number,
  windowSec: number,
): number {
  const start = Math.max(0, Math.floor(startSec * sampleRate));
  const length = Math.min(Math.floor(windowSec * sampleRate), samples.length - start);
  if (length < 64) return 0;
  const window = new Float32Array(length);
  let mean = 0;
  for (let index = 0; index < length; index += 1) mean += samples[start + index] ?? 0;
  mean /= length;
  for (let index = 0; index < length; index += 1) {
    window[index] = (samples[start + index] ?? 0) - mean;
  }
  const minLag = Math.floor(sampleRate / 520);
  const maxLag = Math.ceil(sampleRate / 110);
  let bestLag = 0;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let correlation = 0;
    let energy = 0;
    for (let index = 0; index + lag < length; index += 1) {
      const a = window[index] ?? 0;
      const b = window[index + lag] ?? 0;
      correlation += a * b;
      energy += b * b;
    }
    if (energy <= 0) continue;
    const score = correlation / Math.sqrt(energy);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  return bestLag > 0 ? sampleRate / bestLag : 0;
}

function renderRequest(project: ReturnType<typeof makeProject>): RenderRequest {
  return {
    id: 1,
    type: 'render',
    project,
    voice: bibi!,
    options: { sampleRate: 44100, normalize: true, seed: 0 },
  };
}

/** F0 集成测试（真实 buildPlan → render 链路）。 */
describe('音频集成：基频', () => {
  it('单音符 C4 渲染后的自相关 F0 ≈ 261.6 Hz（2% 容差）', () => {
    const project = makeProject({
      notes: [makeNote({ id: 'a', start: 0, length: 480, midi: 60, lyric: 'か' })],
    });
    const { response } = executeRenderRequest(renderRequest(project));
    if (!response.ok || response.kind !== 'samples') throw new Error('渲染失败');
    const f0 = estimateF0(response.samples, response.sampleRate, 0.15, 0.2);
    expect(f0).toBeGreaterThan(261.63 * 0.98);
    expect(f0).toBeLessThan(261.63 * 1.02);
  });

  it('A4 渲染后的 F0 ≈ 440 Hz（2% 容差）', () => {
    const project = makeProject({
      notes: [makeNote({ id: 'a', start: 0, length: 480, midi: 69, lyric: 'ら' })],
    });
    const { response } = executeRenderRequest(renderRequest(project));
    if (!response.ok || response.kind !== 'samples') throw new Error('渲染失败');
    const f0 = estimateF0(response.samples, response.sampleRate, 0.15, 0.2);
    expect(f0).toBeGreaterThan(440 * 0.98);
    expect(f0).toBeLessThan(440 * 1.02);
  });
});

/**
 * 1000 音符 / 3 分钟整曲渲染预算（预算 ≤5 s）。
 * 参考机：Snapdragon X Elite / Windows 11 / Node 26（实测约 1 s）。
 */
describe('音频性能：3 分钟 / 1000 音符渲染', () => {
  it('整曲渲染在 5 秒预算内', () => {
    const notes = Array.from({ length: 1000 }, (_, index) => ({
      id: `n-${index}`,
      start: index * 173,
      length: 115,
      midi: 55 + (index % 18),
      lyric: ['か', 'き', 'く', 'け', 'こ', 'ら', 'り', 'る'][index % 8] as string,
      velocity: 1,
    }));
    const endTick = 1000 * 173;
    const project = makeProject({ notes, endTick, tempoMap: [{ tick: 0, bpm: 120 }] });
    expect(project.notes.length).toBe(1000);
    expect((endTick / (2 * PPQ)) * 1).toBeGreaterThan(170); // 约 180 秒

    const started = performance.now();
    const { response } = executeRenderRequest(renderRequest(project));
    const elapsed = performance.now() - started;

    expect(response.ok).toBe(true);
    if (!response.ok || response.kind !== 'samples') throw new Error('渲染失败');
    expect(response.planDuration).toBeGreaterThan(179);
    expect(elapsed).toBeLessThan(5000);
    // 记录到输出，便于人工核对（不参与断言）
    console.warn(
      `1000 音符 / ${response.planDuration.toFixed(1)} s 渲染耗时 ${elapsed.toFixed(0)} ms`,
    );
  }, 30_000);
});
