import { PPQ } from '../../domain/project/types';
import type { Project } from '../../domain/project/types';
import { ProjectSettings } from './ProjectSettings';
import { strings } from '../../ui/strings';
import { Icon } from '../ui/Icon';

export interface SidebarProps {
  project: Project;
  /** 当前音色解析结果；null 表示缺失。 */
  voiceName?: string | null;
  playheadTick?: number;
  onChange: (recipe: (project: Project) => Project, label: string) => void;
  /** 已解析的音色条目（缺失时 null）。 */
  voiceEntry?: { record: { name: string; barcode: string }; origin: 'builtin' | 'custom' } | null;
  missingVoice?: string | null;
  onPreviewVoice?: () => void;
  onOpenLibrary?: () => void;
  /** 复制当前 barcode 到剪贴板。 */
  onCopyBarcode?: () => void;
}

/**
 * 左栏：当前音色卡 + 工程设置（优先显示摘要，字段折叠）。
 * 工程设置是低频操作，展开后仍然是同一套字段与撤销语义。
 */
export function Sidebar({
  project,
  voiceName,
  playheadTick = 0,
  onChange,
  voiceEntry,
  missingVoice,
  onPreviewVoice,
  onOpenLibrary,
  onCopyBarcode,
}: SidebarProps) {
  const voiceLabel = voiceEntry?.record.name ?? voiceName ?? project.voicebank;
  const baseTempo = project.tempoMap[0]?.bpm ?? 120;
  const bars = Math.max(
    1,
    Math.ceil(project.endTick / Math.max(1, project.timeSignature.numerator * PPQ)),
  );
  const settingsSummary = strings.sidebar.settingsSummary
    .replace('{bpm}', String(Math.round(baseTempo)))
    .replace(
      '{signature}',
      `${project.timeSignature.numerator}/${project.timeSignature.denominator}`,
    )
    .replace('{bars}', String(bars));

  return (
    <aside className="shell__sidebar" aria-label={strings.sidebar.voice}>
      <section className="panel">
        <h2 className="panel__title">
          <span>{strings.sidebar.voice}</span>
        </h2>
        <div className="voice-card">
          <span className="voice-card__name">{voiceLabel}</span>
          <span className="voice-card__meta">
            {missingVoice ? (
              <span className="tag tag--warn">{strings.sidebar.missing}</span>
            ) : (
              <span className="tag">
                {voiceEntry?.origin === 'custom'
                  ? strings.sidebar.originCustom
                  : strings.sidebar.originBuiltin}
              </span>
            )}
            <span className="voice-card__barcode">
              {strings.sidebar.barcode}: {project.voicebank}
            </span>
            {onCopyBarcode ? (
              <button
                type="button"
                className="btn btn--icon btn--ghost voice-card__copy"
                aria-label={strings.sidebar.copyBarcode}
                title={strings.sidebar.copyBarcode}
                onClick={onCopyBarcode}
              >
                <Icon name="copy" size={12} />
              </button>
            ) : null}
          </span>
          <div className="voice-card__actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={onPreviewVoice}
              disabled={!onPreviewVoice}
              title={onPreviewVoice ? strings.sidebar.preview : undefined}
            >
              {strings.sidebar.preview}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={onOpenLibrary}
              disabled={!onOpenLibrary}
              title={onOpenLibrary ? strings.sidebar.changeVoice : undefined}
            >
              {strings.sidebar.changeVoice}
            </button>
          </div>
        </div>
      </section>

      <details className="panel panel--collapse">
        <summary className="panel__title" data-testid="project-settings-toggle">
          <span>{strings.sidebar.projectSettings}</span>
          <span className="panel__summary">{settingsSummary}</span>
        </summary>
        <ProjectSettings project={project} playheadTick={playheadTick} onChange={onChange} />
      </details>
    </aside>
  );
}
