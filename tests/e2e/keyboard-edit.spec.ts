import { expect, test } from '@playwright/test';
import { clickHeaderMenu } from './helpers';

/**
 * 键盘编辑验收：
 * 仅用键盘完成「建 4 个音符 + 填词 + 改音高/时值 + 撤销」。
 */
test.describe('键盘编辑流程', () => {
  test('纯键盘建音符、填词、改音高与时值、撤销', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));

    await page.goto('/');
    await expect(page.getByRole('heading', { name: '还没有音符' })).toBeVisible();
    await page.locator('body').click({ position: { x: 5, y: 400 } });

    // 连按 4 次 N：依次在 0/480/960/1440 建音符
    for (let index = 0; index < 4; index += 1) {
      await page.keyboard.press('n');
    }
    const statusbar = page.getByRole('contentinfo');
    await expect(statusbar).toContainText('4');

    // 方向键改音高与时值
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Control+z');
    // 撤销三次：时值、两次音高
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');

    // Enter 打开歌词输入层并输入
    await page.keyboard.press('Enter');
    const overlay = page.locator('.lyric-overlay');
    await expect(overlay).toBeVisible();
    await overlay.fill('ら');
    await overlay.press('Enter');

    // Enter 会跳到下一个音符；用音符列表确认歌词已写入
    await clickHeaderMenu(page, '音符列表');
    const list = page.getByRole('dialog', { name: '音符列表' });
    await expect(list).toBeVisible();
    await expect(list).toContainText('ら');
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  test('载入示例工程后可见 4 个音符', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    await expect(page.getByRole('heading', { name: '还没有音符' })).toBeHidden();
    await expect(page.getByRole('contentinfo')).toContainText('4');
  });
});
