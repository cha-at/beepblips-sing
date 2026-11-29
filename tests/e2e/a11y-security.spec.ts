import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { clickHeaderMenu } from './helpers';

/** 无障碍扫描、无外部网络、帮助与窄屏提示。 */
test.describe('无障碍与安全', () => {
  test('编辑器与对话框通过 axe 扫描（无 serious/critical）', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    await expect(page.getByTestId('piano-roll-canvas')).toBeVisible();

    const editorScan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const serious = editorScan.violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    expect(serious, JSON.stringify(serious.map((v) => v.id))).toEqual([]);

    await clickHeaderMenu(page, '帮助 / 关于');
    const dialog = page.getByRole('dialog', { name: '帮助 / 关于' });
    await expect(dialog).toBeVisible();
    const dialogScan = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(
      dialogScan.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  });

  test('运行时没有外部网络请求', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (url.startsWith('data:') || url.startsWith('blob:')) return;
      if (url.startsWith('http://127.0.0.1:4173')) return;
      external.push(url);
    });

    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    await clickHeaderMenu(page, '帮助 / 关于');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('piano-roll-canvas')).toBeVisible();
    expect(external).toEqual([]);
  });

  test('帮助显示快捷键、许可与源码链接，Esc 关闭', async ({ page }) => {
    await page.goto('/');
    await clickHeaderMenu(page, '帮助 / 关于');
    const dialog = page.getByRole('dialog', { name: '帮助 / 关于' });
    await expect(dialog).toContainText('Ctrl/Cmd + Z');
    await expect(dialog).toContainText('AGPL-3.0-or-later');
    await expect(dialog).toContainText('MIT');
    await expect(dialog.getByRole('link')).toHaveAttribute('href', /^https:\/\//);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('“?” 打开帮助，窄屏显示提示', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await page.goto('/');
    await expect(page.getByRole('note')).toContainText('建议在 1280×720');

    await page.locator('body').click({ position: { x: 5, y: 400 } });
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: '帮助 / 关于' })).toBeVisible();
  });

  test('焦点陷阱：Tab 在对话框内循环', async ({ page }) => {
    await page.goto('/');
    await clickHeaderMenu(page, '帮助 / 关于');
    const dialog = page.getByRole('dialog', { name: '帮助 / 关于' });
    await expect(dialog).toBeVisible();

    for (let index = 0; index < 6; index += 1) {
      await page.keyboard.press('Tab');
    }
    const inside = await page.evaluate(() => {
      const active = document.activeElement;
      return Boolean(active?.closest('[role="dialog"]'));
    });
    expect(inside).toBe(true);
  });
});
