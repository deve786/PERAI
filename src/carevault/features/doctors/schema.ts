import { z } from 'zod';

const text = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null));

export const doctorFormSchema = z.object({
  name: z.string().trim().min(1, "Please enter the doctor's name"),
  department: text,
  hospitalId: z.string().nullable().optional(),
  phone: text,
  consultDays: text,
  /** paise */
  fee: z.number().int().nonnegative().nullable().optional(),
  notes: text,
});

export type DoctorFormValues = z.input<typeof doctorFormSchema>;
export type DoctorFormOutput = z.output<typeof doctorFormSchema>;
