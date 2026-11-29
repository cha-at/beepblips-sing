import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProjectTitle } from '../../src/components/editor/ProjectTitle';

describe('工程标题内联编辑', () => {
  it('失焦提交新标题', () => {
    const onRename = vi.fn(() => true);
    render(<ProjectTitle title="旧标题" onRename={onRename} />);
    const input = screen.getByLabelText('工程标题') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '  新标题  ' } });
    fireEvent.blur(input);
    expect(onRename).toHaveBeenCalledWith('新标题');
  });

  it('Enter 提交，值未变化不提交', () => {
    const onRename = vi.fn(() => true);
    render(<ProjectTitle title="旧标题" onRename={onRename} />);
    const input = screen.getByLabelText('工程标题');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRename).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '新标题' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledWith('新标题');
  });

  it('被拒绝时回退到原值', () => {
    const onRename = vi.fn(() => false);
    render(<ProjectTitle title="旧标题" onRename={onRename} />);
    const input = screen.getByLabelText('工程标题') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onRename).toHaveBeenCalledWith('');
    expect(input.value).toBe('旧标题');
  });

  it('Esc 还原草稿；外部标题变化同步显示', () => {
    const onRename = vi.fn(() => true);
    const { rerender } = render(<ProjectTitle title="旧标题" onRename={onRename} />);
    const input = screen.getByLabelText('工程标题') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '临时' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input.value).toBe('旧标题');
    expect(onRename).not.toHaveBeenCalled();

    rerender(<ProjectTitle title="撤销后的标题" onRename={onRename} />);
    expect(input.value).toBe('撤销后的标题');
  });
});
