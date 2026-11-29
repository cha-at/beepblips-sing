import { fireEvent, screen, within } from '@testing-library/react';

/**
 * 顶栏“更多”菜单：低频动作（音符列表/最近导入报告/恢复备份/帮助）收在菜单里。
 * 测试统一从这里进入，避免每个用例重复写开菜单的两步。
 */
export function openHeaderMenu(): HTMLElement {
  fireEvent.click(screen.getByRole('button', { name: '更多' }));
  return screen.getByRole('menu');
}

export function clickHeaderMenu(label: string | RegExp): void {
  const menu = openHeaderMenu();
  fireEvent.click(within(menu).getByRole('menuitem', { name: label }));
}
