import { ActionItem, AppSettings, MeetingNote, MeetingSummary, TranscriptSegment } from '../types';
import { createId, formatTimestamp } from '../utils/formatters';

const ACTION_REGEX =
  /\b(will|need to|needs to|should|must|action item|follow up|follow-up|send|share|schedule|create|update|review|prepare|check|assign|by friday|by monday|by tomorrow|next week|deadline)\b/i;

const DECISION_REGEX =
  /\b(decided|agreed|approved|confirmed|we'll go with|we will go with|final decision|settled on|resolved to|let's use|let us use)\b/i;

const QUESTION_REGEX = /(\?|\b(who will|what is the timeline|when does|how should|clarify|open question|blocker|not sure)\b)/i;

/**
 * Generates structured meeting notes 100% locally without any external API calls.
 */
export function generateLocalSummary(meeting: MeetingNote): MeetingSummary {
  const overview: string[] = [];
  const decisions: string[] = [];
  const actionItems: ActionItem[] = [];
  const openQuestions: string[] = [];

  const seenDecision = new Set<string>();
  const seenAction = new Set<string>();
  const seenQuestion = new Set<string>();

  // 1. Pull flagged moments first (highest signal from user's accommodation flags)
  const sortedFlags = [...meeting.flags].sort((a, b) => a.timestampSec - b.timestampSec);
  for (const flag of sortedFlags) {
    const label = flag.note.trim() || flag.quote?.trim() || 'Flagged moment';
    const stamped = `[${formatTimestamp(flag.timestampSec)}] ${label}`;
    if (flag.category === 'action') {
      if (!seenAction.has(label.toLowerCase())) {
        seenAction.add(label.toLowerCase());
        actionItems.push({ id: createId('act'), text: stamped, completed: false });
      }
    } else if (flag.category === 'decision') {
      if (!seenDecision.has(label.toLowerCase())) {
        seenDecision.add(label.toLowerCase());
        decisions.push(stamped);
      }
    } else if (flag.category === 'question') {
      if (!seenQuestion.has(label.toLowerCase())) {
        seenQuestion.add(label.toLowerCase());
        openQuestions.push(stamped);
      }
    } else {
      overview.push(stamped);
    }
  }

  // 2. Scan transcript segments for decisions, action items, questions, and representative highlights
  const candidateSentences: string[] = [];
  for (const seg of meeting.segments) {
    const sentences = seg.text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 14);

    for (const sentence of sentences) {
      const normalized = sentence.toLowerCase();
      if (DECISION_REGEX.test(sentence) && !seenDecision.has(normalized) && decisions.length < 8) {
        seenDecision.add(normalized);
        decisions.push(`[${formatTimestamp(seg.startSec)}] ${sentence}`);
      } else if (
        ACTION_REGEX.test(sentence) &&
        !seenAction.has(normalized) &&
        actionItems.length < 10
      ) {
        seenAction.add(normalized);
        actionItems.push({
          id: createId('act'),
          text: `[${formatTimestamp(seg.startSec)}] ${sentence}`,
          completed: false,
        });
      } else if (
        QUESTION_REGEX.test(sentence) &&
        !seenQuestion.has(normalized) &&
        openQuestions.length < 8
      ) {
        seenQuestion.add(normalized);
        openQuestions.push(`[${formatTimestamp(seg.startSec)}] ${sentence}`);
      } else {
        candidateSentences.push(sentence);
      }
    }
  }

  // 3. Fill overview bullets if sparse
  if (overview.length < 4 && candidateSentences.length > 0) {
    const step = Math.max(1, Math.floor(candidateSentences.length / 4));
    for (let i = 0; i < candidateSentences.length && overview.length < 5; i += step) {
      overview.push(candidateSentences[i]);
    }
  }

  if (overview.length === 0 && meeting.manualNotes.trim()) {
    overview.push(
      ...meeting.manualNotes
        .trim()
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 4)
    );
  }

  if (overview.length === 0) {
    overview.push(
      meeting.segments.length > 0
        ? `Captured ${meeting.segments.length} transcript segment(s).`
        : 'No transcript segments recorded yet.'
    );
  }

  return {
    overview,
    decisions,
    actionItems,
    openQuestions,
    generatedBy: 'local',
    generatedAt: new Date().toISOString(),
  };
}

interface RawAiSummaryPayload {
  overview?: string[];
  decisions?: string[];
  actionItems?: Array<{ text: string; owner?: string; dueDate?: string }>;
  openQuestions?: string[];
}

function buildTranscriptForPrompt(meeting: MeetingNote): string {
  const flagLines = meeting.flags
    .map((f) => `[${formatTimestamp(f.timestampSec)}] (${f.category.toUpperCase()}) ${f.note}`)
    .join('\n');

  const transcriptLines = meeting.segments
    .map((s) => `[${formatTimestamp(s.startSec)}] ${s.speaker ? `${s.speaker}: ` : ''}${s.text}`)
    .join('\n');

  return [
    `Meeting Title: ${meeting.title}`,
    flagLines ? `User Flagged Moments:\n${flagLines}` : '',
    meeting.manualNotes.trim() ? `User Manual Notes:\n${meeting.manualNotes.trim()}` : '',
    `Transcript:\n${transcriptLines.slice(0, 28000)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function normalizeAiPayload(
  raw: RawAiSummaryPayload,
  provider: 'gemini' | 'openai'
): MeetingSummary {
  return {
    overview: Array.isArray(raw.overview) ? raw.overview.map(String).filter(Boolean) : [],
    decisions: Array.isArray(raw.decisions) ? raw.decisions.map(String).filter(Boolean) : [],
    actionItems: Array.isArray(raw.actionItems)
      ? raw.actionItems
          .filter((item) => item && typeof item.text === 'string' && item.text.trim())
          .map((item) => ({
            id: createId('act'),
            text: item.text.trim(),
            owner: item.owner?.trim() || undefined,
            dueDate: item.dueDate?.trim() || undefined,
            completed: false,
          }))
      : [],
    openQuestions: Array.isArray(raw.openQuestions)
      ? raw.openQuestions.map(String).filter(Boolean)
      : [],
    generatedBy: provider,
    generatedAt: new Date().toISOString(),
  };
}

export async function generateAiSummary(
  meeting: MeetingNote,
  settings: AppSettings
): Promise<MeetingSummary> {
  if (settings.aiProvider === 'none') {
    return generateLocalSummary(meeting);
  }

  const promptContent = buildTranscriptForPrompt(meeting);
  const systemPrompt =
    'You create clear, accessible, accommodation-friendly meeting notes. Return strictly valid JSON with keys: "overview" (array of 3-6 concise bullet strings), "decisions" (array of strings), "actionItems" (array of objects with "text", optional "owner", optional "dueDate"), and "openQuestions" (array of strings). Prioritize any User Flagged Moments.';

  if (settings.aiProvider === 'gemini') {
    if (!settings.geminiApiKey.trim()) {
      throw new Error('Please add your Gemini API key in Settings first.');
    }
    const model = settings.geminiModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(settings.geminiApiKey.trim())}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: promptContent }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(text) as RawAiSummaryPayload;
    return normalizeAiPayload(parsed, 'gemini');
  }

  if (settings.aiProvider === 'openai') {
    if (!settings.openaiApiKey.trim()) {
      throw new Error('Please add your OpenAI API key in Settings first.');
    }
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.openaiApiKey.trim()}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: promptContent },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(text) as RawAiSummaryPayload;
    return normalizeAiPayload(parsed, 'openai');
  }

  return generateLocalSummary(meeting);
}

/**
 * Optional OpenAI cloud audio transcription (whisper-1) when user enables OpenAI in Settings.
 */
export async function transcribeWithOpenAi(
  blob: Blob,
  apiKey: string
): Promise<TranscriptSegment[]> {
  if (!apiKey.trim()) {
    throw new Error('OpenAI API key is required for cloud transcription.');
  }
  const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
  const form = new FormData();
  form.append('file', blob, `meeting.${ext}`);
  form.append('model', 'whisper-1');
  form.append('response_format', 'verbose_json');

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI Whisper error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    text?: string;
    segments?: Array<{ start: number; end: number; text: string }>;
  };

  if (Array.isArray(data.segments) && data.segments.length > 0) {
    return data.segments
      .map((s) => ({
        id: createId('cloud'),
        startSec: Math.round(s.start * 10) / 10,
        endSec: Math.round(s.end * 10) / 10,
        text: s.text.trim(),
        source: 'cloud' as const,
      }))
      .filter((s) => s.text.length > 0);
  }

  return data.text?.trim()
    ? [
        {
          id: createId('cloud'),
          startSec: 0,
          endSec: 1,
          text: data.text.trim(),
          source: 'cloud' as const,
        },
      ]
    : [];
}
