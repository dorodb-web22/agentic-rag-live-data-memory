import { useEffect, useRef } from 'react';

type Props = {
  open: boolean;
  chatTitle: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function DeleteChatDialog({
  open,
  chatTitle,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const isOpenAttr = dialog.open || dialog.hasAttribute('open');
    if (open && !isOpenAttr) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      cancelBtnRef.current?.focus();
    } else if (!open && isOpenAttr) {
      dialog.returnValue = '';
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  function isPointerOutsideDialog(clientX: number, clientY: number): boolean {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  }

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog confirm-dialog"
      aria-labelledby="delete-chat-dialog-title"
      aria-describedby="delete-chat-dialog-desc"
      data-testid="delete-chat-dialog"
      onCancel={(event) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        onCancel();
      }}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        if (!busy && open) {
          onCancel();
        }
      }}
      onPointerDown={(event) => {
        pressedOutsideRef.current = isPointerOutsideDialog(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        if (!busy && pressedOutsideRef.current && isPointerOutsideDialog(event.clientX, event.clientY)) {
          onCancel();
        }
        pressedOutsideRef.current = false;
      }}
    >
      <div className="settings-panel confirm-dialog-panel">
        <header className="settings-header">
          <h2 id="delete-chat-dialog-title">Delete chat?</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close delete confirmation"
          >
            ×
          </button>
        </header>

        <p id="delete-chat-dialog-desc" className="confirm-dialog-copy">
          Are you sure you want to delete <strong>“{chatTitle}”</strong>? This conversation and its
          saved message history will be permanently removed.
        </p>

        {error && (
          <div className="error-box" role="alert" data-testid="delete-chat-error">
            <span>{error}</span>
          </div>
        )}

        <div className="confirm-dialog-actions">
          <button
            ref={cancelBtnRef}
            type="button"
            autoFocus
            className="btn btn--secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={onConfirm}
            disabled={busy}
            data-testid="confirm-delete-chat-btn"
          >
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
