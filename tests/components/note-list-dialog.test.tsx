import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NoteListDialog } from '../../src/components/dialogs/NoteListDialog';
import { makeNote, makeProject } from '../fixtures/projects';

const notes = [
  makeNote({ id: 'a', start: 0, length: 480, midi: 60, lyric: 'か', velocity: 1 }),
  makeNote({ id: 'b', start: 480, length: 240, midi: 62, lyric: '', velocity: 0.5 }),
  makeNote({ id: 'c', start: 960, length: 480, midi: 64, lyric: '漢', velocity: 1 }),
];

function setup(options: { selection?: string[] } = {}) {
  const onSelect = vi.fn();
  const onDelete = vi.fn();
  const onEditLyric = vi.fn();
  const onClose = vi.fn();
  render(
    <NoteListDialog
      project={makeProject({ notes })}
      selection={options.selection ?? []}
      warnings={[{ code: 'LYRIC_EMPTY', severity: 'warning', message: '歌词为空', noteId: 'b' }]}
      onSelect={onSelect}
      onDelete={onDelete}
      onEditLyric={onEditLyric}
      onClose={onClose}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: '音符列表' });
  const rows = within(dialog).getAllByRole('row').slice(1);
  return { onSelect, onDelete, onEditLyric, onClose, dialog, rows, scope: within(dialog) };
}

describe('音符列表', () => {
  it('表格列出音符的关键字段', () => {
    const { dialog, rows } = setup();
    expect(rows).toHaveLength(3);
    const text = dialog.textContent ?? '';
    expect(text).toContain('C4 · 60');
    expect(text).toContain('1:1:0');
    expect(text).toContain('1:2:0');
    expect(text).toContain('か');
  });

  it('点击行选中该音符', () => {
    const { rows, onSelect } = setup();
    fireEvent.click(rows[1] as HTMLElement);
    expect(onSelect).toHaveBeenCalledWith(['b']);
  });

  it('方向键在行间移动并保持焦点', () => {
    const { rows } = setup();
    expect(rows[0]).toHaveFocus();
    fireEvent.keyDown(rows[0] as HTMLElement, { key: 'ArrowDown' });
    expect(rows[1]).toHaveFocus();
    fireEvent.keyDown(rows[1] as HTMLElement, { key: 'ArrowDown' });
    expect(rows[2]).toHaveFocus();
    fireEvent.keyDown(rows[2] as HTMLElement, { key: 'ArrowUp' });
    expect(rows[1]).toHaveFocus();
  });

  it('Enter 选中、Delete 删除、编辑歌词回调', () => {
    const { rows, onSelect, onDelete, onEditLyric, scope } = setup();
    // 用方向键把活动行移到第二个音符（与真实键盘路径一致）
    fireEvent.keyDown(rows[0] as HTMLElement, { key: 'ArrowDown' });
    const second = rows[1] as HTMLElement;
    fireEvent.keyDown(second, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(['b']);

    fireEvent.keyDown(second, { key: 'Delete' });
    expect(onDelete).toHaveBeenCalledWith(['b']);

    fireEvent.click(scope.getByRole('button', { name: '编辑歌词' }));
    expect(onEditLyric).toHaveBeenCalledWith('b');
  });

  it('有警告的行显示图标与说明', () => {
    const { dialog } = setup();
    const icons = within(dialog).getAllByLabelText('歌词为空');
    expect(icons.length).toBeGreaterThan(0);
  });

  it('选中行有 aria-selected 标记', () => {
    const { rows } = setup({ selection: ['c'] });
    expect(rows[2]).toHaveAttribute('aria-selected', 'true');
    expect(rows[0]).toHaveAttribute('aria-selected', 'false');
  });

  it('空工程显示提示', () => {
    render(
      <NoteListDialog
        project={makeProject()}
        selection={[]}
        warnings={[]}
        onSelect={() => {}}
        onDelete={() => {}}
        onEditLyric={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText('工程还没有音符。')).toBeTruthy();
  });
});
