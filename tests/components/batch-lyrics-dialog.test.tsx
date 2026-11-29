import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BatchLyricsDialog } from '../../src/components/dialogs/BatchLyricsDialog';
import { makeNote } from '../fixtures/projects';

const notes = [0, 1, 2].map((index) =>
  makeNote({ id: `n-${index}`, start: index * 480, lyric: index === 0 ? 'か' : 'a' }),
);

function renderDialog(onConfirm = vi.fn()) {
  const onCancel = vi.fn();
  render(<BatchLyricsDialog notes={notes} onCancel={onCancel} onConfirm={onConfirm} />);
  const dialog = screen.getByRole('dialog', { name: '批量填词' });
  return { dialog, scope: within(dialog), onCancel, onConfirm };
}

function summary(scope: ReturnType<typeof within>, label: string): string | null {
  const term = scope.getByLabelText(label);
  return term.textContent;
}

describe('批量填词对话框', () => {
  it('数量一致时写入对应歌词', () => {
    const { scope, onConfirm } = renderDialog();
    fireEvent.change(scope.getByLabelText('批量填词'), { target: { value: 'き く け' } });

    expect(summary(scope, 'token')).toBe('3');
    expect(summary(scope, '将写入')).toBe('3');

    fireEvent.click(scope.getByRole('button', { name: '写入选中音符' }));
    expect(onConfirm).toHaveBeenCalledWith([
      { id: 'n-0', lyric: 'き' },
      { id: 'n-1', lyric: 'く' },
      { id: 'n-2', lyric: 'け' },
    ]);
  });

  it('token 多于音符：提示多余内容', () => {
    const { scope } = renderDialog();
    fireEvent.change(scope.getByLabelText('批量填词'), { target: { value: 'き く け こ さ' } });
    expect(scope.getByText(/多余的 token/)).toBeTruthy();
    expect(scope.getAllByText(/こ さ/).length).toBeGreaterThan(0);
  });

  it('token 少于音符：提示未填数量', () => {
    const { scope } = renderDialog();
    fireEvent.change(scope.getByLabelText('批量填词'), { target: { value: 'き' } });
    expect(scope.getByText(/还有音符没有 token/)).toBeTruthy();
  });

  it('未输入时确认按钮禁用', () => {
    const { scope } = renderDialog();
    expect(scope.getByRole('button', { name: '写入选中音符' })).toBeDisabled();
    expect(scope.getByText('请至少输入一个 token')).toBeTruthy();
  });

  it('预览显示前几个音符的分配', () => {
    const { scope } = renderDialog();
    fireEvent.change(scope.getByLabelText('批量填词'), { target: { value: 'き く' } });
    const preview = scope.getByLabelText('预览');
    expect(preview.textContent).toContain('き');
    expect(preview.textContent).toContain('く');
  });

  it('取消不会提交', () => {
    const { scope, onCancel, onConfirm } = renderDialog();
    fireEvent.click(scope.getByRole('button', { name: '取消' }));
    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
