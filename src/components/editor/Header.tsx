import { strings } from '../../ui/strings';
import { formatTimeOfDay } from '../../ui/format';
import { MenuButton, type MenuItem } from '../ui/Menu';
import { ProjectTitle } from './ProjectTitle';

export type SaveState = 'saved' | 'saving' | 'error' | 'unsaved';

export interface HeaderProps {
  projectTitle: string;
  saveState: SaveState;
  saveError?: string | null;
  /** 提交改名；返回 false 表示被拒绝。 */
  onRenameTitle?: (title: string) => boolean;
  /** 打开 UST 文件选择框；未提供时按钮禁用。 */
  onImportUst?: () => void;
  /** UST 按钮是否可用（导入进行中时禁用）。 */
  canImportUst?: boolean;
  /** 打开“最近一次导入报告”；未提供时菜单项不渲染。 */
  onShowLastReport?: () => void;
  /** 打开音符列表（无障碍入口）。 */
  onShowNoteList?: () => void;
  /** 打开 WAV 导出对话框。 */
  onExportWav?: () => void;
  onNewProject?: () => void;
  onOpenProject?: () => void;
  onSaveProject?: () => void;
  onRestoreBackup?: () => void;
  onShowHelp?: () => void;
}

const SAVE_LABEL: Record<SaveState, string> = {
  saved: strings.saveState.saved,
  saving: strings.saveState.saving,
  error: strings.saveState.error,
  unsaved: strings.saveState.unsaved,
};

/**
 * 顶栏：品牌/标题 + 保存状态 + 主操作 + “更多”菜单。
 * 低频动作（音符列表、导入报告、恢复备份、帮助）收进菜单，避免一行堆满按钮。
 */
export function Header({
  projectTitle,
  saveState,
  saveError,
  onRenameTitle,
  onImportUst,
  canImportUst = true,
  onShowLastReport,
  onShowNoteList,
  onExportWav,
  onNewProject,
  onOpenProject,
  onSaveProject,
  onRestoreBackup,
  onShowHelp,
}: HeaderProps) {
  const saveLabel =
    saveState === 'saved'
      ? `${SAVE_LABEL[saveState]} ${formatTimeOfDay(new Date())}`
      : SAVE_LABEL[saveState];

  const menuItems: MenuItem[] = [];
  if (onShowNoteList) {
    menuItems.push({ id: 'note-list', label: strings.noteList.title, onSelect: onShowNoteList });
  }
  if (onShowLastReport) {
    menuItems.push({
      id: 'last-report',
      label: strings.importUst.reopen,
      onSelect: onShowLastReport,
    });
  }
  if (onRestoreBackup) {
    menuItems.push({
      id: 'restore-backup',
      label: strings.lifecycle.restoreEntry,
      onSelect: onRestoreBackup,
    });
  }
  if (onShowHelp) {
    menuItems.push({ id: 'help', label: strings.help.title, onSelect: onShowHelp });
  }

  return (
    <header className="header shell__header">
      <div className="header__brand">
        <span className="header__product">{strings.app.name}</span>
        {onRenameTitle ? (
          <ProjectTitle title={projectTitle} onRename={onRenameTitle} />
        ) : (
          <span className="header__title" title={projectTitle}>
            {projectTitle}
          </span>
        )}
      </div>

      <span className="header__spacer" />

      <span
        className="save-state"
        data-state={saveState}
        role="status"
        aria-live="polite"
        title={saveError ?? undefined}
      >
        <span
          className="warn-icon"
          data-severity={saveState === 'error' ? 'error' : 'info'}
          aria-hidden="true"
        >
          {saveState === 'error' ? '!' : saveState === 'saved' ? '✓' : '·'}
        </span>
        {saveLabel}
      </span>

      <div className="header__actions">
        <div className="header__group" role="group" aria-label={strings.header.projectGroup}>
          <button
            type="button"
            className="btn"
            onClick={onNewProject}
            disabled={!onNewProject}
            title={onNewProject ? strings.header.newProject : undefined}
          >
            {strings.header.newProject}
          </button>
          <button
            type="button"
            className="btn"
            onClick={onOpenProject}
            disabled={!onOpenProject}
            title={onOpenProject ? strings.header.openProject : undefined}
          >
            {strings.header.openProject}
          </button>
          <button
            type="button"
            className="btn"
            onClick={onSaveProject}
            disabled={!onSaveProject}
            title={onSaveProject ? strings.header.saveProject : undefined}
          >
            {strings.header.saveProject}
          </button>
        </div>

        <span className="header__divider" aria-hidden="true" />

        <div className="header__group" role="group" aria-label={strings.header.fileGroup}>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={onImportUst}
            disabled={!onImportUst || !canImportUst}
            title={canImportUst ? strings.header.importUst : strings.header.busy}
          >
            {strings.header.importUst}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={onExportWav}
            disabled={!onExportWav}
            title={onExportWav ? strings.header.exportWav : undefined}
          >
            {strings.header.exportWav}
          </button>
        </div>

        <span className="header__divider" aria-hidden="true" />

        <MenuButton
          label={strings.header.moreLabel}
          triggerLabel={strings.header.more}
          items={menuItems}
          testId="header-menu"
        />
      </div>
    </header>
  );
}
