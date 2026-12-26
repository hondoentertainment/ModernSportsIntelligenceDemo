import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
});
const stat = z.number().finite().min(0).max(200).nullable();
const formSchema = z.object({
  espnId: z.number().int().min(1).max(99_999_999),
  seasonLabel: z.string().max(30).nullable(),
  games: z.array(z.object({
    date, opponent: z.string().max(10), home: z.boolean().nullable(), result: z.enum(['W', 'L']).nullable(),
    pts: stat, reb: stat, ast: stat,
  }).strict()).max(10),
}).strict();
export type HoopsForm = z.infer<typeof formSchema>;
export function parseHoopsForm(value: unknown, espnId: number, now = new Date()): HoopsForm | null {
  const result = formSchema.safeParse(value);
  if (!result.success || result.data.espnId !== espnId) return null;
  const today = now.toISOString().slice(0, 10);
  if (result.data.games.some(game => game.date > today)) return null;
  return result.data;
}
