import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { strings } from '../../src/ui/strings';

/** 外壳骨架的五个区域 + 中文文案表 + 空状态。 */
describe('应用外壳（视觉基线）', () => {
  it('渲染顶栏/左栏/中央/检查器/状态栏五个区域', () => {
    const { container } = render(<App />);

    expect(container.querySelector('header.shell__header')).not.toBeNull();
    expect(container.querySelector('aside.shell__sidebar')).not.toBeNull();
    expect(screen.getByRole('main')).toBeTruthy();
    expect(container.querySelector('aside.shell__inspector')).not.toBeNull();
    expect(screen.getByRole('contentinfo')).toBeTruthy();
  });

  it('显示产品名、工程标题与保存状态', () => {
    const { container } = render(<App />);
    const header = container.querySelector('header.shell__header');
    expect(header).not.toBeNull();
    if (!header) return;

    const scope = within(header as HTMLElement);
    expect(scope.getByText(strings.app.name)).toBeTruthy();
    // 标题是真正可编辑的输入框
    const title = scope.getByLabelText(strings.header.projectTitleLabel) as HTMLInputElement;
    expect(title.value).toBe(strings.header.untitledProject);
    expect(scope.getByRole('status').textContent).toContain(strings.saveState.saved);
  });

  it('状态栏显示音符数/时长/问题数/音色/保存状态五项', () => {
    render(<App />);
    const status = within(screen.getByRole('contentinfo'));

    expect(status.getByText(strings.statusbar.notes)).toBeTruthy();
    expect(status.getByText(strings.statusbar.duration)).toBeTruthy();
    expect(status.getByText(strings.statusbar.problems)).toBeTruthy();
    expect(status.getByText(strings.statusbar.voice)).toBeTruthy();
    expect(status.getByText(/保存/)).toBeTruthy();
    expect(status.getByText('bibi')).toBeTruthy();
  });

  it('空工程显示空状态与三个入口', () => {
    render(<App />);
    const main = within(screen.getByRole('main'));

    expect(main.getByRole('heading', { name: strings.empty.title })).toBeTruthy();
    expect(main.getByRole('button', { name: strings.empty.addNote })).toBeTruthy();
    expect(main.getByRole('button', { name: strings.empty.loadExample })).toBeTruthy();
    expect(main.getByRole('button', { name: strings.empty.importUst })).toBeTruthy();
  });

  it('检查器在未选中音符时给出说明', () => {
    render(<App />);
    expect(screen.getByText(strings.inspector.empty)).toBeTruthy();
  });

  it('默认工程在侧栏显示 120 BPM、4/4、15360 ticks、44.1 kHz', () => {
    const { container } = render(<App />);
    const sidebar = container.querySelector('aside.shell__sidebar');
    expect(sidebar).not.toBeNull();
    if (!sidebar) return;
    const scope = within(sidebar as HTMLElement);
    expect((scope.getByLabelText('BPM') as HTMLInputElement).value).toBe('120');
    expect((scope.getByLabelText('拍号分子') as HTMLSelectElement).value).toBe('4');
    expect((scope.getByLabelText('拍号分母') as HTMLSelectElement).value).toBe('4');
    expect((scope.getByLabelText('终点（ticks）') as HTMLInputElement).value).toBe('15360');
    expect((scope.getByLabelText('采样率') as HTMLSelectElement).value).toBe('44100');
  });
});
