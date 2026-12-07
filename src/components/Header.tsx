import React from 'react';
import {
  Cloud,
  CloudOff,
  ExternalLink,
  Eye,
  HelpCircle,
  Mic,
  Settings,
} from 'lucide-react';
import { DriveAuthState } from '../types';

interface HeaderProps {
  driveAuth: DriveAuthState;
  folderName: string;
  isRecording: boolean;
  onConnectDrive: () => void;
  onDisconnectDrive: () => void;
  onOpenA11y: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  driveAuth,
  folderName,
  isRecording,
  onConnectDrive,
  onDisconnectDrive,
  onOpenA11y,
  onOpenSettings,
  onOpenShortcuts,
}) => {
  const isConnected = Boolean(driveAuth.accessToken);

  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <Mic size={20} />
        </div>
        <div>
          <h1 className="brand-title">notes</h1>
          <p className="brand-subtitle">
            Accessible meeting recorder &amp; Google Drive workspace
          </p>
        </div>
        {isRecording && (
          <span className="pill pill-warning" role="status">
            <span className="rec-dot" aria-hidden="true" />
            Recording Active
          </span>
        )}
      </div>

      <div className="header-actions">
        {isConnected ? (
          <div className="header-actions">
            <span className="pill pill-success" title={`Connected to Google Drive (${driveAuth.userEmail ?? 'Google Account'})`}>
              <Cloud size={15} aria-hidden="true" />
              <span>{driveAuth.userEmail || 'Drive Connected'}</span>
            </span>
            {driveAuth.folderUrl && (
              <a
                href={driveAuth.folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-sm"
                title={`Open "${folderName}" folder in Google Drive`}
              >
                <ExternalLink size={15} aria-hidden="true" />
                <span>Open &ldquo;{folderName}&rdquo;</span>
              </a>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onDisconnectDrive}
              title="Disconnect Google Drive session"
            >
              Disconnect
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-sm"
            onClick={onConnectDrive}
            title="Connect your Google Drive account to save notes to the notes folder"
          >
            <CloudOff size={15} aria-hidden="true" />
            <span>Connect Google Drive</span>
          </button>
        )}

        <button
          type="button"
          className="btn btn-sm"
          onClick={onOpenA11y}
          aria-label="Open Accessibility Controls (Alt+A)"
          title="Accessibility Controls (Alt+A)"
        >
          <Eye size={16} aria-hidden="true" />
          <span>Display &amp; A11y</span>
        </button>

        <button
          type="button"
          className="btn btn-sm"
          onClick={onOpenSettings}
          aria-label="Open Settings (Alt+S)"
          title="Settings & Google Drive Setup (Alt+S)"
        >
          <Settings size={16} aria-hidden="true" />
          <span>Settings</span>
        </button>

        <button
          type="button"
          className="btn btn-sm btn-icon"
          onClick={onOpenShortcuts}
          aria-label="Keyboard Shortcuts (?)"
          title="Keyboard Shortcuts (?)"
        >
          <HelpCircle size={18} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
