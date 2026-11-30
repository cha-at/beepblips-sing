import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { clickHeaderMenu, openProjectSettings } from './helpers';

/** 双引擎切换、音高曲线编辑与 v1 迁移。 */
test.describe('引擎与音高曲线', () => {
  test('默认 ext；曲线编辑、classic 切换与撤销', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('statusbar-engine')).toContainText('beepblips-ext');

    await page.getByRole('button', { name: '载入示例' }).click();
    await expect(page.getByTestId('piano-roll-canvas')).toBeVisible();

    await clickHeaderMenu(page, '音符列表');
    const noteList = page.getByRole('dialog', { name: '音符列表' });
    await noteList.getByRole('button', { name: '选中', exact: true }).click();
    await page.keyboard.press('Escape');

    const curveButton = page.getByRole('button', { name: '音高曲线' });
    await expect(curveButton).toBeEnabled();
    await curveButton.click();
    await expect(curveButton).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: '添加控制点' }).click();
    await expect(page.getByText('3 / 32 个控制点')).toBeVisible();

    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const serious = scan.violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    expect(serious, JSON.stringify(serious.map((violation) => violation.id))).toEqual([]);

    await openProjectSettings(page);
    await page.getByLabel('合成引擎').selectOption('beepblips');
    await expect(page.getByTestId('statusbar-engine')).toContainText('beepblips');
    await expect(page.getByText(/当前引擎 beepblips 不支持音高曲线/).first()).toBeVisible();
    await expect(curveButton).toBeDisabled();
    await expect(page.getByText('3 / 32 个控制点')).toBeVisible();

    await page.getByLabel('合成引擎').selectOption('beepblips-ext');
    await expect(page.getByTestId('statusbar-engine')).toContainText('beepblips-ext');
    await expect(page.getByText(/当前引擎 beepblips 不支持音高曲线/)).toHaveCount(0);

    await page.getByRole('button', { name: '添加控制点' }).click();
    await expect(page.getByText('4 / 32 个控制点')).toBeVisible();
    await page.getByRole('heading', { name: '音符检查器' }).click();
    await page.keyboard.press('Control+z');
    await expect(page.getByText('3 / 32 个控制点')).toBeVisible();
  });

  test('v1 工程导入后按默认 ext 打开并提示', async ({ page }) => {
    await page.goto('/');
    const v1 = {
      format: 'bbsong',
      version: 1,
      title: '旧工程',
      voicebank: 'reso',
      ppq: 480,
      timeSignature: { numerator: 4, denominator: 4 },
      tempoMap: [{ tick: 0, bpm: 120 }],
      endTick: 1920,
      notes: [{ id: 'n-0', start: 0, length: 480, midi: 60, lyric: 'か', velocity: 1 }],
      settings: { sampleRate: 44100, normalize: true, masterGain: 1, lyricLanguage: 'ja' },
      app: { name: 'beepblips-sing', version: '1.0.0' },
    };
    await page.setInputFiles('input[accept=".bbsong,application/json"]', {
      name: 'legacy.bbsong',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(v1)),
    });
    await page
      .getByRole('dialog', { name: '打开工程' })
      .getByRole('button', { name: '打开' })
      .click();
    await expect(page.getByTestId('statusbar-engine')).toContainText('beepblips-ext');
    await expect(page.getByText(/旧工程已按默认引擎 beepblips-ext 打开/)).toBeVisible();
  });

  test('bibi 视为未知音色，按缺失回退 reso', async ({ page }) => {
    await page.goto('/');
    const legacy = {
      format: 'bbsong',
      version: 2,
      title: 'bibi 旧工程',
      voicebank: 'bibi',
      ppq: 480,
      timeSignature: { numerator: 4, denominator: 4 },
      tempoMap: [{ tick: 0, bpm: 120 }],
      endTick: 1920,
      notes: [{ id: 'n-0', start: 0, length: 480, midi: 60, lyric: 'か', velocity: 1 }],
      settings: {
        engine: 'beepblips-ext',
        sampleRate: 44100,
        normalize: true,
        masterGain: 1,
        lyricLanguage: 'ja',
      },
      app: { name: 'beepblips-sing', version: '1.1.0' },
    };
    await page.setInputFiles('input[accept=".bbsong,application/json"]', {
      name: 'legacy-bibi.bbsong',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(legacy)),
    });
    await page
      .getByRole('dialog', { name: '打开工程' })
      .getByRole('button', { name: '打开' })
      .click();
    await expect(page.getByText(/工程引用的音色 bibi 不在本机/)).toBeVisible();
    await expect(page.getByTestId('statusbar-engine')).toContainText('beepblips-ext');
  });
});
