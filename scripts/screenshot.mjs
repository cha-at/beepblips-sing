import { chromium } from '@playwright/test';

/** 视觉基线截图：1280×720 示例工程 + 帮助对话框。 */
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 2,
});
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '载入示例' }).click();
await page.getByTestId('piano-roll-canvas').waitFor();
await page.waitForTimeout(250);
await page.screenshot({ path: 'reports/visual-1280x720.png' });
await page.getByRole('button', { name: '帮助' }).click();
await page.getByRole('dialog', { name: '帮助 / 关于' }).waitFor();
await page.waitForTimeout(150);
await page.screenshot({ path: 'reports/visual-help.png' });
console.log('console errors:', JSON.stringify(errors));
await browser.close();
