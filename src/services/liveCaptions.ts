import { TranscriptSegment } from '../types';
import { createId } from '../utils/formatters';

export interface LiveCaptionsCallbacks {
  onSegment: (segment: TranscriptSegment) => void;
  onInterim: (text: string) => void;
  onStatus: (status: 'active' | 'paused' | 'stopped' | 'unsupported' | 'error', message?: string) => void;
}

const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture']);

export class LiveCaptionsController {
  private recognition: SpeechRecognitionInstance | null = null;
  private active = false;
  private paused = false;
  private getElapsedSec: () => number = () => 0;
  private callbacks: LiveCaptionsCallbacks | null = null;
  private utteranceStartSec = 0;
  private restartTimer: number | null = null;
  private consecutiveErrors = 0;
  private lang = 'en-US';

  static isSupported(): boolean {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  start(
    lang: string,
    getElapsedSec: () => number,
    callbacks: LiveCaptionsCallbacks
  ): void {
    this.stop();
    this.lang = lang || 'en-US';
    this.getElapsedSec = getElapsedSec;
    this.callbacks = callbacks;

    if (!LiveCaptionsController.isSupported()) {
      this.callbacks.onStatus(
        'unsupported',
        'Live browser captions are not supported in this browser. Audio is still recording and can be transcribed on-device with Whisper.'
      );
      return;
    }

    this.active = true;
    this.paused = false;
    this.consecutiveErrors = 0;
    this.utteranceStartSec = this.getElapsedSec();
    this.spawnRecognition();
  }

  pause(): void {
    this.paused = true;
    this.clearRestartTimer();
    try {
      this.recognition?.stop();
    } catch {
      // ignore
    }
    this.callbacks?.onInterim('');
    this.callbacks?.onStatus('paused');
  }

  resume(): void {
    if (!this.active) return;
    this.paused = false;
    this.utteranceStartSec = this.getElapsedSec();
    this.spawnRecognition();
  }

  stop(): void {
    this.active = false;
    this.paused = false;
    this.clearRestartTimer();
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.onerror = null;
        this.recognition.onresult = null;
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this.callbacks?.onInterim('');
    this.callbacks?.onStatus('stopped');
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private spawnRecognition(): void {
    if (!this.active || this.paused) return;
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.lang;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this.consecutiveErrors = 0;
      this.callbacks?.onStatus('active');
    };

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript?.trim() ?? '';
        if (!text) continue;

        if (result.isFinal) {
          const endSec = Math.max(this.utteranceStartSec + 0.5, this.getElapsedSec());
          const segment: TranscriptSegment = {
            id: createId('seg'),
            startSec: Math.round(this.utteranceStartSec * 10) / 10,
            endSec: Math.round(endSec * 10) / 10,
            text,
            source: 'live',
          };
          this.utteranceStartSec = endSec;
          this.callbacks?.onSegment(segment);
        } else {
          interim = interim ? `${interim} ${text}` : text;
        }
      }
      this.callbacks?.onInterim(interim);
    };

    rec.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }
      this.consecutiveErrors += 1;
      if (FATAL_ERRORS.has(event.error) || this.consecutiveErrors >= 5) {
        this.active = false;
        this.callbacks?.onStatus(
          'error',
          `Live captions stopped (${event.error}). Audio recording continues normally.`
        );
      }
    };

    rec.onend = () => {
      if (this.active && !this.paused) {
        this.clearRestartTimer();
        this.restartTimer = window.setTimeout(() => {
          this.spawnRecognition();
        }, 160);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      // Ignore if already started
    }
  }
}
