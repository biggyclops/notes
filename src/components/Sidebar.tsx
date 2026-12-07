import React from 'react';
import {
  CheckCircle2,
  FileUp,
  Flag,
  HardDrive,
  Mic,
  Search,
  Trash2,
} from 'lucide-react';
import { MeetingNote } from '../types';
import { formatDuration } from '../utils/formatters';

interface SidebarProps {
  meetings: MeetingNote[];
  selectedId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectMeeting: (id: string) => void;
  onNewRecording: () => void;
  onUploadAudio: () => void;
  onDeleteMeeting: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  meetings,
  selectedId,
  searchQuery,
  onSearchChange,
  onSelectMeeting,
  onNewRecording,
  onUploadAudio,
  onDeleteMeeting,
}) => {
  return (
    <aside className="sidebar" aria-label="Meeting notes list">
      <div className="sidebar-cta-row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onNewRecording}
          title="Start a new meeting recording (Alt+R)"
        >
          <Mic size={17} aria-hidden="true" />
          <span>New Recording</span>
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={onUploadAudio}
          aria-label="Upload audio file"
          title="Upload an existing audio file to transcribe"
        >
          <FileUp size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="search-box">
        <Search size={16} aria-hidden="true" />
        <label htmlFor="sidebar-search" className="sr-only">
          Search meeting notes
        </label>
        <input
          id="sidebar-search"
          type="search"
          className="search-input"
          placeholder="Search notes &amp; transcripts..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      {meetings.length === 0 ? (
        <div
          style={{
            padding: '16px',
            borderRadius: '12px',
            background: 'var(--bg-page)',
            border: '1px solid var(--border-color)',
            fontSize: '0.88rem',
            color: 'var(--text-secondary)',
          }}
        >
          {searchQuery.trim()
            ? 'No matching notes found.'
            : 'No meeting notes yet. Start a recording or upload audio above.'}
        </div>
      ) : (
        <ul className="meeting-list">
          {meetings.map((m) => {
            const isActive = m.id === selectedId;
            const dateLabel = new Date(m.createdAt).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            });

            return (
              <li key={m.id} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                <button
                  type="button"
                  className={`meeting-card-btn ${isActive ? 'active' : ''}`}
                  onClick={() => onSelectMeeting(m.id)}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span className="meeting-card-title">{m.title || 'Untitled Meeting'}</span>
                  <span className="meeting-card-meta">
                    <span>
                      {dateLabel} · {formatDuration(m.durationSec)}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      {m.flags.length > 0 && (
                        <span title={`${m.flags.length} flagged moments`} style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                          <Flag size={13} aria-hidden="true" />
                          {m.flags.length}
                        </span>
                      )}
                      {m.syncStatus === 'synced' ? (
                        <span title="Synced to Google Drive" style={{ color: 'var(--success)', display: 'inline-flex', alignItems: 'center' }}>
                          <CheckCircle2 size={14} aria-hidden="true" />
                        </span>
                      ) : (
                        <span title="Saved locally in browser" style={{ display: 'inline-flex', alignItems: 'center' }}>
                          <HardDrive size={14} aria-hidden="true" />
                        </span>
                      )}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  style={{ alignSelf: 'center', flexShrink: 0 }}
                  aria-label={`Delete ${m.title || 'meeting note'}`}
                  title="Delete note"
                  onClick={() => onDeleteMeeting(m.id)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
};
