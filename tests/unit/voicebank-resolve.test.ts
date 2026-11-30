import { describe, expect, it } from 'vitest';
import { VoicebankLibrary } from '../../src/domain/voicebank/library';
import { resolveVoice } from '../../src/domain/voicebank/resolveVoice';
import { findBuiltin } from '../../src/domain/voicebank/builtin';
import type { Voicebank } from '../../src/domain/voicebank/types';

describe('音色解析（工程 barcode → Voice）', () => {
  it('内置音色命中，缺失时回退 reso 占位', () => {
    const library = new VoicebankLibrary();
    const reso = findBuiltin('reso');
    expect(reso).toBeDefined();

    const resolved = resolveVoice(library, 'reso');
    expect(resolved.missing).toBeNull();
    expect(resolved.voice).toEqual(reso?.record.voice);

    const missing = resolveVoice(library, 'not-installed');
    expect(missing.missing).toBe('not-installed');
    expect(missing.voice).toEqual(reso?.record.voice);
  });

  it('旧 barcode bibi 视为缺失，回退 reso', () => {
    const library = new VoicebankLibrary();
    const reso = findBuiltin('reso');
    const legacy = resolveVoice(library, 'bibi');
    expect(legacy.missing).toBe('bibi');
    expect(legacy.voice).toEqual(reso?.record.voice);
  });

  it('自定义音色按工程 barcode 命中（不再错误回退占位）', async () => {
    const library = new VoicebankLibrary();
    const warm = findBuiltin('warm');
    if (!warm) throw new Error('缺少 warm');
    const custom: Voicebank = {
      ...warm.record,
      barcode: 'my-voice',
      name: '我的音色',
      voice: structuredClone(warm.record.voice),
    };
    const outcome = await library.importRecord(custom);
    expect(outcome.status).toBe('added');

    const resolved = resolveVoice(library, 'my-voice');
    expect(resolved.missing).toBeNull();
    expect(resolved.voice).toEqual(custom.voice);
  });
});
