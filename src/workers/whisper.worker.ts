import { pipeline, env } from '@huggingface/transformers';

// Configure Transformers.js for browser Web Worker execution
env.allowLocalModels = false;
env.useBrowserCache = true;

type AsrPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{
  text?: string;
  chunks?: Array<{ text: string; timestamp: [number, number | null] }>;
}>;

let cachedModelId: string | null = null;
let cachedPipeline: AsrPipeline | null = null;

async function hasWebGpu(): Promise<boolean> {
  try {
    const nav = self.navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } };
    if (!nav.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

interface WorkerRequest {
  type: 'transcribe';
  audio: Float32Array;
  model: string;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { type, audio, model } = event.data;
  if (type !== 'transcribe') return;

  try {
    if (!cachedPipeline || cachedModelId !== model) {
      self.postMessage({
        type: 'status',
        stage: 'loading',
        message: `Loading on-device Whisper model (${model.split('/').pop()})...`,
      });

      const webgpu = await hasWebGpu();
      const device = webgpu ? 'webgpu' : 'wasm';
      const dtype = webgpu ? 'fp32' : 'q8';

      const pipe = await (pipeline as unknown as (
        task: string,
        modelName: string,
        opts: Record<string, unknown>
      ) => Promise<AsrPipeline>)('automatic-speech-recognition', model, {
        device,
        dtype,
        progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
          self.postMessage({
            type: 'progress',
            status: info.status ?? 'downloading',
            progress: typeof info.progress === 'number' ? Math.round(info.progress) : undefined,
            file: info.file,
          });
        },
      });

      cachedPipeline = pipe;
      cachedModelId = model;
    }

    self.postMessage({
      type: 'status',
      stage: 'transcribing',
      message: 'Transcribing audio privately on your device...',
    });

    const result = await cachedPipeline(audio, {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
    });

    const chunks = Array.isArray(result.chunks) ? result.chunks : [];
    const segments =
      chunks.length > 0
        ? chunks
            .map((c, idx) => ({
              id: `whisper_${Date.now()}_${idx}`,
              startSec: Math.max(0, Math.round((c.timestamp?.[0] ?? 0) * 10) / 10),
              endSec: Math.max(
                0,
                Math.round(((c.timestamp?.[1] ?? (c.timestamp?.[0] ?? 0) + 4)) * 10) / 10
              ),
              text: (c.text ?? '').trim(),
              source: 'whisper' as const,
            }))
            .filter((s) => s.text.length > 0)
        : result.text?.trim()
          ? [
              {
                id: `whisper_${Date.now()}_0`,
                startSec: 0,
                endSec: Math.round(audio.length / 16000),
                text: result.text.trim(),
                source: 'whisper' as const,
              },
            ]
          : [];

    self.postMessage({
      type: 'complete',
      segments,
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'On-device Whisper transcription failed.',
    });
  }
};
