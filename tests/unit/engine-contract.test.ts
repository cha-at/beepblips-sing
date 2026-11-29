import { describe, expect, it } from 'vitest';
import {
  VOICES,
  VOWELS,
  analyze,
  defineVoice,
  render,
  toWav,
  type Plan,
  type RenderablePlan,
} from '@monoiar/beepblips';
import { parseWav } from '../fixtures/wav';

/** 引擎契约：只依赖公共导出与 Plan v1 形状（引擎边界）。 */
const EXPECTED_VOICES = [
  '8bit',
  'bibi',
  'cat',
  'ghost',
  'giant',
  'radio',
  'robot',
  'squeak',
  'villain',
  'warm',
];

describe('@monoiar/beepblips 契约', () => {
  it('导出公共 API', () => {
    expect(typeof analyze).toBe('function');
    expect(typeof render).toBe('function');
    expect(typeof toWav).toBe('function');
    expect(typeof defineVoice).toBe('function');
    expect(VOICES).toBeTypeOf('object');
    expect(VOWELS).toBeTypeOf('object');
  });

  it('VOICES 恰好 10 个且名称与规格一致', () => {
    expect(Object.keys(VOICES).sort()).toEqual(EXPECTED_VOICES);
    for (const name of EXPECTED_VOICES) {
      const voice = VOICES[name];
      expect(voice, name).toBeDefined();
      expect(typeof voice?.register).toBe('number');
    }
  });

  it('analyze() 返回 Plan v1', () => {
    const plan: Plan = analyze('か', { mode: 'text' });
    expect(plan.version).toBe(1);
    expect(Array.isArray(plan.events)).toBe(true);
    expect(plan.events.length).toBeGreaterThan(0);
    expect(plan.duration).toBeGreaterThan(0);
  });

  it('手写最小 Plan 可渲染', () => {
    const voice = VOICES.bibi;
    if (!voice) throw new Error('缺少 bibi 音色');
    const plan: RenderablePlan = {
      version: 1,
      duration: 0.6,
      text: 'か',
      events: [
        {
          kind: 'syl',
          t0: 0,
          t1: 0.5,
          text: 'か',
          vowels: ['a'],
          onset: { type: 'none' },
          pitch: [60 - voice.register],
          amp: 1,
          jitter: 0,
        },
      ],
    };
    const result = render(plan, { voice, sampleRate: 22050, seed: 0, normalize: false });
    expect(result.sampleRate).toBe(22050);
    expect(result.samples.length).toBeGreaterThan(0);
    // 引擎在 plan.duration 之后还会输出释放/尾音，长度略大于 duration × 采样率。
    expect(result.samples.length).toBeGreaterThanOrEqual(Math.round(result.duration * 22050));
    expect(result.samples.length).toBeLessThan(Math.round((result.duration + 0.5) * 22050));
    expect(Array.from(result.samples.slice(0, 100)).every(Number.isFinite)).toBe(true);
  });

  it('toWav() 生成单声道 16-bit PCM 头', () => {
    const voice = VOICES.bibi;
    if (!voice) throw new Error('缺少 bibi 音色');
    const { samples } = render(
      {
        version: 1,
        duration: 0.25,
        events: [
          {
            kind: 'syl',
            t0: 0,
            t1: 0.2,
            vowels: ['a'],
            onset: { type: 'none' },
            pitch: [0],
            jitter: 0,
          },
        ],
      },
      { voice, sampleRate: 44100, seed: 0 },
    );
    const wav = toWav(samples, 44100);
    const parsed = parseWav(wav);
    expect(parsed.audioFormat).toBe(1);
    expect(parsed.channels).toBe(1);
    expect(parsed.bitsPerSample).toBe(16);
    expect(parsed.sampleRate).toBe(44100);
    expect(parsed.dataSize).toBe(samples.length * 2);
    expect(parsed.samples.length).toBe(samples.length);
  });

  it('defineVoice() 在预设基础上覆盖字段', () => {
    const voice = defineVoice({ breath: 0.5 }, 'bibi');
    expect(voice.breath).toBe(0.5);
    expect(voice.register).toBe(VOICES.bibi?.register);
  });

  it('非法 Plan 抛出带 BEEP_PLAN code 的引擎错误', () => {
    const voice = VOICES.bibi;
    if (!voice) throw new Error('缺少 bibi 音色');
    const badPlan = { version: 2, duration: 1, events: [] } as unknown as RenderablePlan;
    let caught: unknown;
    try {
      render(badPlan, { voice });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TypeError);
    expect((caught as { code?: string }).code).toBe('BEEP_PLAN');
  });

  it('时间范围非法的 Plan 被拒绝', () => {
    const voice = VOICES.bibi;
    if (!voice) throw new Error('缺少 bibi 音色');
    expect(() =>
      render(
        {
          version: 1,
          duration: 1,
          events: [{ kind: 'syl', t0: 0.5, t1: 0.2, vowels: ['a'], onset: { type: 'none' } }],
        },
        { voice },
      ),
    ).toThrowError(/invalid time range/);
  });
});
