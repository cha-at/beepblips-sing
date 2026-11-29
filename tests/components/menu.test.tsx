import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MenuButton } from '../../src/components/ui/Menu';

function setup(overrides: Partial<Parameters<typeof MenuButton>[0]> = {}) {
  const items = [
    { id: 'one', label: '动作一', onSelect: vi.fn() },
    { id: 'two', label: '动作二', onSelect: vi.fn(), disabled: true },
    { id: 'three', label: '动作三', onSelect: vi.fn() },
  ];
  render(<MenuButton label="更多操作" triggerLabel="更多" items={items} {...overrides} />);
  return { items };
}

describe('顶栏菜单', () => {
  it('点击打开，aria-expanded/aria-controls 同步，焦点进入第一项', () => {
    setup();
    const trigger = screen.getByRole('button', { name: '更多' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu');
    expect(trigger.getAttribute('aria-controls')).toBe(menu.id);
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(3);
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: '动作一' }));
  });

  it('方向键跳过禁用项，Home/End 跳到两端', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    const menu = screen.getByRole('menu');

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: '动作三' }));
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: '动作一' }));
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: '动作三' }));
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: '动作一' }));
  });

  it('执行菜单项后关闭并回焦触发按钮', () => {
    const { items } = setup();
    const trigger = screen.getByRole('button', { name: '更多' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: '动作一' }));
    expect(items[0]?.onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('禁用项不执行、不关闭菜单', () => {
    const { items } = setup();
    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    const disabled = screen.getByRole('menuitem', { name: '动作二' });
    expect(disabled).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(disabled);
    expect(items[1]?.onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('Esc 关闭并回焦，外部 pointerdown 关闭', () => {
    setup();
    const trigger = screen.getByRole('button', { name: '更多' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('无可用项时触发按钮禁用', () => {
    render(<MenuButton label="更多操作" triggerLabel="更多" items={[]} />);
    expect(screen.getByRole('button', { name: '更多' })).toBeDisabled();
  });
});
