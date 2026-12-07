import { MeetingNote } from '../types';
import {
  buildGoogleDocHtml,
  buildMarkdownExport,
  buildPlainTextExport,
  buildSrtExport,
  sanitizeFilename,
} from '../utils/formatters';

export function isFolderPickerSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export async function pickSyncedNotesFolder(): Promise<FileSystemDirectoryHandle> {
  if (!window.showDirectoryPicker) {
    throw new Error(
      'Direct folder saving requires a Chromium-based browser (Chrome, Edge, Brave, Arc). Use Download or Google Drive OAuth instead.'
    );
  }
  return window.showDirectoryPicker({
    id: 'notes-drive-folder',
    mode: 'readwrite',
    startIn: 'documents',
  });
}

async function writeFileToDirectory(
  dir: FileSystemDirectoryHandle,
  fileName: string,
  data: Blob | string
): Promise<void> {
  const handle = await dir.getFileHandle(fileName, { create: true });
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
}

/**
 * Saves formatted HTML (opens cleanly in Google Docs), Markdown, and audio recording
 * directly into a user-selected folder (such as Google Drive for Desktop -> My Drive/notes).
 */
export async function saveMeetingToLocalFolder(
  dir: FileSystemDirectoryHandle,
  meeting: MeetingNote,
  audioBlob: Blob | null
): Promise<string[]> {
  const base = sanitizeFilename(meeting.title || 'meeting-note');
  const savedFiles: string[] = [];

  const html = buildGoogleDocHtml(meeting);
  const md = buildMarkdownExport(meeting);

  await writeFileToDirectory(dir, `${base}.html`, html);
  savedFiles.push(`${base}.html`);

  await writeFileToDirectory(dir, `${base}.md`, md);
  savedFiles.push(`${base}.md`);

  if (audioBlob) {
    const ext = audioBlob.type.includes('mp4')
      ? 'm4a'
      : audioBlob.type.includes('ogg')
        ? 'ogg'
        : audioBlob.type.includes('wav')
          ? 'wav'
          : 'webm';
    await writeFileToDirectory(dir, `${base}.${ext}`, audioBlob);
    savedFiles.push(`${base}.${ext}`);
  }

  return savedFiles;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportMeetingFile(
  meeting: MeetingNote,
  format: 'html' | 'md' | 'txt' | 'srt'
): void {
  const base = sanitizeFilename(meeting.title || 'meeting-note');
  switch (format) {
    case 'html': {
      const html = buildGoogleDocHtml(meeting);
      downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${base}.html`);
      break;
    }
    case 'md': {
      const md = buildMarkdownExport(meeting);
      downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${base}.md`);
      break;
    }
    case 'txt': {
      const txt = buildPlainTextExport(meeting);
      downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${base}.txt`);
      break;
    }
    case 'srt': {
      const srt = buildSrtExport(meeting);
      downloadBlob(new Blob([srt], { type: 'application/x-subrip;charset=utf-8' }), `${base}.srt`);
      break;
    }
  }
}

export async function copyFormattedNoteForDocs(meeting: MeetingNote): Promise<void> {
  const html = buildGoogleDocHtml(meeting);
  const plain = buildPlainTextExport(meeting);

  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' }),
      }),
    ]);
    return;
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(plain);
    return;
  }

  throw new Error('Clipboard access is unavailable in this browser.');
}
