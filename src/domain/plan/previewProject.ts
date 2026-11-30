import { PPQ, type Note, type Project } from '../project/types';
import { isContinuation } from '../lyrics/types';
import { resolveLyric } from '../lyrics/resolver';

/**
 * 音符试听用的迷你工程：
 * 目标音符放到 tick 0；若它是延续音符，前面补上最近一个可发声音符。
 */
export function buildNotePreviewProject(project: Project, noteId: string): Project | null {
  const index = project.notes.findIndex((note) => note.id === noteId);
  const target = project.notes[index];
  if (!target) return null;

  const language = project.settings.lyricLanguage;
  const engine = project.settings.engine;
  const resolution = resolveLyric(target.lyric, { language, engine });
  const source: Note[] = [];

  if (isContinuation(resolution)) {
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      const previous = project.notes[cursor];
      if (!previous) continue;
      const previousResolution = resolveLyric(previous.lyric, { language, engine });
      if (previousResolution.kind === 'syllable') {
        source.push(previous);
        break;
      }
    }
  }
  source.push(target);

  const offset = source[0]?.start ?? target.start;
  const notes = source.map((note, position) => ({
    ...note,
    id: `p-${position}`,
    start: note.start - offset + position * 0,
  }));
  const endTick = notes.reduce<number>((max, note) => Math.max(max, note.start + note.length), PPQ);

  return {
    ...project,
    title: `试听：${target.lyric || 'a'}`,
    notes,
    endTick,
  };
}

/** 音色试听：固定 3 个音符（ら ら ら，C4/E4/G4），120 BPM。 */
export function buildVoicePreviewProject(project: Project): Project {
  const notes: Note[] = [60, 64, 67].map((midi, index) => ({
    id: `v-${index}`,
    start: index * PPQ,
    length: PPQ / 2,
    midi,
    lyric: 'ら',
    velocity: 1,
  }));
  return {
    ...project,
    title: '音色试听',
    tempoMap: [{ tick: 0, bpm: 120 }],
    notes,
    endTick: 3 * PPQ,
  };
}
