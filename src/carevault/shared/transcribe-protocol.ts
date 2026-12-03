import { z } from 'zod';

/** ~10 minutes of 16 kHz mono AAC at 32 kbps is about 2.4 MB (3.2 MB as base64). */
export const MAX_AUDIO_BASE64 = 6_000_000;
export const DAILY_TRANSCRIBE_SECONDS = 30 * 60;

export const transcribeRequestSchema = z.object({
  audio_base64: z.string().min(10).max(MAX_AUDIO_BASE64),
  mime_type: z
    .enum(['audio/mp4', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/wav'])
    .default('audio/mp4'),
  duration_sec: z.number().int().min(1).max(600),
  /** en-IN now; ml-IN later. */
  language: z.string().default('en-IN'),
});
export type TranscribeRequest = z.infer<typeof transcribeRequestSchema>;

export function transcribePrompt(language: string): string {
  return `Transcribe this recording of a doctor's consultation word for word. Language: ${language} (it may mix English and Malayalam; write Malayalam words as spoken, in Malayalam script). Do not summarise, do not add anything, do not correct medical content. Mark unclear words as [unclear]. Return only the transcript text.`;
}
