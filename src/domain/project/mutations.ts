import type { Note, Project } from './types';
import { curvePointsEqual } from '../pitch/curve';

export type NoteChange = Pick<Note, 'id'> & Partial<Omit<Note, 'id'>>;

/** 按 id 应用局部变更，未变化的音符对象保持引用不变（利于快照共享）。 */
export function applyNoteChanges(project: Project, changes: readonly NoteChange[]): Project {
  if (changes.length === 0) return project;
  const byId = new Map(changes.map((change) => [change.id, change]));
  let changed = false;
  const notes = project.notes.map((note) => {
    const change = byId.get(note.id);
    if (!change) return note;
    const next: Note = { ...note, ...change };
    if (
      next.start === note.start &&
      next.length === note.length &&
      next.midi === note.midi &&
      next.lyric === note.lyric &&
      next.velocity === note.velocity &&
      next.glideIn === note.glideIn &&
      curvePointsEqual(next.pitchCurve, note.pitchCurve)
    ) {
      return note;
    }
    changed = true;
    return next;
  });
  if (!changed) return project;
  const sorted = notes.every(
    (note, index) => index === 0 || (notes[index - 1]?.start ?? 0) <= note.start,
  )
    ? notes
    : [...notes].sort((a, b) => a.start - b.start);
  const endTick = sorted.reduce(
    (max, note) => Math.max(max, note.start + note.length),
    project.endTick,
  );
  return { ...project, notes: sorted, endTick };
}

/** 插入音符（若与已有音符重叠则裁剪到空位；返回 null 表示放不下）。 */
export function insertNote(project: Project, note: Note): Project | null {
  const conflict = project.notes.some(
    (other) => note.start < other.start + other.length && note.start + note.length > other.start,
  );
  if (conflict) return null;
  const notes = [...project.notes, note].sort((a, b) => a.start - b.start);
  return {
    ...project,
    notes,
    endTick: Math.max(project.endTick, note.start + note.length),
  };
}

export function deleteNotes(project: Project, ids: ReadonlySet<string>): Project {
  const notes = project.notes.filter((note) => !ids.has(note.id));
  if (notes.length === project.notes.length) return project;
  return { ...project, notes };
}

/** 规范化：按 start 升序排序并抬高 endTick 以包含所有音符。 */
export function normalizeNotes(project: Project): Project {
  const sorted = [...project.notes].sort((a, b) => a.start - b.start);
  const endTick = sorted.reduce(
    (max, note) => Math.max(max, note.start + note.length),
    project.endTick,
  );
  const sameOrder = sorted.every((note, index) => note === project.notes[index]);
  if (sameOrder && endTick === project.endTick) return project;
  return { ...project, notes: sorted, endTick };
}
