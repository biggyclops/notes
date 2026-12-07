import React from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Alt + R', action: 'Start or Stop recording' },
  { keys: 'Alt + P', action: 'Pause or Resume recording' },
  { keys: 'Alt + F', action: 'Flag current moment with a timestamp' },
  { keys: 'Alt + L', action: 'Toggle Focus Mode (hide/show sidebar)' },
  { keys: 'Alt + A', action: 'Open Display & Accessibility drawer' },
  { keys: 'Alt + S', action: 'Open Settings & Google Drive setup' },
  { keys: 'Alt + D', action: 'Save active note to Google Drive' },
  { keys: '?', action: 'Open this keyboard shortcuts guide' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: '520px' }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 id="shortcuts-modal-title" style={{ margin: 0, fontSize: '1.25rem' }}>
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={onClose}
            aria-label="Close shortcuts guide"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <p className="field-help">
          All major actions are keyboard-accessible without interrupting meeting capture.
        </p>

        <div style={{ display: 'grid', gap: '8px' }}>
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-page)',
              }}
            >
              <span>{s.action}</span>
              <span className="kbd">{s.keys}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
