import { getEngine } from '../engine';
import { LyricCache } from '../domain/lyrics/cache';
import { isContinuation, isSilent, isSyllable } from '../domain/lyrics/types';
import {
  engineCapabilityWarnings,
  glideNoPreviousWarning,
  pitchCurveInactiveWarning,
} from '../domain/plan/engineWarnings';
import type { Project } from '../domain/project/types';
import { SOFT_DURATION_SECONDS } from '../domain/project/validate';
import { secondsAtTick } from '../domain/time/tempoMap';
import { compareWarnings, type AppWarning } from '../domain/warnings';

export interface WarningSource {
  project: Project;
  /** 工程引用但本机缺失的 barcode；null 表示已解析。 */
  missingVoice?: string | null;
  /** 复用的解析缓存。 */
  cache?: LyricCache;
}

/** 引擎建议声线音域（超出只提示，不禁止）。 */
const SUGGESTED_MIDI_MIN = 12;
const SUGGESTED_MIDI_MAX = 120;

/**
 * 派生工程警告。
 * 不持久化；工程/音色/引擎版本变化后重新调用即可。
 */
export function deriveWarnings(source: WarningSource): AppWarning[] {
  const { project, missingVoice = null, cache = new LyricCache() } = source;
  const language = project.settings.lyricLanguage;
  const engineId = project.settings.engine;
  const engine = getEngine(engineId);
  const warnings: AppWarning[] = [...engineCapabilityWarnings(project)];

  let previousSoundingEnd: number | null = null;
  let hasPreviousSounding = false;

  for (const note of project.notes) {
    const resolution = cache.resolve(note.lyric, { language, engine: engineId });
    for (const warning of resolution.warnings) {
      warnings.push({ ...warning, noteId: note.id });
    }

    if (note.velocity === 0) {
      warnings.push({
        code: 'VELOCITY_ZERO',
        severity: 'info',
        message: '力度为 0，该音符不发声',
        noteId: note.id,
      });
    }

    if (note.midi < SUGGESTED_MIDI_MIN || note.midi > SUGGESTED_MIDI_MAX) {
      warnings.push({
        code: 'MIDI_RANGE',
        severity: 'warning',
        message: `音高 MIDI ${note.midi} 超出引擎建议音域 12–120`,
        noteId: note.id,
      });
    }

    const hasCurve = note.pitchCurve !== undefined && note.pitchCurve.length > 0;

    if (isSilent(resolution) || note.velocity === 0) {
      if (hasCurve && engine.capabilities.pitchCurve) {
        warnings.push(pitchCurveInactiveWarning(note.id));
      }
      previousSoundingEnd = null;
      continue;
    }

    if (isContinuation(resolution)) {
      const adjacent = previousSoundingEnd !== null && note.start === previousSoundingEnd;
      if (!adjacent) {
        warnings.push({
          code: 'LYRIC_CONTINUATION_ORPHAN',
          severity: 'warning',
          message: '延续音符没有与之相邻的前一个发声音符，播放时静音',
          noteId: note.id,
        });
        if (hasCurve && engine.capabilities.pitchCurve) {
          warnings.push(pitchCurveInactiveWarning(note.id));
        }
        previousSoundingEnd = null;
        continue;
      }
    }

    if (engine.capabilities.glide && note.glideIn !== undefined && note.glideIn > 0) {
      if (!hasPreviousSounding) warnings.push(glideNoPreviousWarning(note.id));
    }

    if (isSyllable(resolution) || isContinuation(resolution)) {
      previousSoundingEnd = note.start + note.length;
      hasPreviousSounding = true;
    }
  }

  if (missingVoice) {
    warnings.push({
      code: 'VOICE_MISSING',
      severity: 'warning',
      message: `工程音色 ${missingVoice} 不在本机；导入对应的 .bbvb，或以 reso 占位试听`,
      field: 'voicebank',
    });
  }

  const duration = secondsAtTick(project.endTick, project.tempoMap, project.ppq);
  if (duration > SOFT_DURATION_SECONDS) {
    warnings.push({
      code: 'PROJECT_LONG',
      severity: 'warning',
      message: `工程时长 ${(duration / 60).toFixed(1)} 分钟，超过 10 分钟；渲染与导出会更慢`,
    });
  }

  return dedupeAndSort(warnings);
}

/** 按 code + noteId + field 去重，并保持稳定顺序（级别降序 → code → 位置）。 */
export function dedupeAndSort(warnings: readonly AppWarning[]): AppWarning[] {
  const seen = new Set<string>();
  const unique: AppWarning[] = [];
  for (const warning of warnings) {
    const key = `${warning.code}\u0000${warning.noteId ?? ''}\u0000${warning.field ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(warning);
  }
  return unique.sort(compareWarnings);
}

/** 按级别统计，供状态栏与导入报告使用。 */
export function countBySeverity(warnings: readonly AppWarning[]): {
  info: number;
  warning: number;
  error: number;
  problems: number;
} {
  let info = 0;
  let warning = 0;
  let error = 0;
  for (const item of warnings) {
    if (item.severity === 'error') error += 1;
    else if (item.severity === 'warning') warning += 1;
    else info += 1;
  }
  return { info, warning, error, problems: warning + error };
}
