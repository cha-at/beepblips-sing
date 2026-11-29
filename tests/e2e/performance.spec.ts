import { expect, test } from '@playwright/test';

/** 首屏与拖动性能（本机参考：Snapdragon X Elite / Chromium headless）。 */
test.describe('性能', () => {
  test('首屏可交互 ≤ 2 s', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByTestId('piano-roll-canvas').or(page.getByRole('heading', { name: '还没有音符' })),
    ).toBeVisible();

    const timing = await page.evaluate(() => {
      const navigation = performance.getEntriesByType(
        'navigation',
      )[0] as PerformanceNavigationTiming;
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      return {
        domInteractive: navigation.domInteractive,
        loadEnd: navigation.loadEventEnd || navigation.responseEnd,
        fcp: fcp?.startTime ?? null,
      };
    });
    expect(timing.domInteractive).toBeLessThan(2000);
    if (timing.fcp !== null) expect(timing.fcp).toBeLessThan(2000);
  });

  test('拖动音符时帧间隔保持流畅（p95 < 40 ms）', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '载入示例' }).click();
    const canvas = page.getByTestId('piano-roll-canvas');
    await canvas.waitFor();
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;

    // 选中第一个音符（约 0..48px、C4 行）
    await page.mouse.click(box.x + 12, box.y + (84 - 60) * 18 + 8);

    await page.evaluate(() => {
      const frames: number[] = [];
      (window as unknown as { __frames: number[] }).__frames = frames;
      let last = performance.now();
      const tick = (now: number) => {
        frames.push(now - last);
        last = now;
        if (frames.length < 400) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    // 连续拖动 40 步
    await page.mouse.move(box.x + 12, box.y + (84 - 60) * 18 + 8);
    await page.mouse.down();
    for (let step = 1; step <= 40; step += 1) {
      await page.mouse.move(box.x + 12 + step * 3, box.y + (84 - 60) * 18 + 8);
    }
    await page.mouse.up();

    const frames = await page.evaluate(
      () => (window as unknown as { __frames: number[] }).__frames ?? [],
    );
    const sorted = [...frames].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    expect(sorted.length).toBeGreaterThan(10);
    expect(p95).toBeLessThan(40);
  });
});
