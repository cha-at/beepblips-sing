import { PPQ, type Project } from './types';
import { createDefaultProject } from './defaults';

/**
 * 示例工程：4 个音符的短旋律 + 假名歌词，共 4 小节。
 * 用于首次体验；载入后可撤销。
 */
export function createExampleProject(now: Date = new Date()): Project {
  const base = createDefaultProject(now);
  return {
    ...base,
    title: '示例：きらきら',
    endTick: 4 * 4 * PPQ,
    notes: [
      { id: 'n-0', start: 0, length: 480, midi: 60, lyric: 'き', velocity: 1 },
      { id: 'n-1', start: 480, length: 480, midi: 62, lyric: 'ら', velocity: 1 },
      { id: 'n-2', start: 960, length: 480, midi: 64, lyric: 'き', velocity: 1 },
      { id: 'n-3', start: 1440, length: 960, midi: 67, lyric: 'ら', velocity: 1 },
    ],
  };
}
