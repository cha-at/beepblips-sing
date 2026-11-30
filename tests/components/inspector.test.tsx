import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Inspector } from '../../src/components/editor/Inspector';
import { makeNote, makeProject } from '../fixtures/projects';
import type { AppWarning } from '../../src/domain/warnings';

function setup(
  options: {
    notes?: ReturnType<typeof makeNote>[];
    selection?: string[];
    warnings?: AppWarning[];
  } = {},
) {
  const project = makeProject({
    notes: options.notes ?? [makeNote({ id: 'a', start: 480, length: 480, midi: 60, lyric: 'か' })],
  });
  const onChangeNote = vi.fn();
  render(
    <Inspector
      project={project}
      selection={options.selection ?? ['a']}
      warnings={options.warnings ?? []}
      onChangeNote={onChangeNote}
    />,
  );
  return { onChangeNote, project };
}

describe('音符检查器', () => {
  it('展示 start/length/midi/lyric/velocity 与 bar:beat:tick', () => {
    setup();
    const inspector = screen.getByRole('complementary', { name: '音符检查器' });
    const scope = within(inspector);

    expect((scope.getByLabelText('起点') as HTMLInputElement).value).toBe('480');
    expect(scope.getByText('1:2:0')).toBeTruthy();
    expect((scope.getByLabelText('时值') as HTMLInputElement).value).toBe('480');
    expect((scope.getByLabelText('MIDI / 音名') as HTMLInputElement).value).toBe('60');
    expect(scope.getByText(/C4/)).toBeTruthy();
    expect((scope.getByLabelText('歌词') as HTMLInputElement).value).toBe('か');
    expect((scope.getByLabelText('力度（%）') as HTMLInputElement).value).toBe('100');
  });

  it('编辑字段：Enter 提交一次变更', () => {
    const { onChangeNote } = setup();
    const length = screen.getByLabelText('时值') as HTMLInputElement;
    fireEvent.change(length, { target: { value: '960' } });
    fireEvent.keyDown(length, { key: 'Enter' });
    expect(onChangeNote).toHaveBeenCalledWith({ id: 'a', length: 960 });
  });

  it('非法值不写入并标记 aria-invalid', () => {
    const { onChangeNote } = setup();
    const length = screen.getByLabelText('时值') as HTMLInputElement;
    fireEvent.change(length, { target: { value: '0' } });
    fireEvent.keyDown(length, { key: 'Enter' });
    expect(onChangeNote).not.toHaveBeenCalled();
    expect(length).toHaveAttribute('aria-invalid', 'true');
  });

  it('歌词编辑与 Esc 还原', () => {
    const { onChangeNote } = setup();
    const lyric = screen.getByLabelText('歌词') as HTMLInputElement;
    fireEvent.change(lyric, { target: { value: 'き' } });
    fireEvent.keyDown(lyric, { key: 'Escape' });
    expect((screen.getByLabelText('歌词') as HTMLInputElement).value).toBe('か');

    fireEvent.change(lyric, { target: { value: 'く' } });
    fireEvent.blur(lyric);
    expect(onChangeNote).toHaveBeenCalledWith({ id: 'a', lyric: 'く' });
  });

  it('力度按百分比编辑并转换为 0–2', () => {
    const { onChangeNote } = setup();
    const velocity = screen.getByLabelText('力度（%）') as HTMLInputElement;
    fireEvent.change(velocity, { target: { value: '150' } });
    fireEvent.keyDown(velocity, { key: 'Enter' });
    expect(onChangeNote).toHaveBeenCalledWith({ id: 'a', velocity: 1.5 });
  });

  it('显示读音：元音/辅音/鼻音', () => {
    setup();
    expect(screen.getByText('假名')).toBeTruthy();
    expect(screen.getByText('a')).toBeTruthy();
    expect(screen.getAllByText('塞音').length).toBeGreaterThan(0);
  });

  it('显示该音符的警告', () => {
    setup({
      notes: [makeNote({ id: 'a', lyric: '' })],
      warnings: [
        {
          code: 'LYRIC_EMPTY',
          severity: 'warning',
          message: '歌词为空，已按 a 占位演唱。',
          noteId: 'a',
        },
      ],
    });
    expect(screen.getByText('歌词为空，已按 a 占位演唱。')).toBeTruthy();
  });

  it('多选时给出说明而不是编辑表单', () => {
    setup({
      notes: [makeNote({ id: 'a' }), makeNote({ id: 'b', start: 480 })],
      selection: ['a', 'b'],
    });
    expect(screen.getByText(/已选中多个音符/)).toBeTruthy();
  });

  it('未选中时显示提示', () => {
    setup({ selection: [] });
    expect(screen.getByText(/未选中音符/)).toBeTruthy();
  });
});
