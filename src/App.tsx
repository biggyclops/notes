import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, Mic, Sparkles } from 'lucide-react';
import { AccessibilityDrawer } from './components/AccessibilityDrawer';
import { Header } from './components/Header';
import { MeetingDetail } from './components/MeetingDetail';
import { RecorderPanel } from './components/RecorderPanel';
import { SettingsModal } from './components/SettingsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Sidebar } from './components/Sidebar';
import { AudioRecorderController, getAudioFileDuration } from './services/audioRecorder';
import {
  ensureNotesFolder,
  fetchDriveUserInfo,
  isDriveTokenValid,
  requestDriveAccessToken,
  revokeDriveToken,
  syncMeetingToDrive,
} from './services/googleDrive';
import { LiveCaptionsController } from './services/liveCaptions';
import { pickSyncedNotesFolder, saveMeetingToLocalFolder } from './services/localFolderSync';
import {
  getAudioBlob,
  listMeetings,
  loadA11yPrefs,
  loadSettings,
  saveA11yPrefs,
  saveAudioBlob,
  saveMeeting,
  saveSettings,
  deleteMeeting as deleteStoredMeeting,
} from './services/storage';
import {
  generateAiSummary,
  generateLocalSummary,
  transcribeWithOpenAi,
} from './services/summarizer';
import { transcribeAudioOnDevice, WhisperProgress } from './services/whisperClient';
import {
  AccessibilityPrefs,
  AppSettings,
  AudioSourceMode,
  DriveAuthState,
  FlagCategory,
  MeetingNote,
  MomentFlag,
  TranscriptSegment,
} from './types';
import { createId, formatDateTitle } from './utils/formatters';

function buildSampleMeeting(): MeetingNote {
  const now = new Date().toISOString();
  return {
    id: createId('mtg'),
    title: 'Sample Accommodation Note — Weekly Team Sync',
    createdAt: now,
    updatedAt: now,
    durationSec: 185,
    audioSource: 'meeting',
    hasAudio: false,
    segments: [
      {
        id: createId('seg'),
        startSec: 4,
        endSec: 18,
        speaker: 'Manager',
        text: 'Welcome everyone. Today we will finalize the Q4 accessibility rollout and confirm owners for next week.',
        source: 'manual',
      },
      {
        id: createId('seg'),
        startSec: 22,
        endSec: 45,
        speaker: 'You',
        text: 'I will share the updated onboarding checklist by Friday so everyone has written instructions.',
        source: 'manual',
      },
      {
        id: createId('seg'),
        startSec: 52,
        endSec: 78,
        speaker: 'Manager',
        text: 'We agreed to use shared Google Docs in the notes folder for every weekly meeting summary.',
        source: 'manual',
      },
      {
        id: createId('seg'),
        startSec: 84,
        endSec: 102,
        speaker: 'Alex',
        text: 'Should we schedule a follow-up check-in next Wednesday to review feedback?',
        source: 'manual',
      },
    ],
    flags: [
      {
        id: createId('flag'),
        timestampSec: 24,
        category: 'action',
        note: 'Send updated onboarding checklist by Friday',
        quote: 'I will share the updated onboarding checklist by Friday',
        createdAt: now,
      },
      {
        id: createId('flag'),
        timestampSec: 55,
        category: 'decision',
        note: 'Save all meeting summaries as Google Docs in notes folder',
        createdAt: now,
      },
    ],
    summary: {
      overview: [
        'Reviewed Q4 accessibility rollout plan and documentation workflow.',
        'Aligned on keeping timestamped transcripts and written action items for every sync.',
      ],
      decisions: ['[00:55] Save all meeting summaries as Google Docs in notes folder'],
      actionItems: [
        {
          id: createId('act'),
          text: '[00:24] Send updated onboarding checklist by Friday',
          owner: 'You',
          dueDate: 'Friday',
          completed: false,
        },
      ],
      openQuestions: ['[01:24] Should we schedule a follow-up check-in next Wednesday?'],
      generatedBy: 'local',
      generatedAt: now,
    },
    manualNotes:
      'Sample note to explore how Summary, Flagged Moments, Transcript editing, and Google Drive sync work.',
    tags: ['sample', 'team-sync'],
    syncStatus: 'local',
  };
}

export function App() {
  const [meetings, setMeetings] = useState<MeetingNote[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedAudioBlob, setSelectedAudioBlob] = useState<Blob | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'recorder' | 'detail'>('recorder');

  const [a11yPrefs, setA11yPrefs] = useState<AccessibilityPrefs>(() => loadA11yPrefs());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [driveAuth, setDriveAuth] = useState<DriveAuthState>({
    accessToken: null,
    expiresAt: null,
    userEmail: null,
    userName: null,
    folderId: null,
    folderUrl: null,
  });
  const [syncedDirHandle, setSyncedDirHandle] = useState<FileSystemDirectoryHandle | null>(null);

  // Recorder state
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>('mic');
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [captionStatus, setCaptionStatus] = useState('Ready');
  const [captionWarning, setCaptionWarning] = useState<string | null>(null);
  const [recorderWarning, setRecorderWarning] = useState<string | null>(null);
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>([]);
  const [interimCaption, setInterimCaption] = useState('');
  const [liveFlags, setLiveFlags] = useState<MomentFlag[]>([]);
  const [liveTitle, setLiveTitle] = useState(() => formatDateTitle(new Date().toISOString()));
  const [focusMode, setFocusMode] = useState(false);

  // Async processing state
  const [whisperProgress, setWhisperProgress] = useState<WhisperProgress | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<{ kind: 'info' | 'success' | 'warning' | 'danger'; text: string } | null>(null);

  // Modals / Drawers
  const [a11yOpen, setA11yOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const recorderRef = useRef<AudioRecorderController | null>(null);
  const captionsRef = useRef<LiveCaptionsController | null>(null);
  const activeRecordingIdRef = useRef<string | null>(null);
  const liveSegmentsRef = useRef<TranscriptSegment[]>([]);
  const liveFlagsRef = useRef<MomentFlag[]>([]);
  const liveTitleRef = useRef<string>(liveTitle);

  liveSegmentsRef.current = liveSegments;
  liveFlagsRef.current = liveFlags;
  liveTitleRef.current = liveTitle;

  const showToast = useCallback(
    (kind: 'info' | 'success' | 'warning' | 'danger', text: string) => {
      setToast({ kind, text });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Apply Accessibility CSS variables & theme attributes to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', a11yPrefs.theme);
    root.setAttribute('data-reduced-motion', String(a11yPrefs.reducedMotion));

    const fontMap = {
      atkinson: 'var(--font-atkinson)',
      lexend: 'var(--font-lexend)',
      system: 'var(--font-system)',
    };
    const lhMap = {
      normal: '1.4',
      relaxed: '1.65',
      spacious: '1.95',
    };
    root.style.setProperty('--app-font-family', fontMap[a11yPrefs.fontFamily]);
    root.style.setProperty('--app-font-size', `${a11yPrefs.fontSizePx}px`);
    root.style.setProperty('--app-line-height', lhMap[a11yPrefs.lineHeight]);
    root.style.setProperty('--app-letter-spacing', a11yPrefs.wideSpacing ? '0.04em' : 'normal');
    root.style.setProperty('--app-word-spacing', a11yPrefs.wideSpacing ? '0.1em' : 'normal');

    saveA11yPrefs(a11yPrefs);
  }, [a11yPrefs]);

  // Load saved meetings from IndexedDB
  useEffect(() => {
    listMeetings()
      .then((items) => {
        setMeetings(items);
        if (items.length > 0) {
          setSelectedId(items[0].id);
        }
      })
      .catch(() => {
        // Ignore if IndexedDB blocked
      });
  }, []);

  // Load audio blob when selecting a meeting
  useEffect(() => {
    if (!selectedId) {
      setSelectedAudioBlob(null);
      return;
    }
    let cancelled = false;
    getAudioBlob(selectedId)
      .then((blob) => {
        if (!cancelled) setSelectedAudioBlob(blob);
      })
      .catch(() => {
        if (!cancelled) setSelectedAudioBlob(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  // Warn before closing tab during active recording
  useEffect(() => {
    if (!isRecording) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isRecording]);

  // Recording elapsed timer tick
  useEffect(() => {
    if (!isRecording || isPaused) return;
    const id = window.setInterval(() => {
      if (recorderRef.current) {
        setElapsedSec(recorderRef.current.getElapsedSec());
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [isRecording, isPaused]);

  const selectedMeeting = useMemo(
    () => meetings.find((m) => m.id === selectedId) ?? null,
    [meetings, selectedId]
  );

  const filteredMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.manualNotes.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q)) ||
        m.flags.some((f) => f.note.toLowerCase().includes(q)) ||
        m.segments.some((s) => s.text.toLowerCase().includes(q))
    );
  }, [meetings, searchQuery]);

  const upsertMeeting = useCallback(async (next: MeetingNote) => {
    setMeetings((prev) => {
      const idx = prev.findIndex((m) => m.id === next.id);
      if (idx === -1) return [next, ...prev];
      const copy = [...prev];
      copy[idx] = next;
      return copy;
    });
    await saveMeeting(next);
  }, []);

  const connectDrive = useCallback(async (): Promise<string | null> => {
    if (isDriveTokenValid(driveAuth)) {
      return driveAuth.accessToken;
    }
    if (!settings.googleClientId.trim()) {
      setSettingsOpen(true);
      showToast(
        'info',
        'Add your Google OAuth Client ID in Settings (takes 2 mins) — or pick your Google Drive Desktop folder there with zero setup.'
      );
      return null;
    }

    try {
      const { accessToken, expiresIn } = await requestDriveAccessToken(settings.googleClientId);
      const user = await fetchDriveUserInfo(accessToken);
      const folder = await ensureNotesFolder(accessToken, settings.driveFolderName || 'notes');
      setDriveAuth({
        accessToken,
        expiresAt: Date.now() + expiresIn * 1000,
        userEmail: user.emailAddress ?? null,
        userName: user.displayName ?? null,
        folderId: folder.id,
        folderUrl: folder.webViewLink,
      });
      showToast(
        'success',
        `Connected to Google Drive (${user.emailAddress ?? 'account'}) — "${
          settings.driveFolderName || 'notes'
        }" folder ready.`
      );
      return accessToken;
    } catch (err) {
      showToast(
        'danger',
        err instanceof Error ? err.message : 'Could not connect to Google Drive.'
      );
      return null;
    }
  }, [driveAuth, settings.driveFolderName, settings.googleClientId, showToast]);

  const disconnectDrive = () => {
    if (driveAuth.accessToken) {
      revokeDriveToken(driveAuth.accessToken);
    }
    setDriveAuth({
      accessToken: null,
      expiresAt: null,
      userEmail: null,
      userName: null,
      folderId: null,
      folderUrl: null,
    });
    showToast('info', 'Disconnected Google Drive session.');
  };

  const handleSyncToDrive = useCallback(
    async (meetingToSync: MeetingNote, audioOverride?: Blob | null) => {
      const token = await connectDrive();
      if (!token) return;

      setIsSyncing(true);
      await upsertMeeting({ ...meetingToSync, syncStatus: 'syncing', syncError: undefined });

      try {
        const blob =
          audioOverride !== undefined
            ? audioOverride
            : meetingToSync.hasAudio
              ? await getAudioBlob(meetingToSync.id)
              : null;

        const res = await syncMeetingToDrive(
          meetingToSync,
          blob,
          token,
          settings.driveFolderName || 'notes'
        );

        const updated: MeetingNote = {
          ...meetingToSync,
          driveDocId: res.driveDocId,
          driveDocUrl: res.driveDocUrl,
          driveAudioId: res.driveAudioId,
          driveAudioUrl: res.driveAudioUrl,
          driveSyncedAt: new Date().toISOString(),
          syncStatus: 'synced',
          syncError: undefined,
        };
        await upsertMeeting(updated);
        setDriveAuth((prev) => ({ ...prev, folderId: res.folderId, folderUrl: res.folderUrl }));
        showToast(
          'success',
          `Saved "${updated.title}" as a Google Doc in "${settings.driveFolderName || 'notes'}".`
        );
      } catch (err) {
        await upsertMeeting({
          ...meetingToSync,
          syncStatus: 'error',
          syncError: err instanceof Error ? err.message : 'Google Drive sync failed.',
        });
        showToast(
          'danger',
          err instanceof Error ? err.message : 'Google Drive sync failed.'
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [connectDrive, settings.driveFolderName, showToast, upsertMeeting]
  );

  const handleWhisperTranscribe = useCallback(
    async (targetMeeting: MeetingNote, audio: Blob) => {
      setIsTranscribing(true);
      try {
        const segments = await transcribeAudioOnDevice(audio, settings.whisperModel, (p) =>
          setWhisperProgress(p)
        );
        if (segments.length === 0) {
          showToast('warning', 'Whisper finished but detected no spoken speech in the audio.');
          return;
        }
        const next: MeetingNote = {
          ...targetMeeting,
          segments,
          updatedAt: new Date().toISOString(),
        };
        next.summary = generateLocalSummary(next);
        await upsertMeeting(next);
        showToast('success', `On-device Whisper transcribed ${segments.length} segments.`);
      } catch (err) {
        showToast(
          'danger',
          err instanceof Error ? err.message : 'On-device Whisper transcription failed.'
        );
      } finally {
        setIsTranscribing(false);
      }
    },
    [settings.whisperModel, showToast, upsertMeeting]
  );

  const startRecording = useCallback(async () => {
    if (isRecording) return;
    if (sourceMode === 'upload') {
      setSourceMode('mic');
    }
    const mode: Exclude<AudioSourceMode, 'upload'> =
      sourceMode === 'meeting' ? 'meeting' : 'mic';

    const meetingId = createId('mtg');
    const createdAt = new Date().toISOString();
    const initialTitle = liveTitleRef.current.trim() || formatDateTitle(createdAt);

    activeRecordingIdRef.current = meetingId;
    setLiveSegments([]);
    setLiveFlags([]);
    setInterimCaption('');
    setRecorderWarning(null);
    setCaptionWarning(null);
    setElapsedSec(0);
    setLiveTitle(initialTitle);
    setViewMode('recorder');

    const recorder = new AudioRecorderController();
    const captions = new LiveCaptionsController();
    recorderRef.current = recorder;
    captionsRef.current = captions;

    try {
      await recorder.start(mode, {
        onLevel: (level) => setAudioLevel(level),
        onWarning: (msg) => setRecorderWarning(msg),
        onChunk: async (partialBlob, sec) => {
          try {
            await saveAudioBlob(meetingId, partialBlob);
            const draft: MeetingNote = {
              id: meetingId,
              title: liveTitleRef.current.trim() || initialTitle,
              createdAt,
              updatedAt: new Date().toISOString(),
              durationSec: Math.round(sec),
              audioSource: mode,
              hasAudio: true,
              audioMimeType: partialBlob.type,
              segments: liveSegmentsRef.current,
              flags: liveFlagsRef.current,
              manualNotes: '',
              tags: [],
              syncStatus: 'local',
            };
            await saveMeeting(draft);
          } catch {
            // ignore periodic backup failure
          }
        },
      });

      setIsRecording(true);
      setIsPaused(false);

      captions.start(settings.captionLanguage, () => recorder.getElapsedSec(), {
        onSegment: (seg) => setLiveSegments((prev) => [...prev, seg]),
        onInterim: (text) => setInterimCaption(text),
        onStatus: (status, msg) => {
          setCaptionStatus(
            status === 'active'
              ? 'Live'
              : status === 'paused'
                ? 'Paused'
                : status === 'unsupported'
                  ? 'Unavailable'
                  : status === 'error'
                    ? 'Off'
                    : 'Ready'
          );
          if (msg) setCaptionWarning(msg);
        },
      });
    } catch (err) {
      recorder.cleanup();
      captions.stop();
      setIsRecording(false);
      showToast(
        'danger',
        err instanceof Error ? err.message : 'Unable to start recording.'
      );
    }
  }, [isRecording, settings.captionLanguage, showToast, sourceMode]);

  const pauseRecording = useCallback(() => {
    if (!isRecording || isPaused) return;
    recorderRef.current?.pause();
    captionsRef.current?.pause();
    setIsPaused(true);
  }, [isPaused, isRecording]);

  const resumeRecording = useCallback(() => {
    if (!isRecording || !isPaused) return;
    recorderRef.current?.resume();
    captionsRef.current?.resume();
    setIsPaused(false);
  }, [isPaused, isRecording]);

  const stopRecording = useCallback(async () => {
    if (!isRecording || !recorderRef.current) return;
    captionsRef.current?.stop();
    const result = await recorderRef.current.stop();
    setIsRecording(false);
    setIsPaused(false);
    setAudioLevel(0);

    const meetingId = activeRecordingIdRef.current ?? createId('mtg');
    const now = new Date().toISOString();
    const title = liveTitleRef.current.trim() || formatDateTitle(now);

    if (result.blob.size > 0) {
      await saveAudioBlob(meetingId, result.blob);
    }

    const finished: MeetingNote = {
      id: meetingId,
      title,
      createdAt: now,
      updatedAt: now,
      durationSec: result.durationSec,
      audioSource: sourceMode === 'meeting' ? 'meeting' : 'mic',
      hasAudio: result.blob.size > 0,
      audioMimeType: result.mimeType,
      segments: liveSegmentsRef.current,
      flags: liveFlagsRef.current,
      manualNotes: '',
      tags: [],
      syncStatus: 'local',
    };
    finished.summary = generateLocalSummary(finished);

    await upsertMeeting(finished);
    setSelectedId(finished.id);
    setSelectedAudioBlob(result.blob);
    setViewMode('detail');
    setFocusMode(false);
    setLiveTitle(formatDateTitle(new Date().toISOString()));

    if (settings.autoWhisperOnStop && result.blob.size > 0) {
      await handleWhisperTranscribe(finished, result.blob);
    } else if (settings.autoSyncToDrive && isDriveTokenValid(driveAuth)) {
      await handleSyncToDrive(finished, result.blob);
    } else {
      showToast('success', 'Recording saved locally. Ready to transcribe or sync to Google Drive.');
    }
  }, [
    driveAuth,
    handleSyncToDrive,
    handleWhisperTranscribe,
    isRecording,
    settings.autoSyncToDrive,
    settings.autoWhisperOnStop,
    showToast,
    sourceMode,
    upsertMeeting,
  ]);

  const flagMoment = useCallback(
    (category: FlagCategory, note: string) => {
      const sec = Math.round(recorderRef.current?.getElapsedSec() ?? elapsedSec);
      const recentQuote = liveSegmentsRef.current.slice(-2).map((s) => s.text).join(' ').trim();
      const flag: MomentFlag = {
        id: createId('flag'),
        timestampSec: sec,
        category,
        note: note || `${category.toUpperCase()} moment`,
        quote: recentQuote || undefined,
        createdAt: new Date().toISOString(),
      };
      setLiveFlags((prev) => [...prev, flag]);
      showToast('info', `Flagged ${category} at ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    },
    [elapsedSec, showToast]
  );

  const handleUploadAudioFile = async (file: File) => {
    const id = createId('mtg');
    const now = new Date().toISOString();
    const durationSec = await getAudioFileDuration(file);
    await saveAudioBlob(id, file);

    const note: MeetingNote = {
      id,
      title: file.name.replace(/\.[^.]+$/, '') || formatDateTitle(now),
      createdAt: now,
      updatedAt: now,
      durationSec,
      audioSource: 'upload',
      hasAudio: true,
      audioMimeType: file.type || 'audio/mpeg',
      segments: [],
      flags: [],
      manualNotes: '',
      tags: ['uploaded'],
      syncStatus: 'local',
    };

    await upsertMeeting(note);
    setSelectedId(id);
    setSelectedAudioBlob(file);
    setViewMode('detail');
    showToast('success', `Uploaded "${file.name}". Starting on-device Whisper transcription...`);
    await handleWhisperTranscribe(note, file);
  };

  const handleDeleteMeeting = async (id: string) => {
    await deleteStoredMeeting(id);
    setMeetings((prev) => {
      const next = prev.filter((m) => m.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id ?? null);
        if (next.length === 0) setViewMode('recorder');
      }
      return next;
    });
    showToast('info', 'Meeting note deleted from local storage.');
  };

  const handlePickSyncedFolder = async () => {
    try {
      const dir = await pickSyncedNotesFolder();
      setSyncedDirHandle(dir);
      showToast('success', `Selected synced folder "${dir.name}".`);
    } catch (err) {
      showToast(
        'warning',
        err instanceof Error ? err.message : 'Folder selection cancelled.'
      );
    }
  };

  const handleSaveToSyncedFolder = async () => {
    if (!selectedMeeting) return;
    try {
      const dir = syncedDirHandle ?? (await pickSyncedNotesFolder());
      setSyncedDirHandle(dir);
      const files = await saveMeetingToLocalFolder(dir, selectedMeeting, selectedAudioBlob);
      showToast('success', `Saved ${files.join(', ')} into "${dir.name}".`);
    } catch (err) {
      showToast(
        'danger',
        err instanceof Error ? err.message : 'Could not save to synced folder.'
      );
    }
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === '?' && !isTyping) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (!e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'r') {
        e.preventDefault();
        if (isRecording) stopRecording();
        else startRecording();
      } else if (key === 'p') {
        e.preventDefault();
        if (isPaused) resumeRecording();
        else pauseRecording();
      } else if (key === 'f' && isRecording) {
        e.preventDefault();
        flagMoment('important', 'Keyboard flagged moment');
      } else if (key === 'l') {
        e.preventDefault();
        setFocusMode((v) => !v);
      } else if (key === 'a') {
        e.preventDefault();
        setA11yOpen((v) => !v);
      } else if (key === 's') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      } else if (key === 'd' && selectedMeeting && viewMode === 'detail') {
        e.preventDefault();
        handleSyncToDrive(selectedMeeting);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    flagMoment,
    handleSyncToDrive,
    isPaused,
    isRecording,
    pauseRecording,
    resumeRecording,
    selectedMeeting,
    startRecording,
    stopRecording,
    viewMode,
  ]);

  const handleLoadSample = async () => {
    const sample = buildSampleMeeting();
    await upsertMeeting(sample);
    setSelectedId(sample.id);
    setSelectedAudioBlob(null);
    setViewMode('detail');
    showToast('success', 'Loaded a sample meeting note so you can explore every feature.');
  };

  return (
    <div className="app-shell">
      <a href="#main-workspace" className="skip-link">
        Skip to main workspace
      </a>

      <Header
        driveAuth={driveAuth}
        folderName={settings.driveFolderName || 'notes'}
        isRecording={isRecording}
        onConnectDrive={connectDrive}
        onDisconnectDrive={disconnectDrive}
        onOpenA11y={() => setA11yOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <div className={`app-body ${focusMode ? 'focus-mode' : ''}`}>
        {!focusMode && (
          <Sidebar
            meetings={filteredMeetings}
            selectedId={viewMode === 'detail' ? selectedId : null}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSelectMeeting={(id) => {
              if (isRecording) {
                showToast('warning', 'Stop the current recording before switching notes.');
                return;
              }
              setSelectedId(id);
              setViewMode('detail');
            }}
            onNewRecording={() => {
              setViewMode('recorder');
              setSourceMode('mic');
            }}
            onUploadAudio={() => {
              if (isRecording) {
                showToast('warning', 'Stop the current recording before uploading audio.');
                return;
              }
              setViewMode('recorder');
              setSourceMode('upload');
            }}
            onDeleteMeeting={handleDeleteMeeting}
          />
        )}

        <main id="main-workspace" className="main-content">
          {toast && (
            <div className={`banner banner-${toast.kind} toast-floating`} role="status" aria-live="polite">
              <span>{toast.text}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
              >
                Dismiss
              </button>
            </div>
          )}

          {viewMode === 'recorder' || isRecording ? (
            <>
              <RecorderPanel
                sourceMode={sourceMode}
                onSourceModeChange={setSourceMode}
                isRecording={isRecording}
                isPaused={isPaused}
                elapsedSec={elapsedSec}
                audioLevel={audioLevel}
                captionStatus={captionStatus}
                captionWarning={captionWarning}
                recorderWarning={recorderWarning}
                liveSegments={liveSegments}
                interimCaption={interimCaption}
                flags={liveFlags}
                autoScrollCaptions={a11yPrefs.autoScrollCaptions}
                focusMode={focusMode}
                meetingTitle={liveTitle}
                onMeetingTitleChange={setLiveTitle}
                onToggleAutoScroll={() =>
                  setA11yPrefs((p) => ({ ...p, autoScrollCaptions: !p.autoScrollCaptions }))
                }
                onToggleFocusMode={() => setFocusMode((f) => !f)}
                onStartRecording={startRecording}
                onPauseRecording={pauseRecording}
                onResumeRecording={resumeRecording}
                onStopRecording={stopRecording}
                onFlagMoment={flagMoment}
                onUploadFile={handleUploadAudioFile}
              />

              {meetings.length === 0 && !isRecording && (
                <section className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
                  <div>
                    <h2 style={{ margin: '0 0 4px 0', fontSize: '1.1rem' }}>
                      New to notes? Explore a sample meeting or start recording right away
                    </h2>
                    <p className="field-help">
                      Record in-person mics, Zoom/Meet/Teams tab audio, or upload files — then
                      save formatted Google Docs straight to your Google Drive &ldquo;notes&rdquo; folder.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <button type="button" className="btn" onClick={handleLoadSample}>
                      <Sparkles size={16} aria-hidden="true" />
                      <span>Load Sample Meeting</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setSettingsOpen(true)}
                    >
                      <FileUp size={16} aria-hidden="true" />
                      <span>Connect Google Drive</span>
                    </button>
                  </div>
                </section>
              )}
            </>
          ) : selectedMeeting ? (
            <MeetingDetail
              meeting={selectedMeeting}
              audioBlob={selectedAudioBlob}
              settings={settings}
              driveConnected={Boolean(driveAuth.accessToken)}
              hasSyncedFolder={Boolean(syncedDirHandle) || typeof window.showDirectoryPicker === 'function'}
              whisperProgress={whisperProgress}
              isTranscribing={isTranscribing}
              isSummarizing={isSummarizing}
              isSyncing={isSyncing}
              onUpdateMeeting={upsertMeeting}
              onRunWhisper={() => {
                if (selectedAudioBlob) handleWhisperTranscribe(selectedMeeting, selectedAudioBlob);
              }}
              onRunCloudWhisper={async () => {
                if (!selectedAudioBlob) return;
                setIsTranscribing(true);
                try {
                  const segments = await transcribeWithOpenAi(
                    selectedAudioBlob,
                    settings.openaiApiKey
                  );
                  const next = {
                    ...selectedMeeting,
                    segments,
                    updatedAt: new Date().toISOString(),
                  };
                  next.summary = generateLocalSummary(next);
                  await upsertMeeting(next);
                  showToast('success', `OpenAI Whisper transcribed ${segments.length} segments.`);
                } catch (err) {
                  showToast(
                    'danger',
                    err instanceof Error ? err.message : 'OpenAI transcription failed.'
                  );
                } finally {
                  setIsTranscribing(false);
                }
              }}
              onGenerateLocalSummary={async () => {
                const summary = generateLocalSummary(selectedMeeting);
                await upsertMeeting({
                  ...selectedMeeting,
                  summary,
                  updatedAt: new Date().toISOString(),
                });
                showToast('success', 'Structured meeting notes generated on-device.');
              }}
              onGenerateAiSummary={async () => {
                setIsSummarizing(true);
                try {
                  const summary = await generateAiSummary(selectedMeeting, settings);
                  await upsertMeeting({
                    ...selectedMeeting,
                    summary,
                    updatedAt: new Date().toISOString(),
                  });
                  showToast('success', 'AI summary generated.');
                } catch (err) {
                  showToast(
                    'danger',
                    err instanceof Error ? err.message : 'AI summary failed.'
                  );
                } finally {
                  setIsSummarizing(false);
                }
              }}
              onSyncToDrive={() => handleSyncToDrive(selectedMeeting)}
              onSaveToSyncedFolder={handleSaveToSyncedFolder}
            />
          ) : (
            <div className="card">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setViewMode('recorder')}
              >
                <Mic size={18} aria-hidden="true" />
                <span>Start a New Recording</span>
              </button>
            </div>
          )}
        </main>
      </div>

      <AccessibilityDrawer
        open={a11yOpen}
        prefs={a11yPrefs}
        onChange={setA11yPrefs}
        onClose={() => setA11yOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        syncedFolderName={syncedDirHandle?.name ?? null}
        onPickSyncedFolder={handlePickSyncedFolder}
        onSave={(next) => {
          setSettings(next);
          saveSettings(next);
          showToast('success', 'Settings saved.');
        }}
        onClose={() => setSettingsOpen(false)}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}

export default App;
