import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VoicebankLibraryDialog } from '../../src/components/dialogs/VoicebankLibraryDialog';
import { BUILTIN_ENTRIES } from '../../src/domain/voicebank/builtin';
import type { VoicebankEntry } from '../../src/domain/voicebank/types';

const customEntry: VoicebankEntry = {
  origin: 'custom',
  importedAt: '2026-01-01T00:00:00.000Z',
  record: {
    format: 'bbvb',
    version: 1,
    barcode: 'my-air',
    name: '我的气声',
    engine: { name: 'beepblips', version: '1.0.0' },
    voice: BUILTIN_ENTRIES[0]!.record.voice,
  },
};

function setup(
  options: { current?: string; missing?: string | null; entries?: VoicebankEntry[] } = {},
) {
  const handlers = {
    onSelect: vi.fn(),
    onPreview: vi.fn(),
    onCopy: vi.fn(),
    onExport: vi.fn(),
    onDelete: vi.fn(),
    onImport: vi.fn(),
    onClose: vi.fn(),
  };
  render(
    <VoicebankLibraryDialog
      entries={options.entries ?? [...BUILTIN_ENTRIES, customEntry]}
      currentBarcode={options.current ?? 'reso'}
      missingBarcode={options.missing ?? null}
      {...handlers}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: '音色库' });
  return { dialog, scope: within(dialog), ...handlers };
}

describe('音色库对话框', () => {
  it('分区显示内置与自定义音色，并标记使用中', () => {
    const { scope } = setup();
    expect(scope.getByRole('heading', { name: /内置音色（10）/ })).toBeTruthy();
    expect(scope.getByRole('heading', { name: /自定义音色（1）/ })).toBeTruthy();
    expect(scope.getAllByText('使用中')).toHaveLength(1);
    expect(scope.getByText('my-air')).toBeTruthy();
  });

  it('搜索按名称或 barcode 过滤', () => {
    const { scope } = setup();
    fireEvent.change(scope.getByLabelText('搜索音色'), { target: { value: '气声' } });
    expect(scope.getByRole('heading', { name: /自定义音色（1）/ })).toBeTruthy();
    expect(scope.getByRole('heading', { name: /内置音色（0）/ })).toBeTruthy();
    expect(scope.getByText('没有匹配的音色。')).toBeTruthy();
  });

  it('使用/试听/复制按钮触发回调', () => {
    const { scope, onSelect, onPreview, onCopy } = setup();
    const row = scope.getByText('my-air').closest('li') as HTMLElement;
    const rowScope = within(row);
    fireEvent.click(rowScope.getByRole('button', { name: '使用' }));
    expect(onSelect).toHaveBeenCalledWith('my-air');

    fireEvent.click(rowScope.getByRole('button', { name: '试听' }));
    expect(onPreview).toHaveBeenCalledWith('my-air');

    fireEvent.click(rowScope.getByRole('button', { name: '复制' }));
    expect(onCopy).toHaveBeenCalledWith('my-air');
  });

  it('当前音色的“使用”按钮禁用', () => {
    const { scope } = setup({ current: 'reso' });
    const currentButtons = scope.getAllByRole('button', { name: '当前' });
    expect(currentButtons).toHaveLength(1);
    expect(currentButtons[0]).toBeDisabled();
  });

  it('自定义音色可导出，删除需要二次确认', () => {
    const { scope, onExport, onDelete } = setup();
    const row = scope.getByText('my-air').closest('li') as HTMLElement;
    const rowScope = within(row);

    fireEvent.click(rowScope.getByRole('button', { name: '导出' }));
    expect(onExport).toHaveBeenCalledWith('my-air');

    fireEvent.click(rowScope.getByRole('button', { name: '删除' }));
    expect(onDelete).not.toHaveBeenCalled();
    const confirm = scope.getByRole('alertdialog', { name: /删除后不可恢复/ });
    fireEvent.click(within(confirm).getByRole('button', { name: '删除' }));
    expect(onDelete).toHaveBeenCalledWith('my-air');
  });

  it('内置音色没有导出/删除按钮', () => {
    const { scope } = setup();
    const row = scope.getByText('warm').closest('li') as HTMLElement;
    expect(within(row).queryByRole('button', { name: '导出' })).toBeNull();
    expect(within(row).queryByRole('button', { name: '删除' })).toBeNull();
  });

  it('缺失音色提示与导入入口', () => {
    const { scope, onImport } = setup({ missing: 'friend-voice' });
    expect(scope.getByText(/friend-voice/)).toBeTruthy();
    fireEvent.click(scope.getByRole('button', { name: '导入 .bbvb' }));
    expect(onImport).toHaveBeenCalled();
  });
});
