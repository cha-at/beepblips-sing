import { describe, expect, it } from 'vitest';
import { VOICES } from '@monoiar/beepblips-ext';
import {
  MAX_BBVB_BYTES,
  parseVoicebank,
  parseVoicebankBytes,
  validateVoicebank,
  voicebanksEqual,
} from '../../src/domain/voicebank/validate';
import { BUILTIN_ENTRIES, findBuiltin, placeholderEntry } from '../../src/domain/voicebank/builtin';
import type { Voicebank } from '../../src/domain/voicebank/types';

const reso = VOICES.reso;
if (!reso) throw new Error('缺少 reso');

function record(overrides: Partial<Voicebank> = {}): Voicebank {
  return {
    format: 'bbvb',
    version: 1,
    barcode: 'my-voice',
    name: '我的音色',
    engine: { name: 'beepblips', version: '1.0.0' },
    voice: structuredClone(reso) as Voicebank['voice'],
    ...overrides,
  };
}

describe('.bbvb 校验', () => {
  it('合法记录通过并保留规格字段', () => {
    const result = validateVoicebank(record({ description: '测试', license: 'MIT' }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.voicebank.barcode).toBe('my-voice');
      expect(result.voicebank.license).toBe('MIT');
      expect(result.warnings).toEqual([]);
    }
  });

  it('拒绝错误格式/版本/barcode/名称', () => {
    for (const bad of [
      record({ format: 'other' as never }),
      record({ version: 2 as never }),
      record({ barcode: 'Bad Slug' }),
      record({ barcode: 'builtin-x' }),
      record({ name: '  ' }),
      record({ name: 'x'.repeat(65) }),
    ]) {
      expect(validateVoicebank(bad).ok).toBe(false);
    }
  });

  it('缺少必填 voice 字段或越界都报错并给出字段路径', () => {
    const missing = structuredClone(reso) as Record<string, unknown>;
    delete missing.breath;
    const missingResult = validateVoicebank(record({ voice: missing as never }));
    expect(missingResult.ok).toBe(false);
    if (!missingResult.ok) {
      expect(missingResult.errors.map((issue) => issue.path)).toContain('voice.breath');
    }

    const outOfRange = { ...structuredClone(reso), register: 500 } as Voicebank['voice'];
    const rangeResult = validateVoicebank(record({ voice: outOfRange }));
    expect(rangeResult.ok).toBe(false);
    if (!rangeResult.ok) {
      expect(rangeResult.errors.map((issue) => issue.code)).toContain('BBVB_VOICE_RANGE');
    }
  });

  it('嵌套对象与 vowels 校验', () => {
    const badVibrato = {
      ...structuredClone(reso),
      vibrato: { rate: -1, depth: 1, onset: 0 },
    } as Voicebank['voice'];
    expect(validateVoicebank(record({ voice: badVibrato })).ok).toBe(false);

    const badContours = {
      ...structuredClone(reso),
      contours: { ...reso.contours, decline: [1] },
    } as unknown as Voicebank['voice'];
    expect(validateVoicebank(record({ voice: badContours })).ok).toBe(false);

    const badVowels = {
      ...structuredClone(reso),
      vowels: { a: [1, 2, -3] },
    } as Voicebank['voice'];
    expect(validateVoicebank(record({ voice: badVowels })).ok).toBe(false);

    const goodVowels = {
      ...structuredClone(reso),
      vowels: { a: [800, 1200, 2500] },
    } as Voicebank['voice'];
    expect(validateVoicebank(record({ voice: goodVowels })).ok).toBe(true);
  });

  it('engine 名称/版本与兼容性警告', () => {
    expect(
      validateVoicebank(record({ engine: { name: 'other' as never, version: '1.0.0' } })).ok,
    ).toBe(false);
    expect(validateVoicebank(record({ engine: { name: 'beepblips', version: 'abc' } })).ok).toBe(
      false,
    );
    const other = validateVoicebank(record({ engine: { name: 'beepblips', version: '2.0.0' } }));
    expect(other.ok).toBe(true);
    if (other.ok)
      expect(other.warnings.map((warning) => warning.code)).toContain('BBVB_ENGINE_VERSION');

    const ext = validateVoicebank(record({ engine: { name: 'beepblips-ext', version: '0.2.0' } }));
    expect(ext.ok).toBe(true);
    if (ext.ok)
      expect(ext.warnings.map((warning) => warning.code)).toContain('BBVB_ENGINE_VERSION');
  });

  it('未知字段只警告、原型污染键直接拒绝', () => {
    const unknown = validateVoicebank({ ...record(), extra: 1 });
    expect(unknown.ok).toBe(true);
    if (unknown.ok) expect(unknown.warnings.map((w) => w.code)).toContain('BBVB_UNKNOWN_FIELD');

    const proto = validateVoicebank(JSON.parse('{"__proto__": {"x": 1}}') as unknown);
    expect(proto.ok).toBe(false);
    if (!proto.ok) expect(proto.errors[0]?.code).toBe('BBVB_PROTO');
  });

  it('解析文本/字节，超限与损坏 JSON 都拒绝', () => {
    const ok = parseVoicebank(JSON.stringify(record()));
    expect(ok.ok).toBe(true);

    expect(parseVoicebank('{ not json').ok).toBe(false);
    const huge = new Uint8Array(MAX_BBVB_BYTES + 1);
    const tooLarge = parseVoicebankBytes(huge);
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.errors[0]?.code).toBe('BBVB_TOO_LARGE');
  });

  it('深度比较用于“已安装”判断', () => {
    expect(voicebanksEqual(record(), record())).toBe(true);
    expect(voicebanksEqual(record(), record({ name: '别的' }))).toBe(false);
  });
});

describe('内置音色', () => {
  it('10 个内置音色全部通过校验且 barcode 唯一', () => {
    expect(BUILTIN_ENTRIES).toHaveLength(10);
    const barcodes = BUILTIN_ENTRIES.map((entry) => entry.record.barcode);
    expect(new Set(barcodes).size).toBe(10);
    for (const entry of BUILTIN_ENTRIES) {
      const result = validateVoicebank(entry.record);
      expect(result.ok, entry.record.barcode).toBe(true);
    }
  });

  it('voice 与 ext VOICES 深度一致，engine.version 与包版本一致', () => {
    for (const entry of BUILTIN_ENTRIES) {
      const preset = VOICES[entry.record.barcode];
      expect(preset, entry.record.barcode).toBeDefined();
      expect(entry.record.voice).toEqual(preset);
      expect(entry.record.engine).toEqual({ name: 'beepblips-ext', version: '0.1.0' });
      expect(entry.record.license).toBe('MIT');
      expect(entry.origin).toBe('builtin');
    }
  });

  it('查找与占位音色', () => {
    expect(findBuiltin('reso')?.record.barcode).toBe('reso');
    expect(findBuiltin('nope')).toBeUndefined();
    expect(placeholderEntry()?.record.barcode).toBe('reso');
  });
});
