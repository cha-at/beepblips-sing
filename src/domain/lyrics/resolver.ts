import {
  getEngine,
  type AnalyzedSyllable,
  type EngineAnalyzedPlan,
  type EngineId,
  type VowelName,
} from '../../engine';
import type { LyricLanguage } from '../project/types';
import type { AppWarning } from '../warnings';
import { normalizeLyric } from './normalize';
import { isRomajiToken, romajiToKana } from './romaji';
import type {
  ContinuationResolution,
  LyricResolution,
  SilentResolution,
  SyllableFields,
  SyllableResolution,
} from './types';

const KANA_PATTERN = /[\u3040-\u30ff\uff66-\uff9f]/;

export interface ResolveLyricOptions {
  /** 工程级歌词语言；决定 ASCII 走罗马音还是拼音。 */
  language: LyricLanguage;
  /** 工程级合成引擎；决定用哪套解析器（音素/onset 类型不同）。 */
  engine: EngineId;
}

/** 判断文本是否包含假名（平假名/片假名/半角片假名）。 */
export function containsKana(text: string): boolean {
  return KANA_PATTERN.test(text);
}

function firstSyllable(plan: EngineAnalyzedPlan): AnalyzedSyllable | null {
  for (const event of plan.events) {
    if (event.kind === 'syl') return event;
  }
  return null;
}

function countSyllables(plan: EngineAnalyzedPlan): number {
  let count = 0;
  for (const event of plan.events) {
    if (event.kind === 'syl') count += 1;
  }
  return count;
}

function fieldsOf(event: AnalyzedSyllable): SyllableFields {
  const fields: SyllableFields = {
    vowels: [...event.vowels] as VowelName[],
    onset: { ...event.onset },
    coda: event.coda,
    jitter: event.jitter,
    tone: event.tone,
    kindOf: event.kindOf,
  };
  if (event.phonemes) fields.phonemes = event.phonemes;
  if (event.moras !== undefined) fields.moras = event.moras;
  if (event.nasalOnly !== undefined) fields.nasalOnly = event.nasalOnly;
  return fields;
}

/** 引擎 `a` 的中性字段，用于空歌词与无可发声音节的兜底。 */
const neutralFields = new Map<EngineId, SyllableFields>();

function getNeutralFields(engine: EngineId): SyllableFields {
  const cached = neutralFields.get(engine);
  if (cached) return cached;
  const syl = firstSyllable(getEngine(engine).analyze('a', { mode: 'text' }));
  const fields: SyllableFields = syl
    ? fieldsOf(syl)
    : {
        vowels: ['a'],
        onset: { type: 'none' },
        coda: null,
        jitter: 0,
        tone: null,
        kindOf: 'latin',
      };
  neutralFields.set(engine, fields);
  return fields;
}

const WARNING_UNSUPPORTED: AppWarning = {
  code: 'LYRIC_UNSUPPORTED',
  severity: 'warning',
  message: '非假名/拼音/罗马音歌词，已按引擎默认读音演唱。',
};

const WARNING_AMBIGUOUS: AppWarning = {
  code: 'LYRIC_AMBIGUOUS',
  severity: 'warning',
  message: '该歌词包含多个音节，只演唱第一个音节；建议拆分到多个音符。',
};

const WARNING_EMPTY: AppWarning = {
  code: 'LYRIC_EMPTY',
  severity: 'warning',
  message: '歌词为空，已按 a 占位演唱；可填写假名/拼音/罗马音。',
};

/** 拼音 token 是否有效：引擎必须给出 pinyin 音节且无警告。 */
export function isPinyinToken(token: string, engine: EngineId): boolean {
  if (token.length === 0) return false;
  const plan = getEngine(engine).analyze(token, { mode: 'pinyin' });
  if (plan.warnings.length > 0) return false;
  return plan.events.some((event) => event.kind === 'syl' && event.kindOf === 'pinyin');
}

function syllableResolution(
  token: string,
  source: SyllableResolution['source'],
  syl: AnalyzedSyllable | null,
  extraWarnings: AppWarning[],
  fallbackWarning: AppWarning | null,
  engine: EngineId,
): SyllableResolution {
  const warnings = [...extraWarnings];
  if (!syl) {
    if (fallbackWarning) warnings.push(fallbackWarning);
    return {
      kind: 'syllable',
      source,
      text: token,
      ...getNeutralFields(engine),
      warnings,
    };
  }
  if (fallbackWarning) warnings.push(fallbackWarning);
  return { kind: 'syllable', source, text: token, ...fieldsOf(syl), warnings };
}

function kanaResolution(
  token: string,
  source: 'kana' | 'romaji',
  extraWarnings: AppWarning[],
  engine: EngineId,
): SyllableResolution {
  const plan = getEngine(engine).analyze(token, { mode: 'text' });
  const syl = firstSyllable(plan);
  const warnings = [...extraWarnings];
  if (countSyllables(plan) > 1) warnings.push(WARNING_AMBIGUOUS);
  return syllableResolution(token, source, syl, warnings, syl ? null : WARNING_UNSUPPORTED, engine);
}

function pinyinResolution(
  token: string,
  extraWarnings: AppWarning[],
  engine: EngineId,
): SyllableResolution | null {
  const plan = getEngine(engine).analyze(token, { mode: 'pinyin' });
  if (plan.warnings.length > 0) return null;
  const syl = firstSyllable(plan);
  if (!syl || syl.kindOf !== 'pinyin') return null;
  const warnings = [...extraWarnings];
  if (countSyllables(plan) > 1) warnings.push(WARNING_AMBIGUOUS);
  return syllableResolution(token, 'pinyin', syl, warnings, null, engine);
}

function fallbackResolution(
  token: string,
  extraWarnings: AppWarning[],
  engine: EngineId,
): SyllableResolution {
  const syl = firstSyllable(getEngine(engine).analyze(token, { mode: 'auto' }));
  return syllableResolution(token, 'fallback', syl, extraWarnings, WARNING_UNSUPPORTED, engine);
}

/**
 * 解析单个歌词 token。
 * 判定顺序：空 → R → + → - → 单独 っ → 单独 ー → 假名 → 语言/罗马音/拼音 → 未支持。
 */
export function resolveLyric(raw: string, options: ResolveLyricOptions): LyricResolution {
  const normalized = normalizeLyric(raw);
  const { token, vcvPrefixes } = normalized;
  const { language, engine } = options;

  if (token.length === 0) {
    return {
      kind: 'syllable',
      source: 'placeholder',
      text: '',
      ...getNeutralFields(engine),
      warnings: [...normalized.warnings, WARNING_EMPTY],
    };
  }

  if (token === 'R' || token === 'r') {
    const warnings: AppWarning[] = [...normalized.warnings];
    const resolution: SilentResolution = {
      kind: 'silent',
      reason: vcvPrefixes > 0 ? 'vcv-rest' : 'rest',
      text: token,
      warnings,
    };
    if (vcvPrefixes > 0) {
      warnings.push({
        code: 'LYRIC_VCV_REST',
        severity: 'info',
        message: '已剥离 VCV 前缀，按休止处理',
      });
    }
    return resolution;
  }

  if (token === '+') {
    return {
      kind: 'continuation',
      reason: 'plus',
      text: token,
      warnings: [...normalized.warnings],
    } satisfies ContinuationResolution;
  }
  if (token === '-') {
    return {
      kind: 'continuation',
      reason: 'hyphen',
      text: token,
      warnings: [...normalized.warnings],
    } satisfies ContinuationResolution;
  }
  if (token === 'っ' || token === 'ッ') {
    return {
      kind: 'silent',
      reason: 'sokuon',
      text: token,
      warnings: [
        ...normalized.warnings,
        {
          code: 'LYRIC_SOKUON',
          severity: 'info',
          message: '单独促音按静音处理',
        },
      ],
    } satisfies SilentResolution;
  }
  if (token === 'ー') {
    return {
      kind: 'continuation',
      reason: 'long-vowel',
      text: token,
      warnings: [
        ...normalized.warnings,
        {
          code: 'LYRIC_LONG_VOWEL',
          severity: 'info',
          message: '长音符号沿用前一个音符的元音；不相邻时静音',
        },
      ],
    } satisfies ContinuationResolution;
  }

  if (containsKana(token)) {
    return kanaResolution(token, 'kana', normalized.warnings, engine);
  }

  if (language === 'ja') {
    const kana = romajiToKana(token);
    if (kana) return kanaResolution(kana, 'romaji', normalized.warnings, engine);
    return fallbackResolution(token, normalized.warnings, engine);
  }

  if (language === 'zh') {
    const pinyin = pinyinResolution(token, normalized.warnings, engine);
    if (pinyin) return pinyin;
    return fallbackResolution(token, normalized.warnings, engine);
  }

  // auto：先看“有效罗马音但非有效拼音”，否则拼音，再罗马音，最后未支持。
  const validRomaji = isRomajiToken(token);
  const validPinyin = isPinyinToken(token, engine);
  if (validRomaji && !validPinyin) {
    const kana = romajiToKana(token);
    if (kana) return kanaResolution(kana, 'romaji', normalized.warnings, engine);
  }
  if (validPinyin) {
    const pinyin = pinyinResolution(token, normalized.warnings, engine);
    if (pinyin) return pinyin;
  }
  if (validRomaji) {
    const kana = romajiToKana(token);
    if (kana) return kanaResolution(kana, 'romaji', normalized.warnings, engine);
  }
  return fallbackResolution(token, normalized.warnings, engine);
}
