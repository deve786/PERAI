import { z } from 'zod';

import { redactForAI, type RedactProfile } from '../ai/redact';
import { sendOnce } from '../assistant/transport';
import type { SinceSummary } from './model';

const resultSchema = z.object({ questions: z.array(z.string().min(3).max(200)).max(8) });

/** Pure: the record summary sent for "Suggest questions" (no names, no IDs). */
export function suggestInput(
  since: SinceSummary,
  symptoms: { symptom: string; severity: number }[],
  existing: string[],
): string {
  return [
    'Changes since the last visit:',
    ...since.lines.map((l) => `- ${l}`),
    symptoms.length
      ? `Symptoms: ${symptoms.map((s) => `${s.symptom} (${s.severity}/5)`).join(', ')}`
      : 'Symptoms: none logged',
    existing.length ? `Questions already written: ${existing.join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Pure: parse the model's JSON, dropping duplicates of questions the person already has. */
export function parseSuggestions(raw: string, existing: string[]): string[] {
  try {
    const r = resultSchema.safeParse(JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')));
    if (!r.success) return [];
    const have = new Set(existing.map((q) => q.toLowerCase().trim()));
    return [...new Set(r.data.questions.map((q) => q.trim()))]
      .filter((q) => !have.has(q.toLowerCase()))
      .slice(0, 5);
  } catch {
    return [];
  }
}

export async function suggestQuestions(
  since: SinceSummary,
  symptoms: { symptom: string; severity: number }[],
  existing: string[],
  profile: RedactProfile,
  today: string,
): Promise<string[]> {
  const text = redactForAI(suggestInput(since, symptoms, existing), profile);
  const r = await sendOnce({
    messages: [{ role: 'user', text }],
    round: 0,
    today,
    context: null,
    stream: false,
    task: 'suggest_questions',
  });
  return parseSuggestions(r.text, existing);
}
