import { TranscriptSegment, WhisperModelId } from '../types';
import { decodeAudioTo16kMono } from './audioRecorder';

export interface WhisperProgress {
  stage: 'decoding' | 'loading' | 'transcribing' | 'complete' | 'error';
  message: string;
  progress?: number;
}

export async function transcribeAudioOnDevice(
  blob: Blob,
  model: WhisperModelId,
  onProgress?: (info: WhisperProgress) => void
): Promise<TranscriptSegment[]> {
  onProgress?.({
    stage: 'decoding',
    message: 'Preparing audio for on-device transcription (16 kHz mono)...',
  });

  const audio16k = await decodeAudioTo16kMono(blob);

  return new Promise<TranscriptSegment[]>((resolve, reject) => {
    const worker = new Worker(new URL('../workers/whisper.worker.ts', import.meta.url), {
      type: 'module',
    });

    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as {
        type: string;
        stage?: 'loading' | 'transcribing';
        message?: string;
        progress?: number;
        file?: string;
        segments?: TranscriptSegment[];
      };

      if (data.type === 'status') {
        onProgress?.({
          stage: data.stage ?? 'loading',
          message: data.message ?? 'Working...',
        });
      } else if (data.type === 'progress') {
        onProgress?.({
          stage: 'loading',
          message: data.file
            ? `Downloading speech model (${data.file})...`
            : 'Downloading speech model...',
          progress: data.progress,
        });
      } else if (data.type === 'complete') {
        cleanup();
        onProgress?.({
          stage: 'complete',
          message: 'On-device transcription complete.',
          progress: 100,
        });
        resolve(data.segments ?? []);
      } else if (data.type === 'error') {
        cleanup();
        reject(new Error(data.message ?? 'Whisper transcription error'));
      }
    };

    worker.onerror = (err) => {
      cleanup();
      reject(new Error(err.message || 'Whisper Web Worker crashed.'));
    };

    // Transfer the Float32Array buffer to avoid copying large audio buffers
    worker.postMessage({ type: 'transcribe', audio: audio16k, model }, [audio16k.buffer]);
  });
}
