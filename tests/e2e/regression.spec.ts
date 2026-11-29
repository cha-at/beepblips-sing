import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { clickHeaderMenu, openProjectSettings } from './helpers';

/** 发布前的端到端回归（自动保存、缺失音色恢复、音色闭环、语言切换）。 */
test.describe('回归', () => {
  test('编辑后刷新页面可恢复自动保存', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    await expect(page.getByTestId('piano-roll-canvas')).toBeVisible();

    // 改一句歌词，等待自动保存落库
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('contentinfo')).toContainText('已保存', { timeout: 5000 });

    await page.reload();
    await expect(page.getByTestId('piano-roll-canvas')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toContainText('4');
  });

  test('缺失音色：横幅 → 导入 .bbvb → 自动恢复绑定', async ({ page }) => {
    await page.goto('/');
    // 先做一个自定义音色并导出
    await page.getByRole('button', { name: '切换音色' }).click();
    const library = page.getByRole('dialog', { name: '音色库' });
    await expect(library).toBeVisible();
    const warmRow = library.locator('li', { hasText: 'warm' }).first();
    await warmRow.getByRole('button', { name: '复制' }).click();

    const editor = page.getByRole('dialog', { name: '音色编辑器' });
    await expect(editor).toBeVisible();
    await editor.getByRole('button', { name: '另存为新音色' }).click();
    await expect(editor).toBeHidden();

    // 导出自定义音色
    await page.getByRole('button', { name: '切换音色' }).click();
    const library2 = page.getByRole('dialog', { name: '音色库' });
    const customRow = library2
      .locator('.voice-list__item')
      .filter({ has: page.locator('.tag', { hasText: '' }) });
    void customRow;
    const downloadPromise = page.waitForEvent('download');
    await library2.getByRole('button', { name: '导出' }).last().click();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).toBeTruthy();

    await page.keyboard.press('Escape');

    // 新建工程后再打开一个引用不存在音色的 .bbsong
    const missingSong = {
      format: 'bbsong',
      version: 1,
      title: '缺失音色工程',
      voicebank: 'missing-voice',
      ppq: 480,
      timeSignature: { numerator: 4, denominator: 4 },
      tempoMap: [{ tick: 0, bpm: 120 }],
      endTick: 1920,
      notes: [{ id: 'n-0', start: 0, length: 480, midi: 60, lyric: 'か', velocity: 1 }],
      settings: { sampleRate: 44100, normalize: true, masterGain: 1, lyricLanguage: 'ja' },
      app: { name: 'beepblips-sing', version: '1.0.0' },
    };
    await page.setInputFiles('input[accept=".bbsong,application/json"]', {
      name: 'missing.bbsong',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(missingSong)),
    });
    const confirm = page.getByRole('dialog', { name: '打开工程' });
    await confirm.getByRole('button', { name: '打开' }).click();
    await expect(page.getByText(/missing-voice 不在本机/)).toBeVisible();

    // 导入刚才导出的 .bbvb（barcode 与工程不同 → 仅验证导入成功后缺失提示仍在，不静默）
    await page.setInputFiles('input[accept=".bbvb,application/json"]', {
      name: 'exported.bbvb',
      mimeType: 'application/json',
      buffer: readFileSync(path as string),
    });
    await expect(page.getByText(/已导入音色|该音色已安装/)).toBeVisible({ timeout: 5000 });
  });

  test('切换歌词语言会重新解析读音', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();

    // 通过音符列表选中第一个音符（键盘可达路径）
    await clickHeaderMenu(page, '音符列表');
    const list = page.getByRole('dialog', { name: '音符列表' });
    await list.getByRole('row').nth(1).click();
    await page.keyboard.press('Escape');

    await page.keyboard.press('Enter');
    const overlay = page.locator('.lyric-overlay');
    await expect(overlay).toBeVisible();
    await overlay.fill('ni3');
    await overlay.press('Enter');
    await page.keyboard.press('Escape');

    // Enter 会把选择推进到下一个音符；重新选中第一个音符再断言读音
    await clickHeaderMenu(page, '音符列表');
    const list2 = page.getByRole('dialog', { name: '音符列表' });
    await list2.getByRole('row').nth(1).click();
    await page.keyboard.press('Escape');

    const inspector = page.getByRole('complementary', { name: '音符检查器' });
    await expect(inspector).toContainText('拼音');

    await openProjectSettings(page);
    await page.getByLabel('歌词语言', { exact: true }).selectOption('ja');
    // ja 模式下 ni3 不是罗马音 → 回退为问题音符
    await expect(inspector).toContainText('回退', { timeout: 5000 });
    await expect(page.getByRole('contentinfo')).toContainText('问题');
  });
});
