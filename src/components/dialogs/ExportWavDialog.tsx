import { useState } from 'react';
import type { Project } from '../../domain/project/types';
import type { AppWarning } from '../../domain/warnings';
import type { SampleRate } from '../../audio/protocol';
import { formatAudioError } from '../../audio/engineErrors';
import { strings } from '../../ui/strings';
import { Modal } from './Modal';

export interface ExportOptions {
  range: 'all' | 'loop';
  sampleRate: SampleRate;
  normalize: boolean;
}

export interface ExportWavDialogProps {
  project: Project;
  warnings: readonly AppWarning[];
  hasLoop: boolean;
  missingVoice: string | null;
  onCancel(): void;
  onExport(options: ExportOptions): Promise<void>;
}

/** WAV 导出确认：范围/采样率/归一化 + 导出前汇总确认。 */
export function ExportWavDialog({
  project,
  warnings,
  hasLoop,
  missingVoice,
  onCancel,
  onExport,
}: ExportWavDialogProps) {
  const [range, setRange] = useState<'all' | 'loop'>('all');
  const [sampleRate, setSampleRate] = useState<SampleRate>(project.settings.sampleRate);
  const [normalize, setNormalize] = useState(project.settings.normalize);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sounding = warnings.filter(
    (warning) =>
      warning.noteId &&
      [
        'LYRIC_EMPTY',
        'LYRIC_UNSUPPORTED',
        'LYRIC_AMBIGUOUS',
        'ENGINE_PITCH_CURVE_UNSUPPORTED',
        'ENGINE_GLIDE_UNSUPPORTED',
      ].includes(warning.code),
  );
  const hasNotes = project.notes.length > 0;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onExport({ range, sampleRate, normalize });
    } catch (cause) {
      setError(formatAudioError(cause));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={strings.exportWav.title}
      titleId="export-wav-title"
      onClose={onCancel}
      footer={
        <>
          <span className="hint">{strings.exportWav.override}</span>
          <span className="modal__footer-spacer" />
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            {strings.exportWav.cancel}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void submit()}
            disabled={busy || !hasNotes}
          >
            {busy ? strings.exportWav.busy : strings.exportWav.confirm}
          </button>
        </>
      }
    >
      {!hasNotes ? (
        <p className="report-error" role="alert">
          <span className="warn-icon" data-severity="error" aria-hidden="true">
            !
          </span>{' '}
          {strings.exportWav.noSounding}
        </p>
      ) : null}

      <div className="inspector__field">
        <span className="inspector__label">{strings.exportWav.range}</span>
        <div className="settings__inline">
          <label>
            <input
              type="radio"
              name="export-range"
              checked={range === 'all'}
              onChange={() => setRange('all')}
            />{' '}
            {strings.exportWav.rangeAll}
          </label>
          <label>
            <input
              type="radio"
              name="export-range"
              checked={range === 'loop'}
              disabled={!hasLoop}
              onChange={() => setRange('loop')}
            />{' '}
            {strings.exportWav.rangeLoop}
          </label>
        </div>
        <span className="inspector__hint" />
      </div>

      <div className="inspector__field">
        <label className="inspector__label" htmlFor="export-sample-rate">
          {strings.exportWav.sampleRate}
        </label>
        <select
          id="export-sample-rate"
          value={sampleRate}
          onChange={(event) => setSampleRate(Number(event.target.value) as SampleRate)}
        >
          <option value={44100}>44.1 kHz</option>
          <option value={48000}>48 kHz</option>
        </select>
        <span className="inspector__hint" />
      </div>

      <div className="inspector__field">
        <label className="inspector__label" htmlFor="export-normalize">
          {strings.exportWav.normalize}
        </label>
        <input
          id="export-normalize"
          type="checkbox"
          checked={normalize}
          onChange={(event) => setNormalize(event.target.checked)}
        />
        <span className="inspector__hint" />
      </div>

      <h3 className="modal__section">{strings.exportWav.confirming}</h3>
      {missingVoice ? (
        <p className="hint" role="status">
          {strings.exportWav.missingVoice}
        </p>
      ) : null}
      {sounding.length > 0 ? (
        <p className="hint" role="status">
          {strings.exportWav.problems.replace('{count}', String(sounding.length))}
        </p>
      ) : null}
      {sounding.length > 0 ? (
        <ul className="report-list">
          {sounding.slice(0, 10).map((warning) => (
            <li key={`${warning.code}-${warning.noteId}`}>
              <span className="mono">{warning.noteId}</span> {warning.message}
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="report-error" role="alert">
          <span className="warn-icon" data-severity="error" aria-hidden="true">
            !
          </span>{' '}
          {strings.exportWav.failed}: {error}
        </p>
      ) : null}
    </Modal>
  );
}
