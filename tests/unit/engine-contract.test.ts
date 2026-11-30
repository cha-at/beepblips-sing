import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import {
  VOICES as baseVoices,
  VOWELS as baseVowels,
  analyze as baseAnalyze,
  defineVoice as baseDefineVoice,
  render as baseRender,
  toWav as baseToWav,
} from '@monoiar/beepblips';
import {
  VOICES as extVoices,
  VOWELS as extVowels,
  analyze as extAnalyze,
  defineVoice as extDefineVoice,
  render as extRender,
  sing as extSing,
  toWav as extToWav,
} from '@monoiar/beepblips-ext';
import { ENGINE_META, ENGINE_ORDER, getEngine } from '../../src/engine';
import { parseWav } from '../fixtures/wav';

const require = createRequire(import.meta.url);
const basePkg = require('@monoiar/beepblips/package.json') as { version: string };
const extPkg = require('@monoiar/beepblips-ext/package.json') as { version: string };

const EXPECTED_BARCODES = [
  '8bit',
  'cat',
  'ghost',
  'giant',
  'radio',
  'robot',
  'squeak',
  'villain',
  'warm',
];

function handPlan(register: number, version: 1 | 2) {
  return {
    version,
    ...(version === 2 ? { tempo: 2 } : {}),
    duration: 0.6,
    text: 'か',
    events: [
      {
        kind: 'syl' as const,
        t0: 0,
        t1: 0.5,
        text: 'か',
        vowels: ['a'],
        onset: { type: 'none' as const },
        pitch: [60 - register],
        amp: 1,
        jitter: 0,
      },
    ],
  };
}

describe('引擎版本与注册表', () => {
  it('meta 版本与安装包 package.json 一致', () => {
    expect(ENGINE_META['beepblips-ext'].version).toBe(extPkg.version);
    expect(ENGINE_META.beepblips.version).toBe(basePkg.version);
    expect(ENGINE_META['beepblips-ext'].packageName).toBe('@monoiar/beepblips-ext');
    expect(ENGINE_META.beepblips.packageName).toBe('@monoiar/beepblips');
  });

  it('注册表按 id 返回正确能力', () => {
    expect(ENGINE_ORDER).toEqual(['beepblips-ext', 'beepblips']);
    expect(getEngine('beepblips-ext').capabilities).toMatchObject({
      planVersion: 2,
      pitchCurve: true,
      glide: true,
      tie: true,
      phonemes: true,
    });
    expect(getEngine('beepblips').capabilities).toMatchObject({
      planVersion: 1,
      pitchCurve: false,
      glide: false,
      tie: false,
      phonemes: false,
    });
  });
});

describe('两引擎公共 API', () => {
  it('导出函数与预设表', () => {
    for (const api of [baseAnalyze, baseRender, baseToWav, baseDefineVoice]) {
      expect(typeof api).toBe('function');
    }
    for (const api of [extAnalyze, extRender, extToWav, extDefineVoice, extSing]) {
      expect(typeof api).toBe('function');
    }
    expect(baseVowels).toBeTypeOf('object');
    expect(extVowels).toBeTypeOf('object');
  });

  it('两代引擎各有 10 个预设；bibi 与 reso 数值完全一致', () => {
    expect(Object.keys(baseVoices).sort()).toEqual([...EXPECTED_BARCODES, 'bibi'].sort());
    expect(Object.keys(extVoices).sort()).toEqual([...EXPECTED_BARCODES, 'reso'].sort());
    expect(baseVoices.bibi).toEqual(extVoices.reso);
  });

  it('Plan 版本：classic v1，ext v2', () => {
    expect(baseAnalyze('か', { mode: 'text' }).version).toBe(1);
    const extPlan = extAnalyze('か', { mode: 'text' });
    expect(extPlan.version).toBe(2);
    expect(extPlan.events.some((event) => event.kind === 'syl' && event.phonemes)).toBe(true);
  });

  it('手写 Plan v1 在两个引擎都能渲染且确定', () => {
    for (const [name, voice, render] of [
      ['classic', baseVoices.bibi, baseRender],
      ['ext', extVoices.reso, extRender],
    ] as const) {
      const first = render(handPlan(voice.register, 1), {
        voice,
        sampleRate: 22050,
        seed: 0,
        normalize: false,
      });
      const second = render(handPlan(voice.register, 1), {
        voice,
        sampleRate: 22050,
        seed: 0,
        normalize: false,
      });
      expect(first.samples.length, name).toBeGreaterThan(0);
      expect(first.samples.length).toBe(second.samples.length);
      expect(first.samples.every((value, index) => value === second.samples[index])).toBe(true);
    }
  });

  it('ext 接受 Plan v2 的 pitchCurve/glide/tie', () => {
    const voice = extVoices.reso;
    const plan = {
      ...handPlan(voice.register, 2),
      duration: 1,
      events: [
        {
          ...handPlan(voice.register, 2).events[0],
          pitchCurve: [
            [0, 60 - voice.register],
            [0.5, 62 - voice.register],
            [1, 60 - voice.register],
          ],
          glide: 0.06,
        },
      ],
    };
    const result = extRender(plan as never, {
      voice,
      sampleRate: 22050,
      seed: 0,
      normalize: false,
    });
    expect(result.samples.length).toBeGreaterThan(0);
  });

  it('toWav 生成单声道 16-bit PCM 头', () => {
    for (const [voice, render, toWav] of [
      [baseVoices.bibi, baseRender, baseToWav],
      [extVoices.reso, extRender, extToWav],
    ] as const) {
      const { samples } = render(handPlan(voice.register, 1), {
        voice,
        sampleRate: 44100,
        seed: 0,
      });
      const parsed = parseWav(toWav(samples, 44100));
      expect(parsed.audioFormat).toBe(1);
      expect(parsed.channels).toBe(1);
      expect(parsed.bitsPerSample).toBe(16);
      expect(parsed.sampleRate).toBe(44100);
      expect(parsed.dataSize).toBe(samples.length * 2);
    }
  });

  it('defineVoice 在预设基础上覆盖字段', () => {
    expect(baseDefineVoice({ breath: 0.5 }, 'bibi').breath).toBe(0.5);
    expect(extDefineVoice({ breath: 0.5 }, 'reso').breath).toBe(0.5);
  });

  it('非法 Plan 抛出带 code 的引擎错误', () => {
    const voice = extVoices.reso;
    let caught: unknown;
    try {
      extRender({ version: 3, duration: 1, events: [] } as never, { voice });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TypeError);
    expect((caught as { code?: string }).code).toBe('BEEP_PLAN_VERSION');
  });
});
