/** 应用级警告/错误。 */

export type Severity = 'info' | 'warning' | 'error';

export interface AppWarning {
  code: string;
  severity: Severity;
  message: string;
  field?: string;
  noteId?: string;
  requestId?: number;
  details?: Record<string, string | number | boolean>;
}

export function severityRank(severity: Severity): number {
  switch (severity) {
    case 'error':
      return 2;
    case 'warning':
      return 1;
    default:
      return 0;
  }
}

/** 稳定的警告顺序：级别降序 → code 升序 → 字段/音符 ID。 */
export function compareWarnings(a: AppWarning, b: AppWarning): number {
  const bySeverity = severityRank(b.severity) - severityRank(a.severity);
  if (bySeverity !== 0) return bySeverity;
  if (a.code !== b.code) return a.code < b.code ? -1 : 1;
  const aKey = `${a.noteId ?? ''}\u0000${a.field ?? ''}\u0000${a.message}`;
  const bKey = `${b.noteId ?? ''}\u0000${b.field ?? ''}\u0000${b.message}`;
  return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
}
