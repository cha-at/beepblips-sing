import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LyricOverlay } from '../../src/components/editor/LyricOverlay';
import { makeNote } from '../fixtures/projects';

function setup(lyric = 'か') {
  const onCommit = vi.fn();
  const onCancel = vi.fn();
  render(
    <LyricOverlay
      note={makeNote({ id: 'a', lyric })}
      rect={{ x: 100, y: 40, width: 60, height: 18 }}
      offset={{ x: 46, y: 22 }}
      onCommit={onCommit}
      onCancel={onCancel}
    />,
  );
  const input = screen.getByLabelText('歌词') as HTMLInputElement;
  return { input, onCommit, onCancel };
}

describe('歌词内联输入层', () => {
  it('定位在音符上并自动获得焦点', () => {
    const { input } = setup();
    expect(input).toHaveFocus();
    expect(input.style.left).toBe('146px');
    expect(input.style.top).toBe('62px');
    expect(input.style.width).toBe('64px'); // 最小于 64px
  });

  it('Enter 提交并跳到下一个音符', () => {
    const { input, onCommit } = setup();
    fireEvent.change(input, { target: { value: 'き' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith('き', 'next');
  });

  it('Tab 提交并前进', () => {
    const { input, onCommit } = setup();
    fireEvent.change(input, { target: { value: 'く' } });
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(onCommit).toHaveBeenCalledWith('く', 'next');
  });

  it('Esc 取消不提交', () => {
    const { input, onCommit, onCancel } = setup();
    fireEvent.change(input, { target: { value: 'け' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('IME 组合期间的 Enter 不提交', () => {
    const { input, onCommit } = setup();
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'か' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith('か', 'next');
  });

  it('失焦提交并停留在当前音符', () => {
    const { input, onCommit } = setup();
    fireEvent.change(input, { target: { value: 'さ' } });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledWith('さ', 'stay');
  });

  it('提交只会发生一次（Enter 后失焦不重复）', () => {
    const { input, onCommit } = setup();
    fireEvent.change(input, { target: { value: 'し' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});
