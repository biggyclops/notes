import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, FolderSync, X } from 'lucide-react';
import { AiProvider, AppSettings, WhisperModelId } from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  syncedFolderName: string | null;
  onPickSyncedFolder: () => void;
  onSave: (next: AppSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  syncedFolderName,
  onPickSyncedFolder,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  if (!open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';

  const copyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setCopiedOrigin(true);
      setTimeout(() => setCopiedOrigin(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 id="settings-modal-title" style={{ margin: 0, fontSize: '1.3rem' }}>
            Settings &amp; Google Drive Connection
          </h2>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Section 1: Google Drive */}
        <section className="card" style={{ padding: '16px' }}>
          <h3 style={{ marginTop: 0 }}>1. Google Drive &ldquo;notes&rdquo; Folder</h3>
          <p className="field-help" style={{ marginBottom: '12px' }}>
            All credentials stay strictly in your browser. Choose either direct Google Drive OAuth
            (creates real Google Docs inside your Drive &ldquo;{draft.driveFolderName || 'notes'}&rdquo; folder)
            or the zero-setup Synced Folder Picker for Google Drive for Desktop.
          </p>

          <div className="field-group" style={{ marginBottom: '12px' }}>
            <label htmlFor="drive-folder-name" className="field-label">
              Google Drive Folder Name
            </label>
            <input
              id="drive-folder-name"
              type="text"
              className="input"
              value={draft.driveFolderName}
              onChange={(e) => setDraft({ ...draft, driveFolderName: e.target.value })}
              placeholder="notes"
            />
          </div>

          <div className="field-group" style={{ marginBottom: '12px' }}>
            <label htmlFor="google-client-id" className="field-label">
              Google OAuth Client ID (for Direct Cloud Sync)
            </label>
            <input
              id="google-client-id"
              type="text"
              className="input"
              value={draft.googleClientId}
              onChange={(e) => setDraft({ ...draft, googleClientId: e.target.value })}
              placeholder="1234567890-abcdefg.apps.googleusercontent.com"
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
            <input
              type="checkbox"
              checked={draft.autoSyncToDrive}
              onChange={(e) => setDraft({ ...draft, autoSyncToDrive: e.target.checked })}
            />
            Automatically sync to Google Drive when recording stops (when connected)
          </label>

          <details style={{ background: 'var(--bg-subtle)', padding: '12px', borderRadius: '10px' }}>
            <summary style={{ fontWeight: 700, cursor: 'pointer' }}>
              Quick 2-minute guide: How to get a free Google OAuth Client ID
            </summary>
            <ol style={{ paddingLeft: '20px', marginBottom: '8px', fontSize: '0.9rem' }}>
              <li>
                Open{' '}
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google Cloud Credentials <ExternalLink size={12} aria-hidden="true" />
                </a>{' '}
                and enable the <strong>Google Drive API</strong>.
              </li>
              <li>
                In <strong>OAuth consent screen</strong>, choose External (or Internal for Google
                Workspace), add your email as a Test User, and add scope{' '}
                <code>.../auth/drive.file</code>.
              </li>
              <li>
                Create <strong>OAuth client ID &rarr; Web application</strong> and add this exact
                Authorized JavaScript Origin:
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                  <code>{origin}</code>
                  <button type="button" className="btn btn-sm" onClick={copyOrigin}>
                    {copiedOrigin ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedOrigin ? 'Copied' : 'Copy Origin'}</span>
                  </button>
                </div>
              </li>
              <li>Paste the Client ID above and click Connect Google Drive in the top bar.</li>
            </ol>
          </details>

          <div
            style={{
              marginTop: '14px',
              paddingTop: '12px',
              borderTop: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong>Zero-OAuth Option (Google Drive for Desktop):</strong>
              <p className="field-help">
                {syncedFolderName
                  ? `Connected local folder: "${syncedFolderName}"`
                  : 'Point directly at your synced My Drive/notes folder on this computer.'}
              </p>
            </div>
            <button type="button" className="btn btn-sm" onClick={onPickSyncedFolder}>
              <FolderSync size={15} aria-hidden="true" />
              <span>{syncedFolderName ? 'Change Synced Folder' : 'Pick Local Drive Folder'}</span>
            </button>
          </div>
        </section>

        {/* Section 2: Transcription */}
        <section className="card" style={{ padding: '16px' }}>
          <h3 style={{ marginTop: 0 }}>2. Live Captions &amp; On-Device Whisper</h3>

          <div className="field-group" style={{ marginBottom: '12px' }}>
            <label htmlFor="caption-lang" className="field-label">
              Live Caption Language
            </label>
            <select
              id="caption-lang"
              className="select"
              value={draft.captionLanguage}
              onChange={(e) => setDraft({ ...draft, captionLanguage: e.target.value })}
            >
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="en-CA">English (Canada)</option>
              <option value="es-ES">Spanish</option>
              <option value="fr-FR">French</option>
              <option value="de-DE">German</option>
            </select>
          </div>

          <div className="field-group" style={{ marginBottom: '12px' }}>
            <label htmlFor="whisper-model" className="field-label">
              On-Device Whisper Model (100% Private, Free)
            </label>
            <select
              id="whisper-model"
              className="select"
              value={draft.whisperModel}
              onChange={(e) =>
                setDraft({ ...draft, whisperModel: e.target.value as WhisperModelId })
              }
            >
              <option value="onnx-community/whisper-tiny.en">
                Whisper Tiny English (~45 MB cached, fastest)
              </option>
              <option value="onnx-community/whisper-base.en">
                Whisper Base English (~85 MB cached, higher accuracy)
              </option>
            </select>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input
              type="checkbox"
              checked={draft.autoWhisperOnStop}
              onChange={(e) => setDraft({ ...draft, autoWhisperOnStop: e.target.checked })}
            />
            Automatically run On-Device Whisper after stopping a recording
          </label>
        </section>

        {/* Section 3: Optional Cloud AI Summary */}
        <section className="card" style={{ padding: '16px' }}>
          <h3 style={{ marginTop: 0 }}>3. AI Summaries (Optional Bring-Your-Own-Key)</h3>
          <p className="field-help" style={{ marginBottom: '12px' }}>
            Default is <strong>On-Device Only</strong> (zero data leaves your computer). Add a
            Gemini or OpenAI key if you want AI-written executive summaries &amp; action items.
          </p>

          <div className="field-group" style={{ marginBottom: '12px' }}>
            <label htmlFor="ai-provider" className="field-label">
              Summary Provider
            </label>
            <select
              id="ai-provider"
              className="select"
              value={draft.aiProvider}
              onChange={(e) => setDraft({ ...draft, aiProvider: e.target.value as AiProvider })}
            >
              <option value="none">None — 100% On-Device Structured Summary</option>
              <option value="gemini">Google Gemini API (BYOK)</option>
              <option value="openai">OpenAI API (BYOK)</option>
            </select>
          </div>

          {draft.aiProvider === 'gemini' && (
            <div style={{ display: 'grid', gap: '10px' }}>
              <div className="field-group">
                <label htmlFor="gemini-key" className="field-label">
                  Gemini API Key
                </label>
                <input
                  id="gemini-key"
                  type="password"
                  className="input"
                  value={draft.geminiApiKey}
                  onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
                  placeholder="AIza..."
                />
              </div>
              <div className="field-group">
                <label htmlFor="gemini-model" className="field-label">
                  Gemini Model
                </label>
                <input
                  id="gemini-model"
                  type="text"
                  className="input"
                  value={draft.geminiModel}
                  onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                  placeholder="gemini-2.5-flash"
                />
              </div>
            </div>
          )}

          {draft.aiProvider === 'openai' && (
            <div className="field-group">
              <label htmlFor="openai-key" className="field-label">
                OpenAI API Key
              </label>
              <input
                id="openai-key"
                type="password"
                className="input"
                value={draft.openaiApiKey}
                onChange={(e) => setDraft({ ...draft, openaiApiKey: e.target.value })}
                placeholder="sk-..."
              />
            </div>
          )}
        </section>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
};
