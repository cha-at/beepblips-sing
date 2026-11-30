import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ExportWavDialog } from '../../src/components/dialogs/ExportWavDialog';
import { makeNote, makeProject } from '../fixtures/projects';
import type { AppWarning } from '../../src/domain/warnings';

function setup(
  options: {
    project?: ReturnType<typeof makeProject>;
    warnings?: AppWarning[];
    hasLoop?: boolean;
    missingVoice?: string | null;
    onExport?: (o: unknown) => Promise<void>;
  } = {},
) {
  const onExport = vi.fn(options.onExport ?? (async () => {}));
  const onCancel = vi.fn();
  render(
    <ExportWavDialog
      project={options.project ?? makeProject({ notes: [makeNote({ id: 'a' })] })}
      warnings={options.warnings ?? []}
      hasLoop={options.hasLoop ?? false}
      missingVoice={options.missingVoice ?? null}
      onCancel={onCancel}
      onExport={onExport}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: '导出 WAV' });
  return { dialog, scope: within(dialog), onExport, onCancel };
}

describe('WAV 导出对话框', () => {
  it('默认使用工程采样率与归一化设置', () => {
    const { scope } = setup();
    expect((scope.getByLabelText('采样率') as HTMLSelectElement).value).toBe('44100');
    expect((scope.getByLabelText('峰值归一化') as HTMLInputElement).checked).toBe(true);
  });

  it('确认后按选择导出', async () => {
    const { scope, onExport } = setup();
    fireEvent.change(scope.getByLabelText('采样率'), { target: { value: '48000' } });
    fireEvent.click(scope.getByLabelText('峰值归一化'));
    fireEvent.click(scope.getByRole('button', { name: '导出' }));

    await waitFor(() => expect(onExport).toHaveBeenCalled());
    expect(onExport).toHaveBeenCalledWith({ range: 'all', sampleRate: 48000, normalize: false });
  });

  it('没有循环时循环区间不可选', () => {
    const { scope } = setup({ hasLoop: false });
    const loopRadio = scope.getAllByRole('radio')[1] as HTMLInputElement;
    expect(loopRadio).toBeDisabled();
  });

  it('有循环时可选择循环区间', async () => {
    const { scope, onExport } = setup({ hasLoop: true });
    fireEvent.click(scope.getAllByRole('radio')[1] as HTMLInputElement);
    fireEvent.click(scope.getByRole('button', { name: '导出' }));
    await waitFor(() =>
      expect(onExport).toHaveBeenCalledWith({ range: 'loop', sampleRate: 44100, normalize: true }),
    );
  });

  it('无音符时禁用导出并提示', () => {
    const { scope } = setup({ project: makeProject() });
    expect(scope.getByRole('button', { name: '导出' })).toBeDisabled();
    expect(scope.getByRole('alert').textContent).toContain('无可发声音符');
  });

  it('缺失音色与问题音符在确认区可见', () => {
    const { scope } = setup({
      missingVoice: 'friend-voice',
      warnings: [{ code: 'LYRIC_EMPTY', severity: 'warning', message: '歌词为空', noteId: 'a' }],
    });
    expect(scope.getByText(/reso 占位音色导出/)).toBeTruthy();
    expect(scope.getByText(/1 个问题音符/)).toBeTruthy();
  });

  it('导出失败显示错误', async () => {
    const { scope } = setup({
      onExport: async () => {
        throw new Error('渲染线程崩溃');
      },
    });
    fireEvent.click(scope.getByRole('button', { name: '导出' }));
    await waitFor(() => expect(scope.getByText(/渲染线程崩溃/)).toBeTruthy());
    // 失败后按钮恢复可用以便重试
    await waitFor(() => expect(scope.getByRole('button', { name: '导出' })).toBeEnabled());
  });
});
