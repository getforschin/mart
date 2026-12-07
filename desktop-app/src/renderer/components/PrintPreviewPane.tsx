interface PrintPreviewPaneProps {
  title: string;
  subtitle?: string;
  imageDataUrl: string | null;
  loading?: boolean;
  emptyHint?: string;
  paperHint?: string;
  onRefresh?: () => void;
  onClose?: () => void;
}

/** Physical paper-style image preview for thermal receipts and barcode labels. */
export function PrintPreviewPane({
  title,
  subtitle,
  imageDataUrl,
  loading = false,
  emptyHint = 'Select a template to see how it will print.',
  paperHint,
  onRefresh,
  onClose,
}: PrintPreviewPaneProps): JSX.Element {
  return (
    <aside className="print-preview-pane" aria-label={title}>
      <div className="print-preview-pane__bar">
        <div>
          <strong>{title}</strong>
          {subtitle ? <span className="muted">{subtitle}</span> : null}
        </div>
        <div className="print-preview-pane__actions">
          {onRefresh ? (
            <button type="button" className="mart-btn mart-btn--ghost" onClick={onRefresh} disabled={loading}>
              Refresh
            </button>
          ) : null}
          {onClose ? (
            <button type="button" className="mart-btn mart-btn--ghost" onClick={onClose}>
              Close
            </button>
          ) : null}
        </div>
      </div>

      <div className="print-preview-pane__stage">
        {loading ? <p className="muted">Rendering print image…</p> : null}
        {!loading && !imageDataUrl ? <p className="muted">{emptyHint}</p> : null}
        {!loading && imageDataUrl ? (
          <div className="print-preview-paper">
            <img src={imageDataUrl} alt={title} className="print-preview-paper__img" />
          </div>
        ) : null}
      </div>
      {paperHint ? <p className="print-preview-pane__hint muted">{paperHint}</p> : null}
    </aside>
  );
}
