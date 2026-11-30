import { isValidSlug } from '../voicebank/slug';
import type { AppWarning } from '../warnings';
import { hasControlCharacters } from '../text/controlChars';
import { assertValidTempoMap, secondsAtTick } from '../time/tempoMap';
import { DEFAULT_ENGINE, isEngineId } from '../../engine/types';
import { normalizeCurve, validateCurve } from '../pitch/curve';
import { PPQ, PROJECT_VERSION, type LyricLanguage, type Project } from './types';

/** 工程容量限制。 */
export const MAX_NOTES = 10_000;
export const SOFT_DURATION_SECONDS = 10 * 60;
export const HARD_DURATION_SECONDS = 15 * 60;
export const MAX_TITLE_CODE_POINTS = 120;
export const MAX_LYRIC_CODE_POINTS = 32;

const KNOWN_PROJECT_KEYS = new Set([
  'format',
  'version',
  'title',
  'voicebank',
  'ppq',
  'timeSignature',
  'tempoMap',
  'endTick',
  'notes',
  'settings',
  'app',
  'createdAt',
  'updatedAt',
]);

const KNOWN_NOTE_KEYS = new Set([
  'id',
  'start',
  'length',
  'midi',
  'lyric',
  'velocity',
  'pitchCurve',
  'glideIn',
]);
const KNOWN_SETTINGS_KEYS = new Set([
  'engine',
  'sampleRate',
  'normalize',
  'masterGain',
  'lyricLanguage',
]);
const KNOWN_TIME_SIGNATURE_KEYS = new Set(['numerator', 'denominator']);
const KNOWN_TEMPO_KEYS = new Set(['tick', 'bpm']);

export type IssueSeverity = 'error' | 'warning';

export interface ValidationIssue {
  code: string;
  /** 字段路径，例如 `notes[3].length`。 */
  path: string;
  message: string;
  severity: IssueSeverity;
}

export type ProjectValidation =
  | { ok: true; project: Project; warnings: ValidationIssue[] }
  | { ok: false; errors: ValidationIssue[]; warnings: ValidationIssue[] };

export interface ValidateOptions {
  /** 严格模式（导入）：乱序/重复 ID/重叠/endTick 不足一律拒绝，不自动修复。 */
  strict?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function codePointLength(value: string): number {
  return [...value].length;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function asWarning(issue: ValidationIssue): AppWarning {
  return { code: issue.code, severity: issue.severity, message: issue.message, field: issue.path };
}

/**
 * 校验并规范化工程（导入/导出/自动保存共用）。
 * 严格模式下任何不变式失败都返回 `ok: false`；非严格模式只用于导出前断言。
 */
export function validateProject(value: unknown, options: ValidateOptions = {}): ProjectValidation {
  const strict = options.strict ?? true;
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const error = (code: string, path: string, message: string) => {
    errors.push({ code, path, message, severity: 'error' });
  };
  const warn = (code: string, path: string, message: string) => {
    warnings.push({ code, path, message, severity: 'warning' });
  };

  if (!isRecord(value)) {
    error('PROJECT_SHAPE', '', '工程必须是一个 JSON 对象');
    return { ok: false, errors, warnings };
  }

  for (const key of Object.keys(value)) {
    if (strict && !KNOWN_PROJECT_KEYS.has(key)) {
      warn('PROJECT_UNKNOWN_FIELD', key, `忽略未知字段 ${key}`);
    }
  }

  if (value.format !== 'bbsong') {
    error('PROJECT_FORMAT', 'format', 'format 必须为 "bbsong"');
  }
  const inputVersion = value.version === 1 || value.version === 2 ? value.version : null;
  if (inputVersion === null) {
    error(
      'PROJECT_VERSION',
      'version',
      typeof value.version === 'number' && value.version > PROJECT_VERSION
        ? `工程版本 ${value.version} 高于本应用支持的 ${PROJECT_VERSION}，请升级应用`
        : `version 必须为 1 或 ${PROJECT_VERSION}`,
    );
  }
  if (value.ppq !== PPQ) {
    error('PROJECT_PPQ', 'ppq', `ppq 必须为 ${PPQ}`);
  }

  const title = value.title;
  if (typeof title !== 'string' || title.trim().length === 0) {
    error('PROJECT_TITLE', 'title', 'title 必须是非空字符串');
  } else if (codePointLength(title) > MAX_TITLE_CODE_POINTS) {
    error('PROJECT_TITLE', 'title', `title 最多 ${MAX_TITLE_CODE_POINTS} 个字符`);
  } else if (hasControlCharacters(title)) {
    error('PROJECT_TITLE', 'title', 'title 不得包含控制字符');
  }

  const voicebank = value.voicebank;
  if (typeof voicebank !== 'string' || !isValidSlug(voicebank)) {
    error('PROJECT_VOICEBANK', 'voicebank', 'voicebank 必须是合法的 barcode');
  }

  // 拍号
  const timeSignature = value.timeSignature;
  if (!isRecord(timeSignature)) {
    error('PROJECT_TIME_SIGNATURE', 'timeSignature', 'timeSignature 必须是对象');
  } else {
    for (const key of Object.keys(timeSignature)) {
      if (!KNOWN_TIME_SIGNATURE_KEYS.has(key)) {
        warn('PROJECT_UNKNOWN_FIELD', `timeSignature.${key}`, `忽略未知字段 timeSignature.${key}`);
      }
    }
    const numerator = timeSignature.numerator;
    if (!Number.isInteger(numerator) || (numerator as number) < 1 || (numerator as number) > 16) {
      error('PROJECT_TIME_SIGNATURE', 'timeSignature.numerator', '拍号分子必须是 1–16 的整数');
    }
    const denominator = timeSignature.denominator;
    if (denominator !== 2 && denominator !== 4 && denominator !== 8 && denominator !== 16) {
      error('PROJECT_TIME_SIGNATURE', 'timeSignature.denominator', '拍号分母必须是 2/4/8/16');
    }
  }

  // tempo map
  const tempoMap = value.tempoMap;
  if (!Array.isArray(tempoMap) || tempoMap.length === 0) {
    error('PROJECT_TEMPO_MAP', 'tempoMap', 'tempoMap 必须是非空数组');
  } else {
    tempoMap.forEach((event, index) => {
      if (!isRecord(event)) {
        error('PROJECT_TEMPO_MAP', `tempoMap[${index}]`, 'tempo 事件必须是对象');
        return;
      }
      for (const key of Object.keys(event)) {
        if (!KNOWN_TEMPO_KEYS.has(key)) {
          warn(
            'PROJECT_UNKNOWN_FIELD',
            `tempoMap[${index}].${key}`,
            `忽略未知字段 tempoMap[${index}].${key}`,
          );
        }
      }
    });
    try {
      assertValidTempoMap(tempoMap as { tick: number; bpm: number }[]);
    } catch (tempoError) {
      error(
        'PROJECT_TEMPO_MAP',
        'tempoMap',
        tempoError instanceof Error ? tempoError.message : 'tempoMap 非法',
      );
    }
  }

  // 设置
  const settings = value.settings;
  if (!isRecord(settings)) {
    error('PROJECT_SETTINGS', 'settings', 'settings 必须是对象');
  } else {
    for (const key of Object.keys(settings)) {
      if (!KNOWN_SETTINGS_KEYS.has(key)) {
        warn('PROJECT_UNKNOWN_FIELD', `settings.${key}`, `忽略未知字段 settings.${key}`);
      }
    }
    const engine = settings.engine;
    if (engine === undefined) {
      if (inputVersion === 2) {
        error('PROJECT_ENGINE', 'settings.engine', 'v2 工程必须包含 settings.engine');
      } else {
        warn(
          'PROJECT_ENGINE_DEFAULTED',
          'settings.engine',
          '旧工程缺少合成引擎，已按默认 beepblips-ext 打开',
        );
      }
    } else if (!isEngineId(engine)) {
      error(
        'PROJECT_ENGINE',
        'settings.engine',
        'settings.engine 只能是 beepblips-ext 或 beepblips',
      );
    }
    const sampleRate = settings.sampleRate;
    if (sampleRate !== 44100 && sampleRate !== 48000) {
      error('PROJECT_SAMPLE_RATE', 'settings.sampleRate', 'sampleRate 只能是 44100 或 48000');
    }
    if (typeof settings.normalize !== 'boolean') {
      error('PROJECT_SETTINGS', 'settings.normalize', 'normalize 必须是布尔值');
    }
    const masterGain = settings.masterGain;
    if (!isFiniteNumber(masterGain) || masterGain < 0 || masterGain > 1) {
      error('PROJECT_MASTER_GAIN', 'settings.masterGain', 'masterGain 必须在 0–1 之间');
    }
    const language = settings.lyricLanguage;
    if (language === undefined) {
      warn(
        'PROJECT_LYRIC_LANGUAGE',
        'settings.lyricLanguage',
        '旧文件缺少 lyricLanguage，已按 auto 处理',
      );
    } else if (language !== 'auto' && language !== 'ja' && language !== 'zh') {
      error('PROJECT_LYRIC_LANGUAGE', 'settings.lyricLanguage', 'lyricLanguage 只能是 auto/ja/zh');
    }
  }

  // endTick
  const endTick = value.endTick;
  if (!Number.isInteger(endTick) || (endTick as number) < 0) {
    error('PROJECT_END_TICK', 'endTick', 'endTick 必须是 >= 0 的整数');
  }

  // 音符
  const notes = value.notes;
  const previousNotes: { id: string; start: number; end: number }[] = [];
  if (!Array.isArray(notes)) {
    error('PROJECT_NOTES', 'notes', 'notes 必须是数组');
  } else {
    if (notes.length > MAX_NOTES) {
      error('PROJECT_TOO_MANY_NOTES', 'notes', `音符数超过上限 ${MAX_NOTES}`);
    }
    const seenIds = new Set<string>();
    let previousStart = -1;
    let previousEnd = -1;
    notes.forEach((note, index) => {
      const path = `notes[${index}]`;
      if (!isRecord(note)) {
        error('PROJECT_NOTE', path, '音符必须是对象');
        return;
      }
      for (const key of Object.keys(note)) {
        if (!KNOWN_NOTE_KEYS.has(key)) {
          warn('PROJECT_UNKNOWN_FIELD', `${path}.${key}`, `忽略未知字段 ${path}.${key}`);
        }
      }
      const id = note.id;
      if (typeof id !== 'string' || id.length === 0 || id.length > 64) {
        error('PROJECT_NOTE_ID', `${path}.id`, '音符 id 必须是 1–64 个字符的字符串');
      } else if (seenIds.has(id)) {
        error('PROJECT_NOTE_ID', `${path}.id`, `音符 id 重复：${id}`);
      } else {
        seenIds.add(id);
      }

      const start = note.start;
      const length = note.length;
      const midi = note.midi;
      const velocity = note.velocity;
      const lyric = note.lyric;

      if (!Number.isInteger(start) || (start as number) < 0) {
        error('PROJECT_NOTE_START', `${path}.start`, 'start 必须是 >= 0 的整数');
        return;
      }
      if (!Number.isInteger(length) || (length as number) < 1) {
        error('PROJECT_NOTE_LENGTH', `${path}.length`, 'length 必须是 >= 1 的整数');
        return;
      }
      if (!Number.isInteger(midi) || (midi as number) < 0 || (midi as number) > 127) {
        error('PROJECT_NOTE_MIDI', `${path}.midi`, 'midi 必须是 0–127 的整数');
      }
      if (typeof lyric !== 'string') {
        error('PROJECT_NOTE_LYRIC', `${path}.lyric`, 'lyric 必须是字符串');
      } else if (codePointLength(lyric) > MAX_LYRIC_CODE_POINTS) {
        error('PROJECT_NOTE_LYRIC', `${path}.lyric`, `lyric 最多 ${MAX_LYRIC_CODE_POINTS} 个字符`);
      } else if (hasControlCharacters(lyric)) {
        error('PROJECT_NOTE_LYRIC', `${path}.lyric`, 'lyric 不得包含控制字符');
      }
      if (!isFiniteNumber(velocity) || velocity < 0 || velocity > 2) {
        error('PROJECT_NOTE_VELOCITY', `${path}.velocity`, 'velocity 必须在 0–2 之间');
      }

      const pitchCurve = note.pitchCurve;
      if (pitchCurve !== undefined && !(Array.isArray(pitchCurve) && pitchCurve.length === 0)) {
        const curveIssue = validateCurve(pitchCurve);
        if (curveIssue) {
          const pointPath = curveIssue.index === undefined ? '' : `[${curveIssue.index}]`;
          error('PROJECT_PITCH_CURVE', `${path}.pitchCurve${pointPath}`, curveIssue.message);
        }
      }

      const glideIn = note.glideIn;
      if (glideIn !== undefined) {
        if (!isFiniteNumber(glideIn) || glideIn < 0 || glideIn > 0.5) {
          error('PROJECT_GLIDE', `${path}.glideIn`, 'glideIn 必须在 0–0.5 秒之间');
        }
      }

      const noteStart = start as number;
      const noteEnd = noteStart + (length as number);
      if (Number.isInteger(endTick) && noteEnd > (endTick as number)) {
        error('PROJECT_NOTE_OVERFLOW', path, `音符结束 tick ${noteEnd} 超过 endTick ${endTick}`);
      }
      if (noteStart < previousStart) {
        error('PROJECT_NOTE_ORDER', path, 'notes 必须按 start 升序排列');
      }
      if (noteStart < previousEnd) {
        error('PROJECT_NOTE_OVERLAP', path, '音符之间不得重叠');
      }
      previousStart = noteStart;
      previousEnd = noteEnd;
      previousNotes.push({ id: String(id), start: noteStart, end: noteEnd });
    });
  }

  // 时长限制（依赖 tempo map）
  if (errors.length === 0 && Number.isInteger(endTick)) {
    const duration = secondsAtTick(endTick as number, tempoMap as { tick: number; bpm: number }[]);
    if (duration > HARD_DURATION_SECONDS) {
      error(
        'PROJECT_TOO_LONG',
        'endTick',
        `工程总时长超过 15 分钟上限（${duration.toFixed(1)} s）`,
      );
    } else if (duration > SOFT_DURATION_SECONDS) {
      warn('PROJECT_LONG', 'endTick', `工程总时长超过 10 分钟（${duration.toFixed(1)} s）`);
    }
  }

  // 时间戳
  for (const key of ['createdAt', 'updatedAt'] as const) {
    const raw = value[key];
    if (raw === undefined) continue;
    if (typeof raw !== 'string' || Number.isNaN(Date.parse(raw))) {
      warn('PROJECT_TIMESTAMP', key, `忽略非法的 ${key} 时间戳`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  const normalized = normalizeProject(value as unknown as Project);
  return { ok: true, project: normalized, warnings };
}

/** 补齐兼容默认值（仅限规格明确允许的兼容项）。 */
function normalizeProject(project: Project): Project {
  const language: LyricLanguage = project.settings.lyricLanguage ?? 'auto';
  const engine = isEngineId(project.settings.engine) ? project.settings.engine : DEFAULT_ENGINE;
  const { createdAt, updatedAt, ...rest } = project;
  const result: Project = {
    ...rest,
    version: PROJECT_VERSION,
    notes: project.notes.map(normalizeNote),
    settings: { ...project.settings, engine, lyricLanguage: language },
  };
  if (typeof createdAt === 'string' && !Number.isNaN(Date.parse(createdAt))) {
    result.createdAt = createdAt;
  }
  if (typeof updatedAt === 'string' && !Number.isNaN(Date.parse(updatedAt))) {
    result.updatedAt = updatedAt;
  }
  return result;
}

/** 规范化单个音符的可选曲线字段：补齐端点、删除空曲线与 0 滑入。 */
function normalizeNote(note: Project['notes'][number]): Project['notes'][number] {
  let next = note;
  if (note.pitchCurve !== undefined) {
    if (note.pitchCurve.length === 0) {
      next = { ...next };
      delete next.pitchCurve;
    } else {
      const curve = normalizeCurve(note.pitchCurve);
      if (curve !== note.pitchCurve) next = { ...next, pitchCurve: curve };
    }
  }
  if (next.glideIn !== undefined && !(next.glideIn > 0)) {
    next = { ...next };
    delete next.glideIn;
  }
  return next;
}

/** 校验失败转成 UI 警告。 */
export function validationIssuesToWarnings(issues: ValidationIssue[]): AppWarning[] {
  return issues.map(asWarning);
}

export class ProjectValidationError extends Error {
  readonly code = 'PROJECT_INVALID' as const;
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(`工程数据不合法：${issues.map((issue) => issue.path || '(root)').join(', ')}`);
    this.name = 'ProjectValidationError';
    this.issues = issues;
  }
}

/** 断言工程合法，供导出/渲染前使用。 */
export function assertValidProject(project: Project): void {
  const result = validateProject(project, { strict: true });
  if (!result.ok) throw new ProjectValidationError(result.errors);
}
