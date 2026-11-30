import { getEngine } from '../../engine';
import type { Project } from '../project/types';
import type { AppWarning } from '../warnings';

export const ENGINE_PITCH_CURVE_UNSUPPORTED = 'ENGINE_PITCH_CURVE_UNSUPPORTED';
export const ENGINE_GLIDE_UNSUPPORTED = 'ENGINE_GLIDE_UNSUPPORTED';
export const GLIDE_NO_PREVIOUS = 'GLIDE_NO_PREVIOUS';
export const PITCH_CURVE_INACTIVE = 'PITCH_CURVE_INACTIVE';

/**
 * classic 引擎下，工程里存在只有 ext 支持的字段时的可见警告。
 * 数据不会被删除；切回 ext 后警告自动消失。
 */
export function engineCapabilityWarnings(project: Project): AppWarning[] {
  const engine = getEngine(project.settings.engine);
  if (engine.capabilities.pitchCurve && engine.capabilities.glide) return [];

  const warnings: AppWarning[] = [];
  for (const note of project.notes) {
    if (note.pitchCurve !== undefined && note.pitchCurve.length > 0) {
      warnings.push({
        code: ENGINE_PITCH_CURVE_UNSUPPORTED,
        severity: 'warning',
        message:
          '当前引擎 beepblips 不支持音高曲线，该音符的曲线不会生效；切到 beepblips-ext 后恢复。',
        noteId: note.id,
      });
    }
    if (note.glideIn !== undefined && note.glideIn > 0) {
      warnings.push({
        code: ENGINE_GLIDE_UNSUPPORTED,
        severity: 'warning',
        message: '当前引擎 beepblips 不支持滑入，该音符的滑入不会生效；切到 beepblips-ext 后恢复。',
        noteId: note.id,
      });
    }
  }
  return warnings;
}

export function glideNoPreviousWarning(noteId: string): AppWarning {
  return {
    code: GLIDE_NO_PREVIOUS,
    severity: 'info',
    message: '滑入需要前一个发声音符，首个发声音符的滑入已忽略。',
    noteId,
  };
}

export function pitchCurveInactiveWarning(noteId: string): AppWarning {
  return {
    code: PITCH_CURVE_INACTIVE,
    severity: 'info',
    message: '该音符不发声，音高曲线不会生效。',
    noteId,
  };
}
