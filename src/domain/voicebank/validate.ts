import { ENGINE_META } from '../../engine/meta';
import { isEngineId } from '../../engine/types';
import { hasControlCharacters } from '../text/controlChars';
import { isValidSlug } from './slug';
import type { Voicebank } from './types';

/** .bbvb 文件上限 256 KiB。 */
export const MAX_BBVB_BYTES = 256 * 1024;

const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type VoicebankIssueSeverity = 'error' | 'warning';

export interface VoicebankIssue {
  code: string;
  path: string;
  message: string;
  severity: VoicebankIssueSeverity;
}

export type VoicebankValidation =
  | { ok: true; voicebank: Voicebank; warnings: VoicebankIssue[] }
  | { ok: false; errors: VoicebankIssue[]; warnings: VoicebankIssue[] };

const KNOWN_TOP_KEYS = new Set([
  'format',
  'version',
  'barcode',
  'name',
  'description',
  'author',
  'license',
  'engine',
  'voice',
  'createdAt',
]);

export const VOICE_NUMBER_RANGES: Record<string, [number, number]> = {
  register: [12, 120],
  tempo: [1, 30],
  formantScale: [0.5, 2],
  tilt: [0, 1],
  breath: [0, 0.5],
  jitter: [0, 2],
  pulseWidth: [0.05, 0.95],
  drive: [0.1, 10],
  gain: [0.01, 4],
  reverb: [0, 1],
};

export const VIBRATO_RANGES: Record<string, [number, number]> = {
  rate: [0, Number.POSITIVE_INFINITY],
  depth: [0, 0.3],
  onset: [0, Number.POSITIVE_INFINITY],
};

const CONTOUR_SCALARS = [
  'comma',
  'question',
  'exclaim',
  'statement',
  'ellipsis',
  'accent',
  'cjkAccent',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function findProtoKey(value: unknown, path = ''): string | null {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findProtoKey(value[index], `${path}[${index}]`);
      if (found) return found;
    }
    return null;
  }
  if (isRecord(value)) {
    for (const key of Object.keys(value)) {
      if (PROTO_KEYS.has(key)) return path ? `${path}.${key}` : key;
      const found = findProtoKey(value[key], path ? `${path}.${key}` : key);
      if (found) return found;
    }
  }
  return null;
}

function codePointLength(value: string): number {
  return [...value].length;
}

/** 校验 .bbvb 记录。未知字段只警告，缺失/越界为错误。 */
export function validateVoicebank(
  value: unknown,
  options: { strict?: boolean } = {},
): VoicebankValidation {
  const strict = options.strict ?? true;
  const errors: VoicebankIssue[] = [];
  const warnings: VoicebankIssue[] = [];
  const error = (code: string, path: string, message: string) => {
    errors.push({ code, path, message, severity: 'error' });
  };
  const warn = (code: string, path: string, message: string) => {
    if (!strict) return;
    warnings.push({ code, path, message, severity: 'warning' });
  };

  if (!isRecord(value)) {
    error('BBVB_SHAPE', '', '音色文件必须是一个 JSON 对象');
    return { ok: false, errors, warnings };
  }

  const proto = findProtoKey(value);
  if (proto) {
    error('BBVB_PROTO', proto, `文件包含不允许的键 ${proto}`);
    return { ok: false, errors, warnings };
  }

  for (const key of Object.keys(value)) {
    if (!KNOWN_TOP_KEYS.has(key)) warn('BBVB_UNKNOWN_FIELD', key, `忽略未知字段 ${key}`);
  }

  if (value.format !== 'bbvb') error('BBVB_FORMAT', 'format', 'format 必须为 "bbvb"');
  if (value.version !== 1) {
    error(
      'BBVB_VERSION',
      'version',
      typeof value.version === 'number' && value.version > 1
        ? `音色版本 ${value.version} 高于本应用支持的 1，请升级应用`
        : 'version 必须为 1',
    );
  }

  const barcode = value.barcode;
  if (typeof barcode !== 'string' || !isValidSlug(barcode)) {
    error('BBVB_BARCODE', 'barcode', 'barcode 必须是 3–48 个小写字母/数字/连字符');
  } else if (barcode.startsWith('builtin-')) {
    error('BBVB_BARCODE', 'barcode', 'barcode 不能以 builtin- 开头（保留前缀）');
  }

  const name = value.name;
  if (typeof name !== 'string' || name.trim().length === 0) {
    error('BBVB_NAME', 'name', 'name 必须是非空字符串');
  } else if (codePointLength(name) > 64) {
    error('BBVB_NAME', 'name', 'name 最多 64 个字符');
  } else if (hasControlCharacters(name)) {
    error('BBVB_NAME', 'name', 'name 不得包含换行或控制字符');
  }

  for (const [key, max] of [
    ['description', 280],
    ['author', 64],
    ['license', 64],
  ] as const) {
    const raw = value[key];
    if (raw === undefined) continue;
    if (typeof raw !== 'string') {
      error('BBVB_FIELD', key, `${key} 必须是字符串`);
    } else if (codePointLength(raw) > max) {
      error('BBVB_FIELD', key, `${key} 最多 ${max} 个字符`);
    } else if (hasControlCharacters(raw)) {
      warn('BBVB_FIELD', key, `${key} 包含控制字符，已按空格处理`);
    }
  }

  const engine = value.engine;
  if (!isRecord(engine)) {
    error('BBVB_ENGINE', 'engine', 'engine 必须是对象');
  } else {
    if (!isEngineId(engine.name)) {
      error('BBVB_ENGINE', 'engine.name', 'engine.name 必须为 "beepblips" 或 "beepblips-ext"');
    }
    if (typeof engine.version !== 'string' || !/^\d+\.\d+\.\d+/.test(engine.version)) {
      error('BBVB_ENGINE', 'engine.version', 'engine.version 必须是 semver 字符串');
    } else if (isEngineId(engine.name)) {
      const meta = ENGINE_META[engine.name];
      const compatibleFamily =
        engine.name === 'beepblips-ext'
          ? engine.version.startsWith('0.1')
          : engine.version.startsWith('1.0');
      if (!compatibleFamily) {
        warn(
          'BBVB_ENGINE_VERSION',
          'engine.version',
          `该音色由 ${engine.name} ${engine.version} 创建，当前对应引擎为 ${meta.version}，听感可能不同`,
        );
      }
    }
    for (const key of Object.keys(engine)) {
      if (key !== 'name' && key !== 'version')
        warn('BBVB_UNKNOWN_FIELD', `engine.${key}`, `忽略未知字段 engine.${key}`);
    }
  }

  validateVoice(value.voice, error, warn);

  if (value.createdAt !== undefined) {
    if (typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) {
      warn('BBVB_TIMESTAMP', 'createdAt', '忽略非法的 createdAt 时间戳');
    }
  }

  if (errors.length > 0) return { ok: false, errors, warnings };

  const voicebank = sanitize(value as unknown as Voicebank);
  return { ok: true, voicebank, warnings };
}

type Reporter = (code: string, path: string, message: string) => void;

function validateVoice(voice: unknown, error: Reporter, warn: Reporter): void {
  if (!isRecord(voice)) {
    error('BBVB_VOICE', 'voice', 'voice 必须是完整对象');
    return;
  }

  const knownVoiceKeys = new Set([
    ...Object.keys(VOICE_NUMBER_RANGES),
    'vibrato',
    'articulation',
    'source',
    'contours',
    'vowels',
  ]);
  for (const key of Object.keys(voice)) {
    if (!knownVoiceKeys.has(key))
      warn('BBVB_UNKNOWN_FIELD', `voice.${key}`, `忽略未知字段 voice.${key}`);
  }

  for (const [key, [min, max]] of Object.entries(VOICE_NUMBER_RANGES)) {
    const raw = voice[key];
    if (raw === undefined) {
      error('BBVB_VOICE_FIELD', `voice.${key}`, `缺少必填字段 voice.${key}`);
      continue;
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      error('BBVB_VOICE_FIELD', `voice.${key}`, `voice.${key} 必须是有限数`);
      continue;
    }
    if (raw < min || raw > max) {
      error(
        'BBVB_VOICE_RANGE',
        `voice.${key}`,
        `voice.${key} 必须在 ${min}–${Number.isFinite(max) ? max : '∞'} 之间`,
      );
    }
  }

  if (voice.source !== 'saw' && voice.source !== 'pulse') {
    error('BBVB_VOICE_FIELD', 'voice.source', 'voice.source 必须是 "saw" 或 "pulse"');
  }

  // vibrato
  if (!isRecord(voice.vibrato)) {
    error('BBVB_VOICE_FIELD', 'voice.vibrato', '缺少 voice.vibrato');
  } else {
    for (const [key, [min, max]] of Object.entries(VIBRATO_RANGES)) {
      const raw = voice.vibrato[key];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        error('BBVB_VOICE_FIELD', `voice.vibrato.${key}`, `voice.vibrato.${key} 必须是有限数`);
      } else if (raw < min || raw > max) {
        error('BBVB_VOICE_RANGE', `voice.vibrato.${key}`, `voice.vibrato.${key} 超出允许范围`);
      }
    }
  }

  // articulation
  if (!isRecord(voice.articulation)) {
    error('BBVB_VOICE_FIELD', 'voice.articulation', '缺少 voice.articulation');
  } else {
    const consonant = voice.articulation.consonant;
    const attack = voice.articulation.attack;
    const release = voice.articulation.release;
    if (typeof consonant !== 'number' || !Number.isFinite(consonant) || consonant < 0) {
      error('BBVB_VOICE_RANGE', 'voice.articulation.consonant', 'articulation.consonant 必须 ≥ 0');
    }
    if (typeof attack !== 'number' || !Number.isFinite(attack) || attack <= 0) {
      error('BBVB_VOICE_RANGE', 'voice.articulation.attack', 'articulation.attack 必须 > 0');
    }
    if (typeof release !== 'number' || !Number.isFinite(release) || release <= 0) {
      error('BBVB_VOICE_RANGE', 'voice.articulation.release', 'articulation.release 必须 > 0');
    }
  }

  // contours
  if (!isRecord(voice.contours)) {
    error('BBVB_VOICE_FIELD', 'voice.contours', '缺少 voice.contours');
  } else {
    const decline = voice.contours.decline;
    if (
      !Array.isArray(decline) ||
      decline.length !== 2 ||
      decline.some((entry) => typeof entry !== 'number' || !Number.isFinite(entry))
    ) {
      error('BBVB_VOICE_FIELD', 'voice.contours.decline', 'contours.decline 必须是两个有限数');
    }
    for (const key of CONTOUR_SCALARS) {
      const raw = voice.contours[key];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        error('BBVB_VOICE_FIELD', `voice.contours.${key}`, `voice.contours.${key} 必须是有限数`);
      }
    }
  }

  // vowels
  if (voice.vowels !== undefined) {
    if (!isRecord(voice.vowels)) {
      error('BBVB_VOWELS', 'voice.vowels', 'voice.vowels 必须是对象');
    } else {
      const keys = Object.keys(voice.vowels);
      if (keys.length > 64) error('BBVB_VOWELS', 'voice.vowels', 'vowels 最多 64 个键');
      for (const key of keys) {
        if (key.length === 0 || [...key].length > 16) {
          error('BBVB_VOWELS', `voice.vowels.${key}`, 'vowels 的键必须是 1–16 个字符');
        } else if (hasControlCharacters(key)) {
          error('BBVB_VOWELS', `voice.vowels.${key}`, 'vowels 的键不得包含控制字符');
        }
        const value = voice.vowels[key];
        if (
          !Array.isArray(value) ||
          value.length !== 3 ||
          value.some((entry) => typeof entry !== 'number' || !Number.isFinite(entry) || entry <= 0)
        ) {
          error('BBVB_VOWELS', `voice.vowels.${key}`, 'vowels 的值必须是三个正有限数 [F1, F2, F3]');
        }
      }
    }
  }
}

/** 去掉未知字段，保留规格字段。 */
function sanitize(record: Voicebank): Voicebank {
  const { description, author, license, createdAt, ...rest } = record;
  const result: Voicebank = {
    format: 'bbvb',
    version: 1,
    barcode: record.barcode,
    name: record.name,
    engine: { name: record.engine.name, version: record.engine.version },
    voice: record.voice,
  };
  if (description !== undefined) result.description = description;
  if (author !== undefined) result.author = author;
  if (license !== undefined) result.license = license;
  if (createdAt !== undefined) result.createdAt = createdAt;
  void rest;
  return result;
}

/** 两条记录是否深度相等（用于“已安装”判断）。 */
export function voicebanksEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** 解析 .bbvb 文本；失败返回 issues，不抛异。 */
export function parseVoicebank(text: string): VoicebankValidation {
  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > MAX_BBVB_BYTES) {
    return {
      ok: false,
      errors: [
        {
          code: 'BBVB_TOO_LARGE',
          path: '',
          message: '音色文件超过 256 KiB 上限',
          severity: 'error',
        },
      ],
      warnings: [],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    return {
      ok: false,
      errors: [
        {
          code: 'BBVB_JSON',
          path: '',
          message: `JSON 解析失败：${cause instanceof Error ? cause.message : String(cause)}`,
          severity: 'error',
        },
      ],
      warnings: [],
    };
  }
  return validateVoicebank(parsed, { strict: true });
}

/** 以字节解析（先检查大小）。 */
export function parseVoicebankBytes(bytes: Uint8Array): VoicebankValidation {
  if (bytes.length > MAX_BBVB_BYTES) {
    return {
      ok: false,
      errors: [
        {
          code: 'BBVB_TOO_LARGE',
          path: '',
          message: '音色文件超过 256 KiB 上限',
          severity: 'error',
        },
      ],
      warnings: [],
    };
  }
  return parseVoicebank(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
}
