import { useMemo, useState } from 'react';
import { assignBatchLyrics, splitBatchTokens } from '../../domain/lyrics/batch';
import type { NoteChange } from '../../domain/project/mutations';
import type { Note } from '../../domain/project/types';
import { strings } from '../../ui/strings';
import { Modal } from './Modal';

export interface BatchLyricsDialogProps {
  /** 选中的音符，必须按 start 升序。 */
  notes: readonly Note[];
  onCancel: () => void;
  onConfirm: (changes: NoteChange[]) => void;
}

/** 批量填词：数量不一致必须显示差异，不静默丢弃。 */
export function BatchLyricsDialog({ notes, onCancel, onConfirm }: BatchLyricsDialogProps) {
  const [text, setText] = useState('');
  const assignment = useMemo(() => assignBatchLyrics(notes, text), [notes, text]);
  const tokenCount = splitBatchTokens(text).length;

  return (
    <Modal
      title={strings.batchLyrics.title}
      titleId="batch-lyrics-title"
      onClose={onCancel}
      footer={
        <>
          <span className="modal__footer-spacer" />
          <button type="button" className="btn" onClick={onCancel}>
            {strings.batchLyrics.cancel}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={tokenCount === 0}
            onClick={() => onConfirm(assignment.changes)}
          >
            {strings.batchLyrics.confirm}
          </button>
        </>
      }
    >
      <p className="hint">{strings.batchLyrics.hint}</p>
      <textarea
        className="batch-input"
        aria-label={strings.batchLyrics.title}
        placeholder={strings.batchLyrics.placeholder}
        value={text}
        rows={4}
        autoFocus
        onChange={(event) => setText(event.target.value)}
      />

      <dl className="field-grid field-grid--wide">
        <dt>{strings.batchLyrics.summary}</dt>
        <dd>{notes.length}</dd>
        <dt>{strings.batchLyrics.tokens}</dt>
        <dd aria-label={strings.batchLyrics.tokens}>{tokenCount}</dd>
        <dt>{strings.batchLyrics.assigned}</dt>
        <dd aria-label={strings.batchLyrics.assigned}>{assignment.changes.length}</dd>
      </dl>

      {tokenCount === 0 ? <p className="hint">{strings.batchLyrics.empty}</p> : null}
      {assignment.leftoverTokens.length > 0 ? (
        <p className="report-error" role="status">
          <span className="warn-icon" data-severity="warning" aria-hidden="true">
            !
          </span>{' '}
          {strings.batchLyrics.leftover}: {assignment.leftoverTokens.join(' ')}
        </p>
      ) : null}
      {assignment.missingCount > 0 ? (
        <p className="hint" role="status">
          {strings.batchLyrics.missing}: {assignment.missingCount}
        </p>
      ) : null}

      {tokenCount > 0 ? (
        <>
          <h3 className="modal__section">{strings.batchLyrics.preview}</h3>
          <ol className="batch-preview" aria-label={strings.batchLyrics.preview}>
            {notes.slice(0, 8).map((note, index) => (
              <li key={note.id}>
                <span className="mono">{note.start}</span> {note.lyric || '(空)'} →{' '}
                {assignment.tokens[index] ?? '—'}
              </li>
            ))}
          </ol>
          {notes.length > 8 ? <p className="hint">…</p> : null}
        </>
      ) : null}
    </Modal>
  );
}
