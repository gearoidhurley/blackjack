import { useEffect, useRef } from 'react';
import { SHORTCUTS } from '../shortcuts';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** The list of keyboard shortcuts, opened from the "?" button. */
export function ShortcutsHelp({ open, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="shortcuts-help"
      aria-labelledby="shortcuts-title"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <header className="settings-header">
        <h2 id="shortcuts-title">Keyboard shortcuts</h2>
        <button className="icon-button small" onClick={onClose} aria-label="Close shortcuts" autoFocus>
          ✕
        </button>
      </header>
      <dl className="shortcut-list">
        {SHORTCUTS.map((s) => (
          <div key={s.id}>
            <dt>
              <kbd>{s.key}</kbd>
            </dt>
            <dd>{s.label}</dd>
          </div>
        ))}
      </dl>
      <p className="settings-hint">A key does nothing when its button is greyed out or not showing.</p>
    </dialog>
  );
}
