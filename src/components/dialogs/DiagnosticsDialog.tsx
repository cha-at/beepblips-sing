import { useState } from 'react';
import type { AppWarning } from '../../domain/warnings';
import { strings } from '../../ui/strings';
import { Modal } from './Modal';

export interface DiagnosticsDialogProps {
  warnings: readonly AppWarning[];
  saveError: string | null;
  onClose: () => void;
}

/** 警告与诊断：按级别列出，可复制诊断文本（不含歌词内容）。 */
export function DiagnosticsDialog({ warnings, saveError, onClose }: DiagnosticsDialogProps) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    const lines = [
      ...(saveError ? [`save: ${saveError}`] : []),
      ...warnings.map(
        (warning) =>
          `${warning.severity} ${warning.code}${warning.noteId ? ` note=${warning.noteId}` : ''}${warning.field ? ` field=${warning.field}` : ''}: ${warning.message}`,
      ),
    ];
    void navigator.clipboard?.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Modal
      title={strings.diagnostics.title}
      titleId="diagnostics-title"
      onClose={onClose}
      wide
      footer={
        <>
          <span className="modal__footer-spacer" />
          <button
            type="button"
            className="btn"
            onClick={copy}
            disabled={warnings.length === 0 && !saveError}
          >
            {copied ? strings.diagnostics.copied : strings.diagnostics.copy}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {strings.common.close}
          </button>
        </>
      }
    >
      {saveError ? (
        <p className="report-error" role="alert">
          <span className="warn-icon" data-severity="error" aria-hidden="true">
            !
          </span>{' '}
          {strings.diagnostics.saveError}: {saveError}
        </p>
      ) : null}

      {warnings.length === 0 && !saveError ? (
        <p className="hint">{strings.diagnostics.empty}</p>
      ) : (
        <ul className="report-list" aria-label={strings.diagnostics.title}>
          {warnings.map((warning) => (
            <li key={`${warning.code}-${warning.noteId ?? ''}-${warning.message}`}>
              <span className="warn-icon" data-severity={warning.severity} aria-hidden="true">
                {warning.severity === 'error' ? '!' : warning.severity === 'warning' ? '!' : 'i'}
              </span>{' '}
              <span className="mono">{warning.code}</span>{' '}
              {warning.noteId ? <span className="mono">[{warning.noteId}]</span> : null}{' '}
              {warning.message}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
