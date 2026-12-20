import './common.css'

function ConfirmDialog({
  open,
  title = 'Confirm action',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  onConfirm,
  onCancel
}) {
  if (!open) return null

  return (
    <div
      className="ps-dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ps-dialog-title"
    >
      <div className="ps-dialog-card">
        <h3 id="ps-dialog-title">{title}</h3>
        <p>{message}</p>
        <div className="ps-dialog-actions">
          <button
            type="button"
            className="ps-dialog-cancel"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`ps-dialog-confirm ps-dialog-${variant}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default ConfirmDialog
