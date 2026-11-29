import { useEffect, useRef, useState } from 'react';
import type { Note } from '../../domain/project/types';
import { strings } from '../../ui/strings';

export interface LyricOverlayProps {
  note: Note;
  /** 相对卷帘画布左上角的矩形（CSS px）。 */
  rect: { x: number; y: number; width: number; height: number };
  /** offsetX/offsetY：画布在容器中的偏移（左侧键盘 + 顶部标尺）。 */
  offset: { x: number; y: number };
  onCommit: (lyric: string, move: 'next' | 'stay') => void;
  onCancel: () => void;
  maxLength?: number;
}

const MIN_WIDTH = 64;

/**
 * 歌词内联输入层：DOM input 覆盖在音符上，
 * Enter/Tab 提交并跳到下一个音符，Esc 取消，支持中文/日文 IME 组合。
 */
export function LyricOverlay({
  note,
  rect,
  offset,
  onCommit,
  onCancel,
  maxLength = 32,
}: LyricOverlayProps) {
  const [value, setValue] = useState(note.lyric);
  const composing = useRef(false);
  const done = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  const commit = (move: 'next' | 'stay') => {
    if (done.current) return;
    done.current = true;
    onCommit(value, move);
  };

  return (
    <input
      ref={inputRef}
      className="lyric-overlay"
      style={{
        left: offset.x + rect.x,
        top: offset.y + rect.y,
        width: Math.max(MIN_WIDTH, rect.width),
        height: Math.max(20, rect.height),
      }}
      aria-label={strings.inspector.lyric}
      value={value}
      maxLength={maxLength}
      onChange={(event) => setValue(event.target.value)}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          // IME 组合中的 Enter 用于确认候选词，不提交。
          if (composing.current || event.nativeEvent.isComposing) return;
          event.preventDefault();
          commit('next');
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          done.current = true;
          onCancel();
          return;
        }
        if (event.key === 'Tab') {
          event.preventDefault();
          if (composing.current) return;
          commit('next');
        }
      }}
      onBlur={() => commit('stay')}
    />
  );
}
