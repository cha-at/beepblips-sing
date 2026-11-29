import { applyNoteChanges, insertNote } from '../domain/project/mutations';
import type { RollAction } from '../domain/roll/interaction';
import type { EditorStore } from '../store/editorStore';

/**
 * 把卷帘交互产生的动作翻译成 store 操作。
 * 拖拽期间的工程变更都落在事务里，抬起时才成为一步撤销。
 */
export function createRollActionHandler(store: EditorStore): (actions: RollAction[]) => void {
  return (actions) => {
    for (const action of actions) {
      switch (action.type) {
        case 'select':
          store.dispatch({ type: 'setSelection', ids: action.ids });
          break;
        case 'beginTransaction':
          store.beginTransaction(action.label);
          break;
        case 'commitTransaction':
          store.commitTransaction();
          break;
        case 'cancelTransaction':
          store.cancelTransaction();
          break;
        case 'changeNotes':
          store.dispatch({
            type: 'updateProject',
            label: action.label,
            recipe: (current) => applyNoteChanges(current, action.changes),
          });
          break;
        case 'createNote':
          store.dispatch({
            type: 'updateProject',
            label: '添加音符',
            recipe: (current) => insertNote(current, action.note) ?? current,
          });
          store.dispatch({ type: 'setSelection', ids: [action.note.id] });
          break;
        case 'setPlayhead':
          store.dispatch({ type: 'setPlayhead', tick: action.tick });
          break;
        case 'setLoop':
          store.dispatch({ type: 'setLoop', loop: action.loop });
          break;
        case 'setViewport':
          store.dispatch({ type: 'setViewport', viewport: action.viewport });
          break;
        default:
          break;
      }
    }
  };
}
