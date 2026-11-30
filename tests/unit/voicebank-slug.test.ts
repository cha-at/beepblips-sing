import { describe, expect, it } from 'vitest';
import {
  BUILTIN_BARCODES,
  isBuiltinBarcode,
  isValidSlug,
  suggestSlug,
  validateCustomSlug,
} from '../../src/domain/voicebank/slug';

describe('音色 barcode 规则', () => {
  it('接受合法 slug', () => {
    for (const slug of [
      'reso',
      'bibi',
      'my-voice',
      'voice-2026',
      '8bit',
      'kawaii-2',
      'a'.repeat(48),
    ]) {
      expect(isValidSlug(slug), slug).toBe(true);
    }
  });

  it('拒绝非法 slug', () => {
    for (const slug of [
      'MyVoice',
      '-voice',
      'voice-',
      'a--b',
      '123',
      'ab',
      '',
      'a'.repeat(49),
      'my_voice',
      'my voice',
    ]) {
      expect(isValidSlug(slug), slug).toBe(false);
    }
  });

  it('内置 barcode 是保留值', () => {
    expect(BUILTIN_BARCODES).toHaveLength(10);
    expect(BUILTIN_BARCODES).toContain('reso');
    expect(isBuiltinBarcode('reso')).toBe(true);
    expect(isBuiltinBarcode('8bit')).toBe(true);
    expect(isBuiltinBarcode('bibi')).toBe(false);
    expect(isBuiltinBarcode('my-voice')).toBe(false);
  });

  it('自定义 slug：格式、保留值与 builtin- 前缀', () => {
    expect(validateCustomSlug('my-voice')).toBeNull();
    expect(validateCustomSlug('Bibi')?.code).toBe('SLUG_FORMAT');
    expect(validateCustomSlug('reso')?.code).toBe('SLUG_RESERVED');
    expect(validateCustomSlug('bibi')).toBeNull();
    expect(validateCustomSlug('builtin-future')?.code).toBe('SLUG_PREFIX');
  });

  it('冲突时建议可用 slug', () => {
    const taken = new Set(['my-voice', 'my-voice-2']);
    expect(suggestSlug('my-voice', (candidate) => taken.has(candidate))).toBe('my-voice-3');
    expect(suggestSlug('!!!', () => false)).toBe('voice-2');
  });
});
