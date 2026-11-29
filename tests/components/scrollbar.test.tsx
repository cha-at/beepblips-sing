import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ScrollBar } from '../../src/components/ui/ScrollBar';

function setup(overrides: Partial<Parameters<typeof ScrollBar>[0]> = {}) {
  const onChange = vi.fn();
  const utils = render(
    <ScrollBar
      orientation="horizontal"
      total={1000}
      page={250}
      value={0}
      track={300}
      label="水平滚动"
      controls="roll-canvas"
      onChange={onChange}
      testId="scroll"
      {...overrides}
    />,
  );
  return { onChange, ...utils };
}

const bar = () => screen.getByRole('scrollbar', { name: '水平滚动' });

describe('自制滚动条', () => {
  it('暴露 role=scrollbar 的数值与朝向', () => {
    setup();
    const element = bar();
    expect(element).toHaveAttribute('aria-orientation', 'horizontal');
    expect(element).toHaveAttribute('aria-valuemin', '0');
    expect(element).toHaveAttribute('aria-valuemax', '750');
    expect(element).toHaveAttribute('aria-valuenow', '0');
    expect(element).toHaveAttribute('aria-controls', 'roll-canvas');
    expect(element).toHaveAttribute('tabindex', '0');
    expect(element.querySelector('.scrollbar__thumb')).not.toBeNull();
  });

  it('键盘：方向键小步、PageUp/Down 翻页、Home/End 到两端', () => {
    const { onChange } = setup();
    fireEvent.keyDown(bar(), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith(6.25);
    fireEvent.keyDown(bar(), { key: 'PageDown' });
    expect(onChange).toHaveBeenLastCalledWith(225);
    fireEvent.keyDown(bar(), { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith(750);
    // 受控组件：Home 在 value=0 时不产生变更
    onChange.mockClear();
    fireEvent.keyDown(bar(), { key: 'Home' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('键盘在末端往回滚', () => {
    const { onChange } = setup({ value: 750 });
    fireEvent.keyDown(bar(), { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(bar(), { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith(743.75);
    fireEvent.keyDown(bar(), { key: 'PageUp' });
    expect(onChange).toHaveBeenLastCalledWith(525);
  });

  it('点击轨道把滑块中心移到指针处', () => {
    const { onChange } = setup();
    // 轨道 300px、滑块 75px；点到 150px → 目标偏移 150 - 37.5 = 112.5 → 375
    fireEvent.pointerDown(bar(), { clientX: 150, clientY: 6, button: 0 });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]).toBeCloseTo(375, 6);
  });

  it('拖拽滑块按像素换算滚动值', () => {
    const { onChange } = setup({ value: 100 });
    const thumb = bar().querySelector('.scrollbar__thumb') as HTMLElement;
    fireEvent.pointerDown(thumb, { clientX: 10, clientY: 6, button: 0 });
    fireEvent.pointerMove(bar(), { clientX: 60, clientY: 6 });
    fireEvent.pointerUp(bar(), { clientX: 60, clientY: 6 });
    // 起点 value 100 → 偏移 30px；拖 50px 到 80px，行程 225px → 80/225*750 ≈ 266.67
    expect(onChange).toHaveBeenLastCalledWith(expect.closeTo(266.67));
  });

  it('内容不溢出时禁用且不渲染滑块', () => {
    setup({ total: 100, page: 200 });
    const element = bar();
    expect(element).toHaveAttribute('aria-disabled', 'true');
    expect(element.querySelector('.scrollbar__thumb')).toBeNull();
    fireEvent.keyDown(element, { key: 'End' });
  });

  it('轨道长度为 0 时不产生 NaN', () => {
    setup({ track: 0 });
    expect(bar()).toHaveAttribute('aria-disabled', 'true');
    expect(bar().getAttribute('aria-valuemax')).toBe('0');
  });
});
