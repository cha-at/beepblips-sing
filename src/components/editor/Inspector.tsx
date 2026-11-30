import { useId, useState } from 'react';
import { NumberInput } from '../ui/NumberInput';
import { resolveLyric } from '../../domain/lyrics/resolver';
import { isContinuation, isSilent, isSyllable } from '../../domain/lyrics/types';
import {
  MAX_CURVE_POINTS,
  addCurvePoint,
  moveCurvePoint,
  removeCurvePoint,
  roundTo,
  sampleCurve,
  type CurvePoint,
} from '../../domain/pitch/curve';
import type { Note, Project } from '../../domain/project/types';
import { PPQ } from '../../domain/project/types';
import type { NoteChange } from '../../domain/project/mutations';
import { formatPosition, midiToName } from '../../domain/roll/geometry';
import { getEngine } from '../../engine';
import type { AppWarning } from '../../domain/warnings';
import { engineShortLabel, onsetLabel, placeLabel, voicedLabel } from '../../ui/labels';
import { strings } from '../../ui/strings';

export interface InspectorProps {
  project: Project;
  selection: readonly string[];
  warnings: readonly AppWarning[];
  /** 提交一次字段修改（合成一步撤销）。 */
  onChangeNote: (change: NoteChange) => void;
  /** 打开批量填词对话框（对当前选择）。 */
  onBatchLyrics?: () => void;
  /** 试听当前音符（走与正式播放相同的 Plan/渲染路径）。 */
  onPreviewNote?: (noteId: string) => void;
}

/**
 * 音符检查器：显示并编辑 start/length/midi/lyric/velocity，
 * 展示解析后的读音、引擎音素与演唱表情。
 */
export function Inspector({
  project,
  selection,
  warnings,
  onChangeNote,
  onBatchLyrics,
  onPreviewNote,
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
            onPreviewNote={onPreviewNote}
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
  onPreviewNote?: (noteId: string) => void;
}

function NoteEditor({ note, project, warnings, onChangeNote, onPreviewNote }: NoteEditorProps) {
  const engine = getEngine(project.settings.engine);
  const capabilities = engine.capabilities;
  const resolution = resolveLyric(note.lyric, {
    language: project.settings.lyricLanguage,
    engine: project.settings.engine,
  });
  const points = note.pitchCurve ?? [];
  const hasCurve = points.length > 0;
  const hasExpression = hasCurve || (note.glideIn ?? 0) > 0;
  const canEditExpression = capabilities.pitchCurve;

  const updateCurve = (next: CurvePoint[] | null) => {
    if (!next) return;
    onChangeNote({ id: note.id, pitchCurve: next });
  };

  const addPoint = () => {
    const base: CurvePoint[] =
      points.length >= 2
        ? points
        : [
            [0, 0],
            [1, 0],
          ];
    let gapIndex = 1;
    let gap = -1;
    for (let index = 1; index < base.length; index += 1) {
      const left = base[index - 1];
      const right = base[index];
      if (!left || !right) continue;
      const distance = right[0] - left[0];
      if (distance > gap) {
        gap = distance;
        gapIndex = index;
      }
    }
    const left = base[gapIndex - 1];
    const right = base[gapIndex];
    if (!left || !right) return;
    const progress = roundTo((left[0] + right[0]) / 2, 3);
    const semitones = roundTo(sampleCurve(base, progress), 1);
    updateCurve(addCurvePoint(base, progress, semitones));
  };

  const removePoint = (index: number) => {
    updateCurve(removeCurvePoint(points, index));
  };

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
      {onPreviewNote ? (
        <div className="inspector__actions">
          <button type="button" className="btn btn--ghost" onClick={() => onPreviewNote(note.id)}>
            {strings.inspector.previewNote}
          </button>
        </div>
      ) : null}

      <h3 className="inspector__section">{strings.inspector.reading}</h3>
      <dl className="field-grid">
        <dt>{strings.inspector.source}</dt>
        <dd>{describeResolution(resolution)}</dd>
        <dt>{strings.inspector.engine}</dt>
        <dd className="mono">{engineShortLabel(project.settings.engine)}</dd>
        {isSyllable(resolution) ? (
          <>
            <dt>{strings.inspector.vowels}</dt>
            <dd>{resolution.vowels.join(' ') || '—'}</dd>
            <dt>{strings.inspector.onset}</dt>
            <dd>{onsetLabel(resolution.onset.type)}</dd>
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
        {isContinuation(resolution) && capabilities.tie ? (
          <>
            <dt>{strings.inspector.tie}</dt>
            <dd>{strings.inspector.yes}</dd>
          </>
        ) : null}
      </dl>

      {isSyllable(resolution) && resolution.phonemes ? (
        <>
          <h3 className="inspector__section">{strings.inspector.phonemesTitle}</h3>
          <dl className="field-grid">
            <dt>{strings.inspector.phonemeSymbol}</dt>
            <dd className="mono">{resolution.phonemes.onset.symbol ?? '—'}</dd>
            <dt>{strings.inspector.phonemePlace}</dt>
            <dd>{placeLabel(resolution.phonemes.onset.place)}</dd>
            <dt>{strings.inspector.phonemeManner}</dt>
            <dd>{onsetLabel(resolution.phonemes.onset.type)}</dd>
            <dt>{strings.inspector.phonemeVoiced}</dt>
            <dd>{voicedLabel(resolution.phonemes.onset.voiced)}</dd>
            {resolution.phonemes.onset.palatalized ? (
              <>
                <dt>{strings.inspector.phonemePalatalized}</dt>
                <dd>{strings.inspector.yes}</dd>
              </>
            ) : null}
            {resolution.phonemes.onset.geminate ? (
              <>
                <dt>{strings.inspector.phonemeGeminate}</dt>
                <dd>{strings.inspector.yes}</dd>
              </>
            ) : null}
            {resolution.phonemes.nasal ? (
              <>
                <dt>{strings.inspector.phonemeNasal}</dt>
                <dd className="mono">{resolution.phonemes.nasal}</dd>
              </>
            ) : null}
            <dt>{strings.inspector.phonemeDevoiced}</dt>
            <dd>{resolution.phonemes.devoiced ? strings.inspector.yes : strings.inspector.no}</dd>
          </dl>
        </>
      ) : null}

      {canEditExpression || hasExpression ? (
        <>
          <h3 className="inspector__section">{strings.inspector.expressionTitle}</h3>
          {!canEditExpression ? <p className="hint">{strings.inspector.curveClassicHint}</p> : null}

          {canEditExpression ? (
            <NumberInput
              label={strings.inspector.glideIn}
              value={Math.round((note.glideIn ?? 0) * 1000)}
              min={0}
              max={500}
              hint={strings.inspector.glideHint}
              onCommit={(value) =>
                onChangeNote({
                  id: note.id,
                  glideIn: value > 0 ? value / 1000 : undefined,
                })
              }
            />
          ) : (
            <dl className="field-grid">
              <dt>{strings.inspector.glideIn}</dt>
              <dd>{Math.round((note.glideIn ?? 0) * 1000)} ms</dd>
            </dl>
          )}

          <div className="inspector__curve" data-testid="pitch-curve-editor">
            <div className="inspector__curve-head">
              <span className="inspector__label">{strings.inspector.curveTitle}</span>
              <span className="hint">
                {strings.inspector.curveCount
                  .replace('{count}', String(points.length))
                  .replace('{max}', String(MAX_CURVE_POINTS))}
              </span>
            </div>
            {!hasCurve ? <p className="hint">{strings.inspector.curveEmpty}</p> : null}
            {hasCurve ? (
              <table className="note-table inspector__curve-table">
                <colgroup>
                  <col className="inspector__curve-col--progress" />
                  <col className="inspector__curve-col--semitones" />
                  <col className="inspector__curve-col--action" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{strings.inspector.curveProgress}</th>
                    <th scope="col">{strings.inspector.curveSemitones}</th>
                    <th scope="col" />
                  </tr>
                </thead>
                <tbody>
                  {points.map(([progress, semitones], index) => {
                    const endpoint = index === 0 || index === points.length - 1;
                    return (
                      <tr key={index}>
                        <td>
                          {canEditExpression && !endpoint ? (
                            <NumberInput
                              label={`${strings.inspector.curvePoint.replace('{index}', String(index + 1))} ${strings.inspector.curveProgress}`}
                              value={roundTo(progress * 100, 1)}
                              min={0}
                              max={100}
                              precision={1}
                              compact
                              transform={(value) => value / 100}
                              onCommit={(value) =>
                                updateCurve(moveCurvePoint(points, index, value, semitones))
                              }
                            />
                          ) : (
                            <span className="mono">{roundTo(progress * 100, 1)}%</span>
                          )}
                        </td>
                        <td>
                          {canEditExpression ? (
                            <NumberInput
                              label={`${strings.inspector.curvePoint.replace('{index}', String(index + 1))} ${strings.inspector.curveSemitones}`}
                              value={semitones}
                              min={-24}
                              max={24}
                              precision={1}
                              compact
                              onCommit={(value) =>
                                updateCurve(moveCurvePoint(points, index, progress, value))
                              }
                            />
                          ) : (
                            <span className="mono">{semitones.toFixed(1)}</span>
                          )}
                        </td>
                        <td>
                          {canEditExpression ? (
                            <button
                              type="button"
                              className="btn btn--ghost btn--icon"
                              disabled={endpoint}
                              aria-label={strings.inspector.removeCurvePoint.replace(
                                '{index}',
                                String(index + 1),
                              )}
                              onClick={() => removePoint(index)}
                            >
                              ×
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
            {canEditExpression ? (
              <div className="inspector__actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={addPoint}
                  disabled={points.length >= MAX_CURVE_POINTS}
                >
                  {strings.inspector.addCurvePoint}
                </button>
                {hasCurve ? (
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => onChangeNote({ id: note.id, pitchCurve: undefined })}
                  >
                    {strings.inspector.clearCurve}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </>
      ) : null}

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
