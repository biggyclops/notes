export type AudioSourceMode = 'mic' | 'meeting' | 'upload';

export type FlagCategory = 'important' | 'action' | 'decision' | 'question';

export type TranscriptSource = 'live' | 'whisper' | 'cloud' | 'manual';

export interface TranscriptSegment {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  speaker?: string;
  source: TranscriptSource;
}

export interface MomentFlag {
  id: string;
  timestampSec: number;
  category: FlagCategory;
  note: string;
  quote?: string;
  createdAt: string;
}

export interface ActionItem {
  id: string;
  text: string;
  owner?: string;
  dueDate?: string;
  completed: boolean;
}

export interface MeetingSummary {
  overview: string[];
  decisions: string[];
  actionItems: ActionItem[];
  openQuestions: string[];
  generatedBy: 'local' | 'gemini' | 'openai';
  generatedAt: string;
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export interface MeetingNote {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  durationSec: number;
  audioSource: AudioSourceMode;
  hasAudio: boolean;
  audioMimeType?: string;
  segments: TranscriptSegment[];
  flags: MomentFlag[];
  summary?: MeetingSummary;
  manualNotes: string;
  tags: string[];
  driveDocId?: string;
  driveDocUrl?: string;
  driveAudioId?: string;
  driveAudioUrl?: string;
  driveSyncedAt?: string;
  syncStatus: SyncStatus;
  syncError?: string;
}

export type ThemeId = 'calm-light' | 'soft-dark' | 'hc-light' | 'hc-dark';
export type FontChoice = 'atkinson' | 'lexend' | 'system';
export type LineHeightChoice = 'normal' | 'relaxed' | 'spacious';

export interface AccessibilityPrefs {
  theme: ThemeId;
  fontFamily: FontChoice;
  fontSizePx: number;
  lineHeight: LineHeightChoice;
  wideSpacing: boolean;
  reducedMotion: boolean;
  autoScrollCaptions: boolean;
}

export type WhisperModelId =
  | 'onnx-community/whisper-tiny.en'
  | 'onnx-community/whisper-base.en';

export type AiProvider = 'none' | 'gemini' | 'openai';

export interface AppSettings {
  googleClientId: string;
  driveFolderName: string;
  autoSyncToDrive: boolean;
  whisperModel: WhisperModelId;
  autoWhisperOnStop: boolean;
  aiProvider: AiProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  captionLanguage: string;
}

export interface DriveAuthState {
  accessToken: string | null;
  expiresAt: number | null;
  userEmail: string | null;
  userName: string | null;
  folderId: string | null;
  folderUrl: string | null;
}

export const DEFAULT_A11Y_PREFS: AccessibilityPrefs = {
  theme: 'calm-light',
  fontFamily: 'atkinson',
  fontSizePx: 18,
  lineHeight: 'relaxed',
  wideSpacing: false,
  reducedMotion: false,
  autoScrollCaptions: true,
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  googleClientId: '',
  driveFolderName: 'notes',
  autoSyncToDrive: false,
  whisperModel: 'onnx-community/whisper-tiny.en',
  autoWhisperOnStop: false,
  aiProvider: 'none',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiApiKey: '',
  captionLanguage: 'en-US',
};
