import { DriveAuthState, MeetingNote } from '../types';
import { buildGoogleDocHtml, sanitizeFilename } from '../utils/formatters';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface DriveFileSummary {
  id: string;
  name: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export interface DriveSyncResult {
  folderId: string;
  folderUrl: string;
  driveDocId: string;
  driveDocUrl: string;
  driveAudioId?: string;
  driveAudioUrl?: string;
}

export function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: string | Blob,
  contentType: string,
  boundary = `notes_boundary_${Date.now().toString(36)}`
): { body: Blob; contentTypeHeader: string; boundary: string } {
  const metaHeader =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;

  const closing = `\r\n--${boundary}--`;
  const parts: BlobPart[] = [metaHeader, content, closing];
  return {
    body: new Blob(parts, { type: `multipart/related; boundary=${boundary}` }),
    contentTypeHeader: `multipart/related; boundary=${boundary}`,
    boundary,
  };
}

let gisLoadPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In script.')));
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Failed to load Google Identity Services script. Check network/ad-blocker.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function requestDriveAccessToken(
  clientId: string,
  prompt: '' | 'consent' | 'select_account' = 'select_account'
): Promise<{ accessToken: string; expiresIn: number }> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    throw new Error('Google OAuth Client ID is required. Open Settings to configure it.');
  }
  await loadGoogleIdentityScript();
  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google Identity Services failed to initialize.');
  }

  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: trimmed,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google sign-in failed.'));
          return;
        }
        resolve({
          accessToken: resp.access_token,
          expiresIn: Number(resp.expires_in || 3600),
        });
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'Google sign-in popup was closed.'));
      },
    });
    client.requestAccessToken({ prompt });
  });
}

export function revokeDriveToken(token: string): void {
  try {
    window.google?.accounts?.oauth2?.revoke(token);
  } catch {
    // ignore
  }
}

async function driveFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Drive API error (${res.status}): ${text.slice(0, 240)}`);
  }
  return res;
}

export async function fetchDriveUserInfo(
  token: string
): Promise<{ emailAddress?: string; displayName?: string }> {
  const res = await driveFetch(`${DRIVE_API}/about?fields=user(displayName,emailAddress)`, token);
  const data = (await res.json()) as {
    user?: { displayName?: string; emailAddress?: string };
  };
  return data.user ?? {};
}

export async function ensureNotesFolder(
  token: string,
  folderName = 'notes'
): Promise<{ id: string; webViewLink: string }> {
  const safeName = folderName.trim() || 'notes';
  const q = [
    `name = '${escapeDriveQueryValue(safeName)}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
  ].join(' and ');

  const searchUrl =
    `${DRIVE_API}/files?` +
    new URLSearchParams({
      q,
      fields: 'files(id,name,webViewLink)',
      pageSize: '10',
      spaces: 'drive',
    }).toString();

  const searchRes = await driveFetch(searchUrl, token);
  const searchData = (await searchRes.json()) as {
    files?: Array<{ id: string; name: string; webViewLink?: string }>;
  };

  if (searchData.files && searchData.files.length > 0) {
    const existing = searchData.files[0];
    return {
      id: existing.id,
      webViewLink: existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
    };
  }

  const createRes = await driveFetch(`${DRIVE_API}/files?fields=id,webViewLink`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: safeName,
      mimeType: 'application/vnd.google-apps.folder',
      description: 'Accessible meeting recordings and transcripts created by the notes app.',
    }),
  });
  const created = (await createRes.json()) as { id: string; webViewLink?: string };
  return {
    id: created.id,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

async function uploadAudioToDriveFolder(
  audioBlob: Blob,
  title: string,
  folderId: string,
  token: string,
  existingAudioId?: string
): Promise<{ id: string; webViewLink: string }> {
  const mime = audioBlob.type || 'audio/webm';
  const ext = mime.includes('mp4')
    ? 'm4a'
    : mime.includes('mpeg') || mime.includes('mp3')
      ? 'mp3'
      : mime.includes('wav')
        ? 'wav'
        : mime.includes('ogg')
          ? 'ogg'
          : 'webm';
  const fileName = `${sanitizeFilename(title)} (Audio).${ext}`;

  const metadata: Record<string, unknown> = existingAudioId
    ? { name: fileName }
    : { name: fileName, parents: [folderId] };

  const { body, contentTypeHeader } = buildMultipartBody(metadata, audioBlob, mime);
  const endpoint = existingAudioId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existingAudioId)}?uploadType=multipart&fields=id,webViewLink`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,webViewLink`;

  const res = await driveFetch(endpoint, token, {
    method: existingAudioId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': contentTypeHeader },
    body,
  });

  const data = (await res.json()) as { id: string; webViewLink?: string };
  return {
    id: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function syncMeetingToDrive(
  meeting: MeetingNote,
  audioBlob: Blob | null,
  token: string,
  folderName = 'notes'
): Promise<DriveSyncResult> {
  const folder = await ensureNotesFolder(token, folderName);

  let driveAudioId = meeting.driveAudioId;
  let driveAudioUrl = meeting.driveAudioUrl;

  if (audioBlob && !driveAudioId) {
    const uploadedAudio = await uploadAudioToDriveFolder(
      audioBlob,
      meeting.title,
      folder.id,
      token
    );
    driveAudioId = uploadedAudio.id;
    driveAudioUrl = uploadedAudio.webViewLink;
  }

  const enrichedMeeting: MeetingNote = {
    ...meeting,
    driveAudioId,
    driveAudioUrl,
  };

  const docHtml = buildGoogleDocHtml(enrichedMeeting);
  const docTitle = sanitizeFilename(meeting.title || 'Untitled Meeting Note');

  const docMetadata: Record<string, unknown> = meeting.driveDocId
    ? {
        name: docTitle,
        mimeType: 'application/vnd.google-apps.document',
      }
    : {
        name: docTitle,
        mimeType: 'application/vnd.google-apps.document',
        parents: [folder.id],
        appProperties: {
          app: 'notes-accommodation',
          meetingId: meeting.id,
        },
      };

  const { body, contentTypeHeader } = buildMultipartBody(docMetadata, docHtml, 'text/html');
  const docEndpoint = meeting.driveDocId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(
        meeting.driveDocId
      )}?uploadType=multipart&fields=id,webViewLink`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,webViewLink`;

  const docRes = await driveFetch(docEndpoint, token, {
    method: meeting.driveDocId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': contentTypeHeader },
    body,
  });

  const docData = (await docRes.json()) as { id: string; webViewLink?: string };

  return {
    folderId: folder.id,
    folderUrl: folder.webViewLink,
    driveDocId: docData.id,
    driveDocUrl: docData.webViewLink || `https://docs.google.com/document/d/${docData.id}/edit`,
    driveAudioId,
    driveAudioUrl,
  };
}

export async function listDriveNotes(
  token: string,
  folderId: string
): Promise<DriveFileSummary[]> {
  const q = [
    `'${escapeDriveQueryValue(folderId)}' in parents`,
    `mimeType = 'application/vnd.google-apps.document'`,
    `trashed = false`,
  ].join(' and ');

  const url =
    `${DRIVE_API}/files?` +
    new URLSearchParams({
      q,
      orderBy: 'modifiedTime desc',
      pageSize: '20',
      fields: 'files(id,name,webViewLink,modifiedTime)',
    }).toString();

  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files ?? [];
}

export function isDriveTokenValid(auth: DriveAuthState): boolean {
  return Boolean(auth.accessToken && auth.expiresAt && auth.expiresAt > Date.now() + 30_000);
}
