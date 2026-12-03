import { z } from "zod";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/, "ISO date expected")
  .refine((s) => !Number.isNaN(Date.parse(s)), "invalid date");

const folder = z.string().min(1).max(200).regex(/^[^\x00-\x1f]+$/, "invalid folder");
const q = z.string().min(1).max(200);

export const searchSchema = z.object({
  folder: folder.default("INBOX"),
  from: q.optional(),
  to: q.optional(),
  subject: q.optional(),
  text: q.optional(),
  since: isoDate.optional(),
  before: isoDate.optional(),
  unseen_only: z.boolean().default(false),
  limit: z.number().int().min(1).max(25).default(10),
});

export const getEmailSchema = z.object({
  folder: folder,
  uid: z.number().int().positive(),
  max_chars: z.number().int().min(1).max(50000).default(20000),
});

export type SearchInput = z.infer<typeof searchSchema>;
export type GetEmailInput = z.infer<typeof getEmailSchema>;
