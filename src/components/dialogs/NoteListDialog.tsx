import { useEffect, useRef, useState } from 'react';
import type { AppWarning } from '../../domain/warnings';
import type { Project } from '../../domain/project/types';
import { formatPosition, midiToName } from '../../domain/roll/geometry';
import { strings } from '../../ui/strings';
import { Modal } from './Modal';

export interface NoteListDialogProps {
  project: Project;
  selection: readonly string[];
  warnings: readonly AppWarning[];
  /** 选中并跳回卷帘。 */
  onSelect: (ids: string[]) => void;
  onDelete: (ids: string[]) => void;
  /** 选中并请求在卷帘中打开歌词输入层。 */
  onEditLyric: (id: string) => void;
  /** 在播放头添加音符。 */
  onAdd?: () => void;
  onClose: () => void;
}

/**
 * 音符列表：卷帘的键盘等价入口。
 * 表格可读、可逐行导航、可选中/删除/进入歌词编辑。
 */
export function NoteListDialog({
  project,
  selection,
  warnings,
  onSelect,
  onDelete,
  onEditLyric,
  onAdd,
  onClose,
}: NoteListDialogProps) {
  const [rawIndex, setActiveIndex] = useState(0);
  const rowsRef = useRef<HTMLTableRowElement[]>([]);
  const selected = new Set(selection);
  const notes = project.notes;
  // 列表变短（删除）时把焦点索引夹在有效范围内，不需要副作用。
  const activeIndex = Math.min(rawIndex, Math.max(0, notes.length - 1));
  const activeNote = notes[activeIndex];

  // 打开对话框时把焦点放到第一行（jsdom 的 .focus() 不会触发 React onFocus，故显式处理）。
  useEffect(() => {
    rowsRef.current[0]?.focus();
  }, []);

  const move = (delta: number) => {
    if (notes.length === 0) return;
    const next = Math.min(notes.length - 1, Math.max(0, activeIndex + delta));
    setActiveIndex(next);
    rowsRef.current[next]?.focus();
  };

  return (
    <Modal
      title={strings.noteList.title}
      titleId="note-list-title"
      onClose={onClose}
      wide
      footer={
        <>
          <span className="hint">{strings.noteList.hint}</span>
          <span className="modal__footer-spacer" />
          <button type="button" className="btn" onClick={onAdd} disabled={!onAdd}>
            {strings.empty.addNote}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!activeNote}
            onClick={() => activeNote && onDelete([activeNote.id])}
          >
            {strings.noteList.delete}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!activeNote}
            onClick={() => activeNote && onSelect(sortIds(project, selection, activeNote.id))}
          >
            {strings.noteList.select}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!activeNote}
            onClick={() => activeNote && onEditLyric(activeNote.id)}
          >
            {strings.noteList.editLyric}
          </button>
        </>
      }
    >
      {notes.length === 0 ? (
        <p className="inspector__empty">{strings.noteList.empty}</p>
      ) : (
        <table className="note-table" aria-label={strings.noteList.title}>
          <caption className="visually-hidden">
            {strings.noteList.title}（{notes.length}）
          </caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{strings.inspector.start}</th>
              <th scope="col">{strings.inspector.length}</th>
              <th scope="col">{strings.inspector.midi}</th>
              <th scope="col">{strings.inspector.lyric}</th>
              <th scope="col">{strings.inspector.velocity}</th>
              <th scope="col">{strings.inspector.warning}</th>
            </tr>
          </thead>
          <tbody>
            {notes.map((note, index) => {
              const noteWarnings = warnings.filter((warning) => warning.noteId === note.id);
              const isSelected = selected.has(note.id);
              return (
                <tr
                  key={note.id}
                  ref={(element) => {
                    if (element) rowsRef.current[index] = element;
                  }}
                  tabIndex={index === activeIndex ? 0 : -1}
                  aria-selected={isSelected}
                  data-selected={isSelected ? 'true' : undefined}
                  onClick={() => {
                    setActiveIndex(index);
                    onSelect([note.id]);
                  }}
                  onFocus={() => setActiveIndex(index)}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      move(1);
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault();
                      move(-1);
                    } else if (event.key === 'Enter') {
                      event.preventDefault();
                      onSelect([note.id]);
                    } else if (event.key === 'Delete' || event.key === 'Backspace') {
                      event.preventDefault();
                      onDelete([note.id]);
                    }
                  }}
                >
                  <td className="mono">{index + 1}</td>
                  <td className="mono">
                    {formatPosition(note.start, project.timeSignature.numerator)}
                  </td>
                  <td className="mono">{note.length}</td>
                  <td className="mono">
                    {midiToName(note.midi)} · {note.midi}
                  </td>
                  <td>{note.lyric || '—'}</td>
                  <td className="mono">{Math.round(note.velocity * 100)}%</td>
                  <td>
                    {noteWarnings.length > 0 ? (
                      <span
                        className="warn-icon"
                        data-severity={
                          noteWarnings.some((warning) => warning.severity === 'error')
                            ? 'error'
                            : 'warning'
                        }
                        title={noteWarnings.map((warning) => warning.message).join('\n')}
                        aria-label={noteWarnings[0]?.message}
                      >
                        !
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

/** 保持选择顺序稳定：已有选择在前，再接上当前行。 */
function sortIds(project: Project, selection: readonly string[], id: string): string[] {
  const exists = project.notes.some((note) => note.id === id);
  if (!exists) return [...selection];
  return selection.includes(id) ? [...selection] : [...selection, id];
}
