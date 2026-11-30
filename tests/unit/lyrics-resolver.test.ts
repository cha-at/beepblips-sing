import { describe, expect, it } from 'vitest';
import { DEFAULT_ENGINE, type EngineId } from '../../src/engine';
import { LyricCache } from '../../src/domain/lyrics/cache';
import { normalizeLyric } from '../../src/domain/lyrics/normalize';
import { isRomajiToken, romajiToKana } from '../../src/domain/lyrics/romaji';
import { isPinyinToken, resolveLyric } from '../../src/domain/lyrics/resolver';
import { isSyllable } from '../../src/domain/lyrics/types';

const engine = DEFAULT_ENGINE;
const ja = { language: 'ja' as const, engine };
const zh = { language: 'zh' as const, engine };
const auto = { language: 'auto' as const, engine };

function syll(raw: string, options: { language: 'auto' | 'ja' | 'zh'; engine?: EngineId }) {
  const resolution = resolveLyric(raw, { engine: DEFAULT_ENGINE, ...options });
  if (!isSyllable(resolution)) throw new Error(`${raw} 不是音节：${resolution.kind}`);
  return resolution;
}

describe('歌词解析', () => {
  it('假名：平假名/片假名/拗音/ん', () => {
    const ka = syll('か', ja);
    expect(ka.source).toBe('kana');
    expect(ka.vowels).toEqual(['a']);
    expect(ka.onset.type).toBe('stop');
    expect(ka.moras).toBe(1);

    const katakana = syll('カ', ja);
    expect(katakana.vowels).toEqual(['a']);

    const kya = syll('きゃ', ja);
    expect(kya.vowels).toEqual(['a']);

    const n = syll('ん', ja);
    expect(n.nasalOnly).toBe(true);
  });

  it('罗马音在 ja 模式映射假名（不走拼音）', () => {
    for (const [romaji, vowel] of [
      ['ku', 'u'],
      ['shi', 'i'],
      ['chi', 'i'],
      ['tsu', 'u'],
      ['nyo', 'o'],
    ] as const) {
      const resolution = syll(romaji, ja);
      expect(resolution.source, romaji).toBe('romaji');
      expect(resolution.vowels[0], romaji).toBe(vowel);
    }
    const nasal = syll('n', ja);
    expect(nasal.nasalOnly).toBe(true);
  });

  it('罗马音表大小写不敏感、全角转半角', () => {
    expect(isRomajiToken('KU')).toBe(true);
    expect(isRomajiToken('ｋｕ')).toBe(true);
    expect(romajiToKana('Shi')).toBe('し');
    expect(romajiToKana('zzz')).toBeNull();
    expect(syll('Kya', ja).source).toBe('romaji');
  });

  it('拼音在 zh 模式解析并保留声调', () => {
    const ni = syll('ni3', zh);
    expect(ni.source).toBe('pinyin');
    expect(ni.vowels).toEqual(['i']);
    expect(ni.tone).toBe(3);

    const wo = syll('wo', zh);
    expect(wo.tone).toBe(0);

    expect(isPinyinToken('tsu', engine)).toBe(false);
    expect(isPinyinToken('ni3', engine)).toBe(true);
  });

  it('auto：假名优先，其次“有效罗马音非拼音”，再拼音', () => {
    expect(syll('か', auto).source).toBe('kana');
    expect(syll('tsu', auto).source).toBe('romaji');
    expect(syll('ni3', auto).source).toBe('pinyin');
    // ku 同时是有效拼音与罗马音 → auto 按拼音优先
    expect(syll('ku', auto).source).toBe('pinyin');
  });

  it('拼音模式下无法解析的 ASCII 回退并标记', () => {
    const resolution = syll('hello', zh);
    expect(resolution.source).toBe('fallback');
    expect(resolution.warnings.map((w) => w.code)).toContain('LYRIC_UNSUPPORTED');
  });

  it('汉字/英文回退到引擎默认读音并标记', () => {
    const kanji = syll('漢字', auto);
    expect(kanji.source).toBe('fallback');
    expect(kanji.warnings.map((w) => w.code)).toContain('LYRIC_UNSUPPORTED');
    expect(kanji.vowels.length).toBeGreaterThan(0);

    const english = syll('hello', ja);
    expect(english.source).toBe('fallback');
  });

  it('空歌词保留空状态并按 a 占位', () => {
    const empty = syll('   ', auto);
    expect(empty.source).toBe('placeholder');
    expect(empty.text).toBe('');
    expect(empty.vowels).toEqual(['a']);
    expect(empty.warnings.map((w) => w.code)).toContain('LYRIC_EMPTY');
  });

  it('多音节 token 只取第一个并警告', () => {
    const resolution = syll('かき', ja);
    expect(resolution.text).toBe('かき');
    expect(resolution.vowels).toEqual(['a']);
    expect(resolution.warnings.map((w) => w.code)).toContain('LYRIC_AMBIGUOUS');
  });

  it('特殊歌词：R/っ/ー/+/- 与 VCV', () => {
    expect(resolveLyric('R', ja).kind).toBe('silent');
    expect(resolveLyric('r', ja).kind).toBe('silent');

    const vcvRest = resolveLyric('i R', ja);
    expect(vcvRest.kind).toBe('silent');
    if (vcvRest.kind === 'silent') expect(vcvRest.reason).toBe('vcv-rest');

    const sokuon = resolveLyric('っ', ja);
    expect(sokuon.kind).toBe('silent');
    if (sokuon.kind === 'silent') expect(sokuon.reason).toBe('sokuon');

    const longVowel = resolveLyric('ー', ja);
    expect(longVowel.kind).toBe('continuation');
    if (longVowel.kind === 'continuation') expect(longVowel.reason).toBe('long-vowel');

    expect(resolveLyric('+', ja).kind).toBe('continuation');
    expect(resolveLyric('-', ja).kind).toBe('continuation');
  });

  it('VCV 取最后一个 token', () => {
    expect(normalizeLyric('a か').token).toBe('か');
    expect(normalizeLyric('N ん').token).toBe('ん');
    expect(normalizeLyric('a か').vcvPrefixes).toBe(1);
    expect(syll('a kya', ja).vowels).toEqual(['a']);
  });

  it('规范化：控制字符、超长截断、NFC', () => {
    const control = normalizeLyric('か\u0001き');
    expect(control.controlStripped).toBe(true);
    expect(control.token).toBe('き');

    const long = normalizeLyric('あ'.repeat(40));
    expect(long.truncated).toBe(true);
    expect([...long.token].length).toBe(32);

    expect(normalizeLyric('ｶﾞ').raw).toBe('ｶﾞ'.normalize('NFC'));
  });

  it('缓存：同 token 同语言返回同一对象，不同语言分开缓存', () => {
    const cache = new LyricCache();
    const first = cache.resolve('ku', ja);
    const second = cache.resolve('ku', ja);
    expect(second).toBe(first);
    const autoResult = cache.resolve('ku', auto);
    expect(autoResult).not.toBe(first);
    expect(cache.size).toBe(2);
    cache.clear();
    expect(cache.size).toBe(0);
  });

  it('确定性：同一 token 在同一模式下结果一致', () => {
    const a = resolveLyric('にゃ', ja);
    const b = resolveLyric('にゃ', ja);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('ext 解析带音素细节，classic 不带', () => {
    const ext = syll('し', { language: 'ja', engine: 'beepblips-ext' });
    expect(ext.phonemes?.onset.symbol).toBe('ɕ');
    expect(ext.phonemes?.onset.place).toBe('alveolo-palatal');

    const classic = syll('し', { language: 'ja', engine: 'beepblips' });
    expect(classic.phonemes).toBeUndefined();
  });

  it('解析缓存按引擎分开', () => {
    const cache = new LyricCache();
    const ext = cache.resolve('か', { language: 'ja', engine: 'beepblips-ext' });
    const classic = cache.resolve('か', { language: 'ja', engine: 'beepblips' });
    expect(classic).not.toBe(ext);
    expect(cache.size).toBe(2);
  });
});
