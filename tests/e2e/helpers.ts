import type { Page } from '@playwright/test';

/** 打开顶栏“更多”菜单；返回菜单面板 locator。 */
export async function openHeaderMenu(page: Page) {
  await page.getByRole('button', { name: '更多', exact: true }).click();
  const menu = page.getByRole('menu');
  await menu.waitFor();
  return menu;
}

/** 通过“更多”菜单执行一项命令（低频动作都收在这里）。 */
export async function clickHeaderMenu(page: Page, name: string) {
  const menu = await openHeaderMenu(page);
  await menu.getByRole('menuitem', { name, exact: true }).click();
}

/** 展开左栏的“工程设置”（默认收起）。 */
export async function openProjectSettings(page: Page) {
  await page.getByTestId('project-settings-toggle').click();
}
