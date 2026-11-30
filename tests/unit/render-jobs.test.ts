import { describe, expect, it } from 'vitest';
import { VOICES } from '@monoiar/beepblips';
import { executeRenderRequest, sliceForWav } from '../../src/audio/renderJobs';
import type { RenderRequest } from '../../src/audio/protocol';
import { parseWav } from '../fixtures/wav';
import { makeNote, makeProject } from '../fixtures/projects';

const bibi = VOICES.bibi;
if (!bibi) throw new Error('缺少 bibi');

const options = { sampleRate: 44100 as const, normalize: true, seed: 0 as const };

function request(overrides: Partial<RenderRequest> = {}): RenderRequest {
  return {
    id: 1,
    type: 'render',
    project: makeProject({ notes: [makeNote({ id: 'a', start: 0, length: 480, midi: 60 })] }),
    voice: bibi,
    options,
    ...overrides,
  } as RenderRequest;
}

describe('Worker 渲染任务', () => {
  it('渲染采样并给出时长（含 transferable）', () => {
    const { response, transfer } = executeRenderRequest(request());
    expect(response.ok).toBe(true);
    if (!response.ok || response.kind !== 'samples') throw new Error('unexpected');
    expect(response.sampleRate).toBe(44100);
    expect(response.samples.length).toBeGreaterThan(0);
    expect(response.duration).toBeCloseTo(response.samples.length / 44100, 9);
    expect(response.planDuration).toBeCloseTo(16, 6);
    expect(transfer).toHaveLength(1);
  });

  it('按工程 settings.engine 选择渲染引擎', () => {
    const project = makeProject({ notes: [makeNote({ id: 'a', lyric: 'し' })] });
    const ext = executeRenderRequest(request({ project }));
    const classic = executeRenderRequest(
      request({ project: { ...project, settings: { ...project.settings, engine: 'beepblips' } } }),
    );
    expect(ext.response.ok).toBe(true);
    expect(classic.response.ok).toBe(true);
    if (!ext.response.ok || ext.response.kind !== 'samples') throw new Error('unexpected');
    if (!classic.response.ok || classic.response.kind !== 'samples') throw new Error('unexpected');
    const extSamples = ext.response.samples;
    const classicSamples = classic.response.samples;
    expect(extSamples.length).toBe(classicSamples.length);
    expect(extSamples.some((value, index) => value !== classicSamples[index])).toBe(true);
  });

  it('无发声音符时返回 NO_AUDIO 错误而不是空音频', () => {
    const { response } = executeRenderRequest(
      request({ project: makeProject({ notes: [makeNote({ id: 'a', lyric: 'っ' })] }) }),
    );
    expect(response.ok).toBe(false);
    if (response.ok) throw new Error('expected error');
    expect(response.error.code).toBe('NO_AUDIO');
  });

  it('非法工程在 Worker 内被拒绝', () => {
    const bad = makeProject({
      notes: [
        makeNote({ id: 'a', start: 0, length: 480 }),
        makeNote({ id: 'b', start: 100, length: 480 }),
      ],
    });
    const { response } = executeRenderRequest(request({ project: bad }));
    expect(response.ok).toBe(false);
    if (response.ok) throw new Error('expected error');
    expect(response.error.code).toBe('PROJECT_INVALID');
  });

  it('WAV 请求：头正确、应用主增益、字节可传输', () => {
    const { response, transfer } = executeRenderRequest(
      request({ type: 'wav', options: { ...options, masterGain: 0.5 } } as Partial<RenderRequest>),
    );
    expect(response.ok).toBe(true);
    if (!response.ok || response.kind !== 'wav') throw new Error('unexpected');
    const parsed = parseWav(response.bytes);
    expect(parsed.audioFormat).toBe(1);
    expect(parsed.channels).toBe(1);
    expect(parsed.sampleRate).toBe(44100);
    expect(parsed.bitsPerSample).toBe(16);
    expect(transfer).toHaveLength(1);
  });

  it('区间导出按 tempo map 切片并加淡入淡出', () => {
    const project = makeProject({
      notes: [
        makeNote({ id: 'a', start: 0, length: 480 }),
        makeNote({ id: 'b', start: 480, length: 480 }),
      ],
    });
    const { response } = executeRenderRequest(
      request({
        type: 'wav',
        project,
        // 120 BPM：480 ticks = 0.5 s
        options: { ...options, masterGain: 1, range: { startTick: 480, endTick: 960 } },
      } as Partial<RenderRequest>),
    );
    if (!response.ok || response.kind !== 'wav') throw new Error('unexpected');
    // 0.5 s @44100 = 22050 采样
    expect(response.duration).toBeCloseTo(0.5, 2);
    const parsed = parseWav(response.bytes);
    expect(parsed.samples.length).toBeGreaterThan(21000);
    // 首尾被打淡：第一个采样接近 0
    expect(Math.abs(parsed.samples[0] ?? 0)).toBeLessThan(2000);
  });

  it('确定性：相同请求产生相同字节', () => {
    // 用 2 秒的短工程即可验证字节一致，避免拖慢整个测试套件。
    const project = makeProject({
      notes: [makeNote({ id: 'a', start: 0, length: 480 })],
      endTick: 960,
    });
    const options2 = { ...options, masterGain: 1 };
    const first = executeRenderRequest(
      request({ type: 'wav', project, options: options2 } as Partial<RenderRequest>),
    );
    const second = executeRenderRequest(
      request({ type: 'wav', project, options: options2 } as Partial<RenderRequest>),
    );
    if (!first.response.ok || first.response.kind !== 'wav') throw new Error('unexpected');
    if (!second.response.ok || second.response.kind !== 'wav') throw new Error('unexpected');
    expect(first.response.bytes).toEqual(second.response.bytes);
  }, 30_000);
});

describe('WAV 切片与主增益', () => {
  it('主增益与钳制', () => {
    const samples = new Float32Array([0.5, -0.5, 2, -2]);
    const out = sliceForWav(samples, 44100, null, 0.5);
    expect(Array.from(out)).toEqual([0.25, -0.25, 1, -1]);
  });

  it('无区间时不加淡入淡出', () => {
    const samples = new Float32Array([1, 1, 1, 1]);
    const out = sliceForWav(samples, 44100, null, 1);
    expect(Array.from(out)).toEqual([1, 1, 1, 1]);
  });

  it('区间超出范围时按可用长度裁剪', () => {
    const samples = new Float32Array(100).fill(1);
    const out = sliceForWav(samples, 1000, { startSeconds: 0.05, endSeconds: 1 }, 1);
    expect(out.length).toBe(50);
  });
});
