import React, { useEffect, useRef, useState } from 'react';
import {
  FileUp,
  Flag,
  Laptop,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import {
  AudioSourceMode,
  FlagCategory,
  MomentFlag,
  TranscriptSegment,
} from '../types';
import { formatTimestamp } from '../utils/formatters';

interface RecorderPanelProps {
  sourceMode: AudioSourceMode;
  onSourceModeChange: (mode: AudioSourceMode) => void;
  isRecording: boolean;
  isPaused: boolean;
  elapsedSec: number;
  audioLevel: number;
  captionStatus: string;
  captionWarning: string | null;
  recorderWarning: string | null;
  liveSegments: TranscriptSegment[];
  interimCaption: string;
  flags: MomentFlag[];
  autoScrollCaptions: boolean;
  focusMode: boolean;
  meetingTitle: string;
  onMeetingTitleChange: (title: string) => void;
  onToggleAutoScroll: () => void;
  onToggleFocusMode: () => void;
  onStartRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onStopRecording: () => void;
  onFlagMoment: (category: FlagCategory, note: string) => void;
  onUploadFile: (file: File) => void;
}

const FLAG_CATEGORIES: Array<{ id: FlagCategory; label: string }> = [
  { id: 'important', label: 'Important' },
  { id: 'action', label: 'Action Item' },
  { id: 'decision', label: 'Decision' },
  { id: 'question', label: 'Question' },
];

export const RecorderPanel: React.FC<RecorderPanelProps> = ({
  sourceMode,
  onSourceModeChange,
  isRecording,
  isPaused,
  elapsedSec,
  audioLevel,
  captionStatus,
  captionWarning,
  recorderWarning,
  liveSegments,
  interimCaption,
  flags,
  autoScrollCaptions,
  focusMode,
  meetingTitle,
  onMeetingTitleChange,
  onToggleAutoScroll,
  onToggleFocusMode,
  onStartRecording,
  onPauseRecording,
  onResumeRecording,
  onStopRecording,
  onFlagMoment,
  onUploadFile,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<FlagCategory>('important');
  const [flagNote, setFlagNote] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const captionsEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (autoScrollCaptions && captionsEndRef.current) {
      captionsEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [liveSegments.length, interimCaption, autoScrollCaptions]);

  const handleQuickFlag = (e?: React.FormEvent) => {
    e?.preventDefault();
    onFlagMoment(selectedCategory, flagNote.trim());
    setFlagNote('');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadFile(file);
    }
  };

  return (
    <section className="card" aria-label="Meeting recorder and live captions">
      <div className="card-header">
        <div style={{ flex: 1, minWidth: '240px' }}>
          <label htmlFor="live-meeting-title" className="sr-only">
            Meeting Title
          </label>
          <input
            id="live-meeting-title"
            type="text"
            className="title-input"
            value={meetingTitle}
            onChange={(e) => onMeetingTitleChange(e.target.value)}
            placeholder="Meeting title (e.g., Weekly 1:1 with Manager)"
          />
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={onToggleFocusMode}
          aria-pressed={focusMode}
          title="Hide sidebar for distraction-free captions (Alt+L)"
        >
          {focusMode ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
          <span>{focusMode ? 'Show Sidebar' : 'Focus Mode'}</span>
        </button>
      </div>

      {!isRecording && (
        <div className="source-grid" role="radiogroup" aria-label="Audio source mode">
          <button
            type="button"
            role="radio"
            aria-checked={sourceMode === 'mic'}
            className={`source-option ${sourceMode === 'mic' ? 'selected' : ''}`}
            onClick={() => onSourceModeChange('mic')}
          >
            <span className="source-option-title">
              <Mic size={18} aria-hidden="true" />
              In-Person (Microphone)
            </span>
            <span className="source-option-desc">
              Best for 1:1s, conference rooms, or voice memos using your device microphone.
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={sourceMode === 'meeting'}
            className={`source-option ${sourceMode === 'meeting' ? 'selected' : ''}`}
            onClick={() => onSourceModeChange('meeting')}
          >
            <span className="source-option-title">
              <Laptop size={18} aria-hidden="true" />
              Online Meeting (Mic + Audio)
            </span>
            <span className="source-option-desc">
              Records your mic AND Zoom, Google Meet, or Teams tab/system audio together.
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={sourceMode === 'upload'}
            className={`source-option ${sourceMode === 'upload' ? 'selected' : ''}`}
            onClick={() => onSourceModeChange('upload')}
          >
            <span className="source-option-title">
              <FileUp size={18} aria-hidden="true" />
              Upload Audio File
            </span>
            <span className="source-option-desc">
              Drop an .mp3, .m4a, .wav, or .webm recording to transcribe privately on-device.
            </span>
          </button>
        </div>
      )}

      {!isRecording && sourceMode === 'meeting' && (
        <div className="banner banner-info" style={{ marginBottom: '16px' }}>
          <div>
            <strong>How to capture Online Meeting audio:</strong> When the browser prompt opens,
            pick the <strong>Google Meet / Teams / Zoom tab or screen</strong> and make sure{' '}
            <strong>&ldquo;Also share tab audio&rdquo;</strong> (or system audio) is checked.
          </div>
        </div>
      )}

      {recorderWarning && (
        <div className="banner banner-warning" role="alert" style={{ marginBottom: '14px' }}>
          <span>{recorderWarning}</span>
        </div>
      )}

      {captionWarning && (
        <div className="banner banner-info" role="status" style={{ marginBottom: '14px' }}>
          <span>{captionWarning}</span>
        </div>
      )}

      {sourceMode === 'upload' && !isRecording ? (
        <div
          className={`dropzone ${isDragging ? 'dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <FileUp size={32} aria-hidden="true" />
          <strong>Drop an audio file here, or browse from your device</strong>
          <p className="field-help">
            Supports MP3, M4A, WAV, OGG, and WebM. Transcribed privately on-device with Whisper.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav,.webm,.ogg"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            Choose Audio File
          </button>
        </div>
      ) : (
        <>
          <div className="record-controls-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <div className="timer-readout" aria-live="off">
                {isRecording && <span className={`rec-dot ${isPaused ? 'paused' : ''}`} aria-hidden="true" />}
                <span>{formatTimestamp(elapsedSec)}</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }} title="Audio input level">
                <Volume2 size={18} aria-hidden="true" />
                <div
                  className="level-meter-track"
                  role="progressbar"
                  aria-label="Audio input level"
                  aria-valuenow={audioLevel}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div className="level-meter-fill" style={{ width: `${audioLevel}%` }} />
                </div>
              </div>

              {isRecording && (
                <span className="pill pill-accent" role="status">
                  Captions: {captionStatus}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {!isRecording ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onStartRecording}
                  title="Start recording (Alt+R)"
                >
                  <Mic size={18} aria-hidden="true" />
                  <span>Start Recording</span>
                </button>
              ) : (
                <>
                  {isPaused ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={onResumeRecording}
                      title="Resume recording (Alt+P)"
                    >
                      <Play size={18} aria-hidden="true" />
                      <span>Resume</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      onClick={onPauseRecording}
                      title="Pause recording (Alt+P)"
                    >
                      <Pause size={18} aria-hidden="true" />
                      <span>Pause</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={onStopRecording}
                    title="Stop recording and save note (Alt+R)"
                  >
                    <Square size={17} aria-hidden="true" />
                    <span>Stop &amp; Save</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {isRecording && (
            <form className="flag-bar" onSubmit={handleQuickFlag} style={{ marginTop: '14px' }}>
              <div className="flag-bar-row">
                <button
                  type="submit"
                  className="btn btn-warning"
                  title="Flag this moment with a timestamp (Alt+F)"
                >
                  <Flag size={17} aria-hidden="true" />
                  <span>Flag Moment ({formatTimestamp(elapsedSec)})</span>
                </button>

                <div role="group" aria-label="Flag category" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {FLAG_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`btn btn-sm ${selectedCategory === cat.id ? 'btn-primary' : ''}`}
                      aria-pressed={selectedCategory === cat.id}
                      onClick={() => setSelectedCategory(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <span className="pill" style={{ marginLeft: 'auto' }}>
                  {flags.length} {flags.length === 1 ? 'flag' : 'flags'}
                </span>
              </div>

              <div className="flag-bar-row">
                <label htmlFor="quick-flag-note" className="sr-only">
                  Optional note for flagged moment
                </label>
                <input
                  id="quick-flag-note"
                  type="text"
                  className="flag-input"
                  value={flagNote}
                  onChange={(e) => setFlagNote(e.target.value)}
                  placeholder="Optional quick note (press Enter or click Flag Moment — audio keeps recording)"
                />
              </div>
            </form>
          )}

          <div style={{ marginTop: '16px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '8px',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <strong>Live Captions</strong>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem' }}>
                <input
                  type="checkbox"
                  checked={autoScrollCaptions}
                  onChange={onToggleAutoScroll}
                />
                Auto-scroll captions
              </label>
            </div>

            <div
              className="captions-stage"
              role="region"
              aria-label="Live meeting captions"
              aria-live="polite"
            >
              {liveSegments.length === 0 && !interimCaption ? (
                <p style={{ margin: 0, color: 'var(--text-caption-muted)' }}>
                  {isRecording
                    ? 'Listening... Spoken words will appear here in real time.'
                    : 'Press "Start Recording" to begin live captioning and audio capture.'}
                </p>
              ) : (
                <>
                  {liveSegments.map((seg) => (
                    <div key={seg.id} className="caption-line">
                      <span className="caption-time">[{formatTimestamp(seg.startSec)}]</span>
                      <span>{seg.text}</span>
                    </div>
                  ))}
                  {interimCaption && (
                    <div className="caption-line caption-interim">
                      <span className="caption-time">[{formatTimestamp(elapsedSec)}]</span>
                      <span>{interimCaption}</span>
                    </div>
                  )}
                </>
              )}
              <div ref={captionsEndRef} />
            </div>
          </div>
        </>
      )}
    </section>
  );
};
