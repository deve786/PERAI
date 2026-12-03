import { z } from 'zod';

const text = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null));

export const hospitalFormSchema = z.object({
  name: z.string().trim().min(1, 'Please enter the hospital name'),
  place: text,
  phone: text,
  opTimings: text,
  /** paise */
  opFee: z.number().int().nonnegative().nullable().optional(),
  notes: text,
});

export type HospitalFormValues = z.input<typeof hospitalFormSchema>;
export type HospitalFormOutput = z.output<typeof hospitalFormSchema>;
