import { z } from "zod";

/** A trip can be reviewed once the goods are delivered (also while a dispute is open). */
export const REVIEWABLE_STATUSES = ["DELIVERED", "POD_VERIFIED", "CLOSED", "DISPUTED"] as const;

export function canReviewTrip(status: string, hasDriver: boolean): boolean {
  return hasDriver && (REVIEWABLE_STATUSES as readonly string[]).includes(status);
}

export const reviewSchema = z.object({
  rating: z.number({ message: "Choose 1 to 5 stars" }).int("Choose 1 to 5 stars").min(1, "Choose 1 to 5 stars").max(5, "Choose 1 to 5 stars"),
  comment: z
    .string()
    .trim()
    .max(500, "Keep the comment under 500 characters")
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type ReviewInput = z.infer<typeof reviewSchema>;

export interface RatingSummary {
  /** Average stars rounded to one decimal, or null when there are no reviews yet. */
  average: number | null;
  count: number;
}

export const NO_RATING: RatingSummary = { average: null, count: 0 };

export function summarize(ratings: number[]): RatingSummary {
  if (ratings.length === 0) return NO_RATING;
  const avg = ratings.reduce((s, r) => s + r, 0) / ratings.length;
  return { average: Math.round(avg * 10) / 10, count: ratings.length };
}

/** From a Prisma groupBy result (_avg + _count) to a summary. */
export function fromAggregate(avg: number | null | undefined, count: number): RatingSummary {
  if (!count || avg == null) return NO_RATING;
  return { average: Math.round(avg * 10) / 10, count };
}
