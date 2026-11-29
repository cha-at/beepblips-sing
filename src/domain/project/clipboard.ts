import type { Note, Project } from './types';

export interface PasteResult {
  project: Project;
  pasted: Note[];
  /** 因重叠被跳过的音符数（不静默覆盖）。 */
  skipped: number;
}

/** 生成工程内未使用的音符 id。 */
function nextId(existing: Set<string>): string {
  for (let index = 0; index < 100_000; index += 1) {
    const candidate = `n-${index}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `n-${Date.now()}`;
}

/**
 * 把一组音符粘贴到 atTick（以组内最小 start 对齐），
 * 与已有音符或本次已粘贴音符重叠的会被跳过并计数。
 */
export function pasteNotes(project: Project, source: readonly Note[], atTick: number): PasteResult {
  if (source.length === 0) return { project, pasted: [], skipped: 0 };
  const offset = Math.min(...source.map((note) => note.start));
  const existing = new Set(project.notes.map((note) => note.id));
  const occupied = project.notes.map((note) => ({
    start: note.start,
    end: note.start + note.length,
  }));
  const pasted: Note[] = [];
  let skipped = 0;

  for (const note of [...source].sort((a, b) => a.start - b.start)) {
    const start = Math.max(0, atTick + (note.start - offset));
    const end = start + note.length;
    const conflict = occupied.some((other) => start < other.end && end > other.start);
    if (conflict) {
      skipped += 1;
      continue;
    }
    const id = nextId(existing);
    existing.add(id);
    const copy: Note = { ...note, id, start };
    pasted.push(copy);
    occupied.push({ start, end });
  }

  if (pasted.length === 0) return { project, pasted, skipped };
  const notes = [...project.notes, ...pasted].sort((a, b) => a.start - b.start);
  const endTick = notes.reduce(
    (max, note) => Math.max(max, note.start + note.length),
    project.endTick,
  );
  return { project: { ...project, notes, endTick }, pasted, skipped };
}

/** 复制副本：紧跟选区末尾之后粘贴。 */
export function duplicateNotes(project: Project, source: readonly Note[]): PasteResult {
  if (source.length === 0) return { project, pasted: [], skipped: 0 };
  const end = Math.max(...source.map((note) => note.start + note.length));
  return pasteNotes(project, source, end);
}
