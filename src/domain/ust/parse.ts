import type { AppWarning } from '../warnings';
import { readUstPitch } from './pitch';
import type { ParsedUst, UstNote, UstSettings } from './types';

/** 本版明确忽略、但会统计次数的表情/引擎字段（音高字段已导入，见 ./pitch）。 */
const IGNORED_FIELDS = new Set([
  'VBR',
  'Envelope',
  'PreUtterance',
  'VoiceOverlap',
  'StartPoint',
  'Velocity',
  'Modulation',
  'Flags',
]);

/** 音符段的音高键 → NoteDraft 字段。 */
const PITCH_FIELD_KEYS: Record<
  string,
  'pbs' | 'pbw' | 'pby' | 'pitchBend' | 'pitches' | 'piches' | 'pbStart'
> = {
  PBS: 'pbs',
  PBW: 'pbw',
  PBY: 'pby',
  PITCHBEND: 'pitchBend',
  PITCHES: 'pitches',
  PICHES: 'piches',
  PBSTART: 'pbStart',
};

/** [#SETTING] 中不报告、直接忽略的运行配置。 */
const SILENT_SETTING_KEYS = new Set([
  'OUTFILE',
  'CACHEDIR',
  'TOOL1',
  'TOOL2',
  'MODE2',
  'USTVERSION',
]);

const SECTION_PATTERN = /^\[#(.+)\]$/;
const NUMERIC_SECTION = /^[0-9]+$/;
const DECIMAL_PATTERN = /^[+-]?\d+(?:\.\d+)?$/;

const MIN_BPM = 20;
const MAX_BPM = 400;
const MAX_LYRIC_CODE_POINTS = 32;

function info(code: string, message: string, details?: AppWarning['details']): AppWarning {
  return { code, severity: 'info', message, ...(details ? { details } : {}) };
}

function warning(code: string, message: string, details?: AppWarning['details']): AppWarning {
  return { code, severity: 'warning', message, ...(details ? { details } : {}) };
}

function error(code: string, message: string, details?: AppWarning['details']): AppWarning {
  return { code, severity: 'error', message, ...(details ? { details } : {}) };
}

/** 严格十进制解析：允许前后空白、正负号、小数；拒绝 NaN/Infinity/十六进制/单位。 */
export function parseNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!DECIMAL_PATTERN.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

interface NoteDraft {
  order: number;
  section: string;
  length: number | null;
  lyric: string;
  noteNum: number | null;
  intensity: number | null;
  tempo: number | null;
  seenKeys: Set<string>;
  /** 音高字段原文；解析延后到 flushNote（需要该音符生效的 BPM）。 */
  pbs: string | null;
  pbw: string | null;
  pby: string | null;
  pitchBend: string | null;
  pitches: string | null;
  piches: string | null;
  pbStart: string | null;
}

/**
 * 解析 UST 文本。
 * 单遍扫描；解析错误不中断流程，由调用方根据 errors 决定是否允许导入。
 */
export function parseUst(text: string, options: { fileName?: string } = {}): ParsedUst {
  void options;
  const warnings: AppWarning[] = [];
  const errors: AppWarning[] = [];
  const ignoredFields: Record<string, number> = {};
  const unknownKeys: Record<string, number> = {};
  const unknownSections: string[] = [];
  const duplicateSections: string[] = [];
  const notes: UstNote[] = [];

  let duplicateKeys = 0;
  /** 最近一个局部 Tempo，用于换算音高毫秒；null 表示沿用 [#SETTING] 的全局速度。 */
  let inheritedTempo: number | null = null;
  let skippedNotes = 0;
  let unknownLines = 0;
  let hasTrackEnd = false;
  let version: string | null = null;
  let hasVersionSection = false;
  let noteSectionCount = 0;

  const settings: UstSettings = {
    tempo: 120,
    projectName: null,
    voiceDir: null,
    tracks: 1,
    version: null,
  };

  let section = '';
  let sectionSeen = false;
  let draft: NoteDraft | null = null;
  let settingKeys: Set<string> | null = null;
  const seenSections = new Set<string>();

  const flushNote = () => {
    const current = draft;
    draft = null;
    if (!current) return;
    if (current.length === null || current.length <= 0) {
      skippedNotes += 1;
      warnings.push(
        warning(
          'UST_NOTE_LENGTH',
          `段落 [#${current.section}] 的 Length 缺失或非法，已跳过该音符`,
          {
            section: current.section,
          },
        ),
      );
      return;
    }
    let length = current.length;
    if (!Number.isInteger(length)) {
      length = Math.max(1, Math.round(length));
      warnings.push(
        warning(
          'UST_NOTE_LENGTH',
          `段落 [#${current.section}] 的 Length 为小数，已四舍五入为 ${length}`,
          {
            section: current.section,
          },
        ),
      );
    }

    let noteNum = current.noteNum ?? 60;
    if (current.noteNum === null) {
      warnings.push(
        warning('UST_NOTE_NUM', `段落 [#${current.section}] 缺少 NoteNum，已按 60 处理`, {
          section: current.section,
        }),
      );
    } else if (!Number.isInteger(noteNum)) {
      noteNum = Math.round(noteNum);
      warnings.push(
        warning(
          'UST_NOTE_NUM',
          `段落 [#${current.section}] 的 NoteNum 为小数，已四舍五入为 ${noteNum}`,
          {
            section: current.section,
          },
        ),
      );
    }
    if (noteNum < 0 || noteNum > 127) {
      const clamped = clamp(noteNum, 0, 127);
      warnings.push(
        warning(
          'UST_NOTE_NUM',
          `段落 [#${current.section}] 的 NoteNum ${noteNum} 越界，已钳制为 ${clamped}`,
          {
            section: current.section,
          },
        ),
      );
      noteNum = clamped;
    } else if (noteNum < 24 || noteNum > 107) {
      warnings.push(
        warning(
          'UST_NOTE_NUM',
          `段落 [#${current.section}] 的 NoteNum ${noteNum} 超出常用音域 24–107（保留）`,
          {
            section: current.section,
          },
        ),
      );
    }

    let intensity = current.intensity ?? 100;
    if (intensity < 0 || intensity > 200) {
      const clamped = clamp(intensity, 0, 200);
      warnings.push(
        warning(
          'UST_INTENSITY',
          `段落 [#${current.section}] 的 Intensity ${intensity} 越界，已钳制为 ${clamped}`,
          {
            section: current.section,
          },
        ),
      );
      intensity = clamped;
    }

    let lyric = current.lyric.normalize('NFC').trim();
    if ([...lyric].length > MAX_LYRIC_CODE_POINTS) {
      lyric = [...lyric].slice(0, MAX_LYRIC_CODE_POINTS).join('');
      warnings.push(
        warning('UST_LYRIC_TOO_LONG', `段落 [#${current.section}] 的歌词超过 32 字符，已截断`, {
          section: current.section,
        }),
      );
    }

    // 音高数据以毫秒记录，需要该音符生效的 BPM 才能换成 tick。
    const effectiveBpm = current.tempo ?? inheritedTempo ?? settings.tempo;
    if (current.tempo !== null) inheritedTempo = current.tempo;
    const msPerTick = effectiveBpm > 0 ? 60000 / (effectiveBpm * 480) : 0;

    notes.push({
      order: current.order,
      section: current.section,
      length,
      lyric,
      noteNum,
      intensity,
      tempo: current.tempo,
      pitch: readUstPitch(
        {
          pbs: current.pbs,
          pbw: current.pbw,
          pby: current.pby,
          pitchBend: current.pitchBend,
          pitches: current.pitches,
          piches: current.piches,
          pbStart: current.pbStart,
        },
        msPerTick,
      ),
    });
  };

  const startSettingSection = () => {
    settingKeys = new Set<string>();
  };

  const recordKey = (seen: Set<string>, key: string): boolean => {
    if (seen.has(key)) {
      duplicateKeys += 1;
      return true;
    }
    seen.add(key);
    return false;
  };

  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length === 0) continue;

    const sectionMatch = SECTION_PATTERN.exec(line);
    if (sectionMatch) {
      flushNote();
      const name = (sectionMatch[1] ?? '').toUpperCase();
      section = name;
      sectionSeen = true;
      settingKeys = null;
      if (name === 'TRACKEND') {
        hasTrackEnd = true;
        break;
      }
      if (name === 'VERSION') {
        hasVersionSection = true;
        continue;
      }
      if (name === 'SETTING') {
        startSettingSection();
        continue;
      }
      if (name === 'PREV' || name === 'NEXT') {
        unknownSections.push(name);
        warnings.push(info('UST_UNKNOWN_SECTION', `忽略 UTAU 插件段落 [#${name}]`));
        continue;
      }
      if (name === 'INSERT' || name === 'DELETE') {
        unknownSections.push(name);
        warnings.push(
          warning('UST_UNKNOWN_SECTION', `忽略插件临时段落 [#${name}]，其中的音符不会导入`),
        );
        continue;
      }
      if (NUMERIC_SECTION.test(name)) {
        if (seenSections.has(name)) duplicateSections.push(name);
        seenSections.add(name);
        draft = {
          order: noteSectionCount,
          section: name,
          length: null,
          lyric: '',
          noteNum: null,
          intensity: null,
          tempo: null,
          seenKeys: new Set<string>(),
          pbs: null,
          pbw: null,
          pby: null,
          pitchBend: null,
          pitches: null,
          piches: null,
          pbStart: null,
        };
        noteSectionCount += 1;
        continue;
      }
      unknownSections.push(name);
      warnings.push(info('UST_UNKNOWN_SECTION', `忽略未知段落 [#${name}]`));
      continue;
    }

    // [#VERSION] 段允许整行文本（如 "UST Version1.2"）。
    if (section === 'VERSION') {
      const combined = line.trim();
      const match = /(\d+\.\d+)/.exec(combined);
      version = match?.[1] ?? combined;
      continue;
    }

    const equals = line.indexOf('=');
    if (equals < 0) {
      unknownLines += 1;
      warnings.push(info('UST_UNKNOWN_LINE', `忽略无法解析的行：${line.slice(0, 40)}`));
      continue;
    }
    const key = line.slice(0, equals).trim();
    const value = line.slice(equals + 1).trim();
    const keyUpper = key.toUpperCase();

    if (section === 'SETTING') {
      if (settingKeys) recordKey(settingKeys, keyUpper);
      if (keyUpper === 'TEMPO') {
        const parsed = parseNumber(value);
        if (parsed === null) {
          warnings.push(warning('UST_SETTING_TEMPO', `全局 Tempo "${value}" 非法，已按 120 处理`));
          settings.tempo = 120;
        } else if (parsed < MIN_BPM || parsed > MAX_BPM) {
          const clamped = clamp(parsed, MIN_BPM, MAX_BPM);
          warnings.push(
            warning('UST_SETTING_TEMPO', `全局 Tempo ${parsed} 超出 20–400，已钳制为 ${clamped}`),
          );
          settings.tempo = clamped;
        } else {
          settings.tempo = parsed;
        }
        continue;
      }
      if (keyUpper === 'PROJECTNAME') {
        const trimmed = value.trim();
        if (trimmed.length === 0) settings.projectName = null;
        else if ([...trimmed].length > 120) {
          settings.projectName = [...trimmed].slice(0, 120).join('');
          warnings.push(warning('UST_SETTING_PROJECT_NAME', 'ProjectName 超过 120 字符，已截断'));
        } else settings.projectName = trimmed;
        continue;
      }
      if (keyUpper === 'VOICEDIR') {
        settings.voiceDir = value.length > 0 ? value : null;
        continue;
      }
      if (keyUpper === 'TRACKS') {
        const parsed = parseNumber(value);
        settings.tracks = parsed === null ? 1 : Math.max(1, Math.round(parsed));
        if (settings.tracks > 1) {
          warnings.push(info('UST_MULTI_TRACK', 'UST 仅支持单轨导入，Tracks 值已忽略'));
        }
        continue;
      }
      if (SILENT_SETTING_KEYS.has(keyUpper)) continue;
      if (IGNORED_FIELDS.has(key)) {
        ignoredFields[key] = (ignoredFields[key] ?? 0) + 1;
        continue;
      }
      unknownKeys[key] = (unknownKeys[key] ?? 0) + 1;
      continue;
    }

    if (draft) {
      const record = draft;
      recordKey(record.seenKeys, keyUpper);
      switch (keyUpper) {
        case 'LENGTH': {
          const parsed = parseNumber(value);
          if (parsed === null || parsed <= 0) {
            record.length = null;
            warnings.push(
              warning('UST_NOTE_LENGTH', `段落 [#${record.section}] 的 Length "${value}" 非法`, {
                section: record.section,
              }),
            );
          } else {
            record.length = parsed;
          }
          break;
        }
        case 'LYRIC':
          record.lyric = value;
          break;
        case 'NOTENUM': {
          const parsed = parseNumber(value);
          record.noteNum = parsed;
          if (parsed === null) {
            warnings.push(
              warning('UST_NOTE_NUM', `段落 [#${record.section}] 的 NoteNum "${value}" 非法`, {
                section: record.section,
              }),
            );
          }
          break;
        }
        case 'INTENSITY': {
          const parsed = parseNumber(value);
          if (parsed === null) {
            warnings.push(
              warning(
                'UST_INTENSITY',
                `段落 [#${record.section}] 的 Intensity "${value}" 非法，已按 100 处理`,
                {
                  section: record.section,
                },
              ),
            );
            record.intensity = 100;
          } else {
            record.intensity = parsed;
          }
          break;
        }
        case 'PBS':
        case 'PBW':
        case 'PBY':
        case 'PITCHBEND':
        case 'PITCHES':
        case 'PICHES':
        case 'PBSTART': {
          // 音高字段只存原文，毫秒换算在 flushNote 里做（需要该音符生效的 BPM）。
          const field = PITCH_FIELD_KEYS[keyUpper];
          if (field) record[field] = value;
          break;
        }
        case 'PBM':
        case 'PBTYPE':
          // PBM 点间形状按直线近似；PBType 本版统一按同名键读取，两者都不参与计算。
          break;
        case 'TEMPO': {
          const parsed = parseNumber(value);
          if (parsed === null || parsed < MIN_BPM || parsed > MAX_BPM) {
            warnings.push(
              warning(
                'UST_TEMPO_LOCAL',
                `段落 [#${record.section}] 的局部 Tempo "${value}" 非法，已忽略`,
                {
                  section: record.section,
                },
              ),
            );
            record.tempo = null;
          } else {
            record.tempo = parsed;
          }
          break;
        }
        default: {
          if (IGNORED_FIELDS.has(key)) {
            ignoredFields[key] = (ignoredFields[key] ?? 0) + 1;
          } else {
            unknownKeys[key] = (unknownKeys[key] ?? 0) + 1;
          }
        }
      }
    } else {
      unknownKeys[key] = (unknownKeys[key] ?? 0) + 1;
    }
  }
  flushNote();

  if (!hasVersionSection) {
    warnings.push(info('UST_VERSION_MISSING', '文件缺少 [#VERSION] 段落，按兼容模式导入'));
  } else if (version === null) {
    warnings.push(info('UST_VERSION', '无法识别 UST 版本号'));
  } else if (version !== '1.2' && version !== '2.0') {
    warnings.push(info('UST_VERSION', `UST 版本 ${version} 非 1.2/2.0，可能存在兼容性风险`));
  }
  settings.version = version;

  if (duplicateKeys > 0) {
    warnings.push(warning('UST_DUPLICATE_KEY', `存在 ${duplicateKeys} 个重复键，后者生效`));
  }
  for (const sectionName of duplicateSections) {
    warnings.push(
      warning('UST_DUPLICATE_SECTION', `段落 [#${sectionName}] 编号重复，按出现顺序处理`),
    );
  }

  if (!sectionSeen) {
    errors.push(error('UST_NO_SECTIONS', '文件不是 UST：没有找到任何 [#...] 段落'));
  } else if (!hasTrackEnd) {
    warnings.push(info('UST_NO_TRACKEND', '缺少 [#TRACKEND]，已按文件末尾结束'));
  }
  if (Object.keys(unknownKeys).length > 0) {
    warnings.push(
      info('UST_UNKNOWN_KEY', `存在未知键：${Object.keys(unknownKeys).slice(0, 8).join(', ')}`, {
        keys: Object.keys(unknownKeys).length,
      }),
    );
  }
  if (Object.keys(ignoredFields).length > 0) {
    const total = Object.values(ignoredFields).reduce((sum, count) => sum + count, 0);
    warnings.push(info('UST_IGNORED_FIELD', `已忽略 ${total} 个表情/引擎字段`, { fields: total }));
  }

  return {
    settings,
    notes,
    ignoredFields,
    unknownKeys,
    unknownSections,
    unknownLines,
    duplicateKeys,
    duplicateSections,
    skippedNotes,
    hasTrackEnd,
    warnings,
    errors,
  };
}
