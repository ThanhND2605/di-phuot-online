import { z } from 'zod';

// Validate curated translations at the shared boundary without changing their spelling.
const stopNamesEnSchema = z.record(
  z.string().min(1),
  z
    .string()
    .min(1)
    .regex(/^[\x20-\x7E]+$/)
    .refine((name) => name === name.trim(), 'Stop names must be trimmed'),
);

export function parseStopNamesEn(input: unknown): Record<string, string> {
  return stopNamesEnSchema.parse(input);
}
