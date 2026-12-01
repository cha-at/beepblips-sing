import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UstImportDialog } from '../../src/components/dialogs/UstImportDialog';
import { fixtureF1, fixtureF2, fixtureF9NoNotes } from '../fixtures/ust';

function renderDialog(bytes: Uint8Array, fileName = 'demo.ust', onConfirm = vi.fn()) {
  const onCancel = vi.fn();
  render(
    <UstImportDialog
      fileName={fileName}
      bytes={bytes}
      voicebank="reso"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: '导入 UST' });
  const stat = (label: string): string | null => {
    const term = [...dialog.querySelectorAll('dt')].find(
      (element) => element.textContent === label,
    );
    return term?.nextElementSibling?.textContent ?? null;
  };
  return { onCancel, onConfirm, dialog, stat, scope: within(dialog) };
}

describe('UST 导入对话框', () => {
  it('展示报告摘要并允许确认', () => {
    const { onConfirm, scope, stat } = renderDialog(fixtureF1());

    expect(scope.getByText('demo.ust')).toBeTruthy();
    expect(scope.getByText('Shift-JIS')).toBeTruthy();
    expect(stat('UST 版本')).toBe('缺失');
    expect(stat('生成音符')).toBe('5');
    expect(stat('总 ticks')).toBe('2400');
    expect(stat('时长')).toBe('0:03'); // 2.5 s 四舍五入
    expect(stat('休止')).toBe('0');

    const confirm = scope.getByRole('button', { name: '导入并替换当前工程' });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0]?.[0]?.project.notes).toHaveLength(5);
  });

  it('语言覆盖会改变写入工程的语言与解析结果', () => {
    const { scope, stat } = renderDialog(fixtureF2());
    const languageSelect = scope.getByLabelText('写入工程的语言') as HTMLSelectElement;
    expect(languageSelect.value).toBe('zh');
    expect(stat('未支持歌词')).toBe('0');

    fireEvent.change(languageSelect, { target: { value: 'ja' } });
    expect((scope.getByLabelText('写入工程的语言') as HTMLSelectElement).value).toBe('ja');
    // 强制 ja 后，拼音 token 变成未支持歌词
    // 'wo' 正好是罗马音（を），因此只有两个带声调数字的 token 变成未支持
    expect(stat('未支持歌词')).toBe('2');
  });

  it('error 报告禁用导入并显示原因', () => {
    const { scope } = renderDialog(fixtureF9NoNotes());
    expect(scope.getByRole('button', { name: '导入并替换当前工程' })).toBeDisabled();
    expect(scope.getAllByText(/没有可发声音符/).length).toBeGreaterThan(0);
    expect(scope.getByLabelText('错误（无法导入）')).toBeTruthy();
  });

  it('编码覆盖可重试：错误编码不会崩溃，且降级可见', () => {
    const { scope, stat } = renderDialog(fixtureF1());
    expect(stat('未支持歌词')).toBe('0');
    fireEvent.change(scope.getByLabelText('编码'), { target: { value: 'utf-8' } });
    // ASCII 段落仍可解析，但歌词变乱码 → 必须体现为“未支持歌词”而不是静默成功
    expect(Number(stat('未支持歌词'))).toBeGreaterThan(0);
    expect(scope.getByLabelText('编码')).toHaveValue('utf-8');
  });

  it('取消与 Esc 都会关闭', () => {
    const { onCancel } = renderDialog(fixtureF1());
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('未知段/未知键与音高曲线统计出现在报告中', () => {
    const { scope, stat } = renderDialog(
      new TextEncoder().encode(
        [
          '[#SETTING]',
          'Tempo=120',
          'UnknownKey=1',
          '[#WEIRD]',
          'x=1',
          '[#0000]',
          'Length=480',
          'Lyric=か',
          'NoteNum=60',
          'PBS=0;10',
          'PBW=240,240',
          'PBY=-20,0',
          '[#TRACKEND]',
        ].join('\r\n'),
      ),
    );
    expect(stat('音高曲线')).toBe('1');
    expect(stat('曲线简化（>32 点）')).toBe('0');
    expect(stat('曲线越界钳制')).toBe('0');
    expect(stat('音高未导入')).toBe('0');
    expect(scope.getAllByText(/未知段落/).length).toBeGreaterThan(0);
  });
});
