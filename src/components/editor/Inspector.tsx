import { useId, useState } from 'react';
import { NumberInput } from '../ui/NumberInput';
import { resolveLyric } from '../../domain/lyrics/resolver';
import { isContinuation, isSilent, isSyllable } from '../../domain/lyrics/types';
import type { Note, Project } from '../../domain/project/types';
import { PPQ } from '../../domain/project/types';
import type { NoteChange } from '../../domain/project/mutations';
import { formatPosition, midiToName } from '../../domain/roll/geometry';
import type { AppWarning } from '../../domain/warnings';
import { strings } from '../../ui/strings';

export interface InspectorProps {
  project: Project;
  selection: readonly string[];
  warnings: readonly AppWarning[];
  /** 提交一次字段修改（合成一步撤销）。 */
  onChangeNote: (change: NoteChange) => void;
  /** 打开批量填词对话框（对当前选择）。 */
  onBatchLyrics?: () => void;
}

/**
 * 音符检查器：显示并编辑 start/length/midi/lyric/velocity，
 * 展示解析后的读音与问题原因。
 */
export function Inspector({
  project,
  selection,
  warnings,
  onChangeNote,
  onBatchLyrics,
}: InspectorProps) {
  const notes = project.notes.filter((note) => selection.includes(note.id));
  const note = notes.length === 1 ? notes[0] : undefined;

  return (
    <aside className="shell__inspector" aria-label={strings.inspector.title}>
      <section className="panel">
        <h2 className="panel__title">
          <span>{strings.inspector.title}</span>
          {notes.length > 1 ? <span className="tag">{notes.length}</span> : null}
        </h2>
        {onBatchLyrics && selection.length > 0 ? (
          <div className="inspector__actions">
            <button type="button" className="btn btn--ghost" onClick={onBatchLyrics}>
              {strings.inspector.batchLyrics}
            </button>
          </div>
        ) : null}
        {!note ? (
          <p className="inspector__empty">
            {notes.length > 1 ? strings.inspector.multiple : strings.inspector.empty}
          </p>
        ) : (
          <NoteEditor
            key={note.id}
            note={note}
            project={project}
            warnings={warnings.filter((warning) => warning.noteId === note.id)}
            onChangeNote={onChangeNote}
          />
        )}
      </section>
    </aside>
  );
}

interface NoteEditorProps {
  note: Note;
  project: Project;
  warnings: readonly AppWarning[];
  onChangeNote: (change: NoteChange) => void;
}

function NoteEditor({ note, project, warnings, onChangeNote }: NoteEditorProps) {
  const resolution = resolveLyric(note.lyric, { language: project.settings.lyricLanguage });

  return (
    <div className="inspector">
      <NumberInput
        label={strings.inspector.start}
        value={note.start}
        min={0}
        max={Number.MAX_SAFE_INTEGER}
        hint={formatPosition(note.start, project.timeSignature.numerator, PPQ)}
        onCommit={(value) => onChangeNote({ id: note.id, start: value })}
      />
      <NumberInput
        label={strings.inspector.length}
        value={note.length}
        min={1}
        max={Number.MAX_SAFE_INTEGER}
        onCommit={(value) => onChangeNote({ id: note.id, length: value })}
      />
      <NumberInput
        label={strings.inspector.midi}
        value={note.midi}
        min={0}
        max={127}
        hint={`${midiToName(note.midi)} · MIDI ${note.midi}`}
        onCommit={(value) => onChangeNote({ id: note.id, midi: value })}
      />
      <TextField
        label={strings.inspector.lyric}
        value={note.lyric}
        maxLength={32}
        onCommit={(value) => onChangeNote({ id: note.id, lyric: value })}
      />
      <NumberInput
        label={strings.inspector.velocityPercent}
        value={Math.round(note.velocity * 100)}
        min={0}
        max={200}
        hint={`${note.velocity.toFixed(2)}`}
        transform={(value) => value / 100}
        onCommit={(value) => onChangeNote({ id: note.id, velocity: value })}
      />

      <h3 className="inspector__section">{strings.inspector.reading}</h3>
      <dl className="field-grid">
        <dt>{strings.inspector.source}</dt>
        <dd>{describeResolution(resolution)}</dd>
        {isSyllable(resolution) ? (
          <>
            <dt>{strings.inspector.vowels}</dt>
            <dd>{resolution.vowels.join(' ') || '—'}</dd>
            <dt>{strings.inspector.onset}</dt>
            <dd>{resolution.onset.type}</dd>
            <dt>{strings.inspector.nasal}</dt>
            <dd>{resolution.nasalOnly ? strings.inspector.yes : strings.inspector.no}</dd>
            {resolution.coda ? (
              <>
                <dt>{strings.inspector.coda}</dt>
                <dd>{resolution.coda}</dd>
              </>
            ) : null}
            {resolution.tone !== null ? (
              <>
                <dt>{strings.inspector.tone}</dt>
                <dd>{resolution.tone}</dd>
              </>
            ) : null}
            {resolution.moras !== undefined ? (
              <>
                <dt>{strings.inspector.moras}</dt>
                <dd>{resolution.moras}</dd>
              </>
            ) : null}
          </>
        ) : null}
      </dl>

      {warnings.length > 0 ? (
        <div className="inspector__warnings" role="list" aria-label={strings.inspector.warning}>
          {warnings.map((warning) => (
            <div
              className="inspector__warning"
              role="listitem"
              key={`${warning.code}-${warning.message}`}
            >
              <span className="warn-icon" data-severity={warning.severity} aria-hidden="true">
                {warning.severity === 'error' ? '!' : warning.severity === 'warning' ? '!' : 'i'}
              </span>
              <span>{warning.message}</span>
            </div>
          ))}
        </div>
      ) : null}
      <p className="hint">{strings.inspector.readOnlyHint}</p>
    </div>
  );
}

function describeResolution(resolution: ReturnType<typeof resolveLyric>): string {
  if (isSilent(resolution)) {
    return resolution.reason === 'sokuon' ? strings.inspector.silentNote : strings.inspector.rest;
  }
  if (isContinuation(resolution)) return strings.inspector.continuationNote;
  switch (resolution.source) {
    case 'kana':
      return '假名';
    case 'pinyin':
      return '拼音';
    case 'romaji':
      return '罗马音';
    case 'fallback':
      return '回退（引擎默认读音）';
    default:
      return '占位 a';
  }
}

interface TextFieldProps {
  label: string;
  value: string;
  maxLength: number;
  onCommit: (value: string) => void;
}

function TextField({ label, value, maxLength, onCommit }: TextFieldProps) {
  const id = useId();
  const [field, setField] = useState({ draft: value, source: value });
  if (field.source !== value) {
    setField({ draft: value, source: value });
  }
  const draft = field.draft;
  const setDraft = (next: string) => setField({ draft: next, source: value });

  const commit = () => {
    if (draft !== value) onCommit(draft);
  };

  return (
    <div className="inspector__field">
      <label className="inspector__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="inspector__input"
        type="text"
        maxLength={maxLength}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
          if (event.key === 'Escape') setDraft(value);
        }}
      />
      <span className="inspector__hint" />
    </div>
  );
}
