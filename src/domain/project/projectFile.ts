import { APP_VERSION } from '../../version';
import { PROJECT_VERSION, type Project } from './types';
import { assertValidProject, validateProject, type ValidationIssue } from './validate';

/** .bbsong 文件上限 10 MiB。 */
export const MAX_BBSONG_BYTES = 10 * 1024 * 1024;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export class ProjectFileError extends Error {
  readonly code = 'PROJECT_FILE' as const;
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(issues[0]?.message ?? '工程文件不合法');
    this.name = 'ProjectFileError';
    this.issues = issues;
  }
}

export interface SerializeOptions {
  now?: Date;
  appVersion?: string;
}

/**
 * 导出 .bbsong：只写规格字段，2 空格缩进，
 * 更新 updatedAt/app.version，不含 UI 状态与音色快照。
 */
export function serializeProject(project: Project, options: SerializeOptions = {}): string {
  assertValidProject(project);
  const now = options.now ?? new Date();
  const payload: Project = {
    format: 'bbsong',
    version: PROJECT_VERSION,
    title: project.title,
    voicebank: project.voicebank,
    ppq: project.ppq,
    timeSignature: { ...project.timeSignature },
    tempoMap: project.tempoMap.map((event) => ({ tick: event.tick, bpm: event.bpm })),
    endTick: project.endTick,
    notes: project.notes.map((note) => ({
      id: note.id,
      start: note.start,
      length: note.length,
      midi: note.midi,
      lyric: note.lyric,
      velocity: note.velocity,
      ...(note.pitchCurve && note.pitchCurve.length > 0
        ? { pitchCurve: note.pitchCurve.map(([progress, semitones]) => [progress, semitones]) }
        : {}),
      ...(note.glideIn !== undefined && note.glideIn > 0 ? { glideIn: note.glideIn } : {}),
    })),
    settings: { ...project.settings },
    app: { name: 'beepblips-sing', version: options.appVersion ?? APP_VERSION },
    updatedAt: now.toISOString(),
  };
  if (project.createdAt) payload.createdAt = project.createdAt;
  return JSON.stringify(payload, null, 2);
}

export type ParseProjectResult =
  | { ok: true; project: Project; warnings: ValidationIssue[] }
  | { ok: false; issues: ValidationIssue[] };

function issue(code: string, path: string, message: string): ValidationIssue {
  return { code, path, message, severity: 'error' };
}

/** 递归检查原型污染键（不信任任何外来 JSON）。 */
function findDangerousKey(value: unknown, path = ''): string | null {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findDangerousKey(value[index], `${path}[${index}]`);
      if (found) return found;
    }
    return null;
  }
  if (typeof value === 'object' && value !== null) {
    for (const key of Object.keys(value)) {
      if (DANGEROUS_KEYS.has(key)) return `${path}.${key}`.replace(/^\./, '');
      const found = findDangerousKey(
        (value as Record<string, unknown>)[key],
        path ? `${path}.${key}` : key,
      );
      if (found) return found;
    }
  }
  return null;
}

/** 严格解析 .bbsong 文本。失败不返回半成品。 */
export function parseProject(text: string): ParseProjectResult {
  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > MAX_BBSONG_BYTES) {
    return { ok: false, issues: [issue('PROJECT_TOO_LARGE', '', '工程文件超过 10 MiB 上限')] };
  }
  if (text.trim().length === 0) {
    return { ok: false, issues: [issue('PROJECT_JSON', '', '文件为空')] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      issues: [
        issue(
          'PROJECT_JSON',
          '',
          `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`,
        ),
      ],
    };
  }
  const dangerous = findDangerousKey(parsed);
  if (dangerous) {
    return {
      ok: false,
      issues: [issue('PROJECT_UNSAFE_KEY', dangerous, `文件包含不允许的键 ${dangerous}`)],
    };
  }
  const result = validateProject(parsed, { strict: true });
  if (!result.ok) return { ok: false, issues: result.errors };
  return { ok: true, project: result.project, warnings: result.warnings };
}

/** 以字节解析（先做大小检查，避免超大文件进入 JSON.parse）。 */
export function parseProjectBytes(bytes: Uint8Array): ParseProjectResult {
  if (bytes.length > MAX_BBSONG_BYTES) {
    return { ok: false, issues: [issue('PROJECT_TOO_LARGE', '', '工程文件超过 10 MiB 上限')] };
  }
  return parseProject(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
}

/** 文件名清洗：去路径分隔符/控制字符/保留名，截断 64 字符。 */
export function sanitizeFileName(title: string, fallback = 'project'): string {
  const cleaned = [...title.normalize('NFC')]
    .map((char) => {
      const code = char.codePointAt(0) ?? 0;
      if (code < 0x20 || code === 0x7f) return '-';
      if ('\\/:*?"<>|'.includes(char)) return '-';
      return char;
    })
    .join('')
    .replace(/\s+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 64)
    .replace(/[.-]+$/g, '');
  if (cleaned.length === 0) return fallback;
  if (WINDOWS_RESERVED.test(cleaned)) return `_${cleaned}`;
  return cleaned;
}

/** 工程导出文件名：<slug>.bbsong。 */
export function projectFileName(project: Project): string {
  return `${sanitizeFileName(project.title, 'project')}.bbsong`;
}

/** WAV 导出文件名（标题为空时用 beepblips-sing）。 */
export function wavFileName(project: Project): string {
  return `${sanitizeFileName(project.title, 'beepblips-sing')}.wav`;
}
