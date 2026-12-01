import { DEFAULT_ENGINE, type EngineId } from '../../engine/types';
import { LyricCache } from '../lyrics/cache';
import { containsKana, isPinyinToken } from '../lyrics/resolver';
import { isRomajiToken } from '../lyrics/romaji';
import type { LyricResolution } from '../lyrics/types';
import { MAX_CURVE_SEMITONES } from '../pitch/curve';
import { PROJECT_VERSION, type Note, type Project } from '../project/types';
import { HARD_DURATION_SECONDS, SOFT_DURATION_SECONDS, validateProject } from '../project/validate';
import { secondsAtTick } from '../time/tempoMap';
import { APP_VERSION } from '../../version';
import type { AppWarning } from '../warnings';
import { buildUstPitchCurve, type UstPitchData } from './pitch';
import { MAX_UNSUPPORTED_SAMPLES, type ImportReport, type UnsupportedLyricSample } from './report';
import type { ParsedUst, UstNote } from './types';

export type ResolvedLyricLanguage = 'ja' | 'zh';

export interface ConvertOptions {
  voicebank: string;
  fileName?: string;
  /** 'auto' → 按 §8.8.1 自动检测；'ja'/'zh' → 用户覆盖。 */
  lyricLanguage: 'auto' | ResolvedLyricLanguage;
  /** 目标合成引擎；缺省 beepblips-ext。 */
  engine?: EngineId;
  fileSize?: number;
  encoding?: ImportReport['encoding'];
  now?: Date;
  appVersion?: string;
}

export class UstImportError extends Error {
  readonly code = 'UST_IMPORT' as const;
  readonly report: ImportReport;

  constructor(report: ImportReport) {
    super(report.errors[0]?.message ?? 'UST 导入失败');
    this.name = 'UstImportError';
    this.report = report;
  }
}

const MAX_SEGMENTS = 10_000;

function isContinuationToken(token: string): boolean {
  return token === '+' || token === 'ー';
}

/** 自动判定歌词语言。 */
export function detectLyricLanguage(
  parsed: ParsedUst,
  engine: EngineId = DEFAULT_ENGINE,
): ResolvedLyricLanguage {
  const tokens = parsed.notes
    .map((note) => note.lyric.trim())
    .filter((token) => token.length > 0 && !isContinuationToken(token) && token !== '-');
  const hasKana = tokens.some((token) => containsKana(token));
  if (hasKana) return 'ja';
  const romajiOnly = tokens.some((token) => isRomajiToken(token) && !isPinyinSafe(token, engine));
  if (romajiOnly) return 'ja';
  if (tokens.some((token) => isPinyinSafe(token, engine))) return 'zh';
  if (tokens.some((token) => isRomajiToken(token))) return 'ja';
  return 'zh';
}

const pinyinCache = new Map<string, boolean>();

/** 以引擎拼音解析作为判定，避免用正则把英文误判为拼音。 */
function isPinyinSafe(token: string, engine: EngineId): boolean {
  const key = `${engine}\u0000${token}`;
  const cached = pinyinCache.get(key);
  if (cached !== undefined) return cached;
  const result = isPinyinToken(token, engine);
  pinyinCache.set(key, result);
  return result;
}

function velocityOf(intensity: number): number {
  const value = intensity / 100;
  return Math.min(2, Math.max(0, value));
}

interface Classified {
  kind: 'rest' | 'merge' | 'note';
  resolution: LyricResolution;
  silent: boolean;
}

function classify(
  token: string,
  language: ResolvedLyricLanguage,
  cache: LyricCache,
  engine: EngineId,
): Classified {
  const resolution = cache.resolve(token, { language, engine });
  if (resolution.kind === 'silent' && resolution.reason === 'rest') {
    return { kind: 'rest', resolution, silent: true };
  }
  if (resolution.kind === 'continuation' && resolution.reason === 'hyphen') {
    return { kind: 'merge', resolution, silent: false };
  }
  const silent =
    (resolution.kind === 'silent' && resolution.reason !== 'rest') ||
    (resolution.kind === 'continuation' && resolution.reason !== 'hyphen');
  return { kind: 'note', resolution, silent };
}

/**
 * UST → 工程。
 * 存在 error 时抛出 `UstImportError`（携带报告），不返回半成品。
 */
export function convertUst(
  parsed: ParsedUst,
  options: ConvertOptions,
): { project: Project; report: ImportReport } {
  const now = options.now ?? new Date();
  const fileName = options.fileName ?? 'import.ust';
  const engine = options.engine ?? DEFAULT_ENGINE;
  const detectedLanguage = detectLyricLanguage(parsed, engine);
  const resolvedLanguage: ResolvedLyricLanguage =
    options.lyricLanguage === 'auto' ? detectedLanguage : options.lyricLanguage;

  const cache = new LyricCache();
  const warnings: AppWarning[] = [...parsed.warnings];
  const errors: AppWarning[] = [...parsed.errors];

  const notes: Note[] = [];
  const unsupportedSamples: UnsupportedLyricSample[] = [];
  const tempoEvents: Array<{ tick: number; bpm: number }> = [
    { tick: 0, bpm: parsed.settings.tempo },
  ];

  let cursor = 0;
  let created = 0;
  let rests = 0;
  let mergedNotes = 0;
  let continuationNotes = 0;
  let silentNotes = 0;
  let soundingNotes = 0;
  let vcvPrefixesStripped = 0;
  let unsupportedLyrics = 0;
  let ambiguousLyrics = 0;
  let emptyLyrics = 0;
  let sokuonNotes = 0;
  let longVowelNotes = 0;
  let localTempos = 0;
  let skippedNotes = 0;
  let pitchCurves = 0;
  let pitchMode1 = 0;
  let pitchMode2 = 0;
  let pitchSimplified = 0;
  let pitchClamped = 0;
  let pitchSkipped = 0;
  let pitchFlat = 0;
  let pitchMalformed = 0;

  const soundingEnds = new Set<number>();
  /** 音符 id → 音高数据；曲线在裁剪/合并之后按最终时值生成。 */
  const pitchByNoteId = new Map<string, UstPitchData>();

  parsed.notes.forEach((ustNote: UstNote) => {
    const startTick = cursor;
    if (ustNote.tempo !== null) {
      localTempos += 1;
      tempoEvents.push({ tick: startTick, bpm: ustNote.tempo });
    }

    const normalized = ustNote.lyric.normalize('NFC').trim();
    const parts = normalized.split(' ').filter((part) => part.length > 0);
    if (parts.length > 1) vcvPrefixesStripped += parts.length - 1;
    const token = parts.length > 0 ? (parts[parts.length - 1] as string) : '';

    const classified = classify(token, resolvedLanguage, cache, engine);
    const resolution = classified.resolution;
    for (const warning of resolution.warnings) {
      if (warning.code === 'LYRIC_AMBIGUOUS') ambiguousLyrics += 1;
      if (warning.code === 'LYRIC_UNSUPPORTED') {
        unsupportedLyrics += 1;
        if (unsupportedSamples.length < MAX_UNSUPPORTED_SAMPLES) {
          unsupportedSamples.push({
            order: ustNote.order,
            section: ustNote.section,
            token,
            reason: '非假名/拼音/罗马音',
          });
        }
      }
    }

    if (classified.kind === 'rest') {
      rests += 1;
      cursor += ustNote.length;
      return;
    }

    if (classified.kind === 'merge') {
      const previous = notes[notes.length - 1];
      const adjacent = previous !== undefined && previous.start + previous.length === startTick;
      if (previous && adjacent) {
        previous.length += ustNote.length;
        mergedNotes += 1;
        if (previous.midi !== ustNote.noteNum) {
          warnings.push({
            code: 'UST_LYRIC_CONTINUATION',
            severity: 'warning',
            message: `段落 [#${ustNote.section}] 的延长记号带有不同音高，已忽略该音高`,
            field: 'lyric',
            details: { section: ustNote.section },
          });
        }
      } else {
        warnings.push({
          code: 'UST_LYRIC_CONTINUATION',
          severity: 'warning',
          message: `段落 [#${ustNote.section}] 的延长记号找不到可延长的前音符，已作为休止处理`,
          details: { section: ustNote.section },
        });
      }
      cursor += ustNote.length;
      return;
    }

    const note: Note = {
      id: `n-${created}`,
      start: startTick,
      length: ustNote.length,
      midi: ustNote.noteNum,
      lyric: token,
      velocity: velocityOf(ustNote.intensity),
    };

    // 只有会发声的音符才写音高曲线（静音音符上的曲线不会生效）。
    let noteSounds = false;

    if (resolution.kind === 'silent' && resolution.reason === 'sokuon') {
      sokuonNotes += 1;
      silentNotes += 1;
      warnings.push({
        code: 'UST_LYRIC_SOKUON',
        severity: 'warning',
        message: `段落 [#${ustNote.section}] 的单独促音不发声`,
        details: { section: ustNote.section },
      });
    } else if (resolution.kind === 'continuation' && isContinuationToken(token)) {
      continuationNotes += 1;
      const previousSoundingEnd = [...soundingEnds].sort((a, b) => b - a)[0];
      const hasPrevious = previousSoundingEnd === startTick;
      if (token === 'ー') longVowelNotes += 1;
      if (hasPrevious) {
        soundingNotes += 1;
        noteSounds = true;
        warnings.push({
          code: token === 'ー' ? 'UST_LYRIC_LONGVOWEL' : 'UST_LYRIC_PLUS',
          severity: 'warning',
          message:
            token === 'ー'
              ? `段落 [#${ustNote.section}] 的单独长音将沿用前一音符元音`
              : `段落 [#${ustNote.section}] 的延续音符将沿用前一音符元音`,
          details: { section: ustNote.section },
        });
      } else {
        silentNotes += 1;
        warnings.push({
          code: token === 'ー' ? 'UST_LYRIC_LONGVOWEL' : 'UST_LYRIC_PLUS',
          severity: 'warning',
          message:
            token === 'ー'
              ? `段落 [#${ustNote.section}] 的单独长音没有前一个发声音符，将静音`
              : `段落 [#${ustNote.section}] 的延续音符没有前一个发声音符，将静音`,
          details: { section: ustNote.section },
        });
      }
    } else if (resolution.kind === 'syllable' && resolution.source === 'placeholder') {
      emptyLyrics += 1;
      soundingNotes += 1;
      noteSounds = true;
      warnings.push({
        code: 'UST_LYRIC_EMPTY',
        severity: 'warning',
        message: `段落 [#${ustNote.section}] 的歌词为空，将以 a 占位发声`,
        details: { section: ustNote.section },
      });
    } else if (resolution.kind === 'syllable') {
      soundingNotes += 1;
      noteSounds = true;
    }

    if (noteSounds && note.velocity > 0 && ustNote.pitch !== null) {
      pitchByNoteId.set(note.id, ustNote.pitch);
      pitchMalformed += ustNote.pitch.malformed;
    }

    notes.push(note);
    created += 1;
    if (resolution.kind === 'syllable' || resolution.kind === 'continuation') {
      soundingEnds.add(startTick + ustNote.length);
    }
    cursor += ustNote.length;
  });

  if (parsed.notes.length > MAX_SEGMENTS) {
    errors.push({
      code: 'UST_TOO_MANY_NOTES',
      severity: 'error',
      message: `UST 音符段超过 ${MAX_SEGMENTS} 个上限`,
      details: { count: parsed.notes.length },
    });
  }

  const endTick = cursor;
  const tempoMap = normalizeTempoMap(tempoEvents);
  const durationSeconds = secondsAtTick(endTick, tempoMap);
  if (durationSeconds > HARD_DURATION_SECONDS) {
    errors.push({
      code: 'UST_TOO_LONG',
      severity: 'error',
      message: `UST 总时长 ${(durationSeconds / 60).toFixed(1)} 分钟，超过 15 分钟上限`,
    });
  } else if (durationSeconds > SOFT_DURATION_SECONDS) {
    warnings.push({
      code: 'UST_LONG',
      severity: 'warning',
      message: `UST 总时长 ${(durationSeconds / 60).toFixed(1)} 分钟，超过 10 分钟`,
    });
  }

  if (soundingNotes === 0) {
    errors.push({
      code: 'UST_NO_NOTES',
      severity: 'error',
      message: '没有可发声音符，无法导入',
    });
  }

  const trimmed = trimOverlaps(notes);
  if (trimmed.overlapsTrimmed > 0) {
    warnings.push({
      code: 'UST_OVERLAP',
      severity: 'warning',
      message: `${trimmed.overlapsTrimmed} 个音符与前一个音符重叠，已裁剪前音符`,
      details: { count: trimmed.overlapsTrimmed },
    });
  }
  skippedNotes = parsed.skippedNotes + (parsed.notes.length - created - rests - mergedNotes);

  // 音高曲线：按最终（裁剪/合并后）时长换算 progress，再写回音符。
  for (const note of trimmed.notes) {
    const pitch = pitchByNoteId.get(note.id);
    if (!pitch) continue;
    const result = buildUstPitchCurve(pitch, note.length);
    if (result.kind === 'curve') {
      note.pitchCurve = result.curve;
      pitchCurves += 1;
      if (result.source === 'mode2') pitchMode2 += 1;
      else pitchMode1 += 1;
      if (result.simplified) pitchSimplified += 1;
      if (result.clamped) pitchClamped += 1;
    } else if (result.kind === 'flat') {
      pitchFlat += 1;
    } else {
      pitchSkipped += 1;
    }
  }
  if (pitchClamped > 0) {
    warnings.push({
      code: 'UST_PITCH_CLAMPED',
      severity: 'warning',
      message: `有 ${pitchClamped} 个音符的音高曲线超出 ±${MAX_CURVE_SEMITONES} 半音，已钳制`,
      details: { count: pitchClamped },
    });
  }
  if (pitchSkipped > 0) {
    warnings.push({
      code: 'UST_PITCH_SKIPPED',
      severity: 'info',
      message: `有 ${pitchSkipped} 个音符的音高数据无法使用，已跳过`,
      details: { count: pitchSkipped },
    });
  }

  const projectTitle = buildTitle(parsed.settings.projectName, fileName);
  const project: Project = {
    format: 'bbsong',
    version: PROJECT_VERSION,
    title: projectTitle,
    voicebank: options.voicebank,
    ppq: 480,
    timeSignature: { numerator: 4, denominator: 4 },
    tempoMap,
    endTick: Math.max(
      endTick,
      trimmed.notes.reduce((max, note) => Math.max(max, note.start + note.length), 0),
    ),
    notes: trimmed.notes,
    settings: {
      engine,
      sampleRate: 44100,
      normalize: true,
      masterGain: 1,
      lyricLanguage: resolvedLanguage,
    },
    app: { name: 'beepblips-sing', version: options.appVersion ?? APP_VERSION },
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  // 导入结果必须是合法工程（不返回半成品）。
  const validation = validateProject(project, { strict: true });
  if (!validation.ok) {
    for (const issue of validation.errors) {
      errors.push({
        code: 'UST_PROJECT_INVALID',
        severity: 'error',
        message: `导入结果不合法：${issue.path} ${issue.message}`,
        field: issue.path,
      });
    }
  }

  const report: ImportReport = {
    fileName,
    fileSize: options.fileSize ?? 0,
    encoding: options.encoding ?? 'utf-8',
    version: parsed.settings.version,
    projectName: parsed.settings.projectName,
    voiceDir: parsed.settings.voiceDir,
    detectedLanguage,
    resolvedLanguage,
    voicebank: options.voicebank,
    globalTempo: parsed.settings.tempo,
    localTempos,
    tempoEvents: tempoMap.length,
    totalTicks: endTick,
    durationSeconds,
    noteSections: parsed.notes.length,
    projectNotes: trimmed.notes.length,
    rests,
    mergedNotes,
    continuationNotes,
    silentNotes,
    soundingNotes,
    stats: {
      vcvPrefixesStripped,
      overlapsTrimmed: trimmed.overlapsTrimmed,
      skippedNotes,
      unknownLines: parsed.unknownLines,
      unknownKeys: Object.keys(parsed.unknownKeys).length,
      unknownSections: parsed.unknownSections.length,
      ignoredFields: { ...parsed.ignoredFields },
      unsupportedLyrics,
      unsupportedSamples,
      ambiguousLyrics,
      emptyLyrics,
      sokuonNotes,
      longVowelNotes,
      pitchCurves,
      pitchMode1,
      pitchMode2,
      pitchSimplified,
      pitchClamped,
      pitchSkipped,
      pitchFlat,
      pitchMalformed,
    },
    warnings: dedupe(warnings),
    errors: dedupe(errors),
  };

  if (report.errors.length > 0) {
    throw new UstImportError(report);
  }
  return { project, report };
}

function dedupe(items: AppWarning[]): AppWarning[] {
  const seen = new Set<string>();
  const result: AppWarning[] = [];
  for (const item of items) {
    const key = `${item.code}\u0000${item.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/** 同一 tick 的 tempo：后者生效；按 tick 升序。 */
function normalizeTempoMap(
  events: Array<{ tick: number; bpm: number }>,
): Array<{ tick: number; bpm: number }> {
  const byTick = new Map<number, number>();
  for (const event of events) byTick.set(event.tick, event.bpm);
  return [...byTick.entries()]
    .map(([tick, bpm]) => ({ tick, bpm }))
    .sort((a, b) => a.tick - b.tick);
}

/** 重叠裁剪：稳序排序后裁剪前音符。
 *  UST 的时间轴是累计长度，正常输入不会重叠；这里是防御性处理（例如手工构造/未来输入源） */
export function trimOverlaps(notes: Note[]): { notes: Note[]; overlapsTrimmed: number } {
  const sorted = notes
    .map((note, index) => ({ note, index }))
    .sort((a, b) =>
      a.note.start === b.note.start ? a.index - b.index : a.note.start - b.note.start,
    )
    .map((entry) => entry.note);

  let overlapsTrimmed = 0;
  const result: Note[] = [];
  for (const note of sorted) {
    // 可能连环重叠：逐个裁剪前面的音符；长度归零的音符直接删除。
    while (result.length > 0) {
      const previous = result[result.length - 1] as Note;
      if (note.start >= previous.start + previous.length) break;
      overlapsTrimmed += 1;
      const newLength = note.start - previous.start;
      if (newLength <= 0) {
        result.pop();
        continue;
      }
      previous.length = newLength;
      break;
    }
    result.push(note);
  }
  return { notes: result, overlapsTrimmed };
}

function buildTitle(projectName: string | null, fileName: string): string {
  const fromFile = fileName.replace(/\.[^.]+$/, '').trim();
  const raw = (projectName?.trim() || fromFile || '未命名工程').normalize('NFC');
  return [...raw].slice(0, 120).join('');
}
