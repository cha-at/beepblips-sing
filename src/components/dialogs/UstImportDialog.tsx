import { useMemo, useState } from 'react';
import type { EngineId } from '../../engine/types';
import {
  importUstBytes,
  UstFileTooLargeError,
  type ImportUstResult,
} from '../../domain/ust/importUst';
import { UstDecodeError } from '../../domain/ust/decode';
import { UstImportError } from '../../domain/ust/convert';
import type { ImportReport } from '../../domain/ust/report';
import type { AppWarning } from '../../domain/warnings';
import type { UstEncoding } from '../../domain/ust/types';
import { strings } from '../../ui/strings';
import { formatDuration } from '../../ui/format';
import { Modal } from './Modal';

export interface UstImportDialogProps {
  fileName: string;
  bytes: Uint8Array;
  voicebank: string;
  /** 目标合成引擎；从当前工程继承。 */
  engine?: EngineId;
  onCancel: () => void;
  onConfirm: (result: ImportUstResult) => void;
  /** 只读模式：直接展示已有结果（最近一次导入报告），不重新解析。 */
  readonlyResult?: ImportUstResult;
}

type Outcome =
  | { ok: true; result: ImportUstResult }
  | { ok: false; message: string; report?: ImportReport; encodingProblem: boolean };

const ENCODINGS: Array<{ value: UstEncoding; label: string }> = [
  { value: 'auto', label: strings.importUst.encodingAuto },
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'shift_jis', label: 'Shift-JIS' },
  { value: 'utf-16le', label: 'UTF-16LE' },
  { value: 'utf-16be', label: 'UTF-16BE' },
];

function describeWarnings(warnings: readonly AppWarning[]): string[] {
  return warnings.map((warning) => `${warning.code}: ${warning.message}`);
}

export function UstImportDialog({
  fileName,
  bytes,
  voicebank,
  engine,
  onCancel,
  onConfirm,
  readonlyResult,
}: UstImportDialogProps) {
  const [encoding, setEncoding] = useState<UstEncoding>('auto');
  const [lyricLanguage, setLyricLanguage] = useState<'auto' | 'ja' | 'zh'>('auto');

  const outcome = useMemo<Outcome>(() => {
    if (readonlyResult) return { ok: true, result: readonlyResult };
    try {
      const result = importUstBytes(bytes, {
        voicebank,
        fileName,
        encoding,
        lyricLanguage,
        ...(engine ? { engine } : {}),
      });
      return { ok: true, result };
    } catch (error) {
      if (error instanceof UstImportError) {
        return { ok: false, message: error.message, report: error.report, encodingProblem: false };
      }
      if (error instanceof UstDecodeError) {
        return { ok: false, message: error.message, encodingProblem: true };
      }
      if (error instanceof UstFileTooLargeError) {
        return { ok: false, message: error.message, encodingProblem: false };
      }
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        encodingProblem: false,
      };
    }
  }, [bytes, fileName, voicebank, engine, encoding, lyricLanguage, readonlyResult]);

  const report = outcome.ok ? outcome.result.report : outcome.report;

  return (
    <Modal
      title={readonlyResult ? strings.importUst.readonlyTitle : strings.importUst.title}
      titleId="ust-import-title"
      onClose={onCancel}
      wide
      footer={
        <>
          <span className="hint">{strings.importUst.backupNote}</span>
          <span className="modal__footer-spacer" />
          <button type="button" className="btn" onClick={onCancel}>
            {readonlyResult ? strings.common.close : strings.importUst.cancel}
          </button>
          {readonlyResult ? null : (
            <button
              type="button"
              className="btn btn--primary"
              disabled={!outcome.ok}
              onClick={() => outcome.ok && onConfirm(outcome.result)}
            >
              {strings.importUst.confirm}
            </button>
          )}
        </>
      }
    >
      <dl className="field-grid field-grid--wide">
        <dt>{strings.importUst.fileName}</dt>
        <dd>{fileName}</dd>
        <dt>{strings.importUst.fileSize}</dt>
        <dd>{formatBytes(bytes.length)}</dd>
        <dt>{strings.importUst.encoding}</dt>
        <dd className="encoding-cell">
          {readonlyResult ? (
            <span>{report?.encoding ?? '—'}</span>
          ) : (
            <select
              aria-label={strings.importUst.encoding}
              value={encoding}
              onChange={(event) => setEncoding(event.target.value as UstEncoding)}
            >
              {ENCODINGS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
          {report ? (
            <span className="hint encoding-cell__detected">实际：{report.encoding}</span>
          ) : null}
        </dd>
        <dt>{strings.importUst.voicebank}</dt>
        <dd>{report?.voicebank ?? voicebank}</dd>
        {report ? (
          <>
            <dt>{strings.importUst.languageDetected}</dt>
            <dd>{languageLabel(report.detectedLanguage)}</dd>
            <dt>{strings.importUst.languageFinal}</dt>
            <dd>
              {readonlyResult ? (
                <span>{languageLabel(report.resolvedLanguage)}</span>
              ) : (
                <select
                  aria-label={strings.importUst.languageFinal}
                  value={lyricLanguage === 'auto' ? report.resolvedLanguage : lyricLanguage}
                  onChange={(event) => setLyricLanguage(event.target.value as 'ja' | 'zh')}
                >
                  <option value="ja">{strings.importUst.languageJa}</option>
                  <option value="zh">{strings.importUst.languageZh}</option>
                </select>
              )}
            </dd>
          </>
        ) : null}
      </dl>

      {report ? (
        <>
          <h3 className="modal__section">{strings.importUst.stats}</h3>
          <dl className="field-grid field-grid--wide">
            <dt>{strings.importUst.version}</dt>
            <dd>{report.version ?? strings.importUst.versionMissing}</dd>
            <dt>{strings.importUst.projectName}</dt>
            <dd>{report.projectName ?? '—'}</dd>
            <dt>{strings.importUst.voiceDir}</dt>
            <dd className="mono-ellipsis" title={report.voiceDir ?? undefined}>
              {report.voiceDir ?? '—'}
            </dd>
            <dt>{strings.importUst.tempo}</dt>
            <dd>{report.globalTempo}</dd>
            <dt>{strings.importUst.localTempoCount}</dt>
            <dd>{report.localTempos}</dd>
            <dt>{strings.importUst.totalTicks}</dt>
            <dd>{report.totalTicks}</dd>
            <dt>{strings.importUst.duration}</dt>
            <dd>{formatDuration(report.durationSeconds)}</dd>
            <dt>{strings.importUst.noteSections}</dt>
            <dd>{report.noteSections}</dd>
            <dt>{strings.importUst.projectNotes}</dt>
            <dd>{report.projectNotes}</dd>
            <dt>{strings.importUst.rests}</dt>
            <dd>{report.rests}</dd>
            <dt>{strings.importUst.merged}</dt>
            <dd>{report.mergedNotes}</dd>
            <dt>{strings.importUst.continuations}</dt>
            <dd>{report.continuationNotes}</dd>
            <dt>{strings.importUst.silent}</dt>
            <dd>{report.silentNotes}</dd>
            <dt>{strings.importUst.sounding}</dt>
            <dd>{report.soundingNotes}</dd>
            <dt>{strings.importUst.statVcv}</dt>
            <dd>{report.stats.vcvPrefixesStripped}</dd>
            <dt>{strings.importUst.statOverlap}</dt>
            <dd>{report.stats.overlapsTrimmed}</dd>
            <dt>{strings.importUst.statSkipped}</dt>
            <dd>{report.stats.skippedNotes}</dd>
            <dt>{strings.importUst.statUnknownLines}</dt>
            <dd>{report.stats.unknownLines}</dd>
            <dt>{strings.importUst.statUnknownKeys}</dt>
            <dd>{report.stats.unknownKeys}</dd>
            <dt>{strings.importUst.statUnknownSections}</dt>
            <dd>{report.stats.unknownSections}</dd>
            <dt>{strings.importUst.statUnsupported}</dt>
            <dd>{report.stats.unsupportedLyrics}</dd>
            <dt>{strings.importUst.statAmbiguous}</dt>
            <dd>{report.stats.ambiguousLyrics}</dd>
            <dt>{strings.importUst.statEmpty}</dt>
            <dd>{report.stats.emptyLyrics}</dd>
            <dt>{strings.importUst.statSokuon}</dt>
            <dd>{report.stats.sokuonNotes}</dd>
            <dt>{strings.importUst.statLongVowel}</dt>
            <dd>{report.stats.longVowelNotes}</dd>
            <dt>{strings.importUst.statPitchCurves}</dt>
            <dd>{report.stats.pitchCurves}</dd>
            <dt>{strings.importUst.statPitchSimplified}</dt>
            <dd>{report.stats.pitchSimplified}</dd>
            <dt>{strings.importUst.statPitchClamped}</dt>
            <dd>{report.stats.pitchClamped}</dd>
            <dt>{strings.importUst.statPitchSkipped}</dt>
            <dd>{report.stats.pitchSkipped}</dd>
          </dl>

          {Object.keys(report.stats.ignoredFields).length > 0 ? (
            <p className="hint">
              {strings.importUst.statIgnored}:{' '}
              {Object.entries(report.stats.ignoredFields)
                .map(([key, count]) => `${key}×${count}`)
                .join(' · ')}
            </p>
          ) : null}

          {report.stats.unsupportedSamples.length > 0 ? (
            <>
              <h3 className="modal__section">{strings.importUst.unsupportedTitle}</h3>
              <ul className="report-list">
                {report.stats.unsupportedSamples.map((sample) => (
                  <li key={`${sample.order}-${sample.section}`}>
                    <span className="mono">[#{sample.section}]</span> {sample.token || '(空)'} —{' '}
                    {sample.reason}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : null}

      {report && report.errors.length > 0 ? (
        <section aria-label={strings.importUst.errorsTitle}>
          <h3 className="modal__section">{strings.importUst.errorsTitle}</h3>
          <ul className="report-list report-list--error">
            {report.errors.map((error) => (
              <li key={`${error.code}-${error.message}`}>
                <span className="warn-icon" data-severity="error" aria-hidden="true">
                  !
                </span>{' '}
                {error.message}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {report && report.warnings.length > 0 ? (
        <details className="report-details">
          <summary>
            {strings.importUst.warningsTitle}（{report.warnings.length}）
          </summary>
          <ul className="report-list">
            {describeWarnings(report.warnings).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {!outcome.ok ? (
        <p className="report-error" role="alert">
          <span className="warn-icon" data-severity="error" aria-hidden="true">
            !
          </span>{' '}
          {outcome.message}
          {outcome.encodingProblem ? ` — ${strings.importUst.encodingRetry}` : ''}
        </p>
      ) : null}
    </Modal>
  );
}

function languageLabel(language: 'ja' | 'zh'): string {
  return language === 'ja' ? strings.importUst.languageJa : strings.importUst.languageZh;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}
