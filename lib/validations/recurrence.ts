import { z } from "zod";
import { MAX_INTERVAL_WEEKS } from "@/lib/recurrence";

export const RecurrenceSchema = z.object({
  days: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
  intervalWeeks: z.number().int().min(1).max(MAX_INTERVAL_WEEKS),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
