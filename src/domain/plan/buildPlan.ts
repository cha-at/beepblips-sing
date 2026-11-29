import type { SyllableEvent, Voice } from '@monoiar/beepblips';
import { LyricCache } from '../lyrics/cache';
import { isContinuation, isSilent, isSyllable, type LyricResolution } from '../lyrics/types';
import type { Project } from '../project/types';
import { assertValidProject } from '../project/validate';
import { secondsAtTick } from '../time/tempoMap';
import type { AppWarning } from '../warnings';

/** 与引擎 `RenderablePlan` 兼容的最小 Plan v1。 */
export interface BuiltPlan {
  version: 1;
  duration: number;
  text: string;
  events: SyllableEvent[];
  /** 构建过程中产生的全部警告（带 noteId）。 */
  warnings: AppWarning[];
  /** 每个音符的解析警告，供检查器/状态栏使用。 */
  noteWarnings: ReadonlyMap<string, AppWarning[]>;
  soundingNoteIds: string[];
  skippedNoteIds: string[];
}

export class PlanBuildError extends Error {
  readonly code = 'PLAN_SELF_CHECK' as const;

  constructor(message: string) {
    super(message);
    this.name = 'PlanBuildError';
  }
}

/** 新乐句的静默间隔阈值。 */
const PHRASE_GAP_SECONDS = 0.25;

export interface BuildPlanOptions {
  /** 复用解析缓存；不传则每次新建。 */
  cache?: LyricCache;
}

/**
 * 工程 → Plan v1。
 * 静音音符（っ/R）、力度 0 与无法接续的延续音符不产生事件。
 */
export function buildPlan(
  project: Project,
  voice: Voice,
  options: BuildPlanOptions = {},
): BuiltPlan {
  assertValidProject(project);
  const cache = options.cache ?? new LyricCache();
  const language = project.settings.lyricLanguage;
  const endSeconds = secondsAtTick(project.endTick, project.tempoMap, project.ppq);

  const events: SyllableEvent[] = [];
  const warnings: AppWarning[] = [];
  const noteWarnings = new Map<string, AppWarning[]>();
  const soundingNoteIds: string[] = [];
  const skippedNoteIds: string[] = [];

  let previousSoundingEndTick: number | null = null;
  let previousResolution: LyricResolution | null = null;
  let previousEndSeconds = 0;
  let phraseId = -1;
  let silentSincePreviousSounding = false;

  for (const note of project.notes) {
    const resolution = cache.resolve(note.lyric, { language });
    if (resolution.warnings.length > 0) {
      noteWarnings.set(note.id, [...resolution.warnings]);
      warnings.push(...resolution.warnings.map((warning) => ({ ...warning, noteId: note.id })));
    }

    if (isSilent(resolution)) {
      skippedNoteIds.push(note.id);
      silentSincePreviousSounding = true;
      continue;
    }

    if (note.velocity === 0) {
      skippedNoteIds.push(note.id);
      silentSincePreviousSounding = true;
      continue;
    }

    let effective: ResolutionForEvent | null = null;

    if (isContinuation(resolution)) {
      const previousSounding = previousResolution;
      const adjacent =
        previousSoundingEndTick !== null &&
        previousSounding !== null &&
        isSyllable(previousSounding) &&
        note.start === previousSoundingEndTick;
      if (!adjacent) {
        const warning: AppWarning = {
          code: 'LYRIC_CONTINUATION_ORPHAN',
          severity: 'warning',
          message: '延续音符没有与之相邻的前一个发声音符，已静音',
          noteId: note.id,
        };
        warnings.push(warning);
        noteWarnings.set(note.id, [...(noteWarnings.get(note.id) ?? []), warning]);
        skippedNoteIds.push(note.id);
        silentSincePreviousSounding = true;
        continue;
      }
      effective = {
        vowels: previousSounding.vowels,
        coda: previousSounding.coda,
        jitter: previousSounding.jitter,
        tone: previousSounding.tone,
        kindOf: previousSounding.kindOf,
        moras: previousSounding.moras,
        nasalOnly: previousSounding.nasalOnly,
        text: note.lyric,
      };
    } else if (isSyllable(resolution)) {
      effective = {
        vowels: resolution.vowels,
        coda: resolution.coda,
        jitter: resolution.jitter,
        tone: resolution.tone,
        kindOf: resolution.kindOf,
        moras: resolution.moras,
        nasalOnly: resolution.nasalOnly,
        text: note.lyric,
      };
    }

    if (!effective) {
      skippedNoteIds.push(note.id);
      continue;
    }

    const t0 = secondsAtTick(note.start, project.tempoMap, project.ppq);
    const t1 = secondsAtTick(note.start + note.length, project.tempoMap, project.ppq);

    const startsNewPhrase =
      phraseId < 0 || silentSincePreviousSounding || t0 - previousEndSeconds >= PHRASE_GAP_SECONDS;
    if (startsNewPhrase) phraseId += 1;

    const event: SyllableEvent = {
      kind: 'syl',
      t0,
      t1,
      text: effective.text,
      wordId: events.length,
      vowels: [...effective.vowels],
      // 延续音符不重新起辅音，只延续前一个元音；普通音节沿用解析结果。
      onset: isContinuation(resolution) ? { type: 'none' } : { ...resolution.onset },
      coda: effective.coda,
      pitch: [note.midi - voice.register],
      amp: note.velocity,
      stress: 0,
      tone: effective.tone,
      jitter: effective.jitter,
      kindOf: effective.kindOf,
      phraseId,
      terminal: false,
      finalSyl: false,
      ...(effective.moras !== undefined ? { moras: effective.moras } : {}),
      ...(effective.nasalOnly !== undefined ? { nasalOnly: effective.nasalOnly } : {}),
    };

    events.push(event);
    soundingNoteIds.push(note.id);
    // 延续音符不改变 previousResolution，这样连续多个延续仍继承最初的音节。
    if (!isContinuation(resolution)) previousResolution = resolution;
    previousSoundingEndTick = note.start + note.length;
    previousEndSeconds = t1;
    silentSincePreviousSounding = false;
  }

  selfCheck(events, endSeconds);

  return {
    version: 1,
    duration: endSeconds,
    text: project.notes.map((note) => note.lyric).join(' '),
    events,
    warnings,
    noteWarnings,
    soundingNoteIds,
    skippedNoteIds,
  };
}

interface ResolutionForEvent {
  vowels: SyllableEvent['vowels'];
  coda: 'n' | 'ng' | null;
  jitter: number;
  tone: number | null;
  kindOf: SyllableEvent['kindOf'];
  moras?: number;
  nasalOnly?: boolean;
  text: string;
}

/** Plan 自检：任何不满足都视为实现缺陷。 */
function selfCheck(events: SyllableEvent[], duration: number): void {
  let previousT1 = -Infinity;
  for (const event of events) {
    if (!Number.isFinite(event.t0) || !Number.isFinite(event.t1)) {
      throw new PlanBuildError('Plan 事件时间不是有限数');
    }
    if (event.t1 <= event.t0) {
      throw new PlanBuildError(`Plan 事件时值非法：t0=${event.t0} t1=${event.t1}`);
    }
    if (event.t0 < previousT1) {
      throw new PlanBuildError('Plan 事件重叠：同一时间出现两个音节');
    }
    if (event.pitch.length === 0 || !event.pitch.every(Number.isFinite)) {
      throw new PlanBuildError('Plan 事件音高非法');
    }
    previousT1 = event.t1;
  }
  if (previousT1 > duration) {
    throw new PlanBuildError(
      `Plan duration (${duration}) 小于最后一个事件结束时间 (${previousT1})`,
    );
  }
}

/** 该工程是否至少有一个可发声音符（用于禁用播放/导出）。 */
export function hasSoundingNotes(plan: BuiltPlan): boolean {
  return plan.events.length > 0;
}
