import { describe, expect, it } from 'vitest';
import { assignBatchLyrics, splitBatchTokens } from '../../src/domain/lyrics/batch';
import { makeNote } from '../fixtures/projects';

const notes = [0, 1, 2, 3].map((index) =>
  makeNote({ id: `n-${index}`, start: index * 480, lyric: 'a' }),
);

describe('批量填词', () => {
  it('按空格/换行切分 token', () => {
    expect(splitBatchTokens('か き\nく\tけ')).toEqual(['か', 'き', 'く', 'け']);
    expect(splitBatchTokens('  \n  ')).toEqual([]);
  });

  it('数量一致时逐个分配', () => {
    const result = assignBatchLyrics(notes, 'か き く け');
    expect(result.assignedCount).toBe(4);
    expect(result.missingCount).toBe(0);
    expect(result.leftoverTokens).toEqual([]);
    expect(result.changes.map((change) => change.lyric)).toEqual(['か', 'き', 'く', 'け']);
  });

  it('token 多于音符：多余部分返回、不覆盖', () => {
    const result = assignBatchLyrics(notes, 'か き く け こ さ');
    expect(result.assignedCount).toBe(4);
    expect(result.leftoverTokens).toEqual(['こ', 'さ']);
    expect(result.changes).toHaveLength(4);
  });

  it('token 少于音符：缺少的数量可见、其余保持原歌词', () => {
    const result = assignBatchLyrics(notes, 'か き');
    expect(result.assignedCount).toBe(2);
    expect(result.missingCount).toBe(2);
    expect(result.changes.map((change) => change.id)).toEqual(['n-0', 'n-1']);
  });

  it('相同歌词不产生变更（避免无意义的撤销步骤）', () => {
    const same = assignBatchLyrics(notes, 'a a');
    expect(same.changes).toEqual([]);
  });

  it('token 超长按 32 码点截断', () => {
    const result = assignBatchLyrics([notes[0]!], 'あ'.repeat(40));
    expect([...(result.changes[0]?.lyric ?? '')].length).toBe(32);
  });
});
