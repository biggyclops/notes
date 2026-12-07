# notes — Accessible Meeting Recorder & Google Drive Workspace

**notes** is an accommodation-first browser web app (PWA) for recording in-person and online meetings, viewing live captions, transcribing audio privately on-device with Whisper, flagging key moments with timestamps, and saving formatted **native Google Docs** and audio recordings directly into a `"notes"` folder on Google Drive.

## Features

- **In-Person, Online Meeting & File Upload Capture**
  - **In-Person (Mic):** Records from your microphone with echo cancellation and noise suppression.
  - **Online Meetings (Mic + Tab/System Audio):** Mixes your microphone with Zoom, Google Meet, or Microsoft Teams tab/system audio using the Web Audio API.
  - **Upload Audio:** Drag and drop `.mp3`, `.m4a`, `.wav`, `.ogg`, or `.webm` files for private transcription.
- **Live Captions + Private On-Device Whisper Transcription**
  - Real-time captions via the browser Web Speech API while recording.
  - Private on-device transcription via `@huggingface/transformers` Whisper (`whisper-tiny.en` or `whisper-base.en`) in a Web Worker (WebGPU with WASM fallback) — audio never leaves your device unless you opt in to Cloud AI.
- **Work Accommodation Tools**
  - **One-Click Flagged Moments (`Alt+F`):** Bookmark `Important`, `Action Item`, `Decision`, or `Question` moments with timestamps and optional notes without interrupting recording.
  - **Display & Accessibility Drawer (`Alt+A`):** 4 themes (`Calm Light`, `Soft Dark`, `High Contrast Light`, `High Contrast Dark`), `Atkinson Hyperlegible` & `Lexend` fonts, scalable text size (`14px`–`26px`), line spacing, wide letter/word spacing, and reduced motion.
  - **Timestamp-Linked Audio Playback:** Click any `[MM:SS]` flag or transcript segment to jump playback directly to 3 seconds before that moment, with `-10s / +10s` skip and `1x`–`2x` speed controls.
  - **Keyboard Shortcuts (`?`):** Full keyboard control across recording, flagging, focus mode, and Drive sync.
- **Google Drive `"notes"` Folder Integration**
  - **Direct OAuth Sync:** Connects to your personal or work Google account (minimal `drive.file` scope), creates/finds a `"notes"` folder in Google Drive, uploads audio, and creates or updates a **native Google Doc** with Executive Summary, Decisions, Action Items, Flagged Moments table, and Full Timestamped Transcript.
  - **Zero-OAuth Synced Folder Option:** If you use **Google Drive for Desktop**, click **Settings → Pick Local Drive Folder** and select `My Drive/notes` to write formatted `.html`, `.md`, and audio files directly into Drive with zero Google Cloud setup.

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in Chrome, Edge, or Brave (recommended for full `getDisplayMedia` tab audio, Web Speech API live captions, and File System Access folder picking).

## Hosting Anywhere (Work Laptops & Phones)

Because **notes** is a 100% static browser app with no backend server, you can deploy the `dist/` folder from `npm run build` for free to **GitHub Pages**, **Netlify**, or **Cloudflare Pages** (HTTPS is required for microphone access on non-localhost URLs).

## Connecting Google Drive (`"notes"` Folder)

### Option A: Direct Google Drive OAuth (Creates Native Google Docs)
1. Open [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Enable the **Google Drive API**.
3. Configure the **OAuth consent screen** (External or Internal for Workspace), add your email under Test Users, and include the `https://www.googleapis.com/auth/drive.file` scope.
4. Create **Credentials → OAuth client ID → Web application** and add your app's exact origin (e.g., `http://localhost:5173` or your deployed HTTPS URL) to **Authorized JavaScript origins**.
5. Paste the Client ID into **Settings (`Alt+S`)** inside **notes**, then click **Connect Google Drive**.

### Option B: Zero-OAuth via Google Drive for Desktop
1. Open **Settings (`Alt+S`)** → **Pick Local Drive Folder**.
2. Choose your `My Drive/notes` folder synced by Google Drive for Desktop.
3. Click **Save to Synced Folder** on any meeting note to write `.html`, `.md`, and the audio recording directly into Drive.

## Tests & Build

```bash
npm run typecheck
npm test
npm run build
```
