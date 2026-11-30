import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VoiceEditorDialog } from '../../src/components/dialogs/VoiceEditorDialog';
import { BUILTIN_ENTRIES } from '../../src/domain/voicebank/builtin';

const source = BUILTIN_ENTRIES[0]!.record;

function setup(onSave = vi.fn(async (_record: unknown) => {})) {
  const onCancel = vi.fn();
  const onPreview = vi.fn();
  render(
    <VoiceEditorDialog
      source={source}
      suggestedBarcode="reso-2"
      onCancel={onCancel}
      onPreview={onPreview}
      onSave={onSave}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: '音色编辑器' });
  return { dialog, scope: within(dialog), onSave, onCancel, onPreview };
}

describe('音色编辑器', () => {
  it('预填来源音色字段与建议 barcode', () => {
    const { scope } = setup();
    expect((scope.getByLabelText(/barcode/) as HTMLInputElement).value).toBe('reso-2');
    expect((scope.getByLabelText('名称') as HTMLInputElement).value).toContain('副本');
    expect((scope.getByLabelText('breath（0–0.5）') as HTMLInputElement).value).toBe(
      String(source.voice.breath),
    );
    expect((scope.getByLabelText('source') as HTMLSelectElement).value).toBe(source.voice.source);
  });

  it('不生效字段有标注', () => {
    const { scope } = setup();
    const registerLabel = scope.getByLabelText('register（12–120）');
    expect(registerLabel).toBeTruthy();
    expect(scope.getAllByText(/本工具不生效/).length).toBeGreaterThan(0);
  });

  it('非法值禁用保存并提示', () => {
    const { scope } = setup();
    fireEvent.change(scope.getByLabelText('breath（0–0.5）'), { target: { value: '9' } });
    expect(scope.getByRole('button', { name: '另存为新音色' })).toBeDisabled();
    expect(scope.getByRole('alert').textContent).toContain('有字段不合法');
  });

  it('合法草稿另存为新音色', async () => {
    const { scope, onSave } = setup();
    fireEvent.change(scope.getByLabelText('名称'), { target: { value: '我的气声' } });
    fireEvent.click(scope.getByRole('button', { name: '另存为新音色' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const record = onSave.mock.calls[0]?.[0] as {
      barcode: string;
      name: string;
      voice: { breath: number };
    };
    expect(record.barcode).toBe('reso-2');
    expect(record.name).toBe('我的气声');
    expect(record.voice.breath).toBeCloseTo(source.voice.breath, 9);
  });

  it('元音覆盖可添加/删除并参与校验', async () => {
    const { scope, onSave } = setup();
    fireEvent.click(scope.getByRole('button', { name: '添加元音覆盖' }));
    const keyInput = scope.getByLabelText('元音名 1') as HTMLInputElement;
    expect(keyInput.value).toBe('');
    expect(scope.getByRole('button', { name: '另存为新音色' })).toBeDisabled();

    fireEvent.change(keyInput, { target: { value: 'a' } });
    await waitFor(() => expect(scope.getByRole('button', { name: '另存为新音色' })).toBeEnabled());
    fireEvent.click(scope.getByRole('button', { name: '另存为新音色' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const record = onSave.mock.calls[0]?.[0] as { voice: { vowels?: Record<string, number[]> } };
    expect(record.voice.vowels?.a).toEqual([800, 1200, 2500]);

    fireEvent.click(scope.getByRole('button', { name: '删除元音 1' }));
    expect(scope.queryByLabelText('元音名 1')).toBeNull();
  });

  it('合法草稿会去抖试听', async () => {
    vi.useFakeTimers();
    const { onPreview } = setup();
    vi.advanceTimersByTime(250);
    expect(onPreview).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
