import { z } from 'zod';

import { BLOOD_GROUPS, RELATIONS } from '@cv/db/schema';

export const PROFILE_COLORS = [
  '#0F9D8A',
  '#2563EB',
  '#9333EA',
  '#DB2777',
  '#EA580C',
  '#CA8A04',
  '#475569',
] as const;

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

export const profileFormSchema = z.object({
  name: z.string().trim().min(1, 'Please enter a name'),
  relation: z.enum(RELATIONS),
  dob: z.string().nullable().optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).nullable().optional(),
  allergies: optionalText,
  chronicConditions: optionalText,
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

export type ProfileFormValues = z.input<typeof profileFormSchema>;
export type ProfileFormOutput = z.output<typeof profileFormSchema>;
