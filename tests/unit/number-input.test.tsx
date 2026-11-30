import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NumberInput } from '../../src/components/ui/NumberInput';

describe('NumberInput 小数支持', () => {
  it('precision=1 显示并提交四舍五入后的小数', () => {
    const onCommit = vi.fn();
    render(
      <NumberInput
        label="半音"
        value={12.34}
        min={-24}
        max={24}
        precision={1}
        onCommit={onCommit}
      />,
    );
    const input = screen.getByLabelText('半音') as HTMLInputElement;
    expect(input.value).toBe('12.3');
    expect(input.inputMode).toBe('decimal');

    fireEvent.change(input, { target: { value: '45.67' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).not.toHaveBeenCalled();
    expect(input).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(input, { target: { value: '-1.29' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith(-1.3);
  });

  it('precision=0 保持整数行为', () => {
    const onCommit = vi.fn();
    render(<NumberInput label="起点" value={0} min={0} max={100} onCommit={onCommit} />);
    const input = screen.getByLabelText('起点') as HTMLInputElement;
    expect(input.inputMode).toBe('numeric');
    fireEvent.change(input, { target: { value: '42.6' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith(43);
  });
});
