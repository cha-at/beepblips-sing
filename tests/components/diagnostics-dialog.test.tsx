import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DiagnosticsDialog } from '../../src/components/dialogs/DiagnosticsDialog';
import type { AppWarning } from '../../src/domain/warnings';

const warnings: AppWarning[] = [
  { code: 'LYRIC_EMPTY', severity: 'warning', message: '歌词为空', noteId: 'n-0' },
  { code: 'LYRIC_UNSUPPORTED', severity: 'warning', message: '未支持歌词', noteId: 'n-1' },
  { code: 'VOICE_MISSING', severity: 'warning', message: '音色缺失', field: 'voicebank' },
];

function setup(options: { warnings?: AppWarning[]; saveError?: string | null } = {}) {
  const onClose = vi.fn();
  render(
    <DiagnosticsDialog
      warnings={options.warnings ?? warnings}
      saveError={options.saveError ?? null}
      onClose={onClose}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: '警告与诊断' });
  return { dialog, scope: within(dialog), onClose };
}

describe('警告与诊断', () => {
  it('按级别列出警告与 code/音符 id', () => {
    const { scope } = setup();
    expect(scope.getByText('LYRIC_EMPTY')).toBeTruthy();
    expect(scope.getByText('[n-0]')).toBeTruthy();
    expect(scope.getByText(/音色缺失/)).toBeTruthy();
  });

  it('没有警告时显示空状态', () => {
    const { scope } = setup({ warnings: [] });
    expect(scope.getByText('没有警告。')).toBeTruthy();
  });

  it('保存失败在诊断中可见', () => {
    const { scope } = setup({ saveError: '本地存储空间不足' });
    expect(scope.getByRole('alert').textContent).toContain('本地存储空间不足');
  });

  it('复制诊断写入剪贴板（不含歌词正文）', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const { scope } = setup();
    fireEvent.click(scope.getByRole('button', { name: '复制诊断' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const text = writeText.mock.calls[0]?.[0] as unknown as string;
    expect(text).toContain('LYRIC_EMPTY');
    expect(text).toContain('note=n-0');
    expect(scope.getByRole('button', { name: '已复制' })).toBeTruthy();
  });

  it('关闭按钮触发 onClose', () => {
    const { scope, onClose } = setup();
    fireEvent.click(scope.getByRole('button', { name: '关闭对话框' }));
    expect(onClose).toHaveBeenCalled();
  });
});
