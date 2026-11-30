import { describe, expect, it } from 'vitest';
import { VOICES } from '@monoiar/beepblips';
import {
  createDraft,
  draftToRecord,
  isNonEffectiveField,
  validateDraft,
} from '../../src/domain/voicebank/draft';

const bibi = VOICES.bibi;
if (!bibi) throw new Error('缺少 bibi');

function draft() {
  return createDraft(bibi!, { barcode: 'my-air', name: '我的气声' });
}

describe('音色草稿与校验', () => {
  it('从预设创建草稿并保持数值', () => {
    const value = draft();
    expect(value.voice.register).toBe('74');
    expect(value.voice.breath).toBe(String(bibi!.breath));
    expect(value.voice.source).toBe(bibi!.source);
    expect(value.voice.vowels).toEqual([]);
    expect(value.name).toBe('我的气声');
  });

  it('合法草稿转换出完整 voice', () => {
    const value = draft();
    const result = validateDraft(value);
    expect(result.ok).toBe(true);
    expect(result.voice).toMatchObject({
      register: bibi!.register,
      breath: bibi!.breath,
      source: bibi!.source,
    });
    expect(result.voice?.vibrato).toEqual(bibi!.vibrato);
    expect(result.voice?.contours.decline).toEqual(bibi!.contours.decline);
  });

  it('逐字段错误：空值、非数字、越界', () => {
    const value = draft();
    value.voice.breath = '';
    value.voice.tilt = 'abc';
    value.voice.gain = '99';
    const result = validateDraft(value);
    expect(result.ok).toBe(false);
    expect(result.errors['voice.breath']).toBe('必填');
    expect(result.errors['voice.tilt']).toBe('必须是数字');
    expect(result.errors['voice.gain']).toContain('范围');
  });

  it('vibrato/articulation/contours 也校验', () => {
    const value = draft();
    value.voice.vibrato.depth = '1';
    value.voice.articulation.attack = '0';
    value.voice.contours.comma = 'x';
    const result = validateDraft(value);
    expect(result.ok).toBe(false);
    expect(result.errors['voice.vibrato.depth']).toContain('范围');
    expect(result.errors['voice.articulation.attack']).toBeDefined();
    expect(result.errors['voice.contours.comma']).toBe('必须是数字');
  });

  it('vowels 子表校验并写入', () => {
    const value = draft();
    value.voice.vowels = [
      { key: 'a', f1: '800', f2: '1200', f3: '2500' },
      { key: '', f1: '1', f2: '1', f3: '1' },
      { key: 'i', f1: '-1', f2: '1', f3: '1' },
    ];
    const result = validateDraft(value);
    expect(result.ok).toBe(false);
    expect(result.errors['voice.vowels.1.key']).toBe('元音名不能为空');
    expect(result.errors['voice.vowels.2']).toContain('正数');

    const fixed = draft();
    fixed.voice.vowels = [{ key: 'a', f1: '800', f2: '1200', f3: '2500' }];
    const ok = validateDraft(fixed);
    expect(ok.ok).toBe(true);
    expect(ok.voice?.vowels).toEqual({ a: [800, 1200, 2500] });
  });

  it('barcode/name 通过整体校验（保留名/非法名报错）', () => {
    const reserved = draft();
    reserved.barcode = 'reso';
    expect(validateDraft(reserved).ok).toBe(false);

    const noName = draft();
    noName.name = '  ';
    const result = validateDraft(noName);
    expect(result.ok).toBe(false);
    expect(Object.keys(result.errors).some((key) => key.includes('name'))).toBe(true);
  });

  it('draftToRecord 写入元数据与时间戳', () => {
    const value = draft();
    value.description = '测试音色';
    value.author = 'me';
    const validated = validateDraft(value);
    const record = draftToRecord(value, validated.voice!);
    expect(record.barcode).toBe('my-air');
    expect(record.description).toBe('测试音色');
    expect(record.author).toBe('me');
    expect(record.license).toBeUndefined();
    expect(record.createdAt).toBeTruthy();
    expect(record.engine).toEqual({ name: 'beepblips-ext', version: '0.1.0' });
  });

  it('标注不生效字段', () => {
    expect(isNonEffectiveField('register')).toBe(true);
    expect(isNonEffectiveField('contours.comma')).toBe(true);
    expect(isNonEffectiveField('breath')).toBe(false);
    expect(isNonEffectiveField('vibrato.depth')).toBe(false);
  });
});
