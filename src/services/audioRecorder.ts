import { AudioSourceMode } from '../types';

export interface RecordingResult {
  blob: Blob;
  mimeType: string;
  durationSec: number;
}

export interface RecorderCallbacks {
  onLevel?: (level: number) => void;
  onChunk?: (partialBlob: Blob, elapsedSec: number) => void;
  onWarning?: (message: string) => void;
  onEndedExternally?: () => void;
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

export function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  for (const mime of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export class AudioRecorderController {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private streams: MediaStream[] = [];
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelRafId: number | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private mimeType = 'audio/webm';
  private startedAtMs = 0;
  private accumulatedMs = 0;
  private paused = false;
  private stopping = false;
  private callbacks: RecorderCallbacks = {};

  getElapsedSec(): number {
    if (this.paused) {
      return this.accumulatedMs / 1000;
    }
    if (this.startedAtMs === 0) return 0;
    return (this.accumulatedMs + (Date.now() - this.startedAtMs)) / 1000;
  }

  async start(mode: Exclude<AudioSourceMode, 'upload'>, callbacks: RecorderCallbacks): Promise<void> {
    this.cleanup();
    this.callbacks = callbacks;
    this.chunks = [];
    this.accumulatedMs = 0;
    this.paused = false;
    this.stopping = false;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone recording is not supported in this browser.');
    }

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };

    let micStream: MediaStream | null = null;
    let displayStream: MediaStream | null = null;

    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      this.streams.push(micStream);
    } catch (err) {
      this.cleanup();
      throw new Error(
        `Microphone access was denied or unavailable (${err instanceof Error ? err.message : 'unknown error'}).`
      );
    }

    let finalStream: MediaStream = micStream;

    if (mode === 'meeting') {
      if (!navigator.mediaDevices.getDisplayMedia) {
        this.callbacks.onWarning?.(
          'Tab/system audio sharing is unavailable in this browser; recording microphone only.'
        );
      } else {
        try {
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            } as MediaTrackConstraints,
          });
          this.streams.push(displayStream);

          // Immediately discard video tracks so we only capture meeting audio
          for (const videoTrack of displayStream.getVideoTracks()) {
            videoTrack.stop();
            displayStream.removeTrack(videoTrack);
          }

          const displayAudioTracks = displayStream.getAudioTracks();
          if (displayAudioTracks.length === 0) {
            this.callbacks.onWarning?.(
              'No tab/system audio track was shared. Make sure "Also share tab/system audio" is checked, or continue with microphone only.'
            );
          } else {
            // Mix mic + meeting audio via Web Audio API
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            this.audioCtx = new AudioCtx();
            const dest = this.audioCtx.createMediaStreamDestination();

            const micSource = this.audioCtx.createMediaStreamSource(micStream);
            const micGain = this.audioCtx.createGain();
            micGain.gain.value = 1.0;
            micSource.connect(micGain).connect(dest);

            const meetingSource = this.audioCtx.createMediaStreamSource(displayStream);
            const meetingGain = this.audioCtx.createGain();
            meetingGain.gain.value = 1.0;
            meetingSource.connect(meetingGain).connect(dest);

            finalStream = dest.stream;

            // Watch if user clicks "Stop sharing" in browser bar
            displayAudioTracks[0].addEventListener('ended', () => {
              if (!this.stopping) {
                this.callbacks.onWarning?.(
                  'Meeting audio sharing stopped. Recording continues with microphone.'
                );
              }
            });
          }
        } catch (err) {
          this.cleanup();
          throw new Error(
            `Online meeting capture cancelled or unavailable (${
              err instanceof Error ? err.message : 'permission cancelled'
            }).`
          );
        }
      }
    }

    // Set up audio level meter analyser
    try {
      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      const sourceForMeter = this.audioCtx.createMediaStreamSource(finalStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      sourceForMeter.connect(this.analyser);
      this.startLevelMeter();
    } catch {
      // Non-fatal if analyser fails
    }

    const preferredMime = pickSupportedMimeType();
    const options: MediaRecorderOptions = preferredMime ? { mimeType: preferredMime } : {};
    this.mediaRecorder = new MediaRecorder(finalStream, options);
    this.mimeType = this.mediaRecorder.mimeType || preferredMime || 'audio/webm';

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
        if (this.callbacks.onChunk && this.chunks.length > 0) {
          const snapshot = new Blob(this.chunks, { type: this.mimeType });
          this.callbacks.onChunk(snapshot, this.getElapsedSec());
        }
      }
    };

    this.mediaRecorder.onerror = () => {
      this.callbacks.onEndedExternally?.();
    };

    this.startedAtMs = Date.now();
    this.mediaRecorder.start(5000);
    await this.acquireWakeLock();
  }

  pause(): void {
    if (!this.mediaRecorder || this.mediaRecorder.state !== 'recording') return;
    this.accumulatedMs += Date.now() - this.startedAtMs;
    this.paused = true;
    this.mediaRecorder.pause();
  }

  resume(): void {
    if (!this.mediaRecorder || this.mediaRecorder.state !== 'paused') return;
    this.startedAtMs = Date.now();
    this.paused = false;
    this.mediaRecorder.resume();
  }

  stop(): Promise<RecordingResult> {
    this.stopping = true;
    const durationSec = Math.max(1, Math.round(this.getElapsedSec()));

    return new Promise((resolve) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
        const blob = new Blob(this.chunks, { type: this.mimeType });
        this.cleanup();
        resolve({ blob, mimeType: this.mimeType, durationSec });
        return;
      }

      const recorder = this.mediaRecorder;
      recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: this.mimeType });
        this.cleanup();
        resolve({ blob, mimeType: this.mimeType, durationSec });
      };
      try {
        recorder.stop();
      } catch {
        const blob = new Blob(this.chunks, { type: this.mimeType });
        this.cleanup();
        resolve({ blob, mimeType: this.mimeType, durationSec });
      }
    });
  }

  private startLevelMeter(): void {
    if (!this.analyser) return;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getByteTimeDomainData(data);
      let sumSquares = 0;
      for (let i = 0; i < data.length; i++) {
        const norm = (data[i] - 128) / 128;
        sumSquares += norm * norm;
      }
      const rms = Math.sqrt(sumSquares / data.length);
      const level = Math.min(100, Math.round(rms * 260));
      this.callbacks.onLevel?.(this.paused ? 0 : level);
      this.levelRafId = requestAnimationFrame(tick);
    };
    this.levelRafId = requestAnimationFrame(tick);
  }

  private async acquireWakeLock(): Promise<void> {
    try {
      if ('wakeLock' in navigator && navigator.wakeLock?.request) {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      // Ignore if wake lock unavailable
    }
  }

  cleanup(): void {
    if (this.levelRafId !== null) {
      cancelAnimationFrame(this.levelRafId);
      this.levelRafId = null;
    }
    this.callbacks.onLevel?.(0);
    for (const stream of this.streams) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
    this.streams = [];
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.mediaRecorder = null;
    if (this.wakeLock) {
      this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }
  }
}

/**
 * Decodes any browser-supported audio Blob into 16 kHz mono Float32Array for Whisper.
 */
export async function decodeAudioTo16kMono(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const targetRate = 16000;
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

/**
 * Computes duration in seconds of an uploaded audio file.
 */
export async function getAudioFileDuration(blob: Blob): Promise<number> {
  try {
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise<number>((resolve) => {
        const audio = new Audio();
        audio.preload = 'metadata';
        audio.onloadedmetadata = () => {
          resolve(Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0);
        };
        audio.onerror = () => resolve(0);
        audio.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return 0;
  }
}
