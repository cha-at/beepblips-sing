import { expect, test } from '@playwright/test';
import { clickHeaderMenu, openProjectSettings } from './helpers';

/** 滚轮与滚动条导航、缩放、标题编辑、菜单与折叠面板。 */
test.describe('卷帘导航与信息架构', () => {
  test('滚轮、Shift+滚轮、键盘与拖拽都能滚动卷帘', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    const canvas = page.getByTestId('piano-roll-canvas');
    await canvas.waitFor();
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;

    const hscroll = page.getByTestId('piano-roll-hscroll');
    const vscroll = page.getByTestId('piano-roll-vscroll');
    const valueOf = async (selector: string) =>
      Number(await page.getByTestId(selector).getAttribute('aria-valuenow'));

    await page.mouse.move(box.x + 300, box.y + 300);
    await page.mouse.wheel(0, 240);
    await expect.poll(() => valueOf('piano-roll-vscroll')).toBeGreaterThan(0);

    // 回归：平滑滚动后 topMidi 带小数，黑键行/琴键不能因此消失。
    // 竖向取一列像素统计不同颜色：琴键列至少要有白键、黑键、分隔线三种。
    const colors = await page.evaluate(() => {
      const distinct = (selector: string, x: number) => {
        const canvas = document.querySelector(selector) as HTMLCanvasElement;
        const context = canvas.getContext('2d');
        if (!context) return 0;
        const dpr = canvas.width / canvas.getBoundingClientRect().width;
        const data = context.getImageData(Math.round(x * dpr), 0, 1, canvas.height).data;
        const seen = new Set<string>();
        for (let i = 0; i < data.length; i += 4) {
          seen.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
        }
        return seen.size;
      };
      return {
        keyboard: distinct('.roll__keyboard', 10),
        roll: distinct('.roll__canvas', 400),
      };
    });
    expect(colors.keyboard).toBeGreaterThanOrEqual(3);
    expect(colors.roll).toBeGreaterThanOrEqual(3);

    await page.mouse.wheel(240, 0);
    await expect.poll(() => valueOf('piano-roll-hscroll')).toBeGreaterThan(0);

    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 200);
    await page.keyboard.up('Shift');
    await expect.poll(() => valueOf('piano-roll-hscroll')).toBeGreaterThan(400);

    // 键盘操作滚动条
    await hscroll.focus();
    const max = Number(await hscroll.getAttribute('aria-valuemax'));
    await page.keyboard.press('End');
    await expect.poll(() => valueOf('piano-roll-hscroll')).toBe(max);
    await page.keyboard.press('Home');
    await expect.poll(() => valueOf('piano-roll-hscroll')).toBe(0);

    // 拖拽滑块
    const thumb = page.locator('[data-testid="piano-roll-hscroll"] .scrollbar__thumb');
    const thumbBox = await thumb.boundingBox();
    expect(thumbBox).toBeTruthy();
    if (!thumbBox) return;
    await page.mouse.move(thumbBox.x + thumbBox.width / 2, thumbBox.y + thumbBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(thumbBox.x + thumbBox.width / 2 + 120, thumbBox.y + thumbBox.height / 2, {
      steps: 6,
    });
    await page.mouse.up();
    await expect.poll(() => valueOf('piano-roll-hscroll')).toBeGreaterThan(0);

    await expect(vscroll).toBeVisible();
  });

  test('Ctrl+滚轮与视图按钮缩放，适应窗口后滚动条禁用', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    const canvas = page.getByTestId('piano-roll-canvas');
    const box = await canvas.boundingBox();
    if (!box) throw new Error('canvas missing');
    const zoom = page.locator('.transport__zoom');
    await expect(zoom).toHaveText('100%');

    await page.mouse.move(box.x + 400, box.y + 300);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -240);
    await page.keyboard.up('Control');
    await expect(zoom).not.toHaveText('100%');

    const zoomedIn = Number((await zoom.textContent())?.replace('%', ''));
    await page.getByRole('button', { name: '放大' }).click();
    await expect
      .poll(async () => Number((await zoom.textContent())?.replace('%', '')))
      .toBeGreaterThan(zoomedIn);

    await page.getByRole('button', { name: '适应窗口' }).click();
    await expect(page.getByTestId('piano-roll-hscroll')).toHaveAttribute('aria-disabled', 'true');
  });

  test('标题可在顶栏改名并随自动保存持久化', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    const title = page.getByLabel('工程标题');
    await title.fill('我的新工程');
    await title.press('Enter');
    await expect(title).toHaveValue('我的新工程');
    await expect(page.getByRole('contentinfo')).toContainText('已保存');

    await page.reload();
    await expect(page.getByLabel('工程标题')).toHaveValue('我的新工程');
  });

  test('“更多”菜单可键盘操作，并从菜单打开音符列表', async ({ page }) => {
    await page.goto('/');
    const trigger = page.getByRole('button', { name: '更多', exact: true });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(page.getByRole('menuitem').first()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem').nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(trigger).toBeFocused();

    await clickHeaderMenu(page, '音符列表');
    await expect(page.getByRole('dialog', { name: '音符列表' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: '音符列表' })).toBeHidden();
  });

  test('工程设置默认折叠，展开后可改 BPM 并更新摘要', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByLabel('BPM')).toBeHidden();
    await openProjectSettings(page);
    await expect(page.getByLabel('BPM')).toBeVisible();

    await page.getByLabel('BPM').fill('100');
    await page.getByLabel('BPM').press('Enter');
    await expect(page.getByTestId('project-settings-toggle')).toContainText('100 BPM');
  });
});
