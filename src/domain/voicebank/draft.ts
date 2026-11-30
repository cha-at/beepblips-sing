import type { Voice } from '../../engine/types';
import { DEFAULT_ENGINE } from '../../engine/types';
import { ENGINE_META } from '../../engine/meta';
import type { Voicebank } from './types';
import { validateCustomSlug } from './slug';
import { VIBRATO_RANGES, VOICE_NUMBER_RANGES, validateVoicebank } from './validate';

/** 编辑器草稿：数值用字符串保存，允许空/非法输入存在但不写入。 */
export interface VoiceDraft {
  barcode: string;
  name: string;
  description: string;
  author: string;
  license: string;
  voice: {
    register: string;
    tempo: string;
    formantScale: string;
    tilt: string;
    breath: string;
    jitter: string;
    source: 'saw' | 'pulse';
    pulseWidth: string;
    drive: string;
    gain: string;
    reverb: string;
    vibrato: { rate: string; depth: string; onset: string };
    articulation: { consonant: string; attack: string; release: string };
    contours: {
      decline0: string;
      decline1: string;
      comma: string;
      question: string;
      exclaim: string;
      statement: string;
      ellipsis: string;
      accent: string;
      cjkAccent: string;
    };
    vowels: Array<{ key: string; f1: string; f2: string; f3: string }>;
  };
}

export type DraftErrors = Record<string, string>;

const num = (value: number): string => String(value);

export function createDraft(
  voice: Voice,
  meta: Partial<Pick<VoiceDraft, 'barcode' | 'name' | 'description' | 'author' | 'license'>> = {},
): VoiceDraft {
  const vowels = Object.entries(voice.vowels ?? {}).map(([key, value]) => ({
    key,
    f1: num(value[0]),
    f2: num(value[1]),
    f3: num(value[2]),
  }));
  return {
    barcode: meta.barcode ?? '',
    name: meta.name ?? '',
    description: meta.description ?? '',
    author: meta.author ?? '',
    license: meta.license ?? '',
    voice: {
      register: num(voice.register),
      tempo: num(voice.tempo),
      formantScale: num(voice.formantScale),
      tilt: num(voice.tilt),
      breath: num(voice.breath),
      jitter: num(voice.jitter),
      source: voice.source,
      pulseWidth: num(voice.pulseWidth),
      drive: num(voice.drive),
      gain: num(voice.gain),
      reverb: num(voice.reverb),
      vibrato: {
        rate: num(voice.vibrato.rate),
        depth: num(voice.vibrato.depth),
        onset: num(voice.vibrato.onset),
      },
      articulation: {
        consonant: num(voice.articulation.consonant),
        attack: num(voice.articulation.attack),
        release: num(voice.articulation.release),
      },
      contours: {
        decline0: num(voice.contours.decline[0]),
        decline1: num(voice.contours.decline[1]),
        comma: num(voice.contours.comma),
        question: num(voice.contours.question),
        exclaim: num(voice.contours.exclaim),
        statement: num(voice.contours.statement),
        ellipsis: num(voice.contours.ellipsis),
        accent: num(voice.contours.accent),
        cjkAccent: num(voice.contours.cjkAccent),
      },
      vowels,
    },
  };
}

function parseNumber(
  raw: string,
  path: string,
  range: [number, number],
  errors: DraftErrors,
): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') {
    errors[path] = '必填';
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    errors[path] = '必须是数字';
    return null;
  }
  if (parsed < range[0] || parsed > range[1]) {
    errors[path] = Number.isFinite(range[1])
      ? `范围 ${range[0]}–${range[1]}`
      : `必须 ≥ ${range[0]}`;
    return null;
  }
  return parsed;
}

export interface DraftValidation {
  ok: boolean;
  errors: DraftErrors;
  /** 通过时给出可直接写入 .bbvb 的 voice。 */
  voice?: Voice;
}

/**
 * 校验编辑器草稿：逐字段给出中文错误，
 * 最后再用 validateVoicebank 做一次整体校验，避免漏字段。
 */
export function validateDraft(draft: VoiceDraft): DraftValidation {
  const errors: DraftErrors = {};
  const voice: Record<string, unknown> = {};

  for (const [key, range] of Object.entries(VOICE_NUMBER_RANGES)) {
    const value = parseNumber(
      draft.voice[key as keyof VoiceDraft['voice']] as string,
      `voice.${key}`,
      range,
      errors,
    );
    if (value !== null) voice[key] = value;
  }

  voice.source = draft.voice.source;

  const vibrato: Record<string, number> = {};
  for (const [key, range] of Object.entries(VIBRATO_RANGES)) {
    const value = parseNumber(
      draft.voice.vibrato[key as keyof VoiceDraft['voice']['vibrato']],
      `voice.vibrato.${key}`,
      range,
      errors,
    );
    if (value !== null) vibrato[key] = value;
  }
  voice.vibrato = vibrato;

  const consonant = parseNumber(
    draft.voice.articulation.consonant,
    'voice.articulation.consonant',
    [0, Number.POSITIVE_INFINITY],
    errors,
  );
  const attack = parseNumber(
    draft.voice.articulation.attack,
    'voice.articulation.attack',
    [Number.MIN_VALUE, 10],
    errors,
  );
  const release = parseNumber(
    draft.voice.articulation.release,
    'voice.articulation.release',
    [Number.MIN_VALUE, 10],
    errors,
  );
  voice.articulation = { consonant, attack, release };

  const contoursRaw = draft.voice.contours;
  const contours: Record<string, unknown> = {};
  const d0 = parseNumber(contoursRaw.decline0, 'voice.contours.decline.0', [-100, 100], errors);
  const d1 = parseNumber(contoursRaw.decline1, 'voice.contours.decline.1', [-100, 100], errors);
  contours.decline = [d0, d1];
  for (const key of [
    'comma',
    'question',
    'exclaim',
    'statement',
    'ellipsis',
    'accent',
    'cjkAccent',
  ] as const) {
    const value = parseNumber(contoursRaw[key], `voice.contours.${key}`, [-100, 100], errors);
    if (value !== null) contours[key] = value;
  }
  voice.contours = contours;

  if (draft.voice.vowels.length > 0) {
    const vowels: Record<string, [number, number, number]> = {};
    draft.voice.vowels.forEach((row, index) => {
      const key = row.key.trim();
      if (key === '') {
        errors[`voice.vowels.${index}.key`] = '元音名不能为空';
        return;
      }
      const f1 = Number(row.f1);
      const f2 = Number(row.f2);
      const f3 = Number(row.f3);
      if (![f1, f2, f3].every((value) => Number.isFinite(value) && value > 0)) {
        errors[`voice.vowels.${index}`] = 'F1/F2/F3 必须是正数';
        return;
      }
      vowels[key] = [f1, f2, f3];
    });
    voice.vowels = vowels;
  }

  const slugIssue = validateCustomSlug(draft.barcode.trim());
  if (slugIssue) errors.barcode = slugIssue.message;

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const record: Voicebank = {
    format: 'bbvb',
    version: 1,
    barcode: draft.barcode.trim(),
    name: draft.name.trim(),
    engine: { name: DEFAULT_ENGINE, version: ENGINE_META[DEFAULT_ENGINE].version },
    voice: voice as unknown as Voice,
  };
  if (draft.description.trim()) record.description = draft.description.trim();
  if (draft.author.trim()) record.author = draft.author.trim();
  if (draft.license.trim()) record.license = draft.license.trim();

  const validation = validateVoicebank(record);
  if (!validation.ok) {
    for (const issue of validation.errors) errors[issue.path || 'record'] = issue.message;
    return { ok: false, errors };
  }
  return { ok: true, errors: {}, voice: validation.voicebank.voice };
}

/** 草稿 → 完整 .bbvb 记录（调用前必须校验通过）。 */
export function draftToRecord(draft: VoiceDraft, voice: Voice): Voicebank {
  const record: Voicebank = {
    format: 'bbvb',
    version: 1,
    barcode: draft.barcode.trim(),
    name: draft.name.trim(),
    engine: { name: DEFAULT_ENGINE, version: ENGINE_META[DEFAULT_ENGINE].version },
    voice,
    createdAt: new Date().toISOString(),
  };
  if (draft.description.trim()) record.description = draft.description.trim();
  if (draft.author.trim()) record.author = draft.author.trim();
  if (draft.license.trim()) record.license = draft.license.trim();
  return record;
}

/** 不生效字段：编辑器需要标注。 */
export const NON_EFFECTIVE_FIELDS = ['register', 'tempo', 'contours'] as const;

export function isNonEffectiveField(path: string): boolean {
  return NON_EFFECTIVE_FIELDS.some((field) => path === field || path.startsWith(`${field}.`));
}
