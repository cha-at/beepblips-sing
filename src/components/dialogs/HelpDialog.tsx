import { strings } from '../../ui/strings';
import { APP_VERSION } from '../../version';
import { ENGINES } from '../../domain/meta';
import { Modal } from './Modal';

export interface HelpDialogProps {
  onClose: () => void;
}

const SHORTCUTS: Array<[string, string]> = [
  ['Space', '播放 / 停止'],
  ['Enter', '编辑选中音符的歌词'],
  ['Esc', '取消编辑 / 关闭对话框 / 清除选择'],
  ['Delete / Backspace', '删除选中音符'],
  ['方向键', '移动选中音符（上下改音高、左右改时间）'],
  ['Shift + 左右', '修改时值'],
  ['Ctrl/Cmd + Z', '撤销'],
  ['Ctrl/Cmd + Shift + Z / Y', '重做'],
  ['Ctrl/Cmd + A', '全选'],
  ['Ctrl/Cmd + C / V / D', '复制 / 粘贴 / 复制副本'],
  ['N', '在播放头新建音符'],
  ['Home', '播放头回到开头'],
  ['L', '循环开关'],
  ['+ / -', '水平缩放'],
  ['滚轮 / 触控板', '滚动卷帘（Shift 横向、Ctrl/⌘ 缩放、Alt 垂直缩放）'],
  ['Tab 到滚动条', '方向键 / PageUp / PageDown / Home / End 滚动'],
  ['?', '打开本帮助'],
].map(([keys, action]) => [keys, action] as [string, string]);

/** 帮助 / 关于：快捷键、格式说明、支持范围、许可与隐私。 */
export function HelpDialog({ onClose }: HelpDialogProps) {
  return (
    <Modal
      title={strings.help.title}
      titleId="help-title"
      onClose={onClose}
      wide
      footer={
        <>
          <span className="modal__footer-spacer" />
          <button type="button" className="btn" onClick={onClose}>
            {strings.common.close}
          </button>
        </>
      }
    >
      <section aria-label={strings.help.shortcutsTitle}>
        <h3 className="modal__section">{strings.help.shortcutsTitle}</h3>
        <table className="note-table" aria-label={strings.help.shortcutsTitle}>
          <thead>
            <tr>
              <th scope="col">{strings.help.keys}</th>
              <th scope="col">{strings.help.action}</th>
            </tr>
          </thead>
          <tbody>
            {SHORTCUTS.map(([keys, action]) => (
              <tr key={keys}>
                <td className="mono">{keys}</td>
                <td>{action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-label={strings.help.formatsTitle}>
        <h3 className="modal__section">{strings.help.formatsTitle}</h3>
        <ul className="help-list">
          <li>{strings.help.formatsFiles}</li>
          <li>{strings.help.formatsVoice}</li>
          <li>{strings.help.formatsUst}</li>
        </ul>
      </section>

      <section aria-label={strings.help.scopeTitle}>
        <h3 className="modal__section">{strings.help.scopeTitle}</h3>
        <p className="hint">{strings.help.scopeBody}</p>
      </section>

      <section aria-label={strings.help.engineTitle}>
        <h3 className="modal__section">{strings.help.engineTitle}</h3>
        <p className="hint">{strings.help.engineBody}</p>
      </section>

      <section aria-label={strings.help.privacyTitle}>
        <h3 className="modal__section">{strings.help.privacyTitle}</h3>
        <p className="hint">{strings.help.privacyBody}</p>
      </section>

      <section aria-label={strings.help.aboutTitle}>
        <h3 className="modal__section">{strings.help.aboutTitle}</h3>
        <dl className="field-grid field-grid--wide">
          <dt>{strings.help.version}</dt>
          <dd className="mono">{APP_VERSION}</dd>
          <dt>{strings.help.engine}</dt>
          <dd className="mono">
            {ENGINES.primary.packageName}@{ENGINES.primary.version}
          </dd>
          <dt>{strings.help.engineClassic}</dt>
          <dd className="mono">
            {ENGINES.classic.packageName}@{ENGINES.classic.version}
          </dd>
          <dt>{strings.help.license}</dt>
          <dd>{strings.help.licenseValue}</dd>
          <dt>{strings.help.source}</dt>
          <dd>
            <a href={ENGINES.sourceUrl} target="_blank" rel="noreferrer noopener">
              {ENGINES.sourceUrl}
            </a>
          </dd>
        </dl>
        <p className="hint">{strings.help.attribution}</p>
      </section>
    </Modal>
  );
}
