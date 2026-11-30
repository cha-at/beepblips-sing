import { strings } from '../../ui/strings';
import { engineShortLabel } from '../../ui/labels';
import type { EngineId } from '../../engine/types';
import type { SaveState } from './Header';

export interface StatusBarProps {
  noteCount: number;
  durationLabel: string;
  problemCount: number;
  voicebank: string;
  /** 当前合成引擎；未接线时不显示。 */
  engine?: EngineId;
  saveState: SaveState;
  onOpenDiagnostics?: () => void;
}

const SAVE_LABEL: Record<SaveState, string> = {
  saved: strings.saveState.saved,
  saving: strings.saveState.saving,
  error: strings.saveState.error,
  unsaved: strings.saveState.unsaved,
};

export function StatusBar({
  noteCount,
  durationLabel,
  problemCount,
  voicebank,
  engine,
  saveState,
  onOpenDiagnostics,
}: StatusBarProps) {
  return (
    <footer className="statusbar shell__status" aria-label={strings.a11y.statusRegion}>
      <span className="statusbar__item">
        {strings.statusbar.notes} <strong>{noteCount}</strong>
      </span>
      <span className="statusbar__item">
        {strings.statusbar.duration} <strong>{durationLabel}</strong>
      </span>
      <button
        type="button"
        className="statusbar__button"
        data-problems={problemCount > 0 ? 'true' : 'false'}
        onClick={onOpenDiagnostics}
        disabled={!onOpenDiagnostics}
        title={strings.diagnostics.title}
      >
        {problemCount > 0 ? (
          <span className="warn-icon" data-severity="warning" aria-hidden="true">
            !
          </span>
        ) : null}
        {strings.statusbar.problems} <strong>{problemCount}</strong>
      </button>
      <span className="statusbar__item statusbar__item--dim">
        {strings.statusbar.voice} <strong>{voicebank}</strong>
      </span>
      {engine ? (
        <span className="statusbar__item statusbar__item--dim" data-testid="statusbar-engine">
          {strings.statusbar.engine} <strong>{engineShortLabel(engine)}</strong>
        </span>
      ) : null}
      <span className="statusbar__spacer" />
      <span className="statusbar__state" data-state={saveState}>
        {strings.statusbar.save}: {SAVE_LABEL[saveState]}
      </span>
    </footer>
  );
}
