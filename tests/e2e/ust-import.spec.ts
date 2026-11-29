import { expect, test } from '@playwright/test';
import { clickHeaderMenu } from './helpers';
import { hasRealUst, readRealUst } from '../fixtures/ustReal';

/** 用真实歌曲夹具跑通「文件选择 → 报告 → 确认 → 工程替换」。 */
test.describe('UST 导入（真实夹具）', () => {
  test('假名夹具 ぺぽよ - 拝啓.ust', async ({ page }) => {
    test.skip(!hasRealUst('ぺぽよ - 拝啓.ust'), '真实 UST 夹具未安装');
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));

    await page.goto('/');
    await expect(page.getByRole('heading', { name: '还没有音符' })).toBeVisible();

    await page.setInputFiles('input[type="file"]', {
      name: 'ぺぽよ - 拝啓.ust',
      mimeType: 'text/plain',
      buffer: readRealUst('ぺぽよ - 拝啓.ust'),
    });

    const dialog = page.getByRole('dialog', { name: '导入 UST' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Shift-JIS');
    await expect(dialog).toContainText('95520');
    await expect(dialog).toContainText('209');

    await dialog.getByRole('button', { name: '导入并替换当前工程' }).click();
    await expect(dialog).toBeHidden();

    const statusbar = page.getByRole('contentinfo');
    await expect(statusbar).toContainText('209');
    await expect(page.getByTestId('piano-roll-canvas')).toBeVisible();

    // 导入报告可在导入后再次查看（只读）
    await clickHeaderMenu(page, '最近导入报告');
    const reopened = page.getByRole('dialog', { name: '最近一次导入报告' });
    await expect(reopened).toBeVisible();
    await expect(reopened).toContainText('95520');
    await expect(reopened.getByRole('button', { name: '导入并替换当前工程' })).toHaveCount(0);
    await reopened.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(reopened).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('罗马音夹具 rusino - looping the rooms.ust', async ({ page }) => {
    test.skip(!hasRealUst('rusino - looping the rooms.ust'), '真实 UST 夹具未安装');
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));

    await page.goto('/');
    await page.setInputFiles('input[type="file"]', {
      name: 'rusino - looping the rooms.ust',
      mimeType: 'text/plain',
      buffer: readRealUst('rusino - looping the rooms.ust'),
    });

    const dialog = page.getByRole('dialog', { name: '导入 UST' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('123360');
    await expect(dialog).toContainText('325');
    // 自动判定为日文罗马音
    await expect(dialog).toContainText('日文（假名/罗马音）');

    await dialog.getByRole('button', { name: '导入并替换当前工程' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('contentinfo')).toContainText('325');
    expect(errors).toEqual([]);
  });

  test('损坏文件不替换工程', async ({ page }) => {
    await page.goto('/');
    await page.setInputFiles('input[type="file"]', {
      name: 'broken.ust',
      mimeType: 'text/plain',
      buffer: Buffer.from('这不是 UST 文件'),
    });

    const dialog = page.getByRole('dialog', { name: '导入 UST' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: '导入并替换当前工程' })).toBeDisabled();
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(page.getByRole('heading', { name: '还没有音符' })).toBeVisible();
  });
});
