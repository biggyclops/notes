import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import {
  AccessibilityPrefs,
  DEFAULT_A11Y_PREFS,
  FontChoice,
  LineHeightChoice,
  ThemeId,
} from '../types';

interface AccessibilityDrawerProps {
  open: boolean;
  prefs: AccessibilityPrefs;
  onChange: (next: AccessibilityPrefs) => void;
  onClose: () => void;
}

const THEMES: Array<{ id: ThemeId; label: string }> = [
  { id: 'calm-light', label: 'Calm Light' },
  { id: 'soft-dark', label: 'Soft Dark' },
  { id: 'hc-light', label: 'High Contrast Light' },
  { id: 'hc-dark', label: 'High Contrast Dark' },
];

const FONTS: Array<{ id: FontChoice; label: string }> = [
  { id: 'atkinson', label: 'Atkinson Hyperlegible (Low-Vision)' },
  { id: 'lexend', label: 'Lexend (Reading Fluency / Dyslexia)' },
  { id: 'system', label: 'System Sans-Serif' },
];

const LINE_HEIGHTS: Array<{ id: LineHeightChoice; label: string }> = [
  { id: 'normal', label: 'Compact (1.4)' },
  { id: 'relaxed', label: 'Relaxed (1.65)' },
  { id: 'spacious', label: 'Spacious (1.95)' },
];

export const AccessibilityDrawer: React.FC<AccessibilityDrawerProps> = ({
  open,
  prefs,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="a11y-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="card-header" style={{ marginBottom: 0, flexWrap: 'nowrap' }}>
          <h2 id="a11y-drawer-title" style={{ margin: 0, fontSize: '1.15rem' }}>
            Display &amp; Accessibility
          </h2>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={onClose}
            aria-label="Close accessibility controls"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <p className="field-help">
          Changes apply immediately and are saved automatically for every session.
        </p>

        <div className="field-group">
          <span className="field-label">Color Theme</span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`btn btn-sm ${prefs.theme === t.id ? 'btn-primary' : ''}`}
                aria-pressed={prefs.theme === t.id}
                onClick={() => onChange({ ...prefs, theme: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field-group">
          <label htmlFor="a11y-font-select" className="field-label">
            Reading Font
          </label>
          <select
            id="a11y-font-select"
            className="select"
            value={prefs.fontFamily}
            onChange={(e) => onChange({ ...prefs, fontFamily: e.target.value as FontChoice })}
          >
            {FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="a11y-font-size" className="field-label">
            Base Text Size: {prefs.fontSizePx}px
          </label>
          <input
            id="a11y-font-size"
            type="range"
            min={14}
            max={26}
            step={1}
            value={prefs.fontSizePx}
            onChange={(e) => onChange({ ...prefs, fontSizePx: Number(e.target.value) })}
          />
        </div>

        <div className="field-group">
          <span className="field-label">Line Spacing</span>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {LINE_HEIGHTS.map((lh) => (
              <button
                key={lh.id}
                type="button"
                className={`btn btn-sm ${prefs.lineHeight === lh.id ? 'btn-primary' : ''}`}
                aria-pressed={prefs.lineHeight === lh.id}
                onClick={() => onChange({ ...prefs, lineHeight: lh.id })}
              >
                {lh.label}
              </button>
            ))}
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700 }}>
          <input
            type="checkbox"
            checked={prefs.wideSpacing}
            onChange={(e) => onChange({ ...prefs, wideSpacing: e.target.checked })}
          />
          Extra letter &amp; word spacing (Dyslexia-friendly)
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700 }}>
          <input
            type="checkbox"
            checked={prefs.reducedMotion}
            onChange={(e) => onChange({ ...prefs, reducedMotion: e.target.checked })}
          />
          Reduce motion &amp; animations
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700 }}>
          <input
            type="checkbox"
            checked={prefs.autoScrollCaptions}
            onChange={(e) => onChange({ ...prefs, autoScrollCaptions: e.target.checked })}
          />
          Auto-scroll live captions
        </label>

        <div style={{ marginTop: 'auto', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
          <button
            type="button"
            className="btn"
            style={{ width: '100%' }}
            onClick={() => onChange({ ...DEFAULT_A11Y_PREFS })}
          >
            <RotateCcw size={16} aria-hidden="true" />
            <span>Reset Accessibility Defaults</span>
          </button>
        </div>
      </div>
    </div>
  );
};
