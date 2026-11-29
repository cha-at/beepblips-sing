import type { NoteChange } from '../project/mutations';
import type { Note } from '../project/types';

export interface BatchAssignment {
  /** 只包含真正改变的歌词。 */
  changes: NoteChange[];
  tokens: string[];
  assignedCount: number;
  /** 超出音符数量的 token（不静默丢弃，由界面提示）。 */
  leftoverTokens: string[];
  /** 没分到 token、保持原歌词的音符数量。 */
  missingCount: number;
}

/** 按空白（空格/换行/制表符）切分批量填词输入；保留顺序。 */
export function splitBatchTokens(text: string): string[] {
  return text
    .split(/[\s\u3000]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}

/**
 * 把 token 依序分配给音符：
 * 多余 token 返回给调用方展示，不足时保留原歌词，两者都不静默。
 */
export function assignBatchLyrics(
  notes: readonly Note[],
  text: string,
  maxLength = 32,
): BatchAssignment {
  const tokens = splitBatchTokens(text).map((token) => [...token].slice(0, maxLength).join(''));
  const changes: NoteChange[] = [];
  const limit = Math.min(notes.length, tokens.length);

  for (let index = 0; index < limit; index += 1) {
    const note = notes[index];
    const token = tokens[index];
    if (!note || token === undefined) continue;
    if (note.lyric !== token) changes.push({ id: note.id, lyric: token });
  }

  return {
    changes,
    tokens,
    assignedCount: limit,
    leftoverTokens: tokens.slice(notes.length),
    missingCount: Math.max(0, notes.length - tokens.length),
  };
}
