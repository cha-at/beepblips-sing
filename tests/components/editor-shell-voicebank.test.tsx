import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppSession } from '../../src/app/session';
import { EditorShell } from '../../src/components/editor/EditorShell';
import { makeNote, makeProject } from '../fixtures/projects';

function setup(voicebank = 'bibi') {
  const session = new AppSession({
    persistence: null,
    project: makeProject({ notes: [makeNote({ id: 'a' })], voicebank }),
  });
  const utils = render(<EditorShell session={session} autoRestore={false} />);
  return { session, ...utils };
}

describe('音色选择与缺失流程', () => {
  it('侧栏显示已解析音色名与来源', async () => {
    setup();
    const sidebar = screen.getByRole('complementary', { name: '当前音色' });
    await waitFor(() => expect(within(sidebar).getByText('内置')).toBeTruthy());
    expect(within(sidebar).getByText('bibi')).toBeTruthy();
  });

  it('缺失音色显示横幅，选择内置音色后恢复', async () => {
    const { session } = setup('friend-voice');
    await waitFor(() => expect(screen.getByText(/friend-voice 不在本机/)).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: '切换音色' }));
    const dialog = await screen.findByRole('dialog', { name: '音色库' });
    const row = within(dialog)
      .getByText('warm', { selector: '.voice-list__name' })
      .closest('li') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: '使用' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: '音色库' })).toBeNull());
    expect(session.store.getState().project.voicebank).toBe('warm');
    await waitFor(() => expect(screen.queryByText(/friend-voice 不在本机/)).toBeNull());
    expect(session.store.canUndo()).toBe(true);
  });

  it('切换音色不改变任何音符的 MIDI/tick/歌词', async () => {
    const { session } = setup();
    const before = session.store.getState().project.notes;
    session.store.dispatch({
      type: 'updateProject',
      label: '切换音色',
      recipe: (current) => ({ ...current, voicebank: 'giant' }),
    });
    expect(session.store.getState().project.notes).toEqual(before);
  });
});
