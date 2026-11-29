import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Transport } from '../../src/components/editor/Transport';

function setup(overrides: Partial<Parameters<typeof Transport>[0]> = {}) {
  const props = {
    playing: false,
    busy: false,
    canPlay: true,
    positionSec: 0,
    durationSec: 16,
    loopEnabled: false,
    followPlayhead: true,
    error: null,
    onPlay: vi.fn(),
    onStop: vi.fn(),
    onToggleLoop: vi.fn(),
    onToggleFollow: vi.fn(),
    onHome: vi.fn(),
    ...overrides,
  };
  render(<Transport {...props} />);
  return props;
}

describe('运输条', () => {
  it('显示播放位置与总时长', () => {
    setup({ positionSec: 1.5, durationSec: 16 });
    expect(screen.getByLabelText('播放位置').textContent).toBe('0:01.500 / 0:16.000');
  });

  it('播放/停止按钮的可用状态', () => {
    const props = setup();
    expect(screen.getByRole('button', { name: '播放' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '停止' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '播放' }));
    expect(props.onPlay).toHaveBeenCalled();
  });

  it('播放中禁用播放、启用停止', () => {
    setup({ playing: true });
    expect(screen.getByRole('button', { name: '播放' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '停止' })).toBeEnabled();
  });

  it('无可发声音符时禁用播放并提示', () => {
    setup({ canPlay: false });
    expect(screen.getByRole('button', { name: '播放' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '播放' }).getAttribute('title')).toContain(
      '无可发声',
    );
  });

  it('渲染中显示忙碌态', () => {
    setup({ busy: true });
    expect(screen.getByRole('button', { name: '渲染中…' })).toBeDisabled();
  });

  it('循环与跟随是 aria-pressed 切换', () => {
    const props = setup({ loopEnabled: true, followPlayhead: false });
    expect(screen.getByRole('button', { name: '循环' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '跟随播放头' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    fireEvent.click(screen.getByRole('button', { name: '循环' }));
    expect(props.onToggleLoop).toHaveBeenCalled();
  });

  it('错误可见（不只靠颜色）', () => {
    setup({ error: 'Worker 崩溃' });
    expect(screen.getByRole('alert').textContent).toContain('Worker 崩溃');
  });
});
