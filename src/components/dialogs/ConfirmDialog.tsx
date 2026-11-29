import { strings } from '../../ui/strings';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 危险操作：确认按钮用红色描边，初始焦点落在“取消”。 */
  danger?: boolean;
  onConfirm(): void;
  onCancel(): void;
}

/** 通用确认框：危险操作初始焦点在“取消”，Esc 关闭。 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = strings.common.confirm,
  cancelLabel = strings.common.cancel,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      titleId="confirm-title"
      onClose={onCancel}
      footer={
        <>
          <span className="modal__footer-spacer" />
          <button type="button" className="btn" onClick={onCancel} autoFocus={danger}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'btn btn--danger' : 'btn btn--primary'}
            onClick={onConfirm}
            autoFocus={!danger}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm__message">{message}</p>
    </Modal>
  );
}
