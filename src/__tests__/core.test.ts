import { describe, expect, it } from 'vitest';
import { buildMultipartBody, escapeDriveQueryValue } from '../services/googleDrive';
import { generateLocalSummary } from '../services/summarizer';
import { MeetingNote } from '../types';
import {
  buildGoogleDocHtml,
  buildMarkdownExport,
  buildSrtExport,
  formatDuration,
  formatTimestamp,
  sanitizeFilename,
} from '../utils/formatters';

function makeSampleMeeting(): MeetingNote {
  return {
    id: 'mtg_test_1',
    title: 'Accommodation Check-In: Q4 Plan <Draft>',
    createdAt: '2026-12-07T14:00:00.000Z',
    updatedAt: '2026-12-07T14:15:00.000Z',
    durationSec: 125,
    audioSource: 'meeting',
    hasAudio: true,
    audioMimeType: 'audio/webm',
    driveAudioUrl: 'https://drive.google.com/file/d/audio123/view',
    segments: [
      {
        id: 'seg_1',
        startSec: 5,
        endSec: 16,
        speaker: 'Manager',
        text: 'We agreed to send written agendas 24 hours before every meeting.',
        source: 'live',
      },
      {
        id: 'seg_2',
        startSec: 20,
        endSec: 34,
        speaker: 'You',
        text: 'I will prepare the accessible template by Friday.',
        source: 'whisper',
      },
      {
        id: 'seg_3',
        startSec: 40,
        endSec: 52,
        text: 'What is the timeline for onboarding the new team member?',
        source: 'live',
      },
    ],
    flags: [
      {
        id: 'flg_1',
        timestampSec: 22,
        category: 'action',
        note: 'Prepare accessible template by Friday',
        quote: 'I will prepare the accessible template by Friday.',
        createdAt: '2026-12-07T14:00:22.000Z',
      },
      {
        id: 'flg_2',
        timestampSec: 6,
        category: 'decision',
        note: 'Written agendas 24h in advance',
        createdAt: '2026-12-07T14:00:06.000Z',
      },
    ],
    manualNotes: 'Keep captions turned on during screen shares.',
    tags: ['accommodation', 'planning'],
    syncStatus: 'local',
  };
}

describe('formatters', () => {
  it('formats timestamps and durations accurately', () => {
    expect(formatTimestamp(0)).toBe('00:00');
    expect(formatTimestamp(65)).toBe('01:05');
    expect(formatTimestamp(3661)).toBe('01:01:01');
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(125)).toBe('2m 5s');
    expect(formatDuration(3600)).toBe('1h 0m');
  });

  it('sanitizes filenames safely', () => {
    expect(sanitizeFilename('Q4: Sync / Notes?')).toBe('Q4- Sync - Notes-');
    expect(sanitizeFilename('   ')).toBe('meeting-note');
  });

  it('builds escaped Google Doc HTML with summary, flags, audio link, and transcript', () => {
    const meeting = makeSampleMeeting();
    meeting.summary = generateLocalSummary(meeting);
    const html = buildGoogleDocHtml(meeting);

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Accommodation Check-In: Q4 Plan &lt;Draft&gt;');
    expect(html).toContain('https://drive.google.com/file/d/audio123/view');
    expect(html).toContain('<h2>Executive Summary</h2>');
    expect(html).toContain('<h2>Key Decisions</h2>');
    expect(html).toContain('<h2>Action Items</h2>');
    expect(html).toContain('<h2>Flagged Moments</h2>');
    expect(html).toContain('[00:06]');
    expect(html).toContain('[00:22]');
    expect(html).toContain('<h2>Full Timestamped Transcript</h2>');
  });

  it('builds Markdown and SRT exports', () => {
    const meeting = makeSampleMeeting();
    meeting.summary = generateLocalSummary(meeting);

    const md = buildMarkdownExport(meeting);
    expect(md).toContain('# Accommodation Check-In: Q4 Plan <Draft>');
    expect(md).toContain('## Flagged Moments');
    expect(md).toContain('**[00:05]** **Manager:** We agreed to send written agendas');

    const srt = buildSrtExport(meeting);
    expect(srt).toContain('1\n00:00:05,000 --> 00:00:16,000\nManager: We agreed');
    expect(srt).toContain('3\n00:00:40,000 --> 00:00:52,000\nWhat is the timeline');
  });
});

describe('local summarizer', () => {
  it('extracts decisions, action items, and open questions from flags and transcript', () => {
    const meeting = makeSampleMeeting();
    const summary = generateLocalSummary(meeting);

    expect(summary.generatedBy).toBe('local');
    expect(summary.decisions.some((d) => d.includes('Written agendas 24h in advance'))).toBe(true);
    expect(
      summary.actionItems.some((a) => a.text.includes('Prepare accessible template by Friday'))
    ).toBe(true);
    expect(
      summary.openQuestions.some((q) => q.includes('What is the timeline for onboarding'))
    ).toBe(true);
  });
});

describe('googleDrive helpers', () => {
  it('escapes Drive query values safely', () => {
    expect(escapeDriveQueryValue("jason's \\ notes")).toBe("jason\\'s \\\\ notes");
  });

  it('constructs valid multipart/related body with metadata and HTML payload', async () => {
    const { body, contentTypeHeader, boundary } = buildMultipartBody(
      { name: 'Test Note', mimeType: 'application/vnd.google-apps.document' },
      '<h1>Hello</h1>',
      'text/html',
      'test_bound'
    );

    expect(contentTypeHeader).toBe('multipart/related; boundary=test_bound');
    expect(boundary).toBe('test_bound');
    const text = await body.text();
    expect(text).toContain('--test_bound\r\nContent-Type: application/json; charset=UTF-8');
    expect(text).toContain('"mimeType":"application/vnd.google-apps.document"');
    expect(text).toContain('Content-Type: text/html\r\n\r\n<h1>Hello</h1>\r\n--test_bound--');
  });
});
