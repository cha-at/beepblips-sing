import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseWav } from '../fixtures/wav';

/**
 * 播放与 WAV 导出在真实浏览器里跑通（Worker 渲染 + AudioContext + 下载）。
 */
test.describe('音频播放与导出', () => {
  test('播放推进播放头，导出的 WAV 头与时长正确', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));

    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    await expect(page.getByTestId('piano-roll-canvas')).toBeVisible();

    // 播放：位置文本应从 0:00 前进
    await page.getByRole('button', { name: '播放', exact: true }).click();
    await expect(page.getByRole('button', { name: '停止', exact: true })).toBeEnabled();
    await expect
      .poll(async () => page.getByLabel('播放位置').textContent(), { timeout: 10_000 })
      .not.toBe('0:00.000 / 0:08.000');
    await page.getByRole('button', { name: '停止', exact: true }).click();

    // 导出 WAV
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出 WAV' }).click();
    const dialog = page.getByRole('dialog', { name: '导出 WAV' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '导出', exact: true }).click();

    const download = await downloadPromise;
    const path = await download.path();
    expect(path).toBeTruthy();
    const bytes = new Uint8Array(readFileSync(path as string));
    const parsed = parseWav(bytes);

    expect(parsed.riff).toBe('RIFF');
    expect(parsed.wave).toBe('WAVE');
    expect(parsed.audioFormat).toBe(1);
    expect(parsed.channels).toBe(1);
    expect(parsed.bitsPerSample).toBe(16);
    expect(parsed.sampleRate).toBe(44100);
    // 示例工程 4 小节 @120BPM = 8 秒（引擎会在末尾多输出一点释放）
    expect(parsed.durationSeconds).toBeGreaterThan(7.5);
    expect(parsed.durationSeconds).toBeLessThan(12);
    expect(parsed.samples.length).toBeGreaterThan(44100 * 7);
    expect(download.suggestedFilename()).toMatch(/\.wav$/);

    expect(errors).toEqual([]);
  });

  test('空工程禁用播放与导出', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: '播放', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: '导出 WAV' }).click();
    const dialog = page.getByRole('dialog', { name: '导出 WAV' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: '导出', exact: true })).toBeDisabled();
    await expect(dialog.getByText('无可发声音符，无法导出 WAV。')).toBeVisible();
  });
});
