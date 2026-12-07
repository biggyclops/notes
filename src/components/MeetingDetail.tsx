import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flag,
  FolderSync,
  ListChecks,
  Lock,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AppSettings,
  FlagCategory,
  MeetingNote,
  MomentFlag,
  TranscriptSegment,
} from '../types';
import { WhisperProgress } from '../services/whisperClient';
import {
  copyFormattedNoteForDocs,
  downloadBlob,
  exportMeetingFile,
} from '../services/localFolderSync';
import {
  createId,
  flagCategoryLabel,
  formatDisplayDate,
  formatDuration,
  formatTimestamp,
  sanitizeFilename,
  sourceLabel,
} from '../utils/formatters';

interface MeetingDetailProps {
  meeting: MeetingNote;
  audioBlob: Blob | null;
  settings: AppSettings;
  driveConnected: boolean;
  hasSyncedFolder: boolean;
  whisperProgress: WhisperProgress | null;
  isTranscribing: boolean;
  isSummarizing: boolean;
  isSyncing: boolean;
  onUpdateMeeting: (next: MeetingNote) => void;
  onRunWhisper: () => void;
  onRunCloudWhisper: () => void;
  onGenerateLocalSummary: () => void;
  onGenerateAiSummary: () => void;
  onSyncToDrive: () => void;
  onSaveToSyncedFolder: () => void;
}

type DetailTab = 'summary' | 'flags' | 'transcript';

const PLAYBACK_RATES = [1, 1.25, 1.5, 2];

export const MeetingDetail: React.FC<MeetingDetailProps> = ({
  meeting,
  audioBlob,
  settings,
  driveConnected,
  hasSyncedFolder,
  whisperProgress,
  isTranscribing,
  isSummarizing,
  isSyncing,
  onUpdateMeeting,
  onRunWhisper,
  onRunCloudWhisper,
  onGenerateLocalSummary,
  onGenerateAiSummary,
  onSyncToDrive,
  onSaveToSyncedFolder,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('summary');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [transcriptFilter, setTranscriptFilter] = useState('');
  const [flagFilter, setFlagFilter] = useState<FlagCategory | 'all'>('all');
  const [tagDraft, setTagDraft] = useState('');
  const [copiedDocs, setCopiedDocs] = useState(false);
  const [newActionText, setNewActionText] = useState('');
  const [newFlagCategory, setNewFlagCategory] = useState<FlagCategory>('important');
  const [newFlagNote, setNewFlagNote] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!audioBlob) {
      setAudioUrl(null);
      return;
    }
    const url = URL.createObjectURL(audioBlob);
    setAudioUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [audioBlob]);

  const jumpToTime = (seconds: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, seconds - 3);
    el.play().catch(() => {});
  };

  const skipBy = (delta: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, el.currentTime + delta);
  };

  const cycleRate = () => {
    const nextIdx = (PLAYBACK_RATES.indexOf(playbackRate) + 1) % PLAYBACK_RATES.length;
    const nextRate = PLAYBACK_RATES[nextIdx];
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const filteredSegments = useMemo(() => {
    const q = transcriptFilter.trim().toLowerCase();
    if (!q) return meeting.segments;
    return meeting.segments.filter(
      (s) =>
        s.text.toLowerCase().includes(q) ||
        (s.speaker && s.speaker.toLowerCase().includes(q))
    );
  }, [meeting.segments, transcriptFilter]);

  const filteredFlags = useMemo(() => {
    const sorted = [...meeting.flags].sort((a, b) => a.timestampSec - b.timestampSec);
    if (flagFilter === 'all') return sorted;
    return sorted.filter((f) => f.category === flagFilter);
  }, [meeting.flags, flagFilter]);

  const updateSegment = (id: string, patch: Partial<TranscriptSegment>) => {
    onUpdateMeeting({
      ...meeting,
      updatedAt: new Date().toISOString(),
      segments: meeting.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const updateFlag = (id: string, patch: Partial<MomentFlag>) => {
    onUpdateMeeting({
      ...meeting,
      updatedAt: new Date().toISOString(),
      flags: meeting.flags.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    });
  };

  const deleteFlag = (id: string) => {
    onUpdateMeeting({
      ...meeting,
      updatedAt: new Date().toISOString(),
      flags: meeting.flags.filter((f) => f.id !== id),
    });
  };

  const addFlagAtCurrentTime = (e: React.FormEvent) => {
    e.preventDefault();
    const sec = audioRef.current ? Math.round(audioRef.current.currentTime) : 0;
    const nextFlag: MomentFlag = {
      id: createId('flag'),
      timestampSec: sec,
      category: newFlagCategory,
      note: newFlagNote.trim() || 'Flagged during review',
      createdAt: new Date().toISOString(),
    };
    onUpdateMeeting({
      ...meeting,
      updatedAt: new Date().toISOString(),
      flags: [...meeting.flags, nextFlag],
    });
    setNewFlagNote('');
  };

  const addTag = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tagDraft.trim();
    if (!trimmed || meeting.tags.includes(trimmed)) return;
    onUpdateMeeting({
      ...meeting,
      updatedAt: new Date().toISOString(),
      tags: [...meeting.tags, trimmed],
    });
    setTagDraft('');
  };

  const removeTag = (tag: string) => {
    onUpdateMeeting({
      ...meeting,
      updatedAt: new Date().toISOString(),
      tags: meeting.tags.filter((t) => t !== tag),
    });
  };

  const toggleActionItem = (actionId: string) => {
    if (!meeting.summary) return;
    onUpdateMeeting({
      ...meeting,
      updatedAt: new Date().toISOString(),
      summary: {
        ...meeting.summary,
        actionItems: meeting.summary.actionItems.map((a) =>
          a.id === actionId ? { ...a, completed: !a.completed } : a
        ),
      },
    });
  };

  const addManualActionItem = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newActionText.trim();
    if (!text) return;
    const baseSummary = meeting.summary ?? {
      overview: [],
      decisions: [],
      actionItems: [],
      openQuestions: [],
      generatedBy: 'local' as const,
      generatedAt: new Date().toISOString(),
    };
    onUpdateMeeting({
      ...meeting,
      updatedAt: new Date().toISOString(),
      summary: {
        ...baseSummary,
        actionItems: [
          ...baseSummary.actionItems,
          { id: createId('act'), text, completed: false },
        ],
      },
    });
    setNewActionText('');
  };

  const handleCopyForDocs = async () => {
    try {
      await copyFormattedNoteForDocs(meeting);
      setCopiedDocs(true);
      setTimeout(() => setCopiedDocs(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleDownloadAudio = () => {
    if (!audioBlob) return;
    const ext = audioBlob.type.includes('mp4')
      ? 'm4a'
      : audioBlob.type.includes('ogg')
        ? 'ogg'
        : audioBlob.type.includes('wav')
          ? 'wav'
          : 'webm';
    downloadBlob(audioBlob, `${sanitizeFilename(meeting.title)}.${ext}`);
  };

  const isCloudAiEnabled = settings.aiProvider !== 'none';

  return (
    <article className="card" aria-label="Meeting note details">
      {/* Title + Metadata + Sync Controls */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div style={{ flex: 1, minWidth: '240px' }}>
            <label htmlFor="detail-meeting-title" className="sr-only">
              Meeting Title
            </label>
            <input
              id="detail-meeting-title"
              type="text"
              className="title-input"
              value={meeting.title}
              onChange={(e) =>
                onUpdateMeeting({
                  ...meeting,
                  title: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
            />
          </div>

          <span
            className={`pill ${isCloudAiEnabled ? 'pill-accent' : 'pill-success'}`}
            title={
              isCloudAiEnabled
                ? `Cloud AI summaries enabled (${settings.aiProvider})`
                : '100% On-Device privacy mode'
            }
          >
            <Lock size={14} aria-hidden="true" />
            <span>{isCloudAiEnabled ? `Cloud AI (${settings.aiProvider})` : 'On-Device Private'}</span>
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
            fontSize: '0.88rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span>{formatDisplayDate(meeting.createdAt)}</span>
          <span>·</span>
          <span>{formatDuration(meeting.durationSec)}</span>
          <span>·</span>
          <span>{sourceLabel(meeting.audioSource)}</span>
          {meeting.driveSyncedAt && (
            <>
              <span>·</span>
              <span className="pill pill-success">
                Synced to Drive ({new Date(meeting.driveSyncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})
              </span>
            </>
          )}
        </div>

        {/* Tags */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {meeting.tags.map((tag) => (
            <span key={tag} className="pill">
              #{tag}
              <button
                type="button"
                aria-label={`Remove tag ${tag}`}
                onClick={() => removeTag(tag)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: '0 2px',
                  fontWeight: 700,
                  color: 'inherit',
                }}
              >
                ×
              </button>
            </span>
          ))}
          <form onSubmit={addTag} style={{ display: 'inline-flex', gap: '6px' }}>
            <label htmlFor="new-tag-input" className="sr-only">
              Add tag
            </label>
            <input
              id="new-tag-input"
              type="text"
              className="input"
              style={{ minHeight: '34px', padding: '4px 10px', width: '150px', fontSize: '0.85rem' }}
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              placeholder="+ Add tag"
            />
          </form>
        </div>

        {/* Primary Google Drive & Export Toolbar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            paddingTop: '6px',
          }}
        >
          <button
            type="button"
            className="btn btn-primary"
            disabled={isSyncing}
            onClick={onSyncToDrive}
            title={`Save native Google Doc and audio into "${settings.driveFolderName || 'notes'}" on Google Drive (Alt+D)`}
          >
            <CloudUpload size={17} aria-hidden="true" />
            <span>
              {isSyncing
                ? 'Saving to Drive...'
                : meeting.driveDocId
                  ? `Update in Drive ("${settings.driveFolderName || 'notes'}")`
                  : driveConnected
                    ? `Save to Google Drive ("${settings.driveFolderName || 'notes'}")`
                    : `Connect & Save to Drive ("${settings.driveFolderName || 'notes'}")`}
            </span>
          </button>

          {meeting.driveDocUrl && (
            <a
              href={meeting.driveDocUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
            >
              <ExternalLink size={16} aria-hidden="true" />
              <span>Open Google Doc</span>
            </a>
          )}

          {hasSyncedFolder && (
            <button type="button" className="btn" onClick={onSaveToSyncedFolder}>
              <FolderSync size={16} aria-hidden="true" />
              <span>Save to Synced Folder</span>
            </button>
          )}

          <button type="button" className="btn btn-sm" onClick={handleCopyForDocs}>
            {copiedDocs ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            <span>{copiedDocs ? 'Copied for Docs!' : 'Copy for Google Docs'}</span>
          </button>

          <button type="button" className="btn btn-sm" onClick={() => exportMeetingFile(meeting, 'html')}>
            <Download size={15} aria-hidden="true" />
            <span>.HTML</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={() => exportMeetingFile(meeting, 'md')}>
            <Download size={15} aria-hidden="true" />
            <span>.MD</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={() => exportMeetingFile(meeting, 'srt')}>
            <Download size={15} aria-hidden="true" />
            <span>.SRT</span>
          </button>
          {audioBlob && (
            <button type="button" className="btn btn-sm" onClick={handleDownloadAudio}>
              <Download size={15} aria-hidden="true" />
              <span>Audio</span>
            </button>
          )}
        </div>

        {meeting.syncError && (
          <div className="banner banner-danger" role="alert">
            <span>{meeting.syncError}</span>
          </div>
        )}

        {/* Audio Player */}
        {audioUrl && (
          <div className="audio-player-bar">
            <audio ref={audioRef} controls src={audioUrl} />
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => skipBy(-10)}
                title="Rewind 10 seconds"
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>-10s</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => skipBy(10)}
                title="Forward 10 seconds"
              >
                <RotateCw size={14} aria-hidden="true" />
                <span>+10s</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={cycleRate}
                title="Change playback speed"
              >
                {playbackRate}x Speed
              </button>
            </div>
          </div>
        )}

        {/* Whisper Progress Bar */}
        {whisperProgress && isTranscribing && (
          <div className="banner banner-info" style={{ flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <strong>{whisperProgress.message}</strong>
              {typeof whisperProgress.progress === 'number' && (
                <span>{whisperProgress.progress}%</span>
              )}
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${whisperProgress.progress ?? 35}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="tabs-row" role="tablist" aria-label="Meeting sections" style={{ marginTop: '18px' }}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'summary'}
          className={`tab-btn ${activeTab === 'summary' ? 'active' : ''}`}
          onClick={() => setActiveTab('summary')}
        >
          <ListChecks size={17} aria-hidden="true" />
          <span>Summary &amp; Action Items</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'flags'}
          className={`tab-btn ${activeTab === 'flags' ? 'active' : ''}`}
          onClick={() => setActiveTab('flags')}
        >
          <Flag size={17} aria-hidden="true" />
          <span>Flagged Moments ({meeting.flags.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'transcript'}
          className={`tab-btn ${activeTab === 'transcript' ? 'active' : ''}`}
          onClick={() => setActiveTab('transcript')}
        >
          <FileText size={17} aria-hidden="true" />
          <span>Full Transcript ({meeting.segments.length})</span>
        </button>
      </div>

      {/* Tab 1: Summary & Action Items */}
      {activeTab === 'summary' && (
        <section role="tabpanel" style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingTop: '16px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={isSummarizing}
              onClick={onGenerateLocalSummary}
            >
              <ListChecks size={16} aria-hidden="true" />
              <span>Generate Structured Notes (On-Device)</span>
            </button>

            {settings.aiProvider !== 'none' && (
              <button
                type="button"
                className="btn"
                disabled={isSummarizing}
                onClick={onGenerateAiSummary}
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>
                  {isSummarizing
                    ? 'Generating AI Summary...'
                    : `Enhance with ${settings.aiProvider === 'gemini' ? 'Gemini' : 'OpenAI'}`}
                </span>
              </button>
            )}
          </div>

          {!meeting.summary ? (
            <p className="field-help">
              Click <strong>Generate Structured Notes</strong> above to automatically organize your
              flagged moments, action items, decisions, and open questions.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: '16px' }}>
              <div>
                <h3 style={{ marginTop: 0, marginBottom: '8px' }}>Overview</h3>
                <ul style={{ margin: 0, paddingLeft: '22px', display: 'grid', gap: '6px' }}>
                  {meeting.summary.overview.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              {meeting.summary.decisions.length > 0 && (
                <div>
                  <h3 style={{ marginTop: 0, marginBottom: '8px' }}>Key Decisions</h3>
                  <ul style={{ margin: 0, paddingLeft: '22px', display: 'grid', gap: '6px' }}>
                    {meeting.summary.decisions.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h3 style={{ marginTop: 0, marginBottom: '8px' }}>Action Items</h3>
                <div style={{ display: 'grid', gap: '8px' }}>
                  {meeting.summary.actionItems.map((item) => (
                    <label key={item.id} className="action-item-row">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => toggleActionItem(item.id)}
                      />
                      <span
                        style={{
                          textDecoration: item.completed ? 'line-through' : 'none',
                          opacity: item.completed ? 0.7 : 1,
                        }}
                      >
                        {item.text}
                        {item.owner && <strong> ({item.owner})</strong>}
                        {item.dueDate && <em> — Due: {item.dueDate}</em>}
                      </span>
                    </label>
                  ))}
                </div>

                <form
                  onSubmit={addManualActionItem}
                  style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}
                >
                  <label htmlFor="manual-action-input" className="sr-only">
                    Add action item
                  </label>
                  <input
                    id="manual-action-input"
                    type="text"
                    className="input"
                    style={{ flex: 1, minWidth: '220px' }}
                    value={newActionText}
                    onChange={(e) => setNewActionText(e.target.value)}
                    placeholder="Add a custom action item..."
                  />
                  <button type="submit" className="btn">
                    <Plus size={16} aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </form>
              </div>

              {meeting.summary.openQuestions.length > 0 && (
                <div>
                  <h3 style={{ marginTop: 0, marginBottom: '8px' }}>Open Questions</h3>
                  <ul style={{ margin: 0, paddingLeft: '22px', display: 'grid', gap: '6px' }}>
                    {meeting.summary.openQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="field-group" style={{ marginTop: '8px' }}>
            <label htmlFor="manual-notes-area" className="field-label">
              Personal &amp; Accommodation Notes Scratchpad
            </label>
            <textarea
              id="manual-notes-area"
              className="textarea"
              rows={4}
              value={meeting.manualNotes}
              onChange={(e) =>
                onUpdateMeeting({
                  ...meeting,
                  manualNotes: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              placeholder="Write personal reminders, follow-up context, or sensory/accommodation notes..."
            />
          </div>
        </section>
      )}

      {/* Tab 2: Flagged Moments */}
      {activeTab === 'flags' && (
        <section role="tabpanel" style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '16px' }}>
          <form
            onSubmit={addFlagAtCurrentTime}
            style={{
              display: 'flex',
              gap: '8px',
              flexWrap: 'wrap',
              padding: '12px',
              borderRadius: '12px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
            }}
          >
            <select
              aria-label="New flag category"
              className="select"
              style={{ width: '160px' }}
              value={newFlagCategory}
              onChange={(e) => setNewFlagCategory(e.target.value as FlagCategory)}
            >
              <option value="important">Important</option>
              <option value="action">Action Item</option>
              <option value="decision">Decision</option>
              <option value="question">Question</option>
            </select>
            <input
              type="text"
              className="input"
              style={{ flex: 1, minWidth: '200px' }}
              value={newFlagNote}
              onChange={(e) => setNewFlagNote(e.target.value)}
              placeholder="Add flag at current audio timestamp..."
            />
            <button type="submit" className="btn btn-primary">
              <Flag size={16} aria-hidden="true" />
              <span>Add Flag</span>
            </button>
          </form>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {(['all', 'important', 'action', 'decision', 'question'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn btn-sm ${flagFilter === cat ? 'btn-primary' : ''}`}
                onClick={() => setFlagFilter(cat)}
              >
                {cat === 'all' ? 'All Flags' : flagCategoryLabel(cat)}
              </button>
            ))}
          </div>

          {filteredFlags.length === 0 ? (
            <p className="field-help">No flagged moments yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {filteredFlags.map((flag) => (
                <div key={flag.id} className="segment-row">
                  <button
                    type="button"
                    className="timestamp-jump-btn"
                    onClick={() => jumpToTime(flag.timestampSec)}
                    title="Jump audio to this moment"
                    disabled={!audioUrl}
                  >
                    [{formatTimestamp(flag.timestampSec)}]
                  </button>
                  <div style={{ display: 'grid', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <span className="pill pill-warning">{flagCategoryLabel(flag.category)}</span>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon"
                        aria-label="Delete flag"
                        onClick={() => deleteFlag(flag.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                    <input
                      type="text"
                      className="input"
                      value={flag.note}
                      onChange={(e) => updateFlag(flag.id, { note: e.target.value })}
                      aria-label="Edit flag note"
                    />
                    {flag.quote && (
                      <p className="field-help" style={{ fontStyle: 'italic' }}>
                        Context: &ldquo;{flag.quote}&rdquo;
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Full Transcript */}
      {activeTab === 'transcript' && (
        <section role="tabpanel" style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '16px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            {audioBlob && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={isTranscribing}
                onClick={onRunWhisper}
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>
                  {isTranscribing
                    ? 'Transcribing On-Device...'
                    : 'Transcribe / Enhance On-Device (Whisper)'}
                </span>
              </button>
            )}

            {audioBlob && settings.aiProvider === 'openai' && settings.openaiApiKey.trim() && (
              <button
                type="button"
                className="btn"
                disabled={isTranscribing}
                onClick={onRunCloudWhisper}
              >
                <span>Transcribe with OpenAI Whisper</span>
              </button>
            )}

            <div className="search-box" style={{ flex: 1, minWidth: '200px' }}>
              <Search size={16} aria-hidden="true" />
              <label htmlFor="transcript-search" className="sr-only">
                Search transcript
              </label>
              <input
                id="transcript-search"
                type="search"
                className="search-input"
                value={transcriptFilter}
                onChange={(e) => setTranscriptFilter(e.target.value)}
                placeholder="Search inside transcript..."
              />
            </div>
          </div>

          {filteredSegments.length === 0 ? (
            <p className="field-help">
              {meeting.segments.length === 0
                ? 'No transcript segments yet. Click "Transcribe / Enhance On-Device (Whisper)" if you have audio attached.'
                : 'No transcript segments match your search.'}
            </p>
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {filteredSegments.map((seg) => (
                <div key={seg.id} className="segment-row">
                  <button
                    type="button"
                    className="timestamp-jump-btn"
                    onClick={() => jumpToTime(seg.startSec)}
                    disabled={!audioUrl}
                    title="Jump audio playback to this segment"
                  >
                    [{formatTimestamp(seg.startSec)}]
                  </button>
                  <div style={{ display: 'grid', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        className="speaker-input"
                        value={seg.speaker ?? ''}
                        onChange={(e) => updateSegment(seg.id, { speaker: e.target.value })}
                        placeholder="Speaker (optional)"
                        aria-label="Speaker name"
                      />
                      <span className="pill" style={{ fontSize: '0.72rem' }}>
                        {seg.source}
                      </span>
                    </div>
                    <textarea
                      className="segment-textarea"
                      rows={Math.max(2, Math.ceil(seg.text.length / 85))}
                      value={seg.text}
                      onChange={(e) => updateSegment(seg.id, { text: e.target.value })}
                      aria-label="Edit transcript segment text"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </article>
  );
};
