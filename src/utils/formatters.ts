import { FlagCategory, MeetingNote } from '../types';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Formats seconds as MM:SS or HH:MM:SS.
 */
export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Formats seconds as SRT timestamp HH:MM:SS,mmm.
 */
export function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)},${pad3(ms)}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  if (safe < 60) {
    return `${safe}s`;
  }
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function formatDateTitle(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return 'Meeting Note';
  }
  const formatted = date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `Meeting — ${formatted}`;
}

export function formatDisplayDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 100);
  return cleaned || 'meeting-note';
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function flagCategoryLabel(category: FlagCategory): string {
  switch (category) {
    case 'important':
      return 'Important';
    case 'action':
      return 'Action Item';
    case 'decision':
      return 'Decision';
    case 'question':
      return 'Question';
  }
}

export function sourceLabel(source: MeetingNote['audioSource']): string {
  switch (source) {
    case 'mic':
      return 'In-Person Microphone';
    case 'meeting':
      return 'Online Meeting (Mic + System Audio)';
    case 'upload':
      return 'Uploaded Audio File';
  }
}

/**
 * Generates clean semantic HTML optimized for Google Drive's HTML -> Google Docs importer.
 */
export function buildGoogleDocHtml(meeting: MeetingNote): string {
  const title = escapeHtml(meeting.title || 'Untitled Meeting Note');
  const dateStr = escapeHtml(formatDisplayDate(meeting.createdAt));
  const durationStr = escapeHtml(formatDuration(meeting.durationSec));
  const modeStr = escapeHtml(sourceLabel(meeting.audioSource));
  const tagsStr =
    meeting.tags.length > 0 ? escapeHtml(meeting.tags.join(', ')) : 'None';

  const parts: string[] = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8" />',
    `<title>${title}</title>`,
    '<style>',
    'body { font-family: Arial, Helvetica, sans-serif; color: #111827; line-height: 1.55; max-width: 760px; margin: 24px auto; }',
    'h1 { font-size: 22pt; color: #1e3a8a; margin-bottom: 6px; }',
    'h2 { font-size: 14pt; color: #1e40af; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 22px; }',
    'table { width: 100%; border-collapse: collapse; margin: 12px 0; }',
    'th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }',
    'th { background-color: #f1f5f9; font-weight: 700; }',
    '.meta-table th { width: 160px; }',
    '.timestamp { font-family: monospace; font-weight: 700; color: #1e40af; }',
    '.speaker { font-weight: 700; color: #0f172a; }',
    '.badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-weight: 700; background: #e0e7ff; color: #1e3a8a; }',
    '</style>',
    '</head>',
    '<body>',
    `<h1>${title}</h1>`,
    '<table class="meta-table">',
    `<tr><th>Date</th><td>${dateStr}</td></tr>`,
    `<tr><th>Duration</th><td>${durationStr}</td></tr>`,
    `<tr><th>Capture Mode</th><td>${modeStr}</td></tr>`,
    `<tr><th>Tags</th><td>${tagsStr}</td></tr>`,
  ];

  if (meeting.driveAudioUrl) {
    const safeUrl = escapeHtml(meeting.driveAudioUrl);
    parts.push(
      `<tr><th>Audio Recording</th><td><a href="${safeUrl}">Open Audio Recording in Google Drive</a></td></tr>`
    );
  }
  parts.push('</table>');

  if (meeting.summary) {
    parts.push('<h2>Executive Summary</h2>');
    if (meeting.summary.overview.length > 0) {
      parts.push('<ul>');
      for (const item of meeting.summary.overview) {
        parts.push(`<li>${escapeHtml(item)}</li>`);
      }
      parts.push('</ul>');
    } else {
      parts.push('<p>No overview points generated.</p>');
    }

    if (meeting.summary.decisions.length > 0) {
      parts.push('<h2>Key Decisions</h2><ul>');
      for (const d of meeting.summary.decisions) {
        parts.push(`<li>${escapeHtml(d)}</li>`);
      }
      parts.push('</ul>');
    }

    if (meeting.summary.actionItems.length > 0) {
      parts.push('<h2>Action Items</h2><ul>');
      for (const a of meeting.summary.actionItems) {
        const mark = a.completed ? '☑' : '☐';
        const owner = a.owner ? ` <strong>(${escapeHtml(a.owner)})</strong>` : '';
        const due = a.dueDate ? ` — <em>Due: ${escapeHtml(a.dueDate)}</em>` : '';
        parts.push(`<li>${mark} ${escapeHtml(a.text)}${owner}${due}</li>`);
      }
      parts.push('</ul>');
    }

    if (meeting.summary.openQuestions.length > 0) {
      parts.push('<h2>Open Questions</h2><ul>');
      for (const q of meeting.summary.openQuestions) {
        parts.push(`<li>${escapeHtml(q)}</li>`);
      }
      parts.push('</ul>');
    }
  }

  if (meeting.flags.length > 0) {
    parts.push('<h2>Flagged Moments</h2>');
    parts.push('<table><thead><tr><th>Time</th><th>Category</th><th>Note</th></tr></thead><tbody>');
    const sortedFlags = [...meeting.flags].sort((a, b) => a.timestampSec - b.timestampSec);
    for (const flag of sortedFlags) {
      const quoteBlock = flag.quote ? `<br /><em>"${escapeHtml(flag.quote)}"</em>` : '';
      parts.push(
        `<tr><td class="timestamp">[${formatTimestamp(flag.timestampSec)}]</td><td><span class="badge">${escapeHtml(
          flagCategoryLabel(flag.category)
        )}</span></td><td>${escapeHtml(flag.note || 'Flagged moment')}${quoteBlock}</td></tr>`
      );
    }
    parts.push('</tbody></table>');
  }

  if (meeting.manualNotes.trim()) {
    parts.push('<h2>Personal &amp; Accommodation Notes</h2>');
    const paragraphs = meeting.manualNotes.trim().split(/\n+/);
    for (const p of paragraphs) {
      parts.push(`<p>${escapeHtml(p)}</p>`);
    }
  }

  parts.push('<h2>Full Timestamped Transcript</h2>');
  if (meeting.segments.length === 0) {
    parts.push('<p><em>No transcript segments recorded.</em></p>');
  } else {
    for (const seg of meeting.segments) {
      const speaker = seg.speaker ? `<span class="speaker">${escapeHtml(seg.speaker)}:</span> ` : '';
      parts.push(
        `<p><span class="timestamp">[${formatTimestamp(seg.startSec)}]</span> ${speaker}${escapeHtml(
          seg.text
        )}</p>`
      );
    }
  }

  parts.push('</body></html>');
  return parts.join('\n');
}

export function buildMarkdownExport(meeting: MeetingNote): string {
  const lines: string[] = [
    `# ${meeting.title || 'Untitled Meeting Note'}`,
    '',
    `- **Date:** ${formatDisplayDate(meeting.createdAt)}`,
    `- **Duration:** ${formatDuration(meeting.durationSec)}`,
    `- **Capture Mode:** ${sourceLabel(meeting.audioSource)}`,
  ];

  if (meeting.tags.length > 0) {
    lines.push(`- **Tags:** ${meeting.tags.join(', ')}`);
  }
  if (meeting.driveAudioUrl) {
    lines.push(`- **Audio in Google Drive:** [Listen](${meeting.driveAudioUrl})`);
  }
  lines.push('');

  if (meeting.summary) {
    lines.push('## Executive Summary', '');
    for (const item of meeting.summary.overview) {
      lines.push(`- ${item}`);
    }
    lines.push('');

    if (meeting.summary.decisions.length > 0) {
      lines.push('## Key Decisions', '');
      for (const d of meeting.summary.decisions) {
        lines.push(`- ${d}`);
      }
      lines.push('');
    }

    if (meeting.summary.actionItems.length > 0) {
      lines.push('## Action Items', '');
      for (const a of meeting.summary.actionItems) {
        const box = a.completed ? '[x]' : '[ ]';
        const owner = a.owner ? ` (@${a.owner})` : '';
        const due = a.dueDate ? ` (Due: ${a.dueDate})` : '';
        lines.push(`- ${box} ${a.text}${owner}${due}`);
      }
      lines.push('');
    }

    if (meeting.summary.openQuestions.length > 0) {
      lines.push('## Open Questions', '');
      for (const q of meeting.summary.openQuestions) {
        lines.push(`- ${q}`);
      }
      lines.push('');
    }
  }

  if (meeting.flags.length > 0) {
    lines.push('## Flagged Moments', '');
    const sorted = [...meeting.flags].sort((a, b) => a.timestampSec - b.timestampSec);
    for (const flag of sorted) {
      const quote = flag.quote ? ` — "${flag.quote}"` : '';
      lines.push(
        `- **[${formatTimestamp(flag.timestampSec)}] (${flagCategoryLabel(flag.category)})** ${
          flag.note || 'Flagged moment'
        }${quote}`
      );
    }
    lines.push('');
  }

  if (meeting.manualNotes.trim()) {
    lines.push('## Personal & Accommodation Notes', '', meeting.manualNotes.trim(), '');
  }

  lines.push('## Full Transcript', '');
  if (meeting.segments.length === 0) {
    lines.push('_No transcript segments recorded._');
  } else {
    for (const seg of meeting.segments) {
      const speaker = seg.speaker ? `**${seg.speaker}:** ` : '';
      lines.push(`**[${formatTimestamp(seg.startSec)}]** ${speaker}${seg.text}`);
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function buildPlainTextExport(meeting: MeetingNote): string {
  const lines: string[] = [
    meeting.title || 'Untitled Meeting Note',
    `Date: ${formatDisplayDate(meeting.createdAt)}`,
    `Duration: ${formatDuration(meeting.durationSec)}`,
    '',
  ];

  if (meeting.summary && meeting.summary.overview.length > 0) {
    lines.push('SUMMARY');
    for (const o of meeting.summary.overview) lines.push(`* ${o}`);
    lines.push('');
  }

  if (meeting.flags.length > 0) {
    lines.push('FLAGGED MOMENTS');
    for (const f of [...meeting.flags].sort((a, b) => a.timestampSec - b.timestampSec)) {
      lines.push(`[${formatTimestamp(f.timestampSec)}] (${flagCategoryLabel(f.category)}) ${f.note}`);
    }
    lines.push('');
  }

  lines.push('TRANSCRIPT');
  for (const seg of meeting.segments) {
    const speaker = seg.speaker ? `${seg.speaker}: ` : '';
    lines.push(`[${formatTimestamp(seg.startSec)}] ${speaker}${seg.text}`);
  }
  return lines.join('\n');
}

export function buildSrtExport(meeting: MeetingNote): string {
  if (meeting.segments.length === 0) return '';
  return meeting.segments
    .map((seg, idx) => {
      const start = formatSrtTimestamp(seg.startSec);
      const end = formatSrtTimestamp(Math.max(seg.endSec, seg.startSec + 1));
      const text = seg.speaker ? `${seg.speaker}: ${seg.text}` : seg.text;
      return `${idx + 1}\n${start} --> ${end}\n${text}\n`;
    })
    .join('\n');
}
