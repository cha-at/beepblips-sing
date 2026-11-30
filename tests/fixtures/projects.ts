import { createDefaultProject } from '../../src/domain/project/defaults';
import type { Note, Project, TempoEvent } from '../../src/domain/project/types';
import type { EngineId } from '../../src/engine';

export function makeNote(partial: Partial<Note> & { id: string }): Note {
  return {
    start: 0,
    length: 480,
    midi: 60,
    lyric: 'か',
    velocity: 1,
    ...partial,
  };
}

export interface MakeProjectOptions {
  notes?: Note[];
  tempoMap?: TempoEvent[];
  endTick?: number;
  lyricLanguage?: Project['settings']['lyricLanguage'];
  voicebank?: string;
  engine?: EngineId;
  title?: string;
}

/** 构造合法工程（默认 120 BPM / 4/4 / endTick 由音符决定）。 */
export function makeProject(options: MakeProjectOptions = {}): Project {
  const notes = options.notes ?? [];
  const lastEnd = notes.reduce((max, note) => Math.max(max, note.start + note.length), 0);
  const project = createDefaultProject(new Date('2026-01-01T00:00:00.000Z'));
  return {
    ...project,
    title: options.title ?? '测试工程',
    voicebank: options.voicebank ?? 'reso',
    tempoMap: options.tempoMap ?? [{ tick: 0, bpm: 120 }],
    endTick: options.endTick ?? Math.max(15360, lastEnd),
    notes,
    settings: {
      ...project.settings,
      engine: options.engine ?? project.settings.engine,
      lyricLanguage: options.lyricLanguage ?? 'auto',
    },
  };
}

/** 依次排开的音符，默认每音符 480 ticks、歌词 か。 */
export function sequenceNotes(specs: Array<Partial<Note> & { id?: string }>): Note[] {
  let cursor = 0;
  return specs.map((spec, index) => {
    const note = makeNote({
      id: spec.id ?? `n-${index}`,
      start: spec.start ?? cursor,
      ...spec,
    });
    cursor = note.start + note.length;
    return note;
  });
}
